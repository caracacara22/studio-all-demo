import { readFileSync } from 'node:fs';
import { CylinderGeometry, FrontSide, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Triangle, Vector3 } from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { beforeAll, expect, it, vi } from 'vitest';
import { effectScope, shallowRef } from 'vue';
import { connectorView, pinLayer, pinMidpoint } from '../app/@feature/segmentation/connector-view';
import { useConnectors } from '../app/@feature/segmentation/connectors';
import { loadFarmerSplit, type FarmerSplit } from '../app/@feature/segmentation/farmer-demo';
import { connectedPieces } from '../app/@feature/segmentation/geometry';
import type { SegmentPlan } from '../app/@feature/segmentation/types';

let asset: FarmerSplit;
let initial: SegmentPlan;

beforeAll(async () => {
  const file = readFileSync(new URL('../public/samples/role-model-segmented.glb', import.meta.url));
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('fetch', async (url: string) => {
    expect(url).toBe('/samples/role-model-segmented.glb');
    return new Response(new Uint8Array(file));
  });
  try { asset = await loadFarmerSplit(); }
  finally { vi.unstubAllGlobals(); }
  const { key, groups, labels } = asset;
  initial = { key, groups, labels, optionsKey: '', edited: false };
});

it('loads 13 closed farmer parts with 16 distinct contact patches', () => {
  expect(asset.groups).toHaveLength(13);
  expect(new Set(asset.groups.map(group => group.color)).size).toBe(13);
  const pieces = connectedPieces(asset.mesh, initial);
  expect(pieces).toHaveLength(13);
  for (const piece of pieces) expect(piece).toMatchObject({ boundary: 0, nonManifold: 0 });
  expect(asset.connectorSites).toHaveLength(16);
  expect(new Set(asset.connectorSites.map(site => site.key)).size).toBe(16);
});

it('places every candidate between opposing faces with its axis pointing into the receiving part', () => {
  const { positions } = asset.mesh;
  const triangle = new Triangle(), closest = new Vector3(), normal = new Vector3();
  for (const site of asset.connectorSites) {
    expect(site.outline!.length).toBeGreaterThan(2);
    expect(site.points.length).toBeGreaterThan(1);
    for (const { pin, socket, center, direction, fit } of site.points) {
      expect([asset.labels[pin], asset.labels[socket]].join('/')).toBe(site.key);
      expect(direction.length()).toBeCloseTo(1);
      expect(fit!.size).toBeGreaterThan(0);
      expect(fit!.depth).toBeGreaterThan(0);
      expect(fit!.safeDepth).toBeGreaterThan(0);
      for (const [face, sign] of [[pin, 1], [socket, -1]] as const) {
        triangle.a.fromArray(positions, face * 9);
        triangle.b.fromArray(positions, face * 9 + 3);
        triangle.c.fromArray(positions, face * 9 + 6);
        // The two independently simplified contact surfaces need not coincide exactly.
        expect(triangle.closestPointToPoint(center, closest).distanceTo(center)).toBeLessThan(0.0006);
        expect(triangle.getNormal(normal).dot(direction) * sign).toBeGreaterThan(0.9);
      }
    }
  }
});

function startTool() {
  const plan = shallowRef(initial);
  const scope = effectScope();
  const tool = scope.run(() => useConnectors({
    mesh: () => asset.mesh, plan: () => plan.value, demoSites: () => asset.connectorSites,
    height: () => 80, blocked: () => false, commit: next => { plan.value = next; },
  }))!;
  expect(tool.begin()).toBe(true);
  expect(tool.items).toHaveLength(16);
  return { tool, scope };
}

it('sizes each pin locally and limits maximum depth at every candidate', ({ onTestFinished }) => {
  const { tool, scope } = startTool();
  onTestFinished(() => scope.stop());
  for (const { item, fit } of tool.anchors) {
    expect(item!.shape).toBe('round-tapered');
    expect(item!.size).toBeGreaterThan(0);
    expect(item!.depth).toBeGreaterThan(0);
    expect(item!.size * tool.scale).toBeLessThanOrEqual(fit!.size);
    expect(item!.depth * tool.scale).toBeLessThanOrEqual(fit!.safeDepth);
    expect(tool.select(item!.id)).toBe(true);
    for (const target of tool.seam!.points) {
      tool.move(point => point.center.distanceToSquared(target.center));
      expect(tool.draft).toMatchObject({ pin: target.pin, socket: target.socket });
      tool.update({ shape: 'round-tapered', size: 100, depth: 100 });
      expect(tool.draft!.depth).toBe(tool.ranges.depth.max);
      expect(tool.draft!.depth * tool.scale).toBeLessThanOrEqual(target.fit!.safeDepth);
      expect(tool.draft!.size * tool.scale).toBeLessThanOrEqual(target.fit!.size * 1.48);
      tool.update({ shape: 'square-tapered', size: 100 });
      expect(tool.draft!.size * tool.scale * Math.SQRT2).toBeLessThanOrEqual(target.fit!.size * 1.48);
    }
  }
});

