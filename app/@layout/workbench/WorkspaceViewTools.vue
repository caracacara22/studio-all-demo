<script setup lang="ts">
defineProps<{ faces: number; vertices: number }>();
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
    <dl class="workspace-model-info" aria-label="Model information">
      <div><dt>Topology</dt><dd>Triangle</dd></div>
      <div><dt>Faces</dt><dd>{{ faces.toLocaleString('en-US') }}</dd></div>
      <div><dt>Vertices</dt><dd>{{ vertices.toLocaleString('en-US') }}</dd></div>
    </dl>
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
.workspace-info-stack{display:flex;flex-direction:column;gap:12px;min-height:0;max-height:100%}.workspace-model-info{flex:none}.workspace-info-stack> :slotted(*){pointer-events:auto}
.workspace-view-tools{position:absolute;z-index:4;right:12px;top:0;bottom:12px;display:flex;align-items:flex-start;gap:12px;pointer-events:none}.workspace-model-info{width:130px;padding:13px 12px;border-radius:16px;background:#1d1e22;display:grid;gap:15px;font-size:12px;font-variant-numeric:tabular-nums}.workspace-model-info>div{display:flex;justify-content:space-between;gap:10px}.workspace-model-info dt{color:#999}.workspace-model-info dd{color:#e5e5e9}.workspace-material-rail{width:48px;padding:12px 0;display:flex;flex-direction:column;align-items:center;gap:9px;border-radius:26px;background:#1d1e22;pointer-events:auto}.workspace-material-rail button{display:grid;place-items:center;width:32px;height:31px;padding:7px;opacity:1;cursor:default;color:#ececef}.workspace-material-rail svg{width:18px;height:18px}.rail-separator{width:12px;height:1px;background:#ffffff1a;margin:1px 0}.material-sphere{width:15px;height:15px;border-radius:50%}.solid{background:radial-gradient(circle at 30% 26%,#fff,#b0b0b3 48%,#4c4d52 85%)}.metal{background:conic-gradient(from 25deg,#666,#f4f4f4,#333,#aaa,#eee,#444,#aaa,#666);box-shadow:inset -2px -2px 4px #0006}.color{background:radial-gradient(circle at 26% 20%,#c9ffff,transparent 58%),conic-gradient(#4b84ff,#db28bb,#5c38df,#31c4e7,#4b84ff)}
@media(max-width:1000px){.workspace-model-info{width:118px;font-size:10px}.workspace-view-tools{gap:8px;right:8px}}
</style>
