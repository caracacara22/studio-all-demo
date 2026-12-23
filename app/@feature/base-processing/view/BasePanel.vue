<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@tripo3d/design';
import { useLocale } from '~/@base/locale';
import type { BaseShape } from '~/@engine/base-processing';
import type { BaseProcessingController } from '../index';
import BaseBottomView from './BaseBottomView.vue';
import BaseChoiceCard from './BaseChoiceCard.vue';
const props = defineProps<{ tool: BaseProcessingController }>();
const tool = props.tool;
const { t } = useLocale();
const stats = computed(() => tool.result?.stats);
const fixed = (v: number) => Number(v.toFixed(2));
const categories = ['Basic', 'Display', 'Fantasy', 'Nature'] as const;
type PresetShape = Exclude<BaseShape, 'custom'>;
const styleNames: Record<PresetShape, [string, string]> = {
  round: ['Round', '圆形'], square: ['Square', '方形'], hexagon: ['Hexagon', '六边形'],
  'black-disc': ['Disc', '圆盘'], 'white-cloud': ['Cloud', '云朵'],
};
const categoryNames: Record<typeof categories[number], string> = { Basic: '基础', Display: '展示', Fantasy: '奇幻', Nature: '自然' };
// These categories deliberately reuse the bundled styles until more assets are available.
const styles: Record<typeof categories[number], PresetShape[]> = {
  Basic: ['round', 'white-cloud', 'square', 'hexagon'], Display: ['black-disc', 'square', 'round', 'white-cloud'],
  Fantasy: ['hexagon', 'black-disc', 'white-cloud', 'round'], Nature: ['white-cloud', 'round', 'black-disc', 'hexagon'],
};
const panel = useTemplateRef<HTMLElement>('panel');
const presetList = useTemplateRef<HTMLElement>('presetList');
const shownPreset = computed(() => tool.lastPresetBase);
const presetActive = computed(() => !tool.generatedBaseActive && tool.baseShape !== 'custom');
const resultNumber = computed(() => String(tool.generatedBase?.number ?? 0).padStart(2, '0'));
type PresetGroup = typeof categories[number];
const presetGroup = ref<PresetGroup>();
const activePresetGroup = computed(() => presetGroup.value && styles[presetGroup.value].includes(shownPreset.value)
  ? presetGroup.value : categories.find(group => styles[group].includes(shownPreset.value)));
