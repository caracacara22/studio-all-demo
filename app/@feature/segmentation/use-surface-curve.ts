import { computed, reactive, ref, shallowRef, watch } from 'vue';
import type { PrintMeshInput } from '~/@engine/multicolor';
import { nearestSurfaceVertex, surfaceGraph, traceSurfaceCurve, type SurfaceGraph, type SurfacePoint } from './surface-curve';

export function useSurfaceCurve(mesh: () => PrintMeshInput | undefined, blocked: () => boolean, apply: (faces: number[]) => boolean) {
  const active = ref(false), anchors = ref<number[]>([]), closed = ref(false), inverted = ref(false);
  const graph = shallowRef<SurfaceGraph | null>(null);
  type Snapshot = { anchors: number[]; closed: boolean; inverted: boolean };
  const history: Snapshot[] = [], future: Snapshot[] = [], revision = ref(0);
  let dragStart: Snapshot | null = null;
  const snapshot = (): Snapshot => ({ anchors: [...anchors.value], closed: closed.value, inverted: inverted.value });
  function restore(value: Snapshot) { anchors.value = [...value.anchors]; closed.value = value.closed; inverted.value = value.inverted; revision.value++; }
  function remember(value = snapshot()) { history.push(value); if (history.length > 50) history.shift(); future.splice(0); revision.value++; }
  const trace = computed(() => graph.value ? traceSurfaceCurve(graph.value, anchors.value, closed.value) : { path: [], regions: [], error: '' });
  const points = computed(() => graph.value ? anchors.value.map(id => graph.value!.points[id]!) : []);
  const path = computed(() => graph.value ? trace.value.path.map(id => graph.value!.points[id]!) : []);
  const faces = computed(() => trace.value.regions[inverted.value ? 1 : 0] ?? []);
  const canUndo = computed(() => { void revision.value; return history.length > 0; });
  const canRedo = computed(() => { void revision.value; return future.length > 0; });
  function reset() { anchors.value = []; closed.value = false; inverted.value = false; history.splice(0); future.splice(0); dragStart = null; revision.value++; }
  function begin() {
    if (blocked() || !mesh()) return;
    graph.value ??= surfaceGraph(mesh()!); active.value = true;
  }
  function end() { if (blocked()) return; active.value = false; }
  function add(face: number, point: SurfacePoint) {
    if (blocked() || !active.value || closed.value || anchors.value.length >= 64 || !graph.value) return;
    const id = nearestSurfaceVertex(graph.value, face, point);
    if (id < 0 || anchors.value.includes(id)) return;
    remember(); anchors.value = [...anchors.value, id];
  }
  function close() { if (blocked() || closed.value || anchors.value.length < 3) return; remember(); closed.value = true; }
  function startMove() { if (!blocked()) dragStart = snapshot(); }
  function move(index: number, face: number, point: SurfacePoint) {
    if (blocked() || !dragStart || !graph.value) return;
    const id = nearestSurfaceVertex(graph.value, face, point);
    if (id < 0 || anchors.value.some((value, i) => i !== index && value === id)) return;
    const next = [...anchors.value]; next[index] = id; anchors.value = next;
  }
  function finishMove(cancel = false) {
    if (!dragStart) return;
    if (cancel) restore(dragStart);
    else if (dragStart.anchors.some((id, i) => anchors.value[i] !== id)) remember(dragStart);
    dragStart = null;
  }
  function undo() { if (blocked() || !history.length) return; future.push(snapshot()); restore(history.pop()!); }
  function redo() { if (blocked() || !future.length) return; history.push(snapshot()); restore(future.pop()!); }
  function clear() { if (blocked() || !anchors.value.length) return; remember(); anchors.value = []; closed.value = false; inverted.value = false; }
  function invert() { if (blocked() || !faces.value.length) return; remember(); inverted.value = !inverted.value; }
  function split() { if (blocked() || !closed.value || !faces.value.length) return; if (apply(faces.value)) { reset(); active.value = false; } }
  watch(mesh, () => { active.value = false; reset(); graph.value = null; });
  return reactive({ active, points, path, faces, closed, inverted, error: computed(() => trace.value.error), canUndo, canRedo, begin, end, add, close, startMove, move, finishMove, undo, redo, clear, invert, split });
}
export type SurfaceCurveController = ReturnType<typeof useSurfaceCurve>;
