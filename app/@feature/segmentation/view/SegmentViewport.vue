<script setup lang="ts">
import { useLocale } from '~/@base/locale';
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { Box3, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, EqualDepth, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, MOUSE, OrthographicCamera, PerspectiveCamera, Scene, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, type Camera } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSelectionOutline } from '~/@engine/viewer/selection-outline';
import type { ViewerContent } from '~/@engine/viewer';
import type { SegmentationController } from '../use-segmentation';
import type { SegmentConnector } from '../types';
import SegmentEditorDialog from './SegmentEditorDialog.vue';
import SegmentResultToolbar from './SegmentResultToolbar.vue';
import { connectorView, pinLayer, pinMidpoint } from '../connector-view';
import { surfaceCurveView } from '../surface-curve-view';
const { tr } = useLocale();
const props = defineProps<{ seg: SegmentationController; content: ViewerContent | null }>();
const host = useTemplateRef<HTMLDivElement>('host');
const viewerError = ref('');
const planAvailable = computed(() => !!props.seg.displayPlan);
const showingOriginal = computed(() => props.seg.sourceView || !planAvailable.value);
const showingJoints = computed(() => props.seg.connector.active && !showingOriginal.value);
const brushActive = computed(() => props.seg.resultEditing && !props.seg.locked && !showingOriginal.value && props.seg.meshTool === 'brush');
const cursor = ref<{ x: number; y: number } | null>(null);
const connectorHover = ref<{ key: string; connectorId: number | null; x: number; y: number } | null>(null);
let cleanup = () => {}, fit = () => {}, updateGeometry = () => {}, updateAppearance = () => {}, updateSelection = () => {}, updateCamera = () => {};
defineExpose({ fit: () => fit() });

