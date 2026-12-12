import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Box3, BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import type { PrintMeshInput } from '../app/@engine/multicolor';
import { nearestSurfaceVertex, surfaceGraph, traceSurfaceCurve } from '../app/@feature/segmentation/surface-curve';

// Read the bundled sample's plain GLB geometry without decoding browser textures.
function chickenMesh(): PrintMeshInput {
  const file = readFileSync(new URL('../public/samples/cartoon-chicken-textured.glb', import.meta.url));
  const jsonLength = file.readUInt32LE(12), json = JSON.parse(file.subarray(20, 20 + jsonLength).toString());
  const binary = file.subarray(28 + jsonLength), primitive = json.meshes[0].primitives[0];
  function accessor(id: number) {
    const spec = json.accessors[id], view = json.bufferViews[spec.bufferView];
    const size = spec.componentType === 5126 || spec.componentType === 5125 ? 4 : 2;
    const count = spec.type === 'VEC3' ? 3 : 1, stride = view.byteStride ?? count * size;
    return Array.from({ length: spec.count * count }, (_, i) => {
      const at = (view.byteOffset ?? 0) + (spec.byteOffset ?? 0) + Math.floor(i / count) * stride + i % count * size;
      return spec.componentType === 5126 ? binary.readFloatLE(at) : spec.componentType === 5125 ? binary.readUInt32LE(at) : binary.readUInt16LE(at);
    });
  }
  const vertices = accessor(primitive.attributes.POSITION), ids = accessor(primitive.indices);
  return { positions: Float32Array.from(ids.flatMap(i => vertices.slice(i * 3, i * 3 + 3))), indices: Uint32Array.from(ids, (_, i) => i), colors: null, uvs: null, faceMat: new Uint32Array(ids.length / 3), materials: [], images: [] };
}

describe('bundled chicken surface curve', () => {
  it('routes around an adjoining segment instead of retracing its final edge', () => {
    const graph = surfaceGraph(chickenMesh());
    // Surface points from a real pointer loop on the sample belly.
    const clicks = [[.13201906,.40898895,.03855514],[.15003967,.36265564,-.00350547],[.14312746,.28147888,.01436138],[.12731935,.32183838,.07351685]];
    const anchors = clicks.map(p => {
      let closest = -1, distance = Infinity;
      graph.points.forEach((v, i) => { const d = Math.hypot(...v.map((n, k) => n - p[k]!)); if (d < distance) { distance = d; closest = i; } });
      return closest;
    });
    const result = traceSurfaceCurve(graph, anchors, true);
    expect(result.error).toBe('');
    expect(new Set(result.path.slice(0, -1)).size).toBe(result.path.length - 1);
    expect(result.regions).toHaveLength(2);
  });
  it('closes a ray-picked loop on the real sample and preserves the entire mesh', () => {
    const mesh = chickenMesh(), graph = surfaceGraph(mesh), geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(mesh.positions, 3));
    const model = new Mesh(geo, new MeshBasicMaterial({ side: DoubleSide })), bounds = new Box3().setFromBufferAttribute(geo.getAttribute('position') as BufferAttribute);
    const center = bounds.getCenter(new Vector3()), size = bounds.getSize(new Vector3()), ray = new Raycaster();
    const anchors: number[] = [];
    for (const [x, y] of [[-.04,.04],[.04,.04],[.04,-.04],[-.04,-.04]]) {
      ray.set(new Vector3(center.x + x! * size.x, bounds.min.y + (.3 + y!) * size.y, bounds.max.z + size.z), new Vector3(0,0,-1));
      const hit = ray.intersectObject(model)[0]; expect(hit, `ray at ${x}, ${y}`).toBeDefined();
      anchors.push(nearestSurfaceVertex(graph, hit!.faceIndex!, hit!.point.toArray()));
    }
    const result = traceSurfaceCurve(graph, anchors, true);
    expect(result.error).toBe(''); expect(result.regions).toHaveLength(2);
    expect(result.regions[0]!.length).toBeGreaterThan(0);
    expect(result.regions.flat().length).toBeLessThanOrEqual(mesh.positions.length / 9);
    for (let i = 1; i < result.path.length; i++) expect(graph.neighbors[result.path[i - 1]!]!).toContain(result.path[i]);
    geo.dispose(); (model.material as MeshBasicMaterial).dispose();
  });
});
