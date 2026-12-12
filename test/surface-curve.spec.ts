import { describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, reactive, shallowRef, watch } from 'vue';
import { BoxGeometry, PlaneGeometry, type BufferGeometry } from 'three';
import type { PrintMeshInput } from '../app/@engine/multicolor';
import { surfaceGraph, surfacePath, traceSurfaceCurve } from '../app/@feature/segmentation/surface-curve';
import { useSurfaceCurve } from '../app/@feature/segmentation/use-surface-curve';
import { useSegmentation } from '../app/@feature/segmentation/use-segmentation';
import { extractGroup, validatePlan } from '../app/@feature/segmentation/geometry';

function meshFrom(geometry: BufferGeometry = new PlaneGeometry(4, 4, 4, 4)) {
  const flat = geometry.toNonIndexed(), positions = flat.getAttribute('position').array as Float32Array;
  const mesh: PrintMeshInput = { positions, indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i), colors: null, uvs: null, faceMat: new Uint32Array(positions.length / 9), materials: [{ image: -1, factor: [1, 1, 1] }], images: [] };
  geometry.dispose(); flat.dispose(); return mesh;
}
function regionFixture() {
  const mesh = meshFrom(), graph = surfaceGraph(mesh);
  const anchors = [[-1, 1, 0], [1, 1, 0], [1, -1, 0], [-1, -1, 0]].map(p => graph.points.findIndex(q => p.every((v, i) => v === q[i])));
  return { mesh, graph, anchors };
}
function addAnchors(curve: ReturnType<typeof useSurfaceCurve>, graph: ReturnType<typeof surfaceGraph>, anchors: number[]) {
  for (const id of anchors) curve.add(Math.floor(graph.corners.indexOf(id) / 3), graph.points[id]!);
}

describe('surface curve partition', () => {
  it('clears a pending curve safely when switching models with a live viewport', async () => {
    const { mesh, graph, anchors } = regionFixture(), source = shallowRef(mesh), scope = effectScope();
    const curve = scope.run(() => {
      const controller = useSurfaceCurve(() => source.value, () => false, () => true);
      watch(() => [controller.active, controller.points, controller.path, controller.faces], () => {}, { flush: 'sync' });
      return controller;
    })!;
    curve.begin(); addAnchors(curve, graph, anchors); curve.close();
    source.value = meshFrom(new BoxGeometry(2, 2, 2));
    await nextTick();
    expect(curve.active).toBe(false); expect(curve.points).toEqual([]); expect(curve.path).toEqual([]); expect(curve.faces).toEqual([]);
    curve.begin(); expect(curve.active).toBe(true); scope.stop();
  });
  it('partitions a closed surface loop without losing faces or changing positions', () => {
    const { mesh, graph, anchors } = regionFixture();
    const before = [...mesh.positions], result = traceSurfaceCurve(graph, anchors, true);
    expect(result.error).toBe(''); expect(result.regions.map(r => r.length)).toEqual([8, 24]);
    expect(new Set(result.regions.flat()).size).toBe(32); expect([...mesh.positions]).toEqual(before);
    expect(result.path[0]).toBe(result.path.at(-1));
  });
  it('follows edges around a closed 3D shell and separates its front surface', () => {
    const mesh = meshFrom(new BoxGeometry(2, 2, 2, 2, 2, 2)), graph = surfaceGraph(mesh);
    const anchors = [[-1, 1, 1], [1, 1, 1], [1, -1, 1], [-1, -1, 1]].map(p => graph.points.findIndex(q => p.every((v, i) => v === q[i])));
    const result = traceSurfaceCurve(graph, anchors, true);
    expect(result.error).toBe(''); expect(result.regions.map(r => r.length)).toEqual([8, 40]);
    expect(result.regions.flat()).toHaveLength(mesh.positions.length / 9);
  });
  it('rejects overlapping loops and open-edge boundaries', () => {
    const { graph, anchors } = regionFixture();
    expect(traceSurfaceCurve(graph, [anchors[0]!, anchors[1]!, anchors[0]!, anchors[2]!], true).error).toMatch(/overlaps/);
    const outer = [[-2, 2, 0], [2, 2, 0], [2, -2, 0], [-2, -2, 0]].map(p => graph.points.findIndex(q => p.every((v, i) => v === q[i])));
    expect(traceSurfaceCurve(graph, outer, true).error).toMatch(/open edge/);
  });
  it('does not connect coincident surfaces from separate mesh domains', () => {
    const { mesh } = regionFixture();
    const doubled = { ...mesh, positions: Float32Array.from([...mesh.positions, ...mesh.positions]), faceDomain: Uint32Array.from({ length: 64 }, (_, f) => f < 32 ? 0 : 1) };
    const graph = surfaceGraph(doubled);
    expect(surfacePath(graph, graph.corners[0]!, graph.corners[96]!)).toEqual([]);
  });
  it('supports point drag undo, closing undo, side switching and cancel without mutation', () => {
    const { mesh, graph, anchors } = regionFixture(), apply = vi.fn((_faces: number[]) => true), scope = effectScope();
    const curve = scope.run(() => useSurfaceCurve(() => mesh, () => false, apply))!;
    curve.begin(); addAnchors(curve, graph, anchors); curve.close();
    expect(curve.faces).toHaveLength(8); curve.invert(); expect(curve.faces).toHaveLength(24);
    curve.undo(); expect(curve.faces).toHaveLength(8);
    const before = [...curve.points[0]!], movedId = graph.points.findIndex(p => p[0] === 0 && p[1] === 1);
    curve.startMove(); curve.move(0, Math.floor(graph.corners.indexOf(movedId) / 3), graph.points[movedId]!); curve.finishMove();
    expect(curve.points[0]).not.toEqual(before); curve.undo(); expect(curve.points[0]).toEqual(before);
    curve.undo(); expect(curve.closed).toBe(false); curve.redo(); expect(curve.closed).toBe(true);
    curve.end(); expect(apply).not.toHaveBeenCalled(); curve.begin(); curve.split();
    expect(apply).toHaveBeenCalledOnce(); expect(apply.mock.calls[0]![0]).toHaveLength(8);
    expect(curve.active).toBe(false); expect(curve.points).toHaveLength(0); scope.stop();
  });
});

