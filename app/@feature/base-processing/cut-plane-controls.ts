import { LineSegments, Matrix4, Raycaster, Vector2, Vector3, type Mesh, type PerspectiveCamera } from 'three';
import { watch } from 'vue';
import type { Point3 } from '~/@engine/base-processing';
import type { BaseProcessingController } from './index';

// Leave a thin margin at both model extremes so either retained side has depth.
export const cutAxisMin = 0.01, cutAxisMax = 0.99;
const range = cutAxisMax - cutAxisMin;
const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));

export interface CutAxisProjection {
  from: Vector2;
  to: Vector2;
  handle: Vector2;
  direction: Vector2;
  length: number;
  ratio: number;
  startFraction: number;
  startDepth: number;
  endDepth: number;
  handleHalfLength: number;
}

export function projectCutAxis(camera: PerspectiveCamera, center: Point3, normal: Point3, span: number, depth: number, width: number, height: number): CutAxisProjection | null {
  if (!(span > 0 && width > 0 && height > 0)) return null;
  const origin = new Vector3(...center), along = new Vector3(...normal);
  const min = origin.clone().addScaledVector(along, cutAxisMin * span - depth);
  const max = origin.clone().addScaledVector(along, cutAxisMax * span - depth);
  const cameraDepth = (point: Vector3) => -point.clone().applyMatrix4(camera.matrixWorldInverse).z;
  const screen = (point: Vector3) => {
    const p = point.clone().project(camera);
    return new Vector2((p.x + 1) * width / 2, (1 - p.y) * height / 2);
  };
  if (cameraDepth(origin) <= camera.near) return null;
  const handle = screen(origin), ratio = depth / span;
  // Keep the visible arrows and their hit area in sync, independent of model scale.
  const handleHalfLength = clamp(Math.min(width, height) * 0.135, 56, 102);
  const depthMin = cameraDepth(min), depthMax = cameraDepth(max);
  const endpointsInFront = Math.min(depthMin, depthMax) > camera.near;
  const from = endpointsInFront ? screen(min) : handle.clone();
  const to = endpointsInFront ? screen(max) : handle.clone();
  const direction = to.clone().sub(from);
  const projectedLength = direction.length();
  if (projectedLength >= 12) direction.divideScalar(projectedLength);
  else direction.set(0, -1);
  const t = (ratio - cutAxisMin) / range;
  if (projectedLength >= 96) {
    // Interpolation in screen space is perspective-weighted.
    const startFraction = handle.clone().sub(from).dot(direction) / projectedLength;
    return { from, to, handle, direction, length: projectedLength, ratio, startFraction, startDepth: depthMin, endDepth: depthMax, handleHalfLength };
  }
  // Keep a usable track when the camera is nearly looking down the axis.
  const length = 96;
  const midpoint = endpointsInFront ? screen(origin.addScaledVector(along, span / 2 - depth)) : handle;
  from.copy(midpoint).addScaledVector(direction, -0.5 * length);
  to.copy(from).addScaledVector(direction, length);
  handle.copy(from).lerp(to, t);
  return { from, to, handle, direction, length, ratio, startFraction: t, startDepth: 1, endDepth: 1, handleHalfLength };
}

export function cutRatioFromDrag(axis: CutAxisProjection, movement: Vector2) {
  const s = clamp(axis.startFraction + movement.dot(axis.direction) / axis.length);
  const t = s * axis.startDepth / ((1 - s) * axis.endDepth + s * axis.startDepth);
  return cutAxisMin + t * range;
}