function choosePreset(shape: PresetShape, group?: PresetGroup) {
  if (group) presetGroup.value = group;
  void tool.setBaseShape(shape);
}
function focusSelectedPreset(event: Event) {
  const selected = presetList.value?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
  if (!selected) return;
  event.preventDefault();
  selected.focus({ preventScroll: true });
  selected.scrollIntoView({ block: 'nearest' });
}
const directionAxes = ['x', 'y', 'z'] as const;
const upload = useTemplateRef<HTMLInputElement>('upload');
const presetsOpen = ref(false);
const uploadedSize = computed(() => {
  const bytes = tool.customBaseSize;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
});
const promptInput = useTemplateRef<HTMLTextAreaElement>('promptInput');
function clearPrompt() {
  tool.basePrompt = '';
  promptInput.value?.focus({ preventScroll: true });
}
async function uploadBase(event: Event) {
  const input = event.target as HTMLInputElement, files = Array.from(input.files ?? []); input.value = '';
  if (!files.length) return;
  await tool.importCustomBase(files);
}
watch(() => [tool.mode, tool.busy, tool.source], () => { presetsOpen.value = false; });
</script>
<template>
  <section id="base-processing-panel" ref="panel" class="studio-left-panel base-panel" :aria-label="t('Base Processing', '底面处理')">
    <nav class="base-mode-tabs" role="tablist" :aria-label="t('Base operation', '底面操作')">
      <button id="base-add-tab" type="button" role="tab" aria-controls="base-add-content" :aria-selected="tool.mode === 'add'" :class="{ active: tool.mode === 'add' }" :disabled="tool.busy" @click="tool.setMode('add')">{{ t('Add Base', '添加底座') }}</button>
      <button id="base-flatten-tab" type="button" role="tab" aria-controls="base-flatten-content" :aria-selected="tool.mode === 'flatten'" :class="{ active: tool.mode === 'flatten' }" :disabled="tool.busy" @click="tool.setMode('flatten')">{{ t('Flatten', '切平') }}</button>
    </nav>
    <div :key="tool.mode" class="base-scroll">
      <div v-if="tool.mode === 'flatten'" id="base-flatten-content" role="tabpanel" aria-labelledby="base-flatten-tab">
        <div class="base-bottom-slot"><BaseBottomView :tool="tool" /></div>
        <fieldset :disabled="tool.busy || !tool.source">
          <section class="base-control-section base-direction-section">
            <h2 class="base-section-title">{{ t('Cut direction', '切割方向') }}</h2>
            <div class="base-direction-buttons" role="group" :aria-label="t('Cut direction', '切割方向')">
              <button v-for="axis in directionAxes" :key="axis" type="button" :class="{ active: tool.direction === axis }" :aria-pressed="tool.direction === axis" :title="t('Plane normal along ', '切面法线沿 ') + axis.toUpperCase()" @click="tool.setDirection(axis)">{{ axis.toUpperCase() }}</button>
            </div>
            <label class="base-toggle"><span>{{ t('Reverse retained side', '翻转保留侧') }}</span><input v-model="tool.flip" type="checkbox" role="switch"></label>
            <p v-if="tool.empty" class="base-warning">{{ t('Nothing remains. Move the cut plane or reverse the retained side.', '未保留任何部分，请移动切平面或翻转保留侧。') }}</p>
          </section>
        </fieldset>
        <details v-if="stats" class="base-results">
          <summary>{{ tool.issues ? t('Result · Needs review', '处理结果 · 需要检查') : t('Result · Basic checks passed', '处理结果 · 基础检查通过') }}</summary>
          <dl><div><dt>{{ t('Removed faces', '完全移除面数') }}</dt><dd>{{ stats.removedFaces.toLocaleString() }}</dd></div><div><dt>{{ t('Split faces', '切开面数') }}</dt><dd>{{ stats.splitFaces.toLocaleString() }}</dd></div><div><dt>{{ t('New cap faces', '新增封口面数') }}</dt><dd>{{ stats.capFaces.toLocaleString() }}</dd></div><div><dt>{{ t('Open edges', '开放边') }}</dt><dd>{{ stats.boundary }}</dd></div><div><dt>{{ t('Non-manifold edges', '非流形边') }}</dt><dd>{{ stats.nonManifold }}</dd></div><div><dt>{{ t('Winding / degenerate / duplicate', '朝向 / 退化 / 重复') }}</dt><dd>{{ stats.winding }} / {{ stats.degenerate }} / {{ stats.duplicates }}</dd></div><div v-if="stats.capFaces"><dt>{{ t('Cap deviation', '底面平整误差') }}</dt><dd>{{ stats.capDeviation * tool.scale < 0.001 ? '< 0.001' : fixed(stats.capDeviation * tool.scale) }} mm</dd></div></dl>
        </details>
      </div>
      <fieldset v-else id="base-add-content" role="tabpanel" aria-labelledby="base-add-tab" :disabled="tool.busy || !tool.source">
        <section class="base-create">
          <label class="base-section-title" for="base-prompt">{{ t('Create Base', '创建底座') }}</label>
          <div class="base-create-card">
            <div class="base-prompt-box">
              <textarea
                id="base-prompt" ref="promptInput" v-model="tool.basePrompt"
                :placeholder="t('Describe the base you want to add...', '描述你想添加的底座…')"
                @keydown.stop @keyup.stop
              />
              <button
                type="button" class="base-prompt-reset" :aria-label="t('Reset description', '清空底座描述')"
                :title="t('Reset description', '清空底座描述')" @click="clearPrompt"
              >
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3.5 4v5h5M4 8.5a6.5 6.5 0 1 1 1.1 5.7" />
                </svg>
              </button>
            </div>
            <button type="button" class="base-primary base-generate" :aria-busy="tool.baseGenerating"
              :disabled="tool.baseGenerating || tool.customBaseLoading || tool.baseAssetLoading" @click="tool.generateBase"
            >
              <span v-if="tool.baseGenerating" class="base-generating" role="status">{{ t('Generating…', '生成中…') }}</span>
              <template v-else>{{ t('Generate Base', '生成底座') }}</template>
              <span v-if="!tool.baseGenerating" class="base-credits" aria-hidden="true">
                <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="currentColor" /><path d="M8 3 5 8h3l-1 5 4-6H8l2-4Z" fill="#f2f2f2" /></svg>10
              </span>
            </button>
          </div>
          <p v-if="tool.baseGenerationFailed" class="base-warning" role="alert">{{ t('Could not generate the base. Try again.', '底座生成失败，请重试。') }}</p>
          <Transition name="base-result">
            <div v-if="tool.generatedBase" class="base-generated-result">
              <BaseChoiceCard :shape="tool.generatedBase.shape" :label="t('Custom base ', '自定义底座 ') + resultNumber"
                :selected="tool.generatedBaseActive" @click="tool.selectGeneratedBase"
              />
            </div>
          </Transition>
        </section>
        <section class="base-style-section">
          <Popover v-model:open="presetsOpen">
            <PopoverTrigger as-child>
              <button type="button" class="base-preset-trigger" :disabled="tool.busy || !tool.source">
                {{ t('Preset Base', '预设底座') }}
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>
              </button>
            </PopoverTrigger>
            <PopoverContent class="base-preset-popover" :reference="panel ?? undefined" side="right" align="start"
              :align-offset="206" :side-offset="8" :collision-padding="12" :avoid-collisions="true" :prioritize-position="true"
              :side-flip="false" :align-flip="false" hide-when-detached :aria-label="t('Choose preset base', '选择预设底座')"
              @open-auto-focus="focusSelectedPreset"
            >
              <header class="base-preset-header">
                <h2>{{ t('Choose preset base', '选择预设底座') }}</h2>
                <PopoverClose as-child>
                  <button type="button" :aria-label="t('Close', '关闭')">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" /></svg>
                  </button>
                </PopoverClose>
              </header>
              <div ref="presetList" class="base-preset-groups">
                <section v-for="category in categories" :key="category">
                  <h3>{{ t(category, categoryNames[category]) }}</h3>
                  <div class="base-styles" role="group" :aria-label="t(category, categoryNames[category])">
                    <BaseChoiceCard v-for="shape in styles[category]" :key="shape"
                      tile :shape="shape" :label="t(...styleNames[shape])"
                      :selected="presetActive && shownPreset === shape && activePresetGroup === category"
                      :disabled="tool.busy || !tool.source" @click="choosePreset(shape, category)"
                    />
                  </div>
                </section>
              </div>
            </PopoverContent>
          </Popover>
          <BaseChoiceCard :shape="shownPreset" :label="t(...styleNames[shownPreset])"
            :selected="presetActive" @click="choosePreset(shownPreset)"
          />
          <BaseChoiceCard v-if="tool.customBase" class="base-uploaded-choice" shape="custom" :label="tool.customBaseName"
            :detail="uploadedSize" :selected="tool.baseShape === 'custom'" :disabled="tool.customBaseLoading"
            @click="tool.setBaseShape('custom')"
          />
          <button type="button" class="base-upload" :disabled="tool.customBaseLoading || tool.baseAssetLoading" :aria-busy="tool.customBaseLoading"
            :title="t('GLB, FBX, OBJ or STL · Up to 150 MB', 'GLB、FBX、OBJ 或 STL · 最大 150 MB')"
            @click="presetsOpen = false; upload?.click()"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="m10 2 6 6h-4v6H8V8H4ZM4 17h12v1H4Z" /></svg>
            {{ tool.customBaseLoading ? t('Loading base…', '正在加载底座…') : tool.customBase ? t('Replace Custom Base', '替换自定义底座') : t('Upload Custom Base', '上传自定义底座') }}
          </button>
          <input ref="upload" class="hidden-input" type="file" multiple accept=".glb,.fbx,.obj,.stl,.png,.jpg,.jpeg,.webp,.tga,.bmp" @change="uploadBase">
          <p v-if="tool.customBaseError" class="base-warning" role="alert">{{ tool.customBaseError }}</p>
          <div v-if="tool.baseAssetLoading" class="base-processing-status" role="status"><i />{{ t('Loading base…', '正在加载底座…') }}</div>
          <div v-if="tool.baseAssetError" class="base-warning" role="alert"><p>{{ t('Could not load the base.', '底座加载失败。') }}</p><button type="button" class="base-retry" @click="tool.retryBaseAsset()">{{ t('Retry', '重试') }}</button></div>
        </section>
      </fieldset>
      <p v-if="tool.failure" class="base-warning" role="alert">{{ tool.failure }}</p>
    </div>
    <footer>
      <template v-if="tool.busy"><div class="base-processing-status" role="status"><i />{{ tool.mode === 'add' ? t('Joining text to base…', '正在连接文字与底座…') : t('Cutting and checking…', '正在裁切与检查…') }}</div><button type="button" class="base-upload" @click="tool.cancel">{{ t('Cancel', '取消') }}</button></template>
      <button v-else type="button" class="base-primary" :disabled="tool.mode === 'flatten' ? !tool.source || tool.empty : tool.baseGenerating || !tool.baseReady || !tool.textReady" @click="tool.apply"><span>{{ tool.mode === 'flatten' ? t('Apply Cut', '应用裁切') : tool.baseAdded ? t('Base Added', '底座已添加') : t('Add Base', '添加底座') }}</span><span class="base-credits" aria-hidden="true"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="currentColor" /><path d="M8 3 5 8h3l-1 5 4-6H8l2-4Z" fill="#f9cf00" /></svg>10</span></button>
    </footer>
  </section>
