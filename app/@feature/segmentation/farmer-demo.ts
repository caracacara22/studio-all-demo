import { Mesh, Vector3 } from 'three';
import { loadLocalModel } from '~/@engine/import';
import { collectModelResources, disposeModelResources } from '~/@engine/model';
import type { PrintMeshInput } from '~/@engine/multicolor';
import { toPrintMesh } from '~/@engine/print-mesh';
import type { ConnectorSite } from './connectors';
import { geometryKey } from './geometry';
import { markerColors, type SegmentGroup } from './types';

const assetURL = '/samples/role-model-segmented.glb';
const demoColors = [...markerColors, '#de8d71', '#8893f0', '#c184c1', '#8fb46d', '#e6c077'];

export interface FarmerSplit {
  mesh: PrintMeshInput;
  key: string;
  groups: SegmentGroup[];
  labels: number[];
  connectorSites: ConnectorSite[];
  normals?: Float32Array;
  vertexCount: number;
}

// The bundled GLB stores contact geometry in model space and triangle numbers
// relative to each part. The first placement is the recommended one.
interface ContactData {
  from: number;
  to: number;
  outline: number[][];
  points: {
    pin: number; socket: number; center: number[]; normal: number[];
    size: number; depth: number; safeDepth: number;
  }[];
}

function farmerSplitFromMesh(mesh: PrintMeshInput, sites: ContactData[]): FarmerSplit {
  const labels = Array.from(mesh.faceDomain ?? []);
  if (labels.length !== mesh.positions.length / 9 || !labels.length) throw new Error('小农夫示例缺少部件信息。');

  const facesByPart = new Map<number, number[]>();
  for (const [face, part] of labels.entries()) {
    const faces = facesByPart.get(part);
    if (faces) faces.push(face);
    else facesByPart.set(part, [face]);
  }
  const groups = [...facesByPart.keys()].map((id, index) => ({
    id, name: `Part ${index + 1}`, color: demoColors[index % demoColors.length]!,
  }));
  const connectorSites = sites.map(({ from, to, outline, points }) => ({
    key: `${from}/${to}`,
    outline: outline.map(point => new Vector3().fromArray(point)),
    points: points.map(point => {
      const pin = facesByPart.get(from)?.[point.pin], socket = facesByPart.get(to)?.[point.socket];
      if (pin === undefined || socket === undefined || from === to) throw new Error('小农夫示例的接面与部件不匹配。');
      return {
        pin, socket, center: new Vector3().fromArray(point.center),
        direction: new Vector3().fromArray(point.normal).normalize(),
        fit: { size: point.size, depth: point.depth, safeDepth: point.safeDepth },
      };
    }),
  }));
  return { mesh, key: geometryKey(mesh), groups, labels, connectorSites, vertexCount: new Set(mesh.topologyVertices).size };
}

let pendingAsset: Promise<FarmerSplit> | undefined;

async function loadAsset(): Promise<FarmerSplit> {
  const response = await fetch(assetURL);
  if (!response.ok) throw new Error('无法加载小农夫拆分示例，请重试。');
  const { root } = await loadLocalModel([new File([await response.blob()], 'role-model-segmented.glb', { type: 'model/gltf-binary' })]);
  try {
    const result = farmerSplitFromMesh(await toPrintMesh(root), root.userData.connectorSites);
    // Preserve the smooth normals from the filled GLB for close-up inspection.
    // This asset has identity transforms. Expand indices in toPrintMesh order.
    const normals = new Float32Array(result.mesh.positions.length);
    const normal = new Vector3();
    let cursor = 0;
    root.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const source = node.geometry.getAttribute('normal'), indices = node.geometry.index;
      if (!source) return;
      for (let i = 0; i < (indices?.count ?? source.count); i++) {
        normal.fromBufferAttribute(source, indices ? indices.getX(i) : i).toArray(normals, cursor);
        cursor += 3;
      }
    });
    if (cursor === normals.length) result.normals = normals;
    return result;
  } finally {
    disposeModelResources(collectModelResources(root));
  }
}

export function loadFarmerSplit() {
  pendingAsset ??= loadAsset().catch(error => {
    pendingAsset = undefined;
    throw error;
  });
  return pendingAsset;
}
