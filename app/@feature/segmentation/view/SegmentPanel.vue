<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useLocale } from '~/@base/locale';
import { useWorkspace } from '~/@feature/workspace';
import SegmentConnectorSettings from './SegmentConnectorSettings.vue';
import { suggestedPrompt } from '../reference';
import type { SegmentationController } from '../use-segmentation';
const { t, tr } = useLocale();
const props = defineProps<{ seg: SegmentationController }>();
const studio = useWorkspace();
const hasResult = computed(() => !!props.seg.displayPlan);
const mode = ref<'parts' | 'colors'>(props.seg.mode);
const initialBrief = () => props.seg.options.prompt || (props.seg.farmerDemo ? '' : suggestedPrompt(props.seg.mode));
const brief = ref(initialBrief());
const customDetection = ref(false);
let detectTimer: number | undefined;
function cancelDetect() {
  if (detectTimer !== undefined) window.clearTimeout(detectTimer);
  detectTimer = undefined;
  customDetection.value = false;
}
onBeforeUnmount(cancelDetect);
watch(() => studio.content?.id, () => {
  mode.value = props.seg.mode;
  brief.value = initialBrief();
  cancelDetect();
}, { flush: 'post' });
const detailLevels = [
  { id: 'coarse', name: 'Low', zh: '粗略', description: 'Simple, 3–6 parts', descriptionZh: '简单，3–6 个部件' },
  { id: 'standard', name: 'Medium', zh: '标准', description: 'Balanced, 6–15 parts', descriptionZh: '均衡，6–15 个部件' },
  { id: 'fine', name: 'High', zh: '精细', description: 'Most detailed, 15+ parts', descriptionZh: '最精细，15+ 个部件' },
] as const;
const splitBlocked = computed(() => props.seg.locked || props.seg.editing || !studio.content);
function startDetect() {
  if (customDetection.value || splitBlocked.value) return;
  customDetection.value = true;
  detectTimer = window.setTimeout(() => {
    detectTimer = undefined;
    if (!studio.content || splitBlocked.value) { customDetection.value = false; return; }
    if (props.seg.farmerDemo) {
      brief.value = mode.value === 'parts'
        ? t('Separate the hat, head, torso, arms, legs, and boots into individual parts.', '将帽子、头部、躯干、手臂、腿部和靴子拆成独立部件。')
        : t('Group the model by its main colors and keep each color area together.', '按模型的主要颜色分组，保持同色区域完整。');
      customDetection.value = false;
      return;
    }
    const prompt = suggestedPrompt(mode.value);
    if (!hasResult.value) {
      if (props.seg.mode !== mode.value) props.seg.setMode(mode.value);
      props.seg.setOption('prompt', prompt);
    }
    brief.value = prompt;
    customDetection.value = false;
  }, 420);
}
function setMode(next: 'parts' | 'colors') {
  if (mode.value === next) return;
  cancelDetect();
  mode.value = next;
  if (props.seg.farmerDemo) { brief.value = ''; return; }
  const text = next === 'parts' ? suggestedPrompt('parts') : suggestedPrompt('colors');
  brief.value = text;
  if (!hasResult.value) {
    props.seg.setMode(next);
    props.seg.setOption('prompt', text);
  }
}
function setBrief(event: Event) {
  const value = (event.target as HTMLTextAreaElement).value;
  brief.value = value;
  if (!props.seg.farmerDemo && !hasResult.value) props.seg.setOption('prompt', value);
}
function applySplit() {
  if (splitBlocked.value) return;
  cancelDetect();
  const auto = props.seg.splitMethod === 'auto';
  void props.seg.split({
    mode: auto ? 'parts' : mode.value,
    prompt: brief.value,
    autoDetail: auto ? props.seg.automaticDetail : undefined,
  });
}
</script>
<template>
  <section :id="seg.jointActive ? 'joint-panel' : 'segment-panel'" class="segment-panel studio-left-panel" :aria-label="seg.jointActive ? 'Joint' : 'Segment'">
    <div :key="seg.jointActive ? 'joint' : 'segment'" class="segment-scroll">
      <SegmentConnectorSettings v-if="seg.jointActive" :tool="seg.connector" :disabled="!seg.canOpenJoint" />
      <section v-else class="split-settings" aria-label="Split settings">
        <nav class="method-tabs" role="tablist" :aria-label="t('Split method', '拆分模式')">
          <button v-for="item in (['custom', 'auto'] as const)" :key="item" role="tab" :aria-selected="props.seg.splitMethod === item" :class="{ active: props.seg.splitMethod === item }" :disabled="props.seg.locked" type="button" @click="props.seg.setSplitMethod(item)">
            {{ item === 'custom' ? 'Custom' : 'Auto' }}
          </button>
        </nav>
        <div v-if="props.seg.splitMethod === 'custom'" class="custom-settings">
          <div class="mode-picker" role="group" :aria-label="t('Split by', '拆分依据')">
            <button type="button" :aria-label="t('By part', '按部件')" :aria-pressed="mode === 'parts'" :class="{ active: mode === 'parts' }" :disabled="props.seg.locked" @click="setMode('parts')">
              <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" stroke="none" d="M3 6h4V4a2 2 0 0 1 4 0v2h4v4h1a2 2 0 0 1 0 4h-1v3h-4v-1a2 2 0 0 0-4 0v1H3v-4h1a2 2 0 0 0 0-4H3Z" /></svg>
            </button>
            <button type="button" :aria-label="t('By color', '按颜色')" :aria-pressed="mode === 'colors'" :class="{ active: mode === 'colors' }" :disabled="!props.seg.colorAvailable || props.seg.locked" @click="setMode('colors')">
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5a7.5 7.5 0 1 0 0 15h1.2a2 2 0 0 0 1.3-3.5c-.6-.5-.3-1.5.6-1.5h1.4a3 3 0 0 0 3-3C17.5 5.8 14.1 2.5 10 2.5Z" /><circle cx="6.5" cy="9" r=".8" /><circle cx="10" cy="6.5" r=".8" /><circle cx="13.5" cy="9" r=".8" /></svg>
            </button>
          </div>
          <div class="prompt-wrap">
            <textarea :value="brief" maxlength="600" rows="6" :disabled="props.seg.locked" :placeholder="t('Describe the parts you want to split…', '描述要拆出的部分…')" :aria-label="t('Split prompt', '拆分提示词')" @input="setBrief" />
            <button class="detect-button" :aria-label="t('Generate a prompt', '生成提示词')" :title="t('Generate a prompt', '生成提示词')" :disabled="customDetection || props.seg.locked" :aria-busy="customDetection" type="button" @click="startDetect"><svg :class="{ spinning: customDetection }" viewBox="0 0 20 20"><path d="M16 8a6.5 6.5 0 1 0 0 4m.5-9V8H12" /></svg></button>
          </div>
        </div>
        <template v-else>
          <h2 class="precision-heading">{{ t('Detail Level', '精度') }}</h2>
          <div class="precision-list" role="radiogroup" :aria-label="t('Automatic split precision', '自动拆分精度')">
            <button v-for="item in detailLevels" :key="item.id" class="precision-card" :class="{ selected: props.seg.automaticDetail === item.id }" type="button" role="radio" :aria-checked="props.seg.automaticDetail === item.id" :disabled="props.seg.locked" @click="props.seg.setAutomaticDetail(item.id)">
              <img class="precision-model" :src="`/segment/detail-${item.id}.png`" alt="" width="62" height="62">
              <span class="precision-copy"><strong>{{ t(item.name, item.zh) }}</strong><small>{{ t(item.description, item.descriptionZh) }}</small></span>
              <span class="radio-check" aria-hidden="true">
                <svg v-if="props.seg.automaticDetail === item.id" viewBox="0 0 16 16"><path d="m4 8 2.5 2.5L12 5" /></svg>
              </span>
            </button>
          </div>
        </template>
        <button v-if="hasResult" class="split-button resegment-button" type="button" :disabled="splitBlocked" @click="applySplit">
          <span v-if="props.seg.busy" class="spinner" />
          <svg v-else viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" /><path d="m5 7 2.8 1.5L10 5l2.2 3.5L15 7l-1.1 6H6.1Z" fill="#ffcf00" /></svg>
          {{ props.seg.busy ? t('Splitting…', '拆分中…') : t('Resegment', '重新拆分') }}
          <span v-if="!props.seg.busy" class="resegment-cost" aria-hidden="true"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="10" /><path d="M10.6 3.8 5.9 11h3.5l-.2 5.2 4.9-7.4h-3.5Z" fill="#ffcf00" /></svg>40</span>
        </button>
      </section>

      <p v-if="props.seg.message && hasResult && !seg.jointActive" class="segment-status" role="status">{{ tr(props.seg.message) }}</p>
      <div v-if="props.seg.error || studio.prepSaveError || studio.failure" class="segment-error" role="alert">{{ tr(props.seg.error || studio.prepSaveError || studio.failure) }}<button v-if="studio.prepSaveError" type="button" @click="props.seg.persist">{{ t('Retry', '重试') }}</button></div>
    </div>
    <footer v-if="seg.jointActive" class="split-footer joint-footer">
      <button
        class="split-button add-joint" type="button" aria-live="polite"
        :class="{ complete: seg.confirmed }" :disabled="!seg.canOpenJoint || !seg.connector.items.length || seg.confirmed"
        @click="seg.confirmResult()"
      >
        <template v-if="seg.confirmed">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3.2 3.2L13 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
          {{ t('Joint added', '已添加连接件') }}
        </template>
        <template v-else>
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" /><path d="m5 7 2.8 1.5L10 5l2.2 3.5L15 7l-1.1 6H6.1Z" fill="#ffcf00" /></svg>
          {{ t('Add Joint', '添加连接件') }}
          <span class="resegment-cost" aria-hidden="true"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="10" /><path d="M10.6 3.8 5.9 11h3.5l-.2 5.2 4.9-7.4h-3.5Z" fill="#ffcf00" /></svg>10</span>
        </template>
      </button>
    </footer>
    <footer v-else-if="!hasResult" class="split-footer">
      <button class="split-button" type="button" :disabled="splitBlocked" @click="applySplit"><span v-if="props.seg.busy" class="spinner" />{{ props.seg.busy ? t('Splitting…', '拆分中…') : t('Start Segmenting', '开始拆分') }}<svg v-if="!props.seg.busy" viewBox="0 0 20 20"><path d="m11 2-7 9h6l-1 7 7-10h-6Z" /></svg></button>
    </footer>
  </section>
