import { Vector3 } from 'three';
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import type { PrintMeshInput } from '~/@engine/multicolor';
import { topology } from './geometry';
import type { SegmentConnector, SegmentPlan } from './types';

export type ConnectorParams = Pick<SegmentConnector, 'shape' | 'size' | 'depth' | 'clearance'>;
export interface ConnectorPoint {
  pin: number;
  socket: number;
  center: Vector3;
  direction: Vector3;
  fit?: { size: number; depth: number; safeDepth: number };
  edge?: [Vector3, Vector3];
}
export interface ConnectorSite {
  key: string;
  points: ConnectorPoint[];
  outline?: Vector3[];
}
interface ConnectorSeam extends ConnectorSite {
  from: number;
  to: number;
}
export interface ConnectorAnchor extends ConnectorPoint {
  key: string;
  item: SegmentConnector | null;
}
const defaultRanges = {
  size: { min: 1, max: 15, step: 0.5 },
  depth: { min: 1, max: 20, step: 0.5 },
  clearance: { min: 0, max: 1, step: 0.05 },
};
const defaults: ConnectorParams = { shape: 'round-tapered', size: 4, depth: 5, clearance: 0.2 };
const defaultArea = 0.45;

function limits(fit: ConnectorPoint['fit'], scale: number) {
  if (!fit) return defaultRanges;
  // Fit the square diagonal inside the sampled circle (diameter 1.48 × size)
  // for both shapes, so applying a shape never has to resize another pin.
  const range = (min: number, max: number) => ({
    min: Math.ceil(min / scale * 100) / 100, max: Math.floor(max / scale * 100) / 100, step: 0.01,
  });
  return {
    size: range(fit.size * 0.3, fit.size * 1.04),
    depth: range(fit.depth * 0.4, fit.safeDepth),
    clearance: { ...defaultRanges.clearance, step: 0.01 },
  };
}

function constrain(item: SegmentConnector, point: ConnectorPoint, scale: number) {
  const ranges = limits(point.fit, scale);
  for (const key of ['size', 'depth', 'clearance'] as const) {
    const { min, max } = ranges[key];
    item[key] = Math.min(max, Math.max(min, item[key]));
  }
  return item;
}

// Surface-only segmentations still share mesh edges. Filled parts instead
// supply their own contact patch and outward insertion normals.
function edgePoint(mesh: PrintMeshInput, pin: number, socket: number): ConnectorPoint | null {
  const vertex = (index: number) => new Vector3().fromArray(mesh.positions, index * 3);
  const shared: Vector3[] = [];
  const pinCenter = new Vector3(), socketCenter = new Vector3();
  for (let i = 0; i < 3; i++) {
    const a = pin * 3 + i, point = vertex(a);
    pinCenter.add(point);
    socketCenter.add(vertex(socket * 3 + i));
    if ([0, 1, 2].some(j => mesh.topologyVertices
      ? mesh.topologyVertices[a] === mesh.topologyVertices[socket * 3 + j]
      : point.equals(vertex(socket * 3 + j)))) shared.push(point);
  }
  pinCenter.divideScalar(3); socketCenter.divideScalar(3);
  const direction = socketCenter.clone().sub(pinCenter);
  if (shared.length !== 2) return null;
  const start = shared[0]!, end = shared[1]!;
  const tangent = end.clone().sub(start).normalize();
  direction.addScaledVector(tangent, -direction.dot(tangent)).normalize();
  if (!direction.lengthSq() || !tangent.lengthSq()) return null;
  return { pin, socket, center: start.clone().lerp(end, 0.5), direction, edge: [start, end] };
}

function edgeSeams(mesh: PrintMeshInput, labels: number[], edges: Map<string, number[]>) {
  const seams = new Map<string, ConnectorSeam & { length: number }>();
  for (const faces of edges.values()) {
    if (faces.length !== 2) continue;
    let pin = faces[0]!, socket = faces[1]!;
    if (labels[pin] === labels[socket]) continue;
    if (labels[pin]! > labels[socket]!) [pin, socket] = [socket, pin];
    const from = labels[pin]!, to = labels[socket]!, key = `${from}/${to}`;
    const point = edgePoint(mesh, pin, socket);
    if (!point?.edge) continue;
    let seam = seams.get(key);
    if (!seam) { seam = { key, from, to, points: [], length: 0 }; seams.set(key, seam); }
    seam.points.push(point);
    seam.length += point.edge[0].distanceTo(point.edge[1]);
  }
  return [...seams.values()].sort((a, b) => b.length - a.length);
}

const faceKey = ({ pin, socket }: Pick<SegmentConnector, 'pin' | 'socket'>) =>
  pin < socket ? `${pin}/${socket}` : `${socket}/${pin}`;

