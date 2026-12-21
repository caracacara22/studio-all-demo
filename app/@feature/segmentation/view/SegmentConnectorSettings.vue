<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '~/@base/locale';
import type { ConnectorController, ConnectorParams } from '../connectors';

const props = defineProps<{ tool: ConnectorController; disabled: boolean }>();
const { t } = useLocale();
const shapes = [
  { id: 'square-tapered', name: 'Square', zh: '方形' },
  { id: 'round-tapered', name: 'Round', zh: '圆形' },
] as const;
const sliders = computed(() => {
  const settings = props.tool.adjustments;
  if (!settings) return [];
  return [
    { key: 'area', label: t('Area', '面积'), digits: 2, ...settings.area },
    { key: 'height', label: t('Height', '高度'), digits: 1, ...settings.height },
  ] as const;
});

function setShape(shape: ConnectorParams['shape']) {
  props.tool.update({ shape });
  props.tool.save();
}
function flip() {
  props.tool.swap();
  props.tool.save();
}
</script>

<template>
  <section class="connector-settings" :aria-label="t('Connectors', '连接件')">
    <button
      class="select-all" type="button" :aria-pressed="tool.allSelected"
      :disabled="disabled || !tool.items.length || (tool.items.length === 1 && !!tool.draft)" @click="tool.toggleSelectAll()"
    >
      {{ t('Select all', '全选') }}
      <svg v-if="tool.allSelected" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3.2 3.2L13 4.5" /></svg>
    </button>

    <Transition name="connector-panel">
      <section v-if="tool.draft" class="connector-panel" :aria-label="t('Connector settings', '连接件设置')">
        <span>{{ t('Shape', '形状') }}</span>
        <div class="shapes" role="group" :aria-label="t('Connector shape', '连接件形状')">
          <button v-for="shape in shapes" :key="shape.id" type="button" :aria-pressed="tool.selectedShape === shape.id" :disabled="disabled" @click="setShape(shape.id)">
            <svg v-if="shape.id === 'square-tapered'" viewBox="0 0 64 40" aria-hidden="true">
              <path fill="#aaa" d="M18 7 39 12 40 39 7 30Z" />
              <path fill="#777" d="M39 12 47 6 55 32 40 39Z" />
              <path fill="#686868" stroke="#aaa" stroke-width=".8" d="M18 7 26 2 47 6 39 12Z" />
            </svg>
            <svg v-else viewBox="0 0 64 40" aria-hidden="true">
              <path fill="#aaa" d="M19 10 10 30c0 4 10 8 22 8s22-4 22-8l-9-20Z" />
              <ellipse fill="#777" stroke="#aaa" cx="32" cy="10" rx="13" ry="5.5" />
            </svg>
            {{ t(shape.name, shape.zh) }}
          </button>
        </div>
        <label v-for="slider in sliders" :key="slider.key" class="slider">
          <span>{{ slider.label }}</span>
          <input
            type="range" :aria-label="slider.label" :disabled="disabled || slider.max <= slider.min"
            :min="slider.min" :max="slider.max" :step="slider.step" :value="slider.value"
            :aria-valuetext="slider.mixed ? t('Mixed', '多个值') : undefined"
            :style="{ '--fill': Math.max(0, Math.min(1, (slider.value - slider.min) / (slider.max - slider.min || 1))) * 100 + '%' }"
            @input="tool.adjust(slider.key, ($event.target as HTMLInputElement).valueAsNumber)"
            @change="tool.save()"
          >
          <output>{{ slider.mixed ? '—' : slider.value.toFixed(slider.digits) }}</output>
        </label>
        <button class="flip-direction" type="button" :aria-pressed="tool.flipped" :disabled="disabled" @click="flip">
          {{ t('Flip direction', '翻转方向') }}
          <span class="flip-track" aria-hidden="true" />
        </button>
      </section>
    </Transition>
  </section>
</template>

<style scoped>
.connector-settings { color:#f2f2f2; font-size:12px; line-height:17px }
button { padding:0 }
.select-all,.flip-direction {
  display:flex; align-items:center; justify-content:space-between; width:100%;
  transition:background .16s, color .16s, box-shadow .16s;
}
.select-all { height:40px; padding:0 12px; background:#2e2f32; border-radius:14px }
.select-all:enabled:hover { background:#353639 }
.select-all[aria-pressed=true] { color:var(--yellow); box-shadow:inset 0 0 0 1px var(--yellow); background:#343127 }
.select-all svg { width:16px; height:16px; stroke:currentColor; stroke-width:1.8; fill:none; stroke-linecap:round; stroke-linejoin:round }
.flip-direction { height:28px; margin-block:-8px -6px }
.flip-track {
  display:flex; align-items:center; width:30px; height:16px; padding:0 2px;
  border:1px solid #ffffff20; border-radius:9px; transition:background .16s,border-color .16s;
}
.flip-track::after { content:''; width:10px; height:10px; border-radius:50%; background:#999; transition:transform .16s, background .16s }
.flip-direction:hover:enabled .flip-track { border-color:#ffffff60 }
.flip-direction[aria-pressed=true] .flip-track { background:var(--yellow); border-color:var(--yellow) }
.flip-direction[aria-pressed=true] .flip-track::after { transform:translateX(14px); background:#222 }
.flip-direction[aria-pressed=mixed] .flip-track::after { transform:translateX(7px); background:var(--yellow) }
.connector-panel { display:grid; gap:16px; margin-top:16px }
.connector-panel-enter-active,.connector-panel-leave-active { transition:opacity .16s, transform .16s ease-out }
.connector-panel-leave-active { pointer-events:none }
.connector-panel-enter-from,.connector-panel-leave-to { opacity:0; transform:translateY(-4px) }
.shapes { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px }
.shapes button {
  display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px;
  height:82px; border:1px solid #ffffff1a; border-radius:12px; background:#292a2e;
  color:#aaa; font-weight:500; transition:border-color .15s, background .15s, color .15s;
}
.shapes button:hover:enabled { border-color:#ffffff52 }
.shapes button[aria-pressed=true],.shapes button[aria-pressed=true]:hover { border-color:var(--yellow); background:#2d2c28; color:#ffdf63 }
.shapes svg { width:64px; height:40px }
.slider { display:grid; grid-template-columns:minmax(0,1fr) 44px; align-items:center; gap:10px 11px }
.slider span { grid-column:1/-1 }
.slider output { text-align:right; font-variant-numeric:tabular-nums }
.slider input {
  appearance:none; width:100%; min-width:0; height:18px; padding:0; margin:0; cursor:pointer;
  --track:linear-gradient(to right,#d4d4d5 var(--fill),#313235 var(--fill));
  background:none;
}
.slider input::-webkit-slider-runnable-track {
  height:4px; border-radius:2px; background:var(--track);
}
.slider input::-webkit-slider-thumb {
  appearance:none; margin-top:-6px; width:16px; height:16px; border:1.5px solid #f2f2f2; border-radius:50%; background:#16171b;
}
.slider input::-moz-range-track {
  height:4px; border-radius:2px; background:var(--track);
}
.slider input::-moz-range-thumb {
  box-sizing:border-box; width:16px; height:16px; border:1.5px solid #f2f2f2; border-radius:50%; background:#16171b;
}
@media (prefers-reduced-motion:reduce) {
  .connector-panel-enter-active,.connector-panel-leave-active,.flip-direction,.flip-track,.flip-track::after,.shapes button,.select-all { transition:none }
}
</style>