</template>

<style scoped>
.segment-panel{display:flex;flex-direction:column;min-height:0;overflow:hidden;color:#e4e4e9;font-size:12px}
.segment-scroll{min-height:0;flex:1;overflow-y:auto;padding:13px 12px;scrollbar-width:thin;scrollbar-color:#494a50 transparent}
#joint-panel .segment-scroll { padding:20px 12px 12px 13px }
#joint-panel .joint-footer { padding:12px 12px 16px 13px }
.joint-footer .add-joint { font-size:14px; gap:8px; background:var(--yellow); color:#070708 }
.joint-footer .add-joint.complete { opacity:1; color:var(--yellow); background:#39362a; cursor:default }
.method-tabs,.mode-picker {
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  min-height:32px;
  border-radius:24px;
  background:#303136;
}
.method-tabs button,.mode-picker button {
  border-radius:inherit;
  color:#e0e0e5;
  transition:background .16s ease,color .16s ease;
}
.method-tabs button.active,.mode-picker button.active{background:#f2f2f2;color:#141417}
.method-tabs button:disabled,.mode-picker button:disabled{opacity:.4;cursor:not-allowed}
.custom-settings {
  display:grid;
  gap:12px;
  margin-top:14px;
  padding:12px;
  border:1px solid #6047e2;
  border-radius:16px;
  background:#2b2944;
  box-shadow:inset 0 0 0 4px #6657c120;
}
.mode-picker{background:#1f1e34}
.mode-picker button{display:grid;place-items:center;color:#8b899f}
.mode-picker svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.6}
.prompt-wrap{position:relative;display:block}
.prompt-wrap textarea{display:block;width:100%;min-height:200px;resize:vertical;padding:12px 12px 40px;border:1px solid #ffffff0b;border-radius:12px;background:#101114;color:#f0f0f3;font:inherit;line-height:1.5;outline:none}
.prompt-wrap textarea::placeholder{color:#797b84}.prompt-wrap textarea:focus{border-color:#a083ff8a}
.detect-button{position:absolute;right:10px;bottom:10px;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:#202126;color:#ddd}.detect-button:hover:enabled{background:#3b3c44;color:white}.detect-button svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.precision-heading{margin:16px 0 12px;font-weight:500;font-size:12px}
.precision-list{display:grid;gap:12px}
.precision-card {
  display:grid;
  grid-template-columns:62px minmax(0,1fr) 14px;
  align-items:center;
  gap:8px;
  min-height:86px;
  width:100%;
  padding:11px;
  border:1px solid #ffffff1a;
  border-radius:12px;
  text-align:left;
  transition:border-color .16s ease,background .16s ease;
}
.precision-card:hover:enabled{border-color:#ffffff44}
.precision-card.selected,.precision-card.selected:hover:enabled{border-color:#6047e2;background:#28283d}
.precision-model{width:62px;height:62px;border-radius:8px;background:#303135;object-fit:contain}
.precision-copy{display:grid;gap:4px}
.precision-copy strong{font-size:12px;font-weight:500}
.precision-copy small{font-size:10px;line-height:1.35;color:#999aa5}
.radio-check{display:grid;place-items:center;width:14px;height:14px;border:1px solid #f2f2f2;border-radius:50%}
.selected .radio-check{background:#f2f2f2;color:#28283d}
.radio-check svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.resegment-button{margin-top:14px}
.resegment-cost{display:inline-flex;align-items:center;gap:4px;font-variant-numeric:tabular-nums}
.split-footer{flex:none;padding:12px;background:#26272c}
.split-button{display:flex;align-items:center;justify-content:center;gap:6px;min-height:40px;width:100%;border-radius:22px;background:#ffcf00;color:#141417;font-size:13px;font-weight:600;transition:background .16s ease,transform .16s ease}
.split-button:hover:enabled{background:#ffe34e;transform:translateY(-1px)}.split-button svg{width:16px;height:16px;fill:currentColor}.split-button:disabled{opacity:.4}
.spinner{width:12px;height:12px;border:1.5px solid #0004;border-top-color:#111;border-radius:50%;animation:spin .8s linear infinite}
.segment-status,.segment-error{margin:12px 1px 0;font-size:10px;line-height:1.6}.segment-status{color:#a4c8ae}.segment-error{padding:9px;border:1px solid #e89c8d40;border-radius:8px;color:#eea89b}
.segment-error button{display:block;margin-top:5px;color:inherit;text-decoration:underline}
.segment-panel button:disabled{cursor:not-allowed}.segment-panel :focus-visible{outline:2px solid #b69bff;outline-offset:2px}
@keyframes spin{to{transform:rotate(360deg)}}.spinning{animation:spin .8s linear infinite}
@media(prefers-reduced-motion:reduce){.precision-card,.method-tabs button{transition:none}}
</style>
