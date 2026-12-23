import { PerspectiveCamera, Vector2, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { cutAxisMax, cutAxisMin, cutRatioFromDrag, projectCutAxis } from '../app/@feature/base-processing/cut-plane-controls';

const width = 1120, height = 840;
function view(position: Vector3, target = new Vector3()) {
  const camera = new PerspectiveCamera(35, width / height, 0.001, 100000);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return camera;
}
function screen(camera: PerspectiveCamera, p: Vector3) {
  const projected = p.clone().project(camera);
  return new Vector2((1 + projected.x) * width / 2, (1 - projected.y) * height / 2);
}

it.each(['x', 'y', 'z'] as const)('inverts perspective projection along %s at different model sizes', axis => {
  for (const scale of [0.025, 1, 48]) {
    const span = 120 * scale, normal = new Vector3();
    normal[axis] = 1;
    const start = new Vector3(5, -6, 13).multiplyScalar(scale);
    const at = (ratio: number) => start.clone().addScaledVector(normal, ratio * span);
    const target = at(0.5);
    const camera = view(new Vector3(-122, 104, 139).multiplyScalar(scale).add(target), target);
    const projection = projectCutAxis(camera, at(0.26).toArray(), normal.toArray(), span, span * 0.26, width, height)!;
    expect(projection.handle.distanceTo(screen(camera, at(0.26)))).toBeCloseTo(0);
    expect(projection.from.distanceTo(screen(camera, at(cutAxisMin)))).toBeCloseTo(0);
    expect(projection.to.distanceTo(screen(camera, at(cutAxisMax)))).toBeCloseTo(0);
    for (const ratio of [0.04, 0.5, 0.93]) {
      const drag = screen(camera, at(ratio)).sub(projection.handle);
      expect(cutRatioFromDrag(projection, drag)).toBeCloseTo(ratio, 8);
    }
  }
});

it.each([
  ['head-on', new Vector3(150, 0, 0)],
  ['side-on', new Vector3(0, 0, 150)],
] as const)('keeps the travel usable and bounded from a %s view', (_, position) => {
  const camera = view(position);
  const axis = projectCutAxis(camera, [0, 0, 0], [1, 0, 0], 80, 32, width, height)!;
  const along = axis.to.clone().sub(axis.from).normalize();
  const across = new Vector2(-along.y, along.x).multiplyScalar(320);
  expect(axis.from.distanceTo(axis.to)).toBeGreaterThan(30);
  expect(cutRatioFromDrag(axis, across)).toBeCloseTo(0.4, 8);
  expect(cutRatioFromDrag(axis, axis.to.clone().sub(axis.handle))).toBeCloseTo(cutAxisMax, 8);
  expect(cutRatioFromDrag(axis, axis.from.clone().sub(axis.handle))).toBeCloseTo(cutAxisMin, 8);
  expect(cutRatioFromDrag(axis, along.clone().multiplyScalar(3000))).toBe(cutAxisMax);
  expect(cutRatioFromDrag(axis, along.clone().multiplyScalar(-3000))).toBe(cutAxisMin);
});

it('does not show travel for a model with zero thickness along the selected axis', () => {
  const camera = view(new Vector3(0, 0, 150));
  expect(projectCutAxis(camera, [0, 0, 0], [1, 0, 0], 0, 0, width, height)).toBeNull();
});