</template>
<style scoped>
#base-add-content { width: 100%; max-width: 224px; margin-inline: auto; }
#base-add-content .base-style-section { min-width: 0; }
.base-panel:has(#base-add-content) footer { padding-bottom: 12px; }
.base-create { padding: 0 0 12px; }
.base-create > .base-section-title { line-height: 20px; }
.base-create-card {
  display:grid; grid-template-columns:minmax(0,1fr); gap:12px; padding:12px; border-radius:16px;
  background:#323338; box-shadow:inset 0 0 0 1px #ffffff0d;
}
.base-create-card .base-generate { background:#f2f2f2; transition:background .15s; }
.base-create-card .base-generate:hover:enabled { background:#fff; }
.base-generate[aria-busy=true] { opacity:.85; cursor:progress; }
.base-generating { display:flex; align-items:center; gap:8px; }
.base-generating::before {
  content:""; width:14px; height:14px; border-radius:50%; border:2px solid #0002; border-top-color:currentColor;
  animation:base-spin .8s linear infinite;
}
.base-generated-result { padding-top:12px; }
.base-result-enter-active { overflow:hidden; transition:height .2s ease,opacity .16s ease; height:82px; }
.base-result-enter-from { height:0; opacity:0; }
@media (prefers-reduced-motion:reduce) {
  .base-result-enter-active { transition:none; }
  .base-generating::before { animation:none; }
}
.base-prompt-box {
  display: flex; flex-direction: column; gap: 8px; width: 100%; height: 200px;
  padding: 12px; border-radius: 12px; background: var(--gray-1); transition: box-shadow .15s;
}
.base-prompt-box:focus-within { box-shadow: inset 0 0 0 1px #ffffff24; }
.base-prompt-box textarea {
  flex: 1; width: 100%; min-height: 0; resize: none; padding: 0; border: 0; outline: none;
  background: transparent; color: inherit; font: inherit; line-height: 16px; scrollbar-width: thin;
}
.base-prompt-box textarea::placeholder { color: #777980; }
.base-prompt-reset {
  align-self: flex-end; display: grid; place-items: center; flex: none; width: 32px; height: 32px;
  padding: 0; border-radius: 50%; background: #ffffff0d; color: #f2f2f2; transition: background .15s;
}
.base-prompt-reset:hover:enabled { background: #ffffff1a; }
.base-prompt-reset svg { width: 16px; height: 16px; }
.base-panel{background:#26272c;color:#f2f2f2;font-size:12px;border-radius:0 0 20px 0}.base-mode-tabs{display:flex;margin:16px 12px;height:32px;border-radius:99px;background:#303136;flex:none}.base-mode-tabs button{flex:1;border-radius:99px;color:#f2f2f2;font-size:12px}.base-mode-tabs button.active{background:#f2f2f2;color:#080808;font-weight:500}.base-scroll{min-height:0;overflow:auto;padding:0 12px 20px;flex:1;scrollbar-width:thin;scrollbar-color:#45464b transparent}.base-panel fieldset{padding:0;border:0;margin:0;min-width:0}.base-panel fieldset:disabled{opacity:.5}.base-section-title{display:block;font-size:12px;font-weight:400;margin:0 0 16px;line-height:18px}.base-control-section{margin-top:20px}.base-direction-section{margin-top:20px}.base-direction-buttons{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.base-direction-buttons button{height:32px;border:1px solid #ffffff1a;border-radius:8px;background:#303136;color:#b8bac4;font-size:12px;font-weight:500}.base-direction-buttons button:hover:enabled{border-color:#ffffff40;color:#f2f2f2}.base-direction-buttons button.active{border-color:#5843e7;background:#5843e7;color:#fff}.base-toggle{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:18px;line-height:20px}.base-toggle input{appearance:none;width:30px;height:16px;margin:0;border:1px solid #ffffff1a;border-radius:99px;background:#303136;cursor:pointer;flex:none}.base-toggle input:before{content:'';display:block;width:10px;height:10px;border-radius:50%;background:#999;margin:2px;transition:transform .15s}.base-toggle input:checked:before{transform:translateX(14px);background:#f2f2f2}.base-bottom-slot :deep(.base-bottom){position:relative;inset:auto;width:100%;border:0;border-radius:16px;box-shadow:none;background:#2b2c31}.base-bottom-slot :deep(.base-bottom header){height:32px;padding:0 12px;border:0;color:#f2f2f2;font-size:12px}.base-bottom-slot :deep(.base-bottom-key){color:#f2f2f2;font-size:12px}.base-bottom-slot :deep(.base-bottom-key i){width:8px;height:8px;background:#f9cf00}.base-bottom-slot :deep(.base-bottom-canvas){height:auto;aspect-ratio:1;border-radius:16px;overflow:hidden;border:1px solid #ffffff0a}.base-upload{display:flex;justify-content:center;align-items:center;gap:6px;width:100%;height:40px;margin-top:12px;border:1px solid #ffffff1a;border-radius:12px;font-size:12px;color:#f2f2f2}.base-upload:hover:enabled{background:#ffffff06}.base-upload svg{width:16px;height:16px}.base-panel footer{padding:16px 12px 18px;flex:none}.base-primary{width:100%;height:40px;display:flex;justify-content:center;align-items:center;gap:8px;border-radius:99px;background:#f9cf00;color:#080808;font-size:14px;font-weight:600}.base-primary:hover:enabled{background:#ffdc32}.base-credits{display:flex;align-items:center;gap:3px}.base-credits svg{width:16px;height:16px}.base-warning{font-size:11px;line-height:1.6;color:#e8bd70;margin-top:10px}.base-retry{color:#c6bcff;text-decoration:underline;margin-top:6px}.base-results{margin-top:20px;font-size:10px;color:#b4b7c0}.base-results summary{cursor:pointer}.base-results dl{display:grid;gap:7px;margin-top:12px}.base-results dl div{display:flex;justify-content:space-between;gap:8px}.base-processing-status{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:11px;color:#b4b7c0}.base-processing-status i{width:12px;height:12px;border:2px solid #ffffff20;border-top-color:#f2f2f2;border-radius:50%;animation:base-spin .8s linear infinite}@keyframes base-spin{to{transform:rotate(360deg)}}
.base-preset-trigger {
  display:flex; align-items:center; justify-content:space-between; width:100%; height:30px;
  margin-bottom:10px; padding:0 2px 0 0; text-align:left; border-radius:6px;
}
.base-preset-trigger svg { width:14px; height:14px; transition:transform .15s; }
.base-preset-trigger:is(:hover:enabled,[data-state=open]) { color:#d4caff; }
.base-preset-trigger[data-state=open] svg { transform:translateX(2px); }
.base-uploaded-choice { margin-top:12px; }
:global(.base-preset-popover) {
  display:flex; flex-direction:column; width:min(248px,calc(100vw - 24px));
  height:min(480px,var(--reka-popover-content-available-height,calc(100dvh - 24px)));
  padding:12px; border-radius:16px; background:#26272c; color:#f2f2f2; box-shadow:0 10px 32px #0006;
}
.base-preset-header { display:flex; align-items:center; justify-content:space-between; flex:none; margin:-4px -4px 8px 0; }
.base-preset-header h2,.base-preset-groups h3 { margin:0; font-size:12px; font-weight:400; }
.base-preset-header button { display:grid; place-items:center; width:24px; height:24px; padding:0; color:#b4b5bd; border-radius:6px; }
.base-preset-header button:hover { background:#ffffff12; color:#fff; }
.base-preset-header svg { width:15px; height:15px; }
.base-preset-groups { flex:1; min-height:0; overflow:auto; overscroll-behavior:contain; padding:2px; margin:-2px; scrollbar-width:thin; }
.base-preset-groups section+section { margin-top:12px; }
.base-preset-groups h3 { display:table; margin-bottom:12px; padding:5px 12px; line-height:18px; border-radius:99px; background:#303136; }
.base-styles { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px 8px; }
</style>