it('keeps the pin on its contact patch through reverse, move and re-add', ({ onTestFinished }) => {
  const { tool, scope } = startTool();
  onTestFinished(() => scope.stop());
  const { key, points } = tool.seam!;
  const current = () => tool.anchors.find(anchor => anchor.key === key)!;
  const first = points[0]!, target = points[1]!;
  expect(current().center).toEqual(first.center);
  tool.swap();
  expect(current().direction.dot(first.direction)).toBeCloseTo(-1);
  expect(current().center).toEqual(first.center);
  tool.update({ shape: 'square-tapered', size: 100, depth: 100 });
  tool.move(point => point.center.distanceToSquared(target.center));
  expect(current().center).toEqual(target.center);
  expect(current().direction.dot(target.direction)).toBeCloseTo(-1);
  expect(tool.draft).toMatchObject({ pin: target.socket, socket: target.pin });
  expect(tool.draft!.size).toBeLessThanOrEqual(tool.ranges.size.max);
  expect(tool.draft!.depth * tool.scale).toBeLessThanOrEqual(target.fit!.safeDepth);
  expect(tool.save()).toBe(true);
  expect(current().item?.shape).toBe('square-tapered');
  expect(tool.toggleAt(key)).toBe(true);
  expect(current().item).toBeNull();
  expect(tool.active).toBe(true);
  expect(tool.draft).toBeNull();
  expect(tool.items).toHaveLength(15);
  expect(tool.toggleAt(key)).toBe(true);
  expect(current().item).toMatchObject({ pin: first.pin, socket: first.socket, shape: 'round-tapered' });
  expect(tool.selectedId).toBe(current().item?.id);
  expect(tool.items).toHaveLength(16);
});

it('uses the original recommended pin as the relative baseline at all 16 contacts', ({ onTestFinished }) => {
  const { tool, scope } = startTool();
  onTestFinished(() => scope.stop());
  for (const { item, fit } of tool.anchors) {
    expect(tool.select(item!.id)).toBe(true);
    expect(tool.adjustments?.area.value).toBe(0.45);
    expect(tool.adjustments?.height.value).toBe(1);
    expect(tool.flipped).toBe(false);
    expect(item!.size).toBe(Number((fit!.size * 0.84 / tool.scale).toFixed(2)));
    expect(item!.depth).toBe(Number((fit!.depth * 0.84 / tool.scale).toFixed(2)));
    tool.adjust('area', 0.44);
    tool.adjust('height', 0.9);
    const preview = tool.anchors.find(anchor => anchor.item?.id === item!.id)!.item!;
    expect(preview.size).toBeCloseTo(item!.size * Math.sqrt(0.44 / 0.45), 8);
    expect(preview.depth).toBeCloseTo(item!.depth * 0.9, 8);
    expect(tool.save()).toBe(true);
    tool.deselect();
    expect(tool.adjustments).toBeNull();
    expect(tool.select(item!.id)).toBe(true);
    expect(tool.adjustments?.area.value).toBe(0.44);
    expect(tool.adjustments?.height.value).toBe(0.9);
  }
});