export function createCutPlaneControls(
  camera: PerspectiveCamera, canvas: HTMLCanvasElement, plane: Mesh, tool: BaseProcessingController,
  onAxis: (axis: CutAxisProjection | null) => void,
  onDragging: (dragging: boolean) => void,
  onHighlight: (highlighted: boolean) => void,
  sourceMesh: () => Mesh | null,
) {
  const raycaster = new Raycaster(), point = new Vector2(), movement = new Vector2();
  const border = plane.children.find(child => child instanceof LineSegments);
  const cameraMatrix = new Matrix4(), projectionMatrix = new Matrix4();
  let previousCenter: Point3 | null = null, previousWidth = 0, previousHeight = 0, axis: CutAxisProjection | null = null;
  let selected = false, highlighted = false;
  let background: { id: number; x: number; y: number } | null = null;
  let drag: { id: number; start: Vector2; axis: CutAxisProjection; depth: number; moved: boolean } | null = null;
  let pending: Vector2 | null = null;

  function interactive() {
    return tool.mode === 'flatten' && tool.view === 'preview' && !tool.busy && !!tool.source && tool.span > 0;
  }
  function setHighlight(value: boolean) {
    if (highlighted !== value) { highlighted = value; onHighlight(value); }
  }
  function showAxis(value: CutAxisProjection | null) {
    if (axis !== value) { axis = value; onAxis(value); }
  }
  function setSelected(value: boolean) {
    selected = value;
    if (!value) showAxis(null);
    setHighlight(value);
  }
  function update() {
    if (drag && pending) {
      const ratio = cutRatioFromDrag(drag.axis, pending.sub(drag.start));
      pending = null;
      tool.setDepthMM(ratio * tool.span);
    }
    if (!selected || !interactive()) { showAxis(null); return; }
    const rect = canvas.getBoundingClientRect(), center = tool.planeCenter;
    camera.updateMatrixWorld();
    if (axis && previousCenter === center && previousWidth === rect.width && previousHeight === rect.height &&
        cameraMatrix.equals(camera.matrixWorld) && projectionMatrix.equals(camera.projectionMatrix)) return;
    previousCenter = center; previousWidth = rect.width; previousHeight = rect.height;
    cameraMatrix.copy(camera.matrixWorld); projectionMatrix.copy(camera.projectionMatrix);
    showAxis(projectCutAxis(camera, center, tool.normal, tool.span, tool.depthMM, rect.width, rect.height));
  }
  function inPlane(event: PointerEvent, checkOcclusion = false) {
    if (!plane.visible) return false;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    camera.updateMatrixWorld(); plane.updateWorldMatrix(true, false);
    point.set((event.clientX - r.left) / r.width * 2 - 1, 1 - (event.clientY - r.top) / r.height * 2);
    raycaster.setFromCamera(point, camera);
    let hit = raycaster.intersectObject(plane, false)[0];
    if (!hit && border) {
      // A plane seen edge-on has almost no pickable area. Allow a 5 px
      // margin around its outline, converted to world units at the plane.
      const z = -plane.position.clone().applyMatrix4(camera.matrixWorldInverse).z;
      if (z <= camera.near) return false;
      raycaster.params.Line.threshold = 10 * z / (r.height * camera.projectionMatrix.elements[5]);
      border.updateWorldMatrix(false, false);
      hit = raycaster.intersectObject(border, false)[0];
    }
    if (!hit) return false;
    // Test the detailed mesh only once on press. The translucent discarded
    // side should never block selection through to the cutting plane.
    const mesh = checkOcclusion && sourceMesh();
    if (mesh && raycaster.ray.direction.dot(new Vector3(...tool.plane.normal)) < 0) {
      mesh.updateWorldMatrix(true, false);
      const front = raycaster.intersectObject(mesh, false)[0];
      if (front && front.distance < hit.distance) return false;
    }
    return true;
  }
  function hitHandle(event: PointerEvent) {
    if (!axis) return false;
    const rect = canvas.getBoundingClientRect();
    movement.set(event.clientX - rect.left - axis.handle.x, event.clientY - rect.top - axis.handle.y);
    const along = clamp(movement.dot(axis.direction), -axis.handleHalfLength, axis.handleHalfLength);
    return movement.addScaledVector(axis.direction, -along).lengthSq() <= 12 ** 2;
  }
  function claim(event: PointerEvent) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function down(event: PointerEvent) {
    if (drag) { claim(event); return; }
    if (!interactive() || event.button !== 0 || !event.isPrimary) return;
    update();
    if (!hitHandle(event) && !inPlane(event, true)) {
      // An orbit should keep the selected axis, a click on the background should not.
      background = { id: event.pointerId, x: event.clientX, y: event.clientY };
      return;
    }
    background = null;
    setSelected(true); update();
    if (!axis) return;
    try { canvas.setPointerCapture(event.pointerId); } catch { return; }
    drag = { id: event.pointerId, start: new Vector2(event.clientX, event.clientY), axis, depth: tool.depthMM, moved: false };
    onDragging(true); canvas.style.cursor = 'grabbing'; claim(event);
  }
  function queueMove(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) < 3) return;
    drag.moved = true;
    pending ??= new Vector2();
    pending.set(event.clientX, event.clientY);
  }
  function move(event: PointerEvent) {
    if (drag) { queueMove(event); claim(event); return; }
    if (!interactive()) return;
    if (background?.id === event.pointerId && Math.hypot(event.clientX - background.x, event.clientY - background.y) > 4) background = null;
    if (event.buttons) return;
    const handleHit = hitHandle(event), planeHit = !handleHit && inPlane(event);
    canvas.style.cursor = handleHit || planeHit ? 'grab' : '';
    setHighlight(selected || planeHit);
  }
  function finish() {
    const id = drag?.id;
    drag = null; pending = null; background = null;
    if (id === undefined) return;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    canvas.style.cursor = '';
    onDragging(false);
  }
  function up(event: PointerEvent) {
    if (background?.id === event.pointerId) {
      if (Math.hypot(event.clientX - background.x, event.clientY - background.y) <= 4) setSelected(false);
      background = null;
    }
    if (!drag) return;
    if (drag.id === event.pointerId) { queueMove(event); update(); finish(); canvas.style.cursor = hitHandle(event) ? 'grab' : ''; }
    claim(event);
  }
  function lost(event: PointerEvent) {
    if (drag?.id === event.pointerId) finish();
    if (background?.id === event.pointerId) background = null;
  }
  function leave() { if (interactive() && !drag) { canvas.style.cursor = ''; setHighlight(selected); } }
  function key(event: KeyboardEvent) {
    if (!selected || !interactive() || event.defaultPrevented || event.key !== 'Escape') return;
    const depth = drag?.depth; finish();
    if (depth !== undefined) tool.setDepthMM(depth);
    else setSelected(false);
    event.preventDefault();
  }
  function edit() {
    if (tool.mode !== 'flatten' || tool.busy) return;
    tool.view = 'preview';
    if (interactive()) { setSelected(true); update(); }
  }
  const stop = watch(() => [tool.source, tool.mode, tool.view, tool.busy], () => {
    finish(); setSelected(false);
  }, { flush: 'sync' });
  const stopAxis = watch(() => [tool.direction, tool.scale], () => { if (drag) finish(); }, { flush: 'sync' });
  canvas.addEventListener('pointerdown', down, true);
  canvas.addEventListener('pointermove', move, true);
  canvas.addEventListener('pointerup', up, true);
  canvas.addEventListener('pointercancel', lost);
  canvas.addEventListener('lostpointercapture', lost);
  canvas.addEventListener('pointerleave', leave);
  window.addEventListener('blur', finish);
  window.addEventListener('resize', finish);
  window.addEventListener('keydown', key);
  return {
    update, edit,
    dispose() {
      stop(); stopAxis(); finish(); setSelected(false);
      canvas.removeEventListener('pointerdown', down, true);
      canvas.removeEventListener('pointermove', move, true);
      canvas.removeEventListener('pointerup', up, true);
      canvas.removeEventListener('pointercancel', lost);
      canvas.removeEventListener('lostpointercapture', lost);
      canvas.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', finish);
      window.removeEventListener('resize', finish);
      window.removeEventListener('keydown', key);
    },
  };
}
