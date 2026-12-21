import { CylinderGeometry, EdgesGeometry, GreaterDepth, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Raycaster, SphereGeometry, Vector2, Vector3, type Camera } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { ConnectorAnchor, ConnectorController } from './connectors';
import type { SegmentConnector } from './types';

// The shell and its seam use the default layer. Pins share a fresh depth
// buffer so the nearest pin occludes those behind it, including their edges.
export const pinLayer = 1;
const forward = new Vector3(0, 0, 1);
const overlay = { transparent: true, depthWrite: false, toneMapped: false };

// Unit pin: the wide end sits exactly on the contact plane at z = 0.
// Width is measured across flats, depth from the plane to the smaller tip.
function pinGeometry(shape: SegmentConnector['shape']) {
  const sides = shape.startsWith('square') ? 4 : shape === 'hex' ? 6 : 40;
  const radius = sides === 40 ? 0.5 : 0.5 / Math.cos(Math.PI / sides);
  const tip = shape.endsWith('-tapered') ? radius * 0.58 : radius;
  const body = new CylinderGeometry(tip, radius, 1, sides, 1, false, sides === 4 ? Math.PI / 4 : 0);
  body.rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const edges = new EdgesGeometry(body, 15);
  const contour = new LineSegmentsGeometry().fromEdgesGeometry(edges);
  edges.dispose();
  return { body, contour };
}

function previewStyle(color: string, edge: string, selected: boolean) {
  return {
    body: new MeshStandardMaterial({
      color, roughness: 0.46, metalness: 0.05, emissive: color, emissiveIntensity: selected ? 0.22 : 0.09,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    }),
    line: new LineMaterial({ ...overlay, color: edge, linewidth: selected ? 1.65 : 0.85, opacity: selected ? 1 : 0.65 }),
  };
}

export function pinMidpoint(anchor: ConnectorAnchor, scale: number) {
  return anchor.center.clone().addScaledVector(anchor.direction, (anchor.item?.depth ?? 0) * scale / 2);
}

export function connectorView(mount: Group, tool: ConnectorController) {
  const root = new Group();
  mount.add(root);
  const ray = new Raycaster(), pins: Mesh[] = [];
  ray.layers.set(pinLayer);
  function hitId(camera: Camera, x: number, y: number): number | undefined {
    ray.setFromCamera(new Vector2(x, y), camera);
    return ray.intersectObjects(pins, false)[0]?.object.userData.connectorId;
  }
  const shapes = new Map<SegmentConnector['shape'], ReturnType<typeof pinGeometry>>();
  const yellow = '#ffcf00';
  const normal = previewStyle(yellow, '#ffdc5a', false);
  const selected = previewStyle('#ffe041', '#fffbd7', true);
  const conflict = previewStyle('#ff5358', '#ffd6d7', true);
  const dot = new SphereGeometry(1, 16, 12);
  const handle = new MeshBasicMaterial({ ...overlay, depthTest: false, color: '#fffef3' });
  const empty = new MeshBasicMaterial({ ...overlay, color: yellow, opacity: 0.65 });
  const hiddenLine = new LineMaterial({ ...overlay, depthFunc: GreaterDepth, color: '#ffffff', linewidth: 1.5, dashed: true, opacity: 0.58 });
  const visibleLine = new LineMaterial({
    ...overlay, color: '#ffffff', linewidth: 2, opacity: 0.95, depthTest: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  let outline: LineSegmentsGeometry | undefined;
  let outlinedSeam: ConnectorController['seam'];

  function drawSeam(shift: Vector3) {
    const seam = tool.seam;
    if (!seam) return;
    if (outlinedSeam !== seam) {
      outline?.dispose();
      const loop = seam.outline;
      const points = loop?.length
        ? loop.flatMap((p, i) => [p, loop[(i + 1) % loop.length]!])
        : seam.points.flatMap(p => p.edge ?? []);
      if (!points.length) return;
      let length = 0;
      for (let i = 0; i < points.length; i += 2) length += points[i]!.distanceTo(points[i + 1]!);
      hiddenLine.dashSize = length / 62;
      hiddenLine.gapSize = length / 32;
      outline = new LineSegmentsGeometry().setPositions(points.flatMap(p => p.toArray()));
      new LineSegments2(outline, hiddenLine).computeLineDistances();
      outlinedSeam = seam;
    }
    for (const material of [hiddenLine, visibleLine]) {
      const line = new LineSegments2(outline, material);
      line.position.copy(shift);
      line.renderOrder = material === hiddenLine ? 2 : 3;
      root.add(line);
    }
  }

  function update(offset: (face: number) => Vector3 | undefined, visible: (face: number) => boolean) {
    root.clear();
    pins.length = 0;
    if (!tool.active) return;
    for (const anchor of tool.anchors) {
      const { item, pin, socket } = anchor;
      const face = !item && !visible(pin) ? socket : pin;
      const shift = offset(face);
      if (!visible(face) || !shift) continue;
      if (!item) {
        const marker = new Mesh(dot, empty);
        marker.layers.set(pinLayer);
        marker.position.copy(anchor.center).add(shift);
        marker.scale.setScalar(tool.scale * 0.36);
        marker.renderOrder = 4;
        root.add(marker);
        continue;
      }
      const picked = tool.allSelected || tool.selectedId === item.id;
      const style = picked ? (tool.conflicts.has(item.id) ? conflict : selected) : normal;
      let geometry = shapes.get(item.shape);
      if (!geometry) { geometry = pinGeometry(item.shape); shapes.set(item.shape, geometry); }
      const width = item.size * tool.scale, depth = item.depth * tool.scale;
      const body = new Mesh(geometry.body, style.body);
      body.layers.set(pinLayer);
      body.position.copy(anchor.center).add(shift);
      body.quaternion.setFromUnitVectors(forward, anchor.direction);
      body.scale.set(width, width, depth);
      body.userData.connectorId = item.id;
      body.renderOrder = picked ? 6 : 4;
      root.add(body);
      pins.push(body);
      const line = new LineSegments2(geometry.contour, style.line);
      line.layers.set(pinLayer);
      line.renderOrder = body.renderOrder + 1;
      body.add(line);
      if (picked && !tool.allSelected) {
        drawSeam(shift);
        const grip = new Mesh(dot, handle);
        grip.layers.set(pinLayer);
        grip.position.copy(pinMidpoint(anchor, tool.scale)).add(shift);
        grip.scale.setScalar(width * 0.21);
        grip.renderOrder = 8;
        root.add(grip);
      }
    }
  }
  function dispose() {
    pins.length = 0;
    root.clear();
    root.removeFromParent();
    for (const geometry of shapes.values()) { geometry.body.dispose(); geometry.contour.dispose(); }
    for (const style of [normal, selected, conflict]) { style.body.dispose(); style.line.dispose(); }
    for (const resource of [dot, handle, empty, hiddenLine, visibleLine, outline]) resource?.dispose();
  }
  return { update, hitId, dispose };
}