it('selects all existing pins without copying mixed values and changes only the chosen property', ({ onTestFinished }) => {
  const { tool, scope } = startTool();
  onTestFinished(() => scope.stop());
  const [first, second, third] = tool.items;
  expect(tool.allSelected).toBe(false);
  tool.select(second!.id);
  const target = tool.seam!.points[1]!;
  tool.swap();
  tool.move(point => point.center.distanceToSquared(target.center));
  tool.adjust('area', 0.32);
  tool.adjust('height', 0.8);
  expect(tool.save()).toBe(true);
  expect(tool.flipped).toBe(true);
  expect(tool.removeById(third!.id)).toBe(true);
  expect(tool.selectedId).toBe(second!.id);
  tool.select(first!.id);
  tool.update({ shape: 'square-tapered' });
  expect(tool.save()).toBe(true);
  const before = tool.items.map(item => ({ ...item }));
  tool.toggleSelectAll();
  expect(tool.allSelected).toBe(true);
  expect(tool.items).toEqual(before);
  expect(tool.selectedShape).toBeNull();
  expect(tool.adjustments?.area.mixed).toBe(true);
  expect(tool.adjustments?.height.mixed).toBe(true);
  expect(tool.flipped).toBe('mixed');
  tool.update({ shape: 'square-tapered' });
  expect(tool.save()).toBe(true);
  expect(tool.allSelected).toBe(true);
  expect(tool.selectedShape).toBe('square-tapered');
  expect(tool.items).toEqual(before.map(item => ({ ...item, shape: 'square-tapered' })));
  tool.toggleSelectAll();
  expect(tool.allSelected).toBe(false);
  expect(tool.selectedId).toBe(first!.id);
  tool.close();
  expect(tool.select(second!.id)).toBe(false);
  expect(tool.begin()).toBe(true);
  expect(tool.items).toHaveLength(15);
  expect(tool.select(second!.id)).toBe(true);
  expect(tool.draft).toMatchObject({ shape: 'square-tapered', pin: target.socket, socket: target.pin });
  expect(tool.flipped).toBe(true);
  expect(tool.adjustments?.area.value).toBe(0.32);
  expect(tool.adjustments?.height.value).toBe(0.8);
});

it('previews batch edits relative to each contact, saves once, then switches back to one pin', ({ onTestFinished }) => {
  const { tool, scope } = startTool();
  onTestFinished(() => scope.stop());
  const before = tool.items.map(item => ({ ...item }));
  const focus = before[2]!.id;
  tool.select(focus);
  tool.toggleSelectAll();
  tool.adjust('area', 0.36);
  tool.adjust('height', 0.8);
  tool.swap();
  expect(tool.items).toEqual(before);
  for (const { item } of tool.anchors) {
    const saved = before.find(pin => pin.id === item!.id)!;
    expect(item!.size).toBeCloseTo(saved.size * Math.sqrt(0.36 / 0.45), 8);
    expect(item!.depth).toBeCloseTo(saved.depth * 0.8, 8);
    expect(item).toMatchObject({ pin: saved.socket, socket: saved.pin });
  }
  const preview = tool.anchors.map(anchor => anchor.item);
  expect(tool.save()).toBe(true);
  expect(tool.items).toEqual(preview);
  expect(tool.allSelected).toBe(true);
  expect(tool.adjustments?.area).toMatchObject({ mixed: false, value: 0.36 });
  expect(tool.adjustments?.height).toMatchObject({ mixed: false, value: 0.8 });
  expect(tool.flipped).toBe(true);
  tool.select(focus);
  expect(tool.allSelected).toBe(false);
  tool.adjust('height', 1);
  expect(tool.save()).toBe(true);
  expect(tool.items.filter(item => item.id !== focus)).toEqual(preview.filter(item => item!.id !== focus));
  expect(tool.draft!.depth).toBeCloseTo(before[2]!.depth);
  tool.deselect();
  tool.toggleSelectAll();
  expect(tool.allSelected).toBe(true);
  const key = tool.seam!.key;
  tool.toggleAt(key);
  expect(tool.allSelected).toBe(true);
  expect(tool.items).toHaveLength(15);
  tool.toggleAt(key);
  expect(tool.allSelected).toBe(false);
  expect(tool.items).toHaveLength(16);
  expect(tool.seam?.key).toBe(key);
});

it('keeps empty contacts available and selects a default pin when enabling an empty set again', ({ onTestFinished }) => {
  const { tool, scope } = startTool();
  onTestFinished(() => scope.stop());
  for (const item of tool.items) expect(tool.removeById(item.id)).toBe(true);
  expect(tool.active).toBe(true);
  expect(tool.draft).toBeNull();
  expect(tool.anchors).toHaveLength(16);
  expect(tool.anchors.every(anchor => !anchor.item)).toBe(true);
  tool.close();
  expect(tool.begin()).toBe(true);
  expect(tool.draft).toMatchObject({ shape: 'round-tapered' });
  expect(tool.items).toHaveLength(16);
});