export function useConnectors(input: {
  mesh: () => PrintMeshInput | undefined;
  plan: () => SegmentPlan | null;
  demoSites?: () => ConnectorSite[] | undefined;
  height: () => number;
  blocked: () => boolean;
  commit: (next: SegmentPlan) => void;
}) {
  const active = ref(false);
  // Keep the focused pin first so leaving Select all restores the same pin.
  const selection = shallowRef<SegmentConnector[]>([]);
  const draft = computed(() => selection.value[0] ?? null);
  const allSelected = computed(() => selection.value.length > 1);
  const previews = computed(() => new Map(selection.value.map(item => [item.id, item])));
  const selectedShape = computed(() => selection.value.every(item => item.shape === draft.value?.shape) ? draft.value?.shape : null);
  const items = computed(() => input.plan()?.connectors ?? []);
  const edges = computed(() => { const mesh = input.mesh(); return mesh && topology(mesh).edges; });
  const seams = computed<ConnectorSeam[]>(() => {
    const mesh = input.mesh(), plan = input.plan();
    if (!mesh || !plan) return [];
    const sites = input.demoSites?.();
    if (!sites) return edgeSeams(mesh, plan.labels, edges.value!);
    return sites.flatMap(site => {
      const points = site.points.filter(p => plan.labels[p.pin] !== plan.labels[p.socket]);
      if (!points.length) return [];
      const from = plan.labels[points[0]!.pin]!, to = plan.labels[points[0]!.socket]!;
      return [{ ...site, from, to, points }];
    });
  });
  // Index by both triangles, not just the labels: a merge can leave multiple
  // distinct contact patches between the same pair of parts.
  const locations = computed(() => {
    const map = new Map<string, { pair: ConnectorSeam; point: ConnectorPoint }>();
    for (const pair of seams.value) for (const point of pair.points) map.set(faceKey(point), { pair, point });
    return map;
  });
  const current = computed(() => draft.value && locations.value.get(faceKey(draft.value)));
  const flipped = computed(() => {
    const reversed = selection.value.filter(item => locations.value.get(faceKey(item))?.point.pin === item.socket);
    return reversed.length && reversed.length !== selection.value.length ? 'mixed' : reversed.length > 0;
  });
  const from = computed(() => draft.value ? input.plan()?.labels[draft.value.pin] : undefined);
  const to = computed(() => draft.value ? input.plan()?.labels[draft.value.socket] : undefined);
  const matches = (seam: ConnectorSeam, id: number) => seam.from === id || seam.to === id;
  const seam = computed(() => current.value?.pair);
  const scale = computed(() => {
    const positions = input.mesh()?.positions;
    if (!positions) return 1;
    let low = Infinity, high = -Infinity;
    for (let i = 1; i < positions.length; i += 3) { low = Math.min(low, positions[i]!); high = Math.max(high, positions[i]!); }
    return (high - low || 1) / (input.height() || 80);
  });
  const editing = computed(() => !!draft.value && items.value.some(item => item.id === draft.value!.id));
  const selectedId = computed(() => draft.value?.id ?? null);
  let committing = false;

  function restoreSelection(connectors: SegmentConnector[], id: number | null, all: boolean) {
    const focus = connectors.find(item => item.id === id) ?? (all ? connectors[0] : null);
    selection.value = !focus ? [] : all ? [focus, ...connectors.filter(item => item !== focus)] : [focus];
  }
  function toggleSelectAll() {
    if (!active.value || input.blocked() || !items.value.length) return;
    restoreSelection(items.value, selectedId.value, !allSelected.value);
  }
  function deselect() { selection.value = []; }
  function close() {
    active.value = false;
    deselect();
  }
  watch(input.plan, (next, previous) => {
    if (committing || !active.value) return;
    // Undo, redo and Save replace the plan. Keep editing the restored pins
    // without generating new ones or recording another history entry.
    if (!next?.connectors || next.key !== previous?.key) return close();
    restoreSelection(next.connectors, selectedId.value, allSelected.value);
  }, { flush: 'sync' });

  const ranges = computed(() => limits(current.value?.point.fit, scale.value));
  const seamKeyFor = (item: SegmentConnector) => locations.value.get(faceKey(item))?.pair.key;

  function placement(pair: ConnectorSeam, occupied = items.value) {
    if (pair.points[0]!.fit) return pair.points[0]!;
    const centers = occupied.map(item => locations.value.get(faceKey(item))?.point.center).filter((p): p is Vector3 => !!p);
    const midpoint = pair.points.reduce((sum, point) => sum.add(point.center), new Vector3()).divideScalar(pair.points.length);
    let best = -Infinity, chosen = pair.points[0]!;
    for (const point of pair.points) {
      const delta = point.center.clone().sub(midpoint);
      const distance = centers.length ? Math.min(...centers.map(other => other.distanceTo(point.center))) : 0;
      const score = delta.z + delta.x * 0.5 + delta.y * 0.2 - delta.length() * 0.7 + distance * 2;
      if (score > best) { best = score; chosen = point; }
    }
    return chosen;
  }

  function createConnector(point: ConnectorPoint, id: number) {
    const { pin, socket, fit } = point;
    const settings = { ...defaults, id, pin, socket };
    if (fit) {
      // Leave room on the sliders to increase the recommended size.
      const size = fit.size * 0.84 / scale.value;
      settings.size = Number(size.toFixed(2));
      settings.depth = Number((fit.depth * 0.84 / scale.value).toFixed(2));
      settings.clearance = Number(Math.min(defaults.clearance, size * 0.1).toFixed(2));
    }
    return constrain(settings, point, scale.value);
  }

  // Relative to the recommended pin at this exact contact point. Preserve
  // sub-millimetre precision so even tiny pins respond to one slider step.
  function pinAdjustments(value: SegmentConnector, point: ConnectorPoint) {
    const base = createConnector(point, 0);
    const { size, depth } = limits(point.fit, scale.value);
    const area = (width: number) => defaultArea * (width / base.size) ** 2;
    return {
      area: {
        min: Number(area(size.min).toFixed(2)), max: Number(area(size.max).toFixed(2)),
        step: 0.01, value: Number(area(value.size).toFixed(2)),
      },
      height: {
        min: Number((depth.min / base.depth).toFixed(1)), max: Number((depth.max / base.depth).toFixed(1)),
        step: 0.1, value: Number((value.depth / base.depth).toFixed(1)),
      },
    };
  }
  const adjustments = computed(() => {
    const controls = selection.value.flatMap(item => {
      const location = locations.value.get(faceKey(item));
      return location ? [pinAdjustments(item, location.point)] : [];
    });
    if (!controls.length) return null;
    function shared(key: 'area' | 'height') {
      const first = controls[0]![key];
      return {
        ...first,
        min: Math.max(...controls.map(c => c[key].min)),
        max: Math.min(...controls.map(c => c[key].max)),
        mixed: controls.some(c => c[key].value !== first.value),
      };
    }
    return { area: shared('area'), height: shared('height') };
  });
  function adjust(key: 'area' | 'height', value: number) {
    if (!Number.isFinite(value) || value < 0) return;
    editSelection((item, point) => {
      const base = createConnector(point, 0);
      return key === 'area'
        ? { ...item, size: base.size * Math.sqrt(value / defaultArea) }
        : { ...item, depth: base.depth * value };
    });
  }

  const anchors = computed<ConnectorAnchor[]>(() => {
    if (!active.value) return [];
    return seams.value.map(pair => {
      const saved = items.value.find(item => seamKeyFor(item) === pair.key);
      const item = saved ? previews.value.get(saved.id) ?? saved : null;
      const point = item ? locations.value.get(faceKey(item))!.point : placement(pair);
      const reverse = item && point.pin !== item.pin;
      return {
        ...point, key: pair.key, item,
        pin: reverse ? point.socket : point.pin, socket: reverse ? point.pin : point.socket,
        direction: reverse ? point.direction.clone().negate() : point.direction,
      };
    });
  });

  function write(connectors: SegmentConnector[], selectId: number | null, all = false) {
    const plan = input.plan();
    if (!plan) return false;
    committing = true;
    try { input.commit({ ...plan, connectors, edited: true }); }
    finally { committing = false; }
    active.value = true;
    restoreSelection(connectors, selectId, all);
    return true;
  }

  function seedConnectors() {
    const generated: SegmentConnector[] = [];
    for (const [index, pair] of seams.value.entries()) {
      generated.push(createConnector(placement(pair, generated), index + 1));
    }
    return generated;
  }

  function begin(selected: number[] = []) {
    if (input.blocked()) return false;
    const plan = input.plan();
    if (!plan || !seams.value.length) return false;
    const pair = seams.value.find(item => selected.length === 2 && selected.every(id => matches(item, id)))
      ?? seams.value.find(item => selected.some(id => matches(item, id)));
    active.value = true;
    if (!plan.connectors?.length) {
      const generated = seedConnectors();
      if (!generated.length) { close(); return false; }
      const first = generated.find(item => seamKeyFor(item) === pair?.key) ?? generated[0]!;
      return write(generated, first.id);
    }
    const first = items.value.find(item => seamKeyFor(item) === pair?.key) ?? items.value[0]!;
    return select(first.id);
  }

  function select(id: number) {
    const item = items.value.find(value => value.id === id);
    if (!item || input.blocked() || !active.value) return false;
    selection.value = [item];
    return true;
  }

  function edit(id: number) { return select(id); }

  function selectPart(id: number, side: 'pin' | 'socket' = 'pin') {
    if (!active.value || input.blocked()) return false;
    const other = side === 'pin' ? to.value : from.value;
    const pair = seams.value.find(item => matches(item, id) && (other === undefined || matches(item, other)))
      ?? seams.value.find(item => matches(item, id));
    const item = pair && items.value.find(value => seamKeyFor(value) === pair.key);
    return item ? select(item.id) : false;
  }

  function addAt(key: string) {
    if (!active.value || input.blocked()) return false;
    const pair = seams.value.find(item => item.key === key), plan = input.plan();
    if (!pair || !plan) return false;
    const existing = items.value.find(item => seamKeyFor(item) === key);
    if (existing) return select(existing.id);
    const id = Math.max(0, ...items.value.map(item => item.id)) + 1;
    const connector = createConnector(placement(pair), id);
    return write([...items.value, connector], id);
  }

  function removeById(id: number) {
    if (!active.value || input.blocked()) return false;
    const connectors = items.value.filter(item => item.id !== id);
    if (connectors.length === items.value.length) return false;
    return write(connectors, id === selectedId.value ? null : selectedId.value, allSelected.value);
  }

  function toggleAt(key: string) {
    const existing = items.value.find(item => seamKeyFor(item) === key);
    return existing ? removeById(existing.id) : addAt(key);
  }

  function swap() {
    editSelection(item => ({ ...item, pin: item.socket, socket: item.pin }));
  }

  function move(distance: (point: ConnectorPoint) => number, initial = draft.value) {
    const value = draft.value, location = current.value;
    if (!value || !location || allSelected.value || !active.value || input.blocked()) return;
    const reverse = value.pin !== location.point.pin;
    let chosen = location.point, best = distance(chosen);
    for (const point of location.pair.points) {
      const score = distance(point);
      if (score < best) { chosen = point; best = score; }
    }
    if (chosen === location.point) return;
    const pin = reverse ? chosen.socket : chosen.pin, socket = reverse ? chosen.pin : chosen.socket;
    // Restore the requested dimensions when dragging back from a narrower spot.
    selection.value = [constrain({ ...(initial ?? value), pin, socket }, chosen, scale.value)];
  }

  function editSelection(editItem: (item: SegmentConnector, point: ConnectorPoint) => SegmentConnector) {
    if (!active.value || input.blocked() || !draft.value) return;
    selection.value = selection.value.map(item => {
      const point = locations.value.get(faceKey(item))?.point;
      return point ? constrain(editItem(item, point), point, scale.value) : item;
    });
  }
  function update(patch: Partial<ConnectorParams>) {
    if (!Object.values(patch).every(value => typeof value === 'string' || Number.isFinite(value))) return;
    editSelection(item => ({ ...item, ...patch }));
  }

  const conflicts = computed(() => {
    const ids = new Set<number>();
    const placed = anchors.value.filter(anchor => anchor.item);
    for (const { item, center } of placed) {
      if (!item || !previews.value.has(item.id)) continue;
      for (const other of placed) {
        if (!other.item || other.item.id === item.id) continue;
        const distance = scale.value * ((item.size + other.item.size) / 2 + item.clearance + other.item.clearance);
        if (center.distanceToSquared(other.center) < distance ** 2) ids.add(item.id);
      }
    }
    return ids;
  });

  function save() {
    if (!editing.value || input.blocked() || !seam.value) return false;
    const changed = items.value.some(saved => {
      const value = previews.value.get(saved.id);
      return value && (saved.pin !== value.pin || saved.socket !== value.socket || saved.shape !== value.shape
        || saved.size !== value.size || saved.depth !== value.depth || saved.clearance !== value.clearance);
    });
    if (!changed) return true;
    if (conflicts.value.size) { cancel(); return false; }
    const connectors = items.value.map(item => previews.value.get(item.id) ?? item);
    return write(connectors, selectedId.value, allSelected.value);
  }

  function cancel() {
    restoreSelection(items.value, selectedId.value, allSelected.value);
  }

  function remove() { return draft.value ? removeById(draft.value.id) : false; }

  return reactive({
    active, draft, items, seams, anchors, seam, from, to, scale, conflicts, editing, selectedId, ranges, flipped, adjustments, allSelected, selectedShape,
    seamKeyFor, begin, close, deselect, select, toggleSelectAll, edit, selectPart, addAt, removeById, toggleAt, swap, move, update, adjust, save, cancel, remove,
  });
}

export type ConnectorController = ReturnType<typeof useConnectors>;
