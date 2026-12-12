import type { PrintMeshInput } from '~/@engine/multicolor';

export type SurfacePoint = [number, number, number];
const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;
const distance = (a: SurfacePoint, b: SurfacePoint) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A graph of real mesh edges. Mesh domains and explicit topology keep overlapping
 * shells separate. Every preview face is later passed unchanged to extraction. */
export function surfaceGraph(mesh: PrintMeshInput) {
  const points: SurfacePoint[] = [], lookup = new Map<string, number>();
  const corners = new Uint32Array(mesh.positions.length / 3), neighbors: Set<number>[] = [];
  for (let i = 0; i < corners.length; i++) {
    const p: SurfacePoint = [mesh.positions[i * 3]!, mesh.positions[i * 3 + 1]!, mesh.positions[i * 3 + 2]!];
    const key = `${mesh.faceDomain?.[Math.floor(i / 3)] ?? 0}:${mesh.topologyVertices?.[i] ?? p.join(',')}`;
    let id = lookup.get(key);
    if (id === undefined) { id = points.length; lookup.set(key, id); points.push(p); neighbors.push(new Set()); }
    corners[i] = id;
  }
  const edges = new Map<string, number[]>(), faceEdges: string[][] = [], areas: number[] = [];
  for (let f = 0; f < corners.length / 3; f++) {
    const ids = [...corners.slice(f * 3, f * 3 + 3)], keys: string[] = [];
    for (let c = 0; c < 3; c++) {
      const a = ids[c]!, b = ids[(c + 1) % 3]!, key = edgeKey(a, b);
      neighbors[a]!.add(b); neighbors[b]!.add(a); keys.push(key);
      const faces = edges.get(key) ?? []; faces.push(f); edges.set(key, faces);
    }
    faceEdges.push(keys);
    const a = points[ids[0]!]!, b = points[ids[1]!]!, c = points[ids[2]!]!;
    const u = b.map((v, i) => v - a[i]!), v = c.map((x, i) => x - a[i]!);
    areas.push(Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2);
  }
  return { points, corners, neighbors: neighbors.map(set => [...set]), edges, faceEdges, areas };
}
export type SurfaceGraph = ReturnType<typeof surfaceGraph>;

export function nearestSurfaceVertex(graph: SurfaceGraph, face: number, point: SurfacePoint) {
  const ids = [...graph.corners.slice(face * 3, face * 3 + 3)];
  return ids.sort((a, b) => distance(graph.points[a]!, point) - distance(graph.points[b]!, point))[0] ?? -1;
}

/** A* follows surface edges, including around the back of a rotated model. */
export function surfacePath(graph: SurfaceGraph, start: number, end: number, excluded: ReadonlySet<number> = new Set()): number[] {
  if (!graph.points[start] || !graph.points[end]) return [];
  const scores = new Float64Array(graph.points.length).fill(Infinity), previous = new Int32Array(graph.points.length).fill(-1);
  const heap: { id: number; score: number }[] = [], visited = new Uint8Array(graph.points.length);
  function push(id: number, score: number) {
    let i = heap.length; heap.push({ id, score });
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p]!.score <= score) break; heap[i] = heap[p]!; i = p; }
    heap[i] = { id, score };
  }
  function pop() {
    const first = heap[0]!, last = heap.pop()!;
    if (heap.length) {
      let i = 0;
      while (i * 2 + 1 < heap.length) {
        let c = i * 2 + 1; if (c + 1 < heap.length && heap[c + 1]!.score < heap[c]!.score) c++;
        if (heap[c]!.score >= last.score) break; heap[i] = heap[c]!; i = c;
      }
      heap[i] = last;
    }
    return first.id;
  }
  scores[start] = 0; push(start, 0);
  while (heap.length) {
    const current = pop(); if (visited[current]) continue; visited[current] = 1;
    if (current === end) {
      const path = [end]; let id = end;
      while (id !== start) { id = previous[id]!; path.push(id); }
      return path.reverse();
    }
    for (const next of graph.neighbors[current]!) {
      if (excluded.has(next) && next !== end) continue;
      const score = scores[current]! + distance(graph.points[current]!, graph.points[next]!);
      if (score >= scores[next]!) continue;
      scores[next] = score; previous[next] = current;
      push(next, score + distance(graph.points[next]!, graph.points[end]!));
    }
  }
  return [];
}

export function traceSurfaceCurve(graph: SurfaceGraph, anchors: number[], closed: boolean) {
  const path: number[] = [];
  if (new Set(anchors).size !== anchors.length) return { path, regions: [] as number[][], error: 'The curve overlaps itself. Move a point or undo.' };
  for (let i = 0; i < anchors.length - (closed ? 0 : 1); i++) {
    // Keep adjoining routes from doubling back along an already used edge.
    // Reserve the remaining anchors so an earlier segment cannot pass through them.
    const excluded = new Set([...path, ...anchors]);
    const segment = surfacePath(graph, anchors[i]!, anchors[(i + 1) % anchors.length]!, excluded);
    if (!segment.length) return { path: [], regions: [] as number[][], error: 'Keep the curve on one connected surface.' };
    path.push(...(i ? segment.slice(1) : segment));
  }
  if (!closed) return { path, regions: [] as number[][], error: '' };
  if (anchors.length < 3 || new Set(path.slice(0, -1)).size !== path.length - 1) return { path, regions: [] as number[][], error: 'The curve overlaps itself. Move a point or undo.' };
  const barriers = new Set<string>();
  for (let i = 1; i < path.length; i++) barriers.add(edgeKey(path[i - 1]!, path[i]!));
  if ([...barriers].some(key => graph.edges.get(key)?.length !== 2)) return { path, regions: [] as number[][], error: 'The curve touches an open edge. Move it inside the surface.' };
  const seeds = new Set([...barriers].flatMap(key => graph.edges.get(key) ?? []));
  const visited = new Uint8Array(graph.faceEdges.length), regions: number[][] = [];
  for (const seed of seeds) {
    if (visited[seed]) continue;
    const faces = [seed]; visited[seed] = 1;
    for (let i = 0; i < faces.length; i++) for (const edge of graph.faceEdges[faces[i]!]!) {
      if (barriers.has(edge)) continue;
      const adjacent = graph.edges.get(edge)!;
      if (adjacent.length !== 2) continue;
      for (const f of adjacent) if (!visited[f]) { visited[f] = 1; faces.push(f); }
    }
    regions.push(faces);
  }
  if (regions.length !== 2) return { path, regions: [] as number[][], error: 'This loop does not separate the surface. Adjust the points.' };
  regions.sort((a, b) => a.reduce((sum, f) => sum + graph.areas[f]!, 0) - b.reduce((sum, f) => sum + graph.areas[f]!, 0));
  return { path, regions, error: '' };
}