describe('curve split result lifecycle', () => {
  function setup() {
    const { mesh, graph, anchors } = regionFixture();
    const studio = reactive({ content: { id: 'curve-model', mesh }, project: { id: 'curve-project', name: 'Curve test' }, segmentation: null, preparation: { engaged: false }, saved: true, busy: false, prepSaving: false, prepSaveError: '', failure: '', savePreparation: vi.fn().mockResolvedValue(true) });
    const scope = effectScope(), seg = scope.run(() => useSegmentation(studio as unknown as Parameters<typeof useSegmentation>[0]))!;
    return { studio, scope, seg, graph, anchors, mesh };
  }
  it('creates real independent mesh groups, preserves all faces, saves without a reference mask and supports undo', async () => {
    const { seg, graph, anchors, mesh, scope, studio } = setup();
    seg.beginCurve(); addAnchors(seg.curve, graph, anchors); seg.curve.close(); seg.curve.split();
    expect(seg.plan?.method).toBe('surface-curve-v1'); expect(seg.plan?.groups).toHaveLength(2);
    expect(seg.plan?.mask).toBeUndefined(); expect(seg.splitBlocked).toBe('');
    validatePlan(seg.plan!, mesh);
    const extracted = extractGroup(mesh, seg.pieces); expect(extracted.children).toHaveLength(2);
    expect(seg.pieces.reduce((sum, p) => sum + p.faces.length, 0)).toBe(32);
    expect(seg.pieces.every(p => p.boundary > 0)).toBe(true);
    await seg.confirmResult(); expect(seg.confirmed).toBe(true); expect(studio.savePreparation).toHaveBeenCalled();
    seg.undo(); expect(seg.plan?.groups).toHaveLength(1); expect(seg.confirmed).toBe(false);
    seg.redo(); expect(seg.plan?.groups).toHaveLength(2); expect(seg.confirmed).toBe(false);
    scope.stop();
  });
  it('restores the composer when exiting without a result and returns to refinement after a curve split', () => {
    const { seg, graph, anchors, scope, studio } = setup();
    expect(seg.composerOpen).toBe(true);
    seg.beginCurve(); addAnchors(seg.curve, graph, anchors);
    expect(seg.composerOpen).toBe(false); expect(seg.curve.active).toBe(true);
    studio.busy = true; seg.endCurve(); expect(seg.curve.active).toBe(true);
    studio.busy = false; seg.endCurve();
    expect(seg.curve.active).toBe(false); expect(seg.composerOpen).toBe(true);
    expect(seg.curve.points).toHaveLength(4);
    seg.beginCurve(); seg.curve.close(); seg.curve.split();
    expect(seg.curve.active).toBe(false); expect(seg.composerOpen).toBe(false);
    expect(seg.displayPlan?.groups).toHaveLength(2); expect(seg.resultEditing).toBe(true);
    const result = seg.plan;
    seg.beginCurve(); seg.endCurve();
    expect(seg.composerOpen).toBe(false); expect(seg.plan).toBe(result);
    scope.stop();
  });
  it('runs Auto as a status-only demo and preserves the custom draft and result', async () => {
    vi.useFakeTimers();
    const { seg, scope, studio } = setup();
    const before = JSON.stringify(studio.segmentation);
    const pending = seg.autoSplit(); expect(seg.autoBusy).toBe(true); expect(seg.locked).toBe(true);
    await vi.advanceTimersByTimeAsync(1200); await pending;
    expect(seg.autoComplete).toBe(true); expect(seg.locked).toBe(false); expect(JSON.stringify(studio.segmentation)).toBe(before);
    scope.stop(); vi.useRealTimers();
  });
});
