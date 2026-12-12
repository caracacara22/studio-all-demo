import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, Raycaster, SphereGeometry, Vector2, Vector3, type Camera, type WebGLRenderer } from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { watch } from 'vue';
import type { SurfaceCurveController } from './use-surface-curve';

export function surfaceCurveView(input: {
  curve: SurfaceCurveController; mount: Group; pickMesh: Mesh; renderer: WebGLRenderer;
  camera: () => Camera; unit: number; positions: Float32Array; blocked: () => boolean;
  settle: () => void;
}) {
  const { curve, mount, pickMesh, renderer, unit } = input;
  const group = new Group(); mount.add(group);
  let lineGeometry = new LineGeometry();
  const lineMaterial = new LineMaterial({ color: '#f9cf00', linewidth: 2.5, depthTest: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const line = new Line2(lineGeometry, lineMaterial); line.renderOrder = 2; group.add(line);
  const sphereGeometry = new SphereGeometry(0.005 / unit, 12, 8), pointMaterial = new MeshBasicMaterial({ color: '#f9cf00' }), firstMaterial = new MeshBasicMaterial({ color: '#fff8c6' });
  const handles = new Group(); group.add(handles);
  const previewGeometry = new BufferGeometry(), previewMaterial = new MeshBasicMaterial({ color: '#f9cf00', transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: 2 });
  const preview = new Mesh(previewGeometry, previewMaterial); group.add(preview);
  const ray = new Raycaster(), ndc = new Vector2(), local = new Vector3();
  let gesture: { pointer: number; x: number; y: number; index: number; moved: boolean } | null = null;
  let pending: PointerEvent | null = null;
  let dirty = true;
  const stop = watch(() => [curve.active, curve.points, curve.path, curve.faces], () => { dirty = true; }, { flush: 'sync' });
  function sync() {
    group.visible = curve.active;
    if (!curve.active) return;
    const path = curve.path.map(p => [...p]);
    if (path.length > 1) {
      // Recreate the instance buffers: WebGL caches the initial instance limit,
      // otherwise later points can leave only the first segment visible.
      lineGeometry.dispose(); lineGeometry = new LineGeometry().setPositions(path.flat());
      line.geometry = lineGeometry; line.computeLineDistances();
      lineMaterial.color.set(curve.error ? '#ed9279' : '#f9cf00');
    }
    line.visible = path.length > 1;
    handles.clear();
    curve.points.forEach((p, index) => {
      const marker = new Mesh(sphereGeometry, index ? pointMaterial : firstMaterial);
      marker.renderOrder = 3; marker.position.fromArray(p); if (!index) marker.scale.setScalar(1.35); handles.add(marker);
    });
    const positions = new Float32Array(curve.faces.length * 9);
    curve.faces.forEach((face, i) => positions.set(input.positions.subarray(face * 9, face * 9 + 9), i * 9));
    previewGeometry.setAttribute('position', new BufferAttribute(positions, 3)); previewGeometry.computeBoundingSphere(); preview.visible = positions.length > 0;
  }
  function hit(event: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    mount.updateWorldMatrix(true, true); input.camera().updateMatrixWorld();
    ray.setFromCamera(ndc, input.camera());
    const result = ray.intersectObject(pickMesh, false)[0];
    if (!result || result.faceIndex == null) return null;
    local.copy(result.point); mount.worldToLocal(local);
    return { face: result.faceIndex, point: local.toArray() as [number, number, number], distance: result.distance };
  }
  function pointAt(event: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect(), surface = hit(event);
    let index = -1, closest = 13;
    curve.points.forEach((p, i) => {
      const world = mount.localToWorld(new Vector3(...p));
      if (surface && world.distanceTo(ray.ray.origin) > surface.distance + 0.015) return;
      const v = world.project(input.camera());
      if (v.z < -1 || v.z > 1) return;
      const d = Math.hypot((v.x + 1) / 2 * rect.width + rect.left - event.clientX, (1 - v.y) / 2 * rect.height + rect.top - event.clientY);
      if (d < closest) { index = i; closest = d; }
    });
    return index;
  }
  function down(event: PointerEvent) {
    if (!curve.active || event.button !== 0 || input.blocked()) return false;
    event.preventDefault(); event.stopImmediatePropagation(); input.settle();
    gesture = { pointer: event.pointerId, x: event.clientX, y: event.clientY, index: pointAt(event), moved: false };
    if (gesture.index >= 0) curve.startMove();
    renderer.domElement.setPointerCapture(event.pointerId);
    return true;
  }
  function move(event: PointerEvent) {
    if (!curve.active) return false;
    if (gesture?.pointer === event.pointerId) { pending = event; return true; }
    renderer.domElement.style.cursor = pointAt(event) >= 0 ? 'grab' : 'crosshair';
    return false;
  }
  function applyMove(event: PointerEvent) {
    if (!gesture || input.blocked()) return;
    if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) <= 4 && !gesture.moved) return;
    gesture.moved = true;
    if (gesture.index >= 0) { const result = hit(event); if (result) curve.move(gesture.index, result.face, result.point); }
  }
  function up(event: PointerEvent) {
    if (!gesture || gesture.pointer !== event.pointerId) return false;
    applyMove(event); pending = null;
    const previous = gesture; gesture = null;
    if (previous.index >= 0) curve.finishMove();
    if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
    if (!previous.moved) {
      if (previous.index === 0 && curve.points.length >= 3 && !curve.closed) curve.close();
      else if (previous.index < 0 && !curve.closed) { const result = hit(event); if (result) curve.add(result.face, result.point); }
    }
    return true;
  }
  function cancel() {
    const pointer = gesture?.pointer; gesture = null; pending = null; curve.finishMove(true);
    if (pointer !== undefined && renderer.domElement.hasPointerCapture(pointer)) renderer.domElement.releasePointerCapture(pointer);
  }
  function frame(width: number, height: number) {
    if (pending) { const event = pending; pending = null; applyMove(event); }
    if (dirty) { dirty = false; sync(); }
    lineMaterial.resolution.set(width, height);
    // Lift the overlay slightly toward the camera while keeping depth occlusion.
    // This avoids texture-surface rounding hiding lines on the source mesh.
    group.position.copy(input.camera().position).sub(mount.getWorldPosition(local)).normalize().multiplyScalar(0.002 / unit);
    if (!curve.active) renderer.domElement.style.cursor = '';
  }
  function dispose() { stop(); cancel(); group.removeFromParent(); lineGeometry.dispose(); lineMaterial.dispose(); sphereGeometry.dispose(); pointMaterial.dispose(); firstMaterial.dispose(); previewGeometry.dispose(); previewMaterial.dispose(); }
  return { down, move, up, cancel, frame, dispose, dragging: () => !!gesture };
}
