import type { PrintMeshInput } from '~/@engine/multicolor';
import { suggestPlan, suggestReferenceGeometry, topology } from './geometry';
import { promptExamples, suggestedPrompt } from './reference';
import { optionsKey, type SegmentMode, type SegmentOptions, type SegmentPlan } from './types';

export interface PanelSplit {
  mode: SegmentMode;
  prompt: string;
  autoDetail?: SegmentOptions['detail'];
}

// The demo has no language service. Keep the typed brief on the result, and
// use the sample's normal grouping when it doesn't match a curated preset.
export function panelPlan(mesh: PrintMeshInput, chicken: boolean, input: PanelSplit, settings: SegmentOptions, colors: Float32Array): SegmentPlan {
  const { mode, autoDetail } = input;
  const preset = input.prompt.trim();
  const known = promptExamples[mode].includes(preset) || preset === suggestedPrompt(mode);
  const rules = { ...settings, detail: autoDetail ?? 'standard', prompt: !autoDetail && chicken && known ? preset : '' };
  const result = chicken ? suggestReferenceGeometry(mesh, mode, rules, colors) : suggestPlan(mesh, mode, rules, colors);
  if (autoDetail || (mode === 'parts' && result.groups.length < 2)) {
    refineRegions(mesh, result, autoDetail === 'fine' ? 16 : autoDetail === 'standard' ? 10 : 4);
  }
  return { ...result, method: 'surface-demo-v1', autoDetail, optionsKey: optionsKey(mode, settings) };
}

// Subdivide large regions along their longest axis for the detail preview.
// Labels always refer to original triangles, including on imported models.
function refineRegions(mesh: PrintMeshInput, result: SegmentPlan, target: number) {
  const { labels, groups } = result;
  const bins = new Map<number, number[]>(groups.map(g => [g.id, []]));
  labels.forEach((id, face) => bins.get(id)!.push(face));
  const graph = topology(mesh);
  while (groups.length > target) {
    const smallest = [...bins].sort((a, b) => a[1].length - b[1].length)[0];
    if (!smallest || smallest[1].length > labels.length / 3) break;
    const adjacent = new Map<number, number>();
    for (const face of smallest[1]) for (const neighbor of graph.neighbors[face]!) {
      const id = labels[neighbor]!;
      if (id !== smallest[0]) adjacent.set(id, (adjacent.get(id) ?? 0) + 1);
    }
    const targetId = [...adjacent].sort((a, b) => b[1] - a[1])[0]?.[0]
      ?? [...bins.keys()].find(id => id !== smallest[0]);
    if (targetId === undefined) break;
    for (const face of smallest[1]) labels[face] = targetId;
    bins.set(targetId, [...bins.get(targetId)!, ...smallest[1]]);
    bins.delete(smallest[0]);
    groups.splice(groups.findIndex(g => g.id === smallest[0]), 1);
  }
  const center = (face: number, axis: number) => {
    const i = face * 9 + axis;
    return (mesh.positions[i]! + mesh.positions[i + 3]! + mesh.positions[i + 6]!) / 3;
  };
  const palette = ['#eaa965', '#87cec7', '#db8bbc', '#8fc56c', '#ac8eef', '#58b6dc', '#d9c55c', '#e78380', '#6590c9', '#95d9a1', '#db96ef', '#bdb4a7', '#60cfb4'];
  while (groups.length < target) {
    const faces = [...bins.values()].sort((a, b) => b.length - a.length)[0];
    if (!faces || faces.length < 4) break;
    let axis = 0, span = 0, mid = 0;
    for (let i = 0; i < 3; i++) {
      let min = Infinity, max = -Infinity;
      for (const face of faces) {
        const v = center(face, i);
        min = Math.min(min, v); max = Math.max(max, v);
      }
      if (max - min > span) { axis = i; span = max - min; mid = (max + min) / 2; }
    }
    const previous = labels[faces[0]!]!;
    if (!span) { bins.delete(previous); continue; }
    const left: number[] = [], right: number[] = [];
    for (const face of faces) (center(face, axis) < mid ? left : right).push(face);
    if (!left.length || !right.length) { bins.delete(previous); continue; }
    const id = Math.max(...groups.map(g => g.id)) + 1;
    groups.push({ id, name: `Part ${groups.length + 1}`, color: palette[id % palette.length]! });
    bins.set(previous, left); bins.set(id, right);
    for (const face of right) labels[face] = id;
  }
}