it('renders one solid, lit pin per contact with depth-tested edges on a separate layer', ({ onTestFinished }) => {
  const { tool, scope } = startTool();
  const mount = new Group(), view = connectorView(mount, tool);
  onTestFinished(() => { view.dispose(); scope.stop(); });
  const offset = (face: number) => new Vector3(asset.labels[face]! * 0.01, 0, 0);
  const pins = () => mount.children[0]!.children.filter((child): child is Mesh<CylinderGeometry, MeshStandardMaterial> =>
    child instanceof Mesh && child.geometry instanceof CylinderGeometry && child.material instanceof MeshStandardMaterial);
  for (const shape of ['square-tapered', 'round-tapered'] as const) {
    tool.update({ shape });
    view.update(offset, () => true);
    expect(pins()).toHaveLength(16);
    for (const anchor of tool.anchors) {
      const item = anchor.item!;
      const body = pins().find(mesh => mesh.userData.connectorId === item.id)!;
      const { radiusTop, radiusBottom, radialSegments } = body.geometry.parameters;
      expect(radialSegments).toBe(item.shape === 'square-tapered' ? 4 : 40);
      expect(radiusTop).toBeLessThan(radiusBottom);
      expect(body.layers.isEnabled(0)).toBe(false);
      expect(body.layers.isEnabled(pinLayer)).toBe(true);
      expect(body.material).toMatchObject({ transparent: false, opacity: 1, depthTest: true, depthWrite: true, side: FrontSide });
      expect(body.material.color.getHex()).toBe(item.id === tool.selectedId ? 0xffe041 : 0xffcf00);
      const contour = body.children.find(child => child instanceof LineSegments2)!;
      expect(contour.layers.mask).toBe(body.layers.mask);
      expect(contour.material).toMatchObject({ depthTest: true, depthWrite: false });
      expect(body.position.distanceTo(anchor.center.clone().add(offset(anchor.pin)))).toBeLessThan(1e-7);
      expect(body.localToWorld(new Vector3(0, 0, 0.5)).distanceTo(pinMidpoint(anchor, tool.scale).add(offset(anchor.pin)))).toBeLessThan(1e-7);
      const axis = body.localToWorld(new Vector3(0, 0, 1)).sub(body.position);
      expect(axis.length()).toBeCloseTo(item.depth * tool.scale, 7);
      expect(axis.normalize().dot(anchor.direction)).toBeCloseTo(1, 7);
    }
    const seam = mount.children[0]!.children.filter(child => child instanceof LineSegments2);
    expect(seam).toHaveLength(2);
    expect(seam.every(line => line.layers.isEnabled(0) && !line.layers.isEnabled(pinLayer))).toBe(true);
    mount.traverse(node => {
      if (node instanceof Mesh) expect(node.geometry.type).not.toBe('ExtrudeGeometry');
    });
    tool.swap();
  }
  view.update(offset, face => face !== tool.draft!.pin);
  expect(pins()).toHaveLength(15);
  tool.toggleSelectAll();
  view.update(offset, () => true);
  expect(pins().filter(pin => pin.material.color.getHex() === 0xffe041)).toHaveLength(16);
  expect(mount.children[0]!.children).toHaveLength(16);
  tool.deselect();
  view.update(offset, () => true);
  expect(pins().filter(pin => pin.material.color.getHex() === 0xffcf00)).toHaveLength(16);
  // No selection grip or seam outline remains alongside the pins.
  expect(mount.children[0]!.children).toHaveLength(16);
  tool.close();
  view.update(offset, () => true);
  expect(pins()).toHaveLength(0);
});

it('picks the nearest overlapping pin from either side and drops hidden, removed and disposed hits', ({ onTestFinished }) => {
  const { tool, scope } = startTool();
  onTestFinished(() => scope.stop());
  const mount = new Group(), view = connectorView(mount, tool);
  const camera = new PerspectiveCamera(35, 1, 0.01, 100);
  const [front, back] = tool.anchors;
  // Keep the real pin meshes, but line up their midpoints under one cursor.
  const offsets = new Map([
    [front!.pin, new Vector3(0, 0, 0.3).sub(pinMidpoint(front!, tool.scale))],
    [back!.pin, new Vector3(0, 0, -0.3).sub(pinMidpoint(back!, tool.scale))],
  ]);
  function update() {
    view.update(face => offsets.get(face), face => offsets.has(face));
    mount.updateMatrixWorld(true);
  }
  function hit(z: number) {
    camera.position.set(0, 0, z);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    return view.hitId(camera, 0, 0);
  }
  update();
  expect(hit(2)).toBe(front!.item!.id);
  expect(hit(-2)).toBe(back!.item!.id);
  expect(view.hitId(camera, 0.8, 0.8)).toBeUndefined();
  offsets.delete(front!.pin);
  update();
  expect(hit(2)).toBe(back!.item!.id);
  expect(tool.toggleAt(back!.key)).toBe(true);
  update();
  expect(hit(2)).toBeUndefined();
  expect(tool.toggleAt(back!.key)).toBe(true);
  update();
  expect(hit(2)).toBe(tool.selectedId);
  view.dispose();
  expect(mount.children).toHaveLength(0);
  expect(hit(2)).toBeUndefined();
});
