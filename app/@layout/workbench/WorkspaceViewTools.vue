<script setup lang="ts">
import { useLocale } from '~/@base/locale';

defineProps<{ faces: number; vertices: number; reference?: string }>();
const { t } = useLocale();
const tools = [
  { name: 'Lighting', path: 'M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2', sphere: '' },
  { name: 'Wireframe', path: 'M3 8h18M3 16h18M12 2c-7 5-7 15 0 20 7-5 7-15 0-20ZM2 12h20', sphere: 'wire' },
  { name: 'Solid', path: '', sphere: 'solid' },
  { name: 'Material', path: '', sphere: 'metal' },
  { name: 'Texture', path: '', sphere: 'color' },
  { name: 'Capture', path: 'M3 7h5l2-3h4l2 3h5v14H3ZM8 14a4 4 0 1 0 8 0 4 4 0 0 0-8 0Z', sphere: '' },
  { name: 'Grid', path: 'M6 3v18M15 3v10M3 6h18M3 15h10m3 2h6m-3-3v6', sphere: '' },
];
</script>
<template>
  <div class="workspace-view-tools">
    <div class="workspace-info-stack">
      <dl class="workspace-model-info" :aria-label="t('Model information', '模型信息')">
        <div><dt>{{ t('Topology', '拓扑') }}</dt><dd>{{ t('Triangle', '三角面') }}</dd></div>
        <div><dt>{{ t('Faces', '面数') }}</dt><dd>{{ faces.toLocaleString('en-US') }}</dd></div>
        <div><dt>{{ t('Vertices', '顶点数') }}</dt><dd>{{ vertices.toLocaleString('en-US') }}</dd></div>
      </dl>
      <div v-if="reference" class="model-reference" tabindex="0">
        <img :src="reference" :alt="t('Model reference', '模型参考图')" draggable="false">
        <img class="reference-preview" :src="reference" alt="" draggable="false">
      </div>
      <slot />
    </div>
    <div class="workspace-material-rail" aria-label="Viewport appearance">
      <template v-for="(tool, index) in tools" :key="tool.name">
        <i v-if="[1, 5, 6].includes(index)" class="rail-separator" />
        <button type="button" disabled :aria-label="tool.name" :title="tool.name">
          <span v-if="tool.sphere && tool.sphere !== 'wire'" class="material-sphere" :class="tool.sphere" />
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><circle v-if="index < 2" cx="12" cy="12" :r="index === 0 ? 6 : 10" /><path :d="tool.path" /></svg>
        </button>
      </template>
    </div>
  </div>
</template>
<style scoped>
.workspace-view-tools {
  position:absolute;
  z-index:4;
  inset:0 12px 12px;
  pointer-events:none;
  display:flex;
  align-items:flex-start;
  gap:12px;
}
.workspace-info-stack {
  position:relative;
  min-width:0;
  flex:1;
  height:100%;
  display:flex;
  flex-direction:column;
  align-items:flex-start;
  gap:9px;
}
.workspace-model-info {
  flex:none;
  width:130px;
  margin:0;
  padding:12px;
  display:grid;
  gap:12px;
  border-radius:14px;
  background:#1d1e22;
  font-size:12px;
  line-height:16px;
  font-variant-numeric:tabular-nums;
}
.workspace-model-info > div { display:flex; justify-content:space-between; gap:4px }
.workspace-model-info dt { color:#999 }
.workspace-model-info dd { margin:0; color:#e5e5e9; white-space:nowrap }
.model-reference {
  position:relative; flex:none; width:64px; height:66px; padding:12px;
  pointer-events:auto; border-radius:14px; background:#1d1e22;
}
.model-reference:focus-visible { outline:2px solid var(--yellow); outline-offset:2px }
.model-reference img { display:block; object-fit:contain; border-radius:10px }
.model-reference img:first-child { width:100%; height:100%; background:#0c0d10 }
.reference-preview {
  position:absolute; z-index:1; top:0; left:calc(100% + 8px); width:min(216px, 42cqw, 45vh);
  aspect-ratio:1; padding:5px; background:#1d1e22; box-shadow:0 6px 24px #0005;
  pointer-events:none; visibility:hidden; opacity:0; transform:translateX(-4px);
  transition:opacity .14s, transform .14s, visibility .14s;
}
.model-reference:is(:hover,:focus-visible) .reference-preview { visibility:visible; opacity:1; transform:none }
@media (prefers-reduced-motion:reduce) { .reference-preview { transition:none } }
.workspace-material-rail{width:48px;padding:12px 0;display:flex;flex-direction:column;align-items:center;gap:9px;border-radius:26px;background:#1d1e22;pointer-events:auto}.workspace-material-rail button{display:grid;place-items:center;width:32px;height:31px;padding:7px;opacity:1;cursor:default;color:#ececef}.workspace-material-rail svg{width:18px;height:18px}.rail-separator{width:12px;height:1px;background:#ffffff1a;margin:1px 0}.material-sphere{width:15px;height:15px;border-radius:50%}.solid{background:radial-gradient(circle at 30% 26%,#fff,#b0b0b3 48%,#4c4d52 85%)}.metal{background:conic-gradient(from 25deg,#666,#f4f4f4,#333,#aaa,#eee,#444,#aaa,#666);box-shadow:inset -2px -2px 4px #0006}.color{background:radial-gradient(circle at 26% 20%,#c9ffff,transparent 58%),conic-gradient(#4b84ff,#db28bb,#5c38df,#31c4e7,#4b84ff)}
@container (max-width:640px) {
  .workspace-view-tools { inset-inline:8px; gap:8px }
  .workspace-model-info { width:112px; font-size:10px; padding:9px; gap:5px }
}
@media (max-height:720px) {
  .workspace-info-stack { gap:8px }
  .model-reference { width:56px; height:56px; padding:8px }
}
</style>