onMounted(() => {
  if (!host.value || !props.content) return;
  try {
    const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.outputColorSpace = SRGBColorSpace; renderer.setClearColor(0x18191e, 0);
    host.value.appendChild(renderer.domElement);
    const scene = new Scene(), mount = new Group(), source = props.content.root.clone(true), idScene = new Scene(), idMount = new Group();
    scene.add(mount); idScene.add(idMount); mount.add(source);
    const sourceMaterials: Array<MeshStandardMaterial | MeshBasicMaterial> = [];
    source.traverse(o => { if (o instanceof Mesh) { const array = Array.isArray(o.material); const cloned = (array ? o.material as MeshStandardMaterial[] : [o.material as MeshStandardMaterial]).map(m => { const c = m.clone(); sourceMaterials.push(c); return c; }); o.material = array ? cloned : cloned[0]!; } });
    const hemi = new HemisphereLight(0xffffff, 0x535869, 2), key = new DirectionalLight(0xffffff, 2.4), fill = new DirectionalLight(0xb6caff, 1.2);
    for (const light of [hemi, key, fill]) light.layers.enable(pinLayer);
    key.position.set(2, 4, 3); fill.position.set(-3, 2, -3); scene.add(hemi, key, fill);
    const bounds = new Box3().setFromBufferAttribute(new BufferAttribute(props.content.mesh.positions, 3));
    const center = bounds.getCenter(new Vector3()), extent = bounds.getSize(new Vector3()), unit = 1 / Math.max(extent.y, extent.x, extent.z, 0.001);
    mount.scale.setScalar(unit); mount.position.copy(center).multiplyScalar(-unit); idMount.scale.copy(mount.scale); idMount.position.copy(mount.position);
    const perspective = new PerspectiveCamera(35, 1, 0.01, 100), orthographic = new OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
    let camera: Camera = perspective;
    const controls = new OrbitControls(perspective, renderer.domElement); controls.enableDamping = true; controls.minZoom = 0.5; controls.maxZoom = 5; controls.target.set(0, 0, 0);
    const marker = new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    // Capture only the closest fragment of the assembled pieces before
    // blending their original colors. Internal contact faces stay invisible.
    const shellDepth = new MeshBasicMaterial({ side: DoubleSide, colorWrite: false });
    const shell = new MeshStandardMaterial({
      vertexColors: true, roughness: 0.72, side: DoubleSide, forceSinglePass: true,
      transparent: true, opacity: 0.54, depthWrite: false, depthFunc: EqualDepth,
    });
    const white = new MeshStandardMaterial({ color: '#d9dce3', roughness: 0.65, side: DoubleSide });
    const modelGeometry = new BufferGeometry(); modelGeometry.setAttribute('position', new BufferAttribute(props.content.mesh.positions, 3)); modelGeometry.computeVertexNormals();
    const whiteMesh = new Mesh(modelGeometry, white); mount.add(whiteMesh);
    const curveView = surfaceCurveView({ curve: props.seg.curve, mount, pickMesh: whiteMesh, renderer, camera: () => camera, unit, positions: props.content.mesh.positions, blocked: () => props.seg.locked || props.seg.editing, settle: () => { controls.enableDamping = false; controls.update(); controls.enableDamping = true; } });
    const idMaterial = new ShaderMaterial({ side: DoubleSide, vertexShader: 'attribute vec3 color; varying vec3 idColor; void main(){idColor=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'varying vec3 idColor; void main(){gl_FragColor=vec4(idColor,1.0);}' });
    let partMesh: Mesh | null = null, depthMesh: Mesh | null = null, idMesh: Mesh | null = null, renderedPositions = new Float32Array(), faceMap: number[] = [];
    const outline = createSelectionOutline(), idTarget = new WebGLRenderTarget(1, 1);
    let width = 1, height = 1, frame = 0, disposed = false;
    let idPixels = new Uint8Array(), pickWidth = 1, pickHeight = 1;
    let down: { x: number; y: number; pointer: number; tool: 'select' | 'brush' | 'picker'; action: 'add' | 'subtract'; connector?: { origin: Vector2; initial: SegmentConnector; moved: boolean } } | null = null;
    let connectorTap: { x: number; y: number; pointer: number } | null = null;
    const painting = new Set<number>(), renderIndex = new Map<number, number>();
    const connectors = connectorView(mount, props.seg.connector);
    let faceOffset: (face: number) => Vector3 | undefined = () => undefined;
    const syncConnectors = () => connectors.update(faceOffset, face => renderIndex.has(face) && !showingOriginal.value);
    const stopConnectors = watch(() => [props.seg.connector.active, props.seg.connector.anchors, props.seg.connector.scale, showingOriginal.value], syncConnectors);
    controls.addEventListener('change', () => { connectorHover.value = null; });
    let lastBrushPoint: { x: number; y: number } | null = null;
    const colors = new Map<number, Color>();
    updateGeometry = () => {
      cancelStroke();
      connectorHover.value = null;
      partMesh?.removeFromParent(); partMesh?.geometry.dispose(); idMesh?.removeFromParent(); idMesh?.geometry.dispose();
      partMesh = null; depthMesh = null; idMesh = null;
      const mesh = props.seg.displayMesh, plan = props.seg.displayPlan;
      colors.clear(); renderIndex.clear(); faceMap = [];
      if (!mesh || !plan) {
        renderedPositions = new Float32Array();
        faceOffset = () => undefined;
        outline.update(undefined, undefined);
        updateAppearance();
        syncConnectors();
        return;
      }
      const p = mesh.positions;
      for (const g of plan.groups) colors.set(g.id, new Color(g.color));
      const pieceOfFace = new Int32Array(p.length / 9), offsets: Vector3[] = [new Vector3()];
      // The assembled model needs no per-piece offsets. A connector edit
      // should not trigger a topology walk over all 100k faces.
      for (const piece of props.seg.explosion ? props.seg.displayPieces : []) {
        const midpoint = new Vector3();
        for (const f of piece.faces) { pieceOfFace[f] = piece.id; midpoint.x += p[f * 9]! + p[f * 9 + 3]! + p[f * 9 + 6]!; midpoint.y += p[f * 9 + 1]! + p[f * 9 + 4]! + p[f * 9 + 7]!; midpoint.z += p[f * 9 + 2]! + p[f * 9 + 5]! + p[f * 9 + 8]!; }
        midpoint.divideScalar(piece.faces.length * 3).sub(center);
        if (midpoint.length() < 0.0001) midpoint.set(0, 1, 0);
        offsets[piece.id] = midpoint.normalize().multiplyScalar(props.seg.explosion * 0.38 / unit);
      }
      faceOffset = face => offsets[pieceOfFace[face]!];
      for (let f = 0; f < p.length / 9; f++) {
        const label = plan.labels[f];
        if (label !== undefined && (props.seg.hidden.includes(label) || (props.seg.solo !== null && label !== props.seg.solo))) continue;
        faceMap.push(f);
      }
      renderedPositions = new Float32Array(faceMap.length * 9);
      const rgb = new Float32Array(renderedPositions.length), ids = new Float32Array(renderedPositions.length);
      const sourceNormals = props.seg.demoNormals;
      const normals = sourceNormals && new Float32Array(renderedPositions.length);
      faceMap.forEach((face, index) => {
        renderIndex.set(face, index);
        if (sourceNormals && normals) normals.set(sourceNormals.subarray(face * 9, face * 9 + 9), index * 9);
        const offset = offsets[pieceOfFace[face]!], c = colors.get(plan.labels[face] ?? -1) ?? new Color('#d9dce3');
        for (let v = 0; v < 3; v++) {
          const i = index * 9 + v * 3, j = face * 9 + v * 3;
          renderedPositions[i] = p[j]! + (offset?.x ?? 0); renderedPositions[i + 1] = p[j + 1]! + (offset?.y ?? 0); renderedPositions[i + 2] = p[j + 2]! + (offset?.z ?? 0);
          rgb.set([c.r, c.g, c.b], i);
          const id = face + 1; ids.set([(id & 255) / 255, ((id >>> 8) & 255) / 255, ((id >>> 16) & 255) / 255], i);
        }
      });
      const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(renderedPositions, 3)); geometry.setAttribute('color', new BufferAttribute(rgb, 3));
      if (normals) geometry.setAttribute('normal', new BufferAttribute(normals, 3));
      else geometry.computeVertexNormals();
      partMesh = new Mesh(geometry, marker); mount.add(partMesh);
      depthMesh = new Mesh(geometry, shellDepth); partMesh.add(depthMesh);
      const idGeometry = new BufferGeometry(); idGeometry.setAttribute('position', new BufferAttribute(renderedPositions, 3)); idGeometry.setAttribute('color', new BufferAttribute(ids, 3));
      idMesh = new Mesh(idGeometry, idMaterial); idMount.add(idMesh); updateAppearance(); updateSelection(); syncConnectors();
    };
    updateSelection = () => {
      const selected = new Set(props.seg.selected); const indices = faceMap.flatMap((face, i) => selected.has(face) ? [i] : []);
      outline.update(renderedPositions, Uint32Array.from(indices));
    };
    updateAppearance = () => {
      source.visible = showingOriginal.value;
      whiteMesh.visible = false;
      if (partMesh) {
        partMesh.visible = !showingOriginal.value;
        partMesh.material = showingJoints.value ? shell : marker;
      }
      if (depthMesh) depthMesh.visible = showingJoints.value;
      controls.enableRotate = true; controls.enabled = !props.seg.editing && !props.seg.busy;
      controls.zoomToCursor = props.seg.connector.active;
      const brushMode = props.seg.curve.active || (!showingOriginal.value && props.seg.resultEditing && props.seg.meshTool !== 'select');
      controls.mouseButtons.LEFT = brushMode ? null : MOUSE.ROTATE;
      controls.mouseButtons.RIGHT = brushMode || props.seg.connector.active ? MOUSE.ROTATE : MOUSE.PAN;
      if (props.seg.locked || showingOriginal.value || props.seg.editing) cancelStroke();
    };
    const resize = () => {
      if (!host.value) return;
      cancelStroke();
      width = Math.max(1, host.value.clientWidth); height = Math.max(1, host.value.clientHeight);
      renderer.setSize(width, height); perspective.aspect = width / height; perspective.updateProjectionMatrix();
      orthographic.left = -0.72 * width / height; orthographic.right = 0.72 * width / height; orthographic.top = 0.72; orthographic.bottom = -0.72; orthographic.updateProjectionMatrix();
    };
    fit = () => {
      controls.target.set(0, 0, 0);
      perspective.position.set(1.25, 0.65, 2.4); perspective.lookAt(0, 0, 0);
      controls.update();
    };
    updateCamera = () => { camera = perspective; controls.object = perspective; fit(); updateAppearance(); };
    function pickBuffer() {
      pickWidth = Math.min(1000, Math.round(width)); pickHeight = Math.max(1, Math.round(pickWidth * height / width));
      idTarget.setSize(pickWidth, pickHeight); idPixels = new Uint8Array(pickWidth * pickHeight * 4);
      renderer.setRenderTarget(idTarget); renderer.setClearColor(0x000000, 0); renderer.render(idScene, camera);
      renderer.readRenderTargetPixels(idTarget, 0, 0, pickWidth, pickHeight, idPixels); renderer.setRenderTarget(null); renderer.setClearColor(0x18191e, 0);
    }
    const faceAt = (x: number, y: number) => { if (x < 0 || y < 0 || x >= pickWidth || y >= pickHeight) return -1; const i = (y * pickWidth + x) * 4; return idPixels[i]! + idPixels[i + 1]! * 256 + idPixels[i + 2]! * 65536 - 1; };
    function point(event: PointerEvent) { const rect = renderer.domElement.getBoundingClientRect(); return { x: Math.floor((event.clientX - rect.left) / rect.width * pickWidth), y: Math.floor((rect.bottom - event.clientY) / rect.height * pickHeight) }; }
    function previewFace(face: number, color: Color) {
      const index = renderIndex.get(face), attribute = partMesh?.geometry.getAttribute('color');
      if (index === undefined || !attribute) return;
      for (let v = 0; v < 3; v++) attribute.setXYZ(index * 3 + v, color.r, color.g, color.b);
      attribute.needsUpdate = true;
    }
    function restorePreview() {
      for (const face of painting) { const color = colors.get(props.seg.displayPlan?.labels[face] ?? -1); if (color) previewFace(face, color); }
    }
    function cancelStroke() {
      connectorTap = null;
      const pointer = down?.pointer; down = null;
      if (pointer !== undefined && renderer.domElement.hasPointerCapture(pointer)) renderer.domElement.releasePointerCapture(pointer);
      restorePreview(); painting.clear(); lastBrushPoint = null;
    }
    function brush(event: PointerEvent) {
      const pos = point(event), previous = lastBrushPoint ?? pos;
      // Size is a screen-space diameter in CSS pixels. Sample a continuous
      // stroke against one depth-tested ID buffer, never through the model.
      const radius = Math.max(0.5, props.seg.meshRadius / 2 * pickWidth / width);
      const steps = Math.max(1, Math.ceil(Math.hypot(pos.x - previous.x, pos.y - previous.y) / Math.max(1, radius / 2)));
      const color = new Color(props.seg.brushColor);
      for (let step = 1; step <= steps; step++) {
        const cx = previous.x + (pos.x - previous.x) * step / steps, cy = previous.y + (pos.y - previous.y) * step / steps;
        for (let y = Math.max(0, Math.ceil(cy - radius)); y <= Math.min(pickHeight - 1, cy + radius); y++) for (let x = Math.max(0, Math.ceil(cx - radius)); x <= Math.min(pickWidth - 1, cx + radius); x++) {
          if ((x - cx) ** 2 + (y - cy) ** 2 > radius ** 2) continue;
          const face = faceAt(x, y);
          if (face >= 0 && !painting.has(face)) { painting.add(face); previewFace(face, color); }
        }
      }
      lastBrushPoint = pos;
    }
    function projectConnector(point: Vector3, shift: Vector3) {
      const projected = point.add(shift).applyMatrix4(mount.matrixWorld).project(camera);
      return projected.set((projected.x + 1) * width / 2, (1 - projected.y) * height / 2, projected.z);
    }
    function placeConnector(event: PointerEvent) {
      const draft = props.seg.connector.draft;
      if (!down?.connector || !props.seg.connector.active || !draft || props.seg.locked) return;
      // The visible skin can be far from the interface. Snap in screen space
      // to positions on the same joint, preserving where the drag began.
      const target = down.connector.origin.clone().add(new Vector2(event.clientX - down.x, event.clientY - down.y));
      const shift = faceOffset(draft.pin);
      if (!shift) return;
      props.seg.connector.move(point => {
        const p = projectConnector(point.center.clone(), shift);
        return (p.x - target.x) ** 2 + (p.y - target.y) ** 2;
      }, down.connector.initial);
    }
    function nearestConnectorAnchor(event: PointerEvent) {
      const tool = props.seg.connector;
      if (!tool.active || showingOriginal.value || !props.seg.resultEditing) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      camera.updateMatrixWorld(); mount.updateMatrixWorld();
      const px = event.clientX - rect.left, py = event.clientY - rect.top;
      const hitId = connectors.hitId(camera, px / rect.width * 2 - 1, 1 - py / rect.height * 2);
      let nearest: { key: string; connectorId: number | null; x: number; y: number; distance: number; origin: Vector2 } | null = null;
      for (const anchor of tool.anchors) {
        // A projected center behind the visible pin must not steal its hit.
        if (hitId !== undefined && anchor.item?.id !== hitId) continue;
        const face = !anchor.item && !renderIndex.has(anchor.pin) ? anchor.socket : anchor.pin;
        const shift = faceOffset(face);
        if (!shift || !renderIndex.has(face)) continue;
        const { x, y, z } = projectConnector(pinMidpoint(anchor, tool.scale), shift);
        if (z < -1 || z > 1) continue;
        const distance = hitId !== undefined ? 0 : Math.hypot(px - x, py - y);
        if (distance > 24 || (nearest && distance >= nearest.distance)) continue;
        const base = projectConnector(anchor.center.clone(), shift);
        nearest = { key: anchor.key, connectorId: anchor.item?.id ?? null, x, y, distance, origin: new Vector2(base.x, base.y) };
      }
      return nearest;
    }
    function updateConnectorHover(event: PointerEvent) {
      const nearest = nearestConnectorAnchor(event);
      connectorHover.value = nearest ? { key: nearest.key, connectorId: nearest.connectorId, x: nearest.x, y: nearest.y } : null;
    }
    const pointerDown = (event: PointerEvent) => {
      connectorTap = null;
      if (curveView.down(event)) return;
      if (props.seg.locked || showingOriginal.value || !props.seg.resultEditing || event.button !== 0 || down) return;
      if (props.seg.connector.active) {
        const anchor = nearestConnectorAnchor(event);
        if (!anchor) {
          // OrbitControls owns this gesture. Only a stationary tap should
          // dismiss the settings, even if a drag returns to its starting point.
          if (event.isPrimary && props.seg.connector.draft) {
            connectorTap = { x: event.clientX, y: event.clientY, pointer: event.pointerId };
          }
          return;
        }
        event.stopImmediatePropagation(); event.preventDefault();
        connectorHover.value = null;
        if (anchor.connectorId === null) {
          props.seg.connector.addAt(anchor.key);
          return;
        }
        if (!props.seg.connector.select(anchor.connectorId)) return;
        down = { x: event.clientX, y: event.clientY, pointer: event.pointerId, tool: 'select', action: 'add',
          connector: { origin: anchor.origin, initial: props.seg.connector.draft!, moved: false } };
        renderer.domElement.setPointerCapture(event.pointerId);
        return;
      }
      down = { x: event.clientX, y: event.clientY, pointer: event.pointerId, tool: props.seg.meshTool, action: event.altKey ? 'subtract' : 'add' };
      if (down.tool !== 'select') {
        // Capture before OrbitControls handles the same event, so painting
        // cannot rotate the camera or leave an unfinished orbit gesture.
        event.stopImmediatePropagation(); event.preventDefault();
        controls.enableDamping = false; controls.update(); controls.enableDamping = true;
        renderer.domElement.setPointerCapture(event.pointerId); pickBuffer();
        painting.clear(); lastBrushPoint = null;
        if (down.tool === 'brush') brush(event);
      }
    };
    const pointerMove = (event: PointerEvent) => {
      if (curveView.move(event)) return;
      if (connectorTap && Math.hypot(event.clientX - connectorTap.x, event.clientY - connectorTap.y) > 4) connectorTap = null;
      if (!down && !event.buttons) updateConnectorHover(event);
      if (down?.connector && down.pointer === event.pointerId) {
        if (down.connector.moved || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) {
          down.connector.moved = true;
          placeConnector(event);
        }
        return;
      }
      const rect = renderer.domElement.getBoundingClientRect(); cursor.value = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      if (down?.pointer === event.pointerId && down.tool === 'brush') brush(event);
    };
    const pointerUp = (event: PointerEvent) => {
      if (curveView.up(event)) return;
      if (connectorTap?.pointer === event.pointerId) {
        const tap = connectorTap;
        connectorTap = null;
        if (props.seg.connector.active && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= 4) props.seg.connector.deselect();
        return;
      }
      if (!down || down.pointer !== event.pointerId) return;
      if (down.connector) {
        if (down.connector.moved) {
          placeConnector(event);
          props.seg.connector.save();
        }
        cancelStroke();
        updateConnectorHover(event);
        return;
      }
      if (down.tool === 'brush') brush(event);
      const start = down; down = null;
      const faces = [...painting]; restorePreview(); painting.clear(); lastBrushPoint = null;
      if (start.tool !== 'select' && renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
      if (start.tool === 'brush') { props.seg.paintFaces(faces); return; }
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
      pickBuffer(); const p = point(event), face = faceAt(p.x, p.y);
      if (start.tool === 'picker') { if (face >= 0) props.seg.pickBrushGroup(face); return; }
      props.seg.pick(face < 0 ? [] : [face], start.action);
    };
    const pointerLeave = (event: PointerEvent) => {
      cursor.value = null;
      if ((event.relatedTarget as Element | null)?.closest?.('.connector-hover-actions')) return;
      if (!down) connectorHover.value = null;
    };
    const keyDown = (event: KeyboardEvent) => {
      if ((event.target instanceof HTMLInputElement && event.target.type !== 'range') || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement || (event.target as HTMLElement)?.isContentEditable) return;
      if (event.key === 'Escape') {
        cancelStroke();
        curveView.cancel();
        if (props.seg.connector.draft) props.seg.connector.deselect();
        else if (props.seg.connector.active) props.seg.connector.close();
        if (props.seg.curve.active) props.seg.endCurve();
      }
      if (props.seg.curve.active && event.key === 'Enter') { event.preventDefault(); props.seg.curve.close(); }
    };
    const wheel = (event: WheelEvent) => {
      connectorTap = null;
      if (curveView.dragging() || (down && down.tool !== 'select')) { event.preventDefault(); event.stopImmediatePropagation(); }
    };
    renderer.domElement.addEventListener('wheel', wheel, { capture: true, passive: false });
    renderer.domElement.addEventListener('pointerdown', pointerDown, true); renderer.domElement.addEventListener('pointermove', pointerMove); renderer.domElement.addEventListener('pointerup', pointerUp); renderer.domElement.addEventListener('pointercancel', cancelStroke); renderer.domElement.addEventListener('lostpointercapture', cancelStroke); renderer.domElement.addEventListener('pointerleave', pointerLeave); window.addEventListener('keydown', keyDown);
    renderer.domElement.addEventListener('pointercancel', curveView.cancel); renderer.domElement.addEventListener('lostpointercapture', curveView.cancel);
    const observer = new ResizeObserver(resize); observer.observe(host.value); resize(); updateGeometry(); updateCamera();
    updateCamera(); updateAppearance();
    function renderPins() {
      const mask = camera.layers.mask, autoClear = renderer.autoClear;
      try {
        // Keep the translucent shell and seam colors, but let only the
        // pins participate in depth testing during the second pass.
        camera.layers.set(pinLayer);
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(scene, camera);
      } finally {
        camera.layers.mask = mask;
        renderer.autoClear = autoClear;
      }
    }
    const loop = () => {
      if (disposed) return;
      if (!props.seg.editing) {
        if (!curveView.dragging() && (!down || down.tool === 'select')) controls.update();
        curveView.frame(width, height);
        renderer.render(scene, camera);
        if (showingJoints.value) renderPins();
        else if (!showingOriginal.value) outline.render(renderer, camera, mount, width, height);
      }
      frame = requestAnimationFrame(loop);
    };
    loop();
    cleanup = () => {
      stopConnectors(); connectors.dispose(); props.seg.connector.close();
      curveView.dispose(); renderer.domElement.removeEventListener('pointercancel', curveView.cancel); renderer.domElement.removeEventListener('lostpointercapture', curveView.cancel);
      renderer.domElement.removeEventListener('wheel', wheel, true);
      disposed = true; cancelAnimationFrame(frame); observer.disconnect(); controls.dispose(); outline.dispose(); idTarget.dispose(); idMaterial.dispose(); marker.dispose(); shellDepth.dispose(); shell.dispose(); white.dispose(); modelGeometry.dispose(); partMesh?.geometry.dispose(); idMesh?.geometry.dispose(); sourceMaterials.forEach(m => m.dispose());
      renderer.domElement.removeEventListener('pointerdown', pointerDown, true); renderer.domElement.removeEventListener('pointermove', pointerMove); renderer.domElement.removeEventListener('pointerup', pointerUp); renderer.domElement.removeEventListener('pointercancel', cancelStroke); renderer.domElement.removeEventListener('lostpointercapture', cancelStroke); renderer.domElement.removeEventListener('pointerleave', pointerLeave); window.removeEventListener('keydown', keyDown); renderer.dispose(); renderer.domElement.remove();
    };
  } catch (e) { viewerError.value = e instanceof Error ? e.message : String(e); }
});
// Editing a connector only changes the overlay. Rebuild the mesh when the
// displayed geometry, part assignments or visibility actually change.
watch([
  () => props.seg.displayMesh, () => props.seg.displayPlan?.labels, () => props.seg.displayPlan?.groups,
  () => props.seg.explosion, () => props.seg.hidden.join(','), () => props.seg.solo, () => props.seg.editing,
], () => { if (!props.seg.editing) updateGeometry(); });
watch(() => [props.seg.sourceView, props.seg.editing, props.seg.locked, props.seg.meshTool, props.seg.curve.active, props.seg.connector.active], () => {
  connectorHover.value = null;
  updateAppearance();
});
watch(() => props.seg.selected, () => { if (!props.seg.editing) updateSelection(); });
onBeforeUnmount(() => cleanup());
</script>

<template>
  <div class="segment-viewport" :class="{ 'curve-drawing': seg.curve.active }" @pointerleave="connectorHover = null">
    <div ref="host" class="segment-canvas" :class="{ painting: brushActive, picking: seg.connector.active || (seg.meshTool === 'picker' && !showingOriginal) }" />
    <div v-if="connectorHover && seg.connector.active" class="connector-hover-actions" :style="{ left: `${connectorHover.x}px`, top: `${connectorHover.y}px` }">
      <button type="button" :aria-label="tr(connectorHover.connectorId === null ? 'Add connector' : 'Remove connector')" :title="tr(connectorHover.connectorId === null ? 'Add connector' : 'Remove connector')" @pointerdown.stop @click.stop="seg.connector.toggleAt(connectorHover.key); connectorHover = null">{{ connectorHover.connectorId === null ? '+' : '−' }}</button>
    </div>
    <div v-if="brushActive && cursor" class="segment-brush-cursor" :style="{ left: `${cursor.x}px`, top: `${cursor.y}px`, width: `${seg.meshRadius}px`, height: `${seg.meshRadius}px`, borderColor: seg.brushColor }" />
    <SegmentEditorDialog v-if="seg.editing && seg.reference" :seg="seg" />
    <div v-if="viewerError" class="segment-view-error">{{ tr(viewerError) }}</div>
    <div v-if="seg.busy" class="segment-processing" role="status" aria-live="polite"><span class="segment-spinner" /><strong>{{ tr(seg.processingLabel) }}</strong><small>{{ tr(seg.message) }}</small></div>
    <div v-if="!seg.editing" class="segment-bottom-dock" :class="{ 'joint-dock': seg.jointActive }">
      <SegmentResultToolbar :seg="seg" />
    </div>
  </div>
</template>

<style scoped>

.segment-brush-cursor{position:absolute;pointer-events:none;border:1.5px solid;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 0 1px #0008;box-sizing:border-box}.segment-canvas.picking{cursor:crosshair}
.connector-hover-actions{position:absolute;z-index:8;transform:translate(15px,-19px);pointer-events:none}.segment-viewport .connector-hover-actions button{display:grid;place-items:center;width:30px;height:30px;padding:0;border:1px solid #ffcf0055;border-radius:50%;background:#202126e8;color:var(--yellow);box-shadow:0 3px 12px #0008;font-size:21px;line-height:1;pointer-events:auto;transition:transform .14s ease,background .14s ease}.connector-hover-actions button:hover{transform:scale(1.08);background:#433b22}
.segment-toolbar{width:max-content;box-sizing:border-box;flex-wrap:wrap;justify-content:center}.explode-controls{display:flex;align-items:center;gap:4px}.explode-controls input:disabled{opacity:.35;cursor:not-allowed}.explode-controls input:focus-visible{outline:2px solid #f2cf61;outline-offset:2px}
.segment-viewport .segment-processing{display:flex;flex-direction:column;align-items:center;gap:10px;min-width:180px;text-align:center}.segment-processing small{max-width:300px;color:#aeb2bf;font-size:11px;line-height:1.6}.segment-spinner{width:25px;height:25px;border:2px solid #e3c45d30;border-top-color:#f7d75a;border-radius:50%;animation:segment-spin .8s linear infinite}@keyframes segment-spin{to{transform:rotate(360deg)}}
.segment-viewport,.segment-canvas{position:absolute;inset:0}.segment-canvas{touch-action:none}.segment-canvas.painting{cursor:crosshair}.segment-canvas :deep(canvas){display:block;width:100%;height:100%}.view-buttons{display:flex;gap:3px;padding:3px;background:#25262dd9;border:1px solid #ffffff12;border-radius:7px;pointer-events:auto;align-self:flex-start}.segment-viewport button,.segment-viewport select{font-size:11px;border:0;border-radius:5px;background:transparent;color:#a7acba;padding:7px 10px;cursor:pointer}.segment-viewport button.active{color:#f0d37a;background:#edd17715}.segment-viewport button:disabled{opacity:.35;cursor:not-allowed}.segment-toolbar select{background:#272931;color:#ccd0dc}.segment-toolbar label{display:flex;align-items:center;gap:7px;font-size:10px;color:#9298a8;padding:0 6px}.segment-viewport input[type=range]{width:65px;accent-color:#f2cd57}.segment-toolbar{position:absolute;bottom:25px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;padding:9px 14px;background:#292b33f5;border:1px solid #ffffff15;box-shadow:0 8px 30px #0004;border-radius:11px;white-space:nowrap;max-width:95%;font-size:10px;color:#b2b8c8}.segment-toolbar>i{height:15px;width:1px;background:#ffffff15}.tool-switch{display:flex;gap:3px}.segment-selection-help{position:absolute;bottom:77px;left:0;right:0;text-align:center;font-size:10px;color:#a2a8b7;pointer-events:none}.segment-processing{position:absolute;left:50%;top:45%;transform:translate(-50%,-50%);padding:18px 24px;border-radius:10px;border:1px solid #e3c45d44;background:#23252eee;color:#e5cd89;font-size:12px}.segment-view-error{position:absolute;top:45%;left:20%;right:20%;color:#ecaea4;background:#25252c;padding:20px;font-size:12px}.segment-viewport button:focus-visible{outline:2px solid #f2cf61}

.segment-bottom-dock{--composer-dot:42px;position:absolute;bottom:12px;left:16px;right:16px;display:flex;justify-content:center;z-index:5;pointer-events:none}
.segment-bottom-dock.joint-dock{--composer-dot:48px;bottom:0}
</style>
