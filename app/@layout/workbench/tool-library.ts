// Display data stays here, independent of which shortcuts are visible.
export const tools = {
  image: { name: 'Image', description: 'Create a reference image for your next 3D model.', tags: ['Text to image', 'Image editing'] },
  model: { name: 'Model', description: 'Turn images or a text prompt into a 3D model.', tags: ['Image to 3D', 'Text to 3D'] },
  segment: { name: 'Segment', description: 'Split the model into parts for easy printing and assembly', tags: ['Split by prompt', 'Auto split', 'Fill parts', 'Add joint'], image: '/workbench/segment-preview.png' },
  base: { name: 'Base', description: 'Prepare a flat bottom and position a base under the model.', tags: ['Cut', 'Add base'] },
  retopo: { name: 'Retopo', description: 'Rebuild the mesh to adjust topology and polygon count.', tags: ['Quads', 'Triangles'] },
  uv: { name: 'Smart UV', description: 'Unwrap the model to prepare its surfaces for texturing.', tags: ['Unwrap', 'UV layout'] },
  texture: { name: 'Texture', description: 'Create textures for the surfaces of your model.', tags: ['Image to texture', 'PBR'] },
  joint: { name: 'Joint', description: 'Place and adjust connectors between split parts.', tags: ['Shape', 'Area', 'Height'] },
  rig: { name: 'Rig', description: 'Add a skeleton to prepare your character for animation.', tags: ['Skeleton', 'Skinning'] },
  animation: { name: 'Animation', description: 'Preview motion on a rigged character.', tags: ['Motion', 'Playback'] },
  multicolor: { name: 'MultiColor', description: 'Match model colors to your printing filaments.', tags: ['Filaments', 'Paint'] },
  print: { name: '3D Print', description: 'Check the model and prepare it for 3D printing.', tags: ['Print check', 'Auto fix', 'Filaments'] },
  render: { name: 'Render', description: 'Set up lighting and capture a view of your model.', tags: ['Lighting', 'Camera'] },
} satisfies Record<string, { name: string; description: string; tags: string[]; image?: string }>;

export type ToolId = keyof typeof tools;
export const library = Object.keys(tools) as ToolId[];
export const defaultTools: ToolId[] = ['image', 'model', 'segment', 'joint', 'base', 'print'];
export const generalPresetTools: ToolId[] = ['image', 'segment', 'joint', 'base', 'multicolor'];
export const storageKey = 'tripo-workbench-tools-v1';
export const slotHeight = 74;

export function readTools(): ToolId[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (Array.isArray(saved)) {
      const known = saved.filter((id): id is ToolId => typeof id === 'string' && Object.hasOwn(tools, id));
      if (!saved.length || known.length) return [...new Set(known)];
    }
  } catch { /* The workbench also runs with browser storage disabled. */ }
  return [...defaultTools];
}

export function insertAt(order: ToolId[], id: ToolId, index: number) {
  const next = order.filter(key => key !== id);
  next.splice(Math.max(0, Math.min(index, next.length)), 0, id);
  return next;
}

// The rail's own coordinate system never includes a moving button's
// transform. Leave a small dead zone on either side of each midpoint.
export function insertionIndex(y: number, count: number, previous: number | null) {
  if (previous !== null && Math.abs(y - previous * slotHeight) <= slotHeight / 2 + 5) return previous;
  return Math.max(0, Math.min(Math.round(y / slotHeight), count));
}
