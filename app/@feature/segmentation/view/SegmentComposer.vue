<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { useLocale } from '~/@base/locale';
import { useWorkspace } from '~/@feature/workspace';
import { canonicalPrompt } from '../reference';
import type { SegmentationController } from '../use-segmentation';
const props = defineProps<{ seg: SegmentationController }>();
const { t, tr } = useLocale();
const studio = useWorkspace();
const recognizing = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
function cancelDetection() { clearTimeout(timer); recognizing.value = false; }
watch(() => [studio.content?.id, props.seg.mode, props.seg.splitMethod, props.seg.editing], cancelDetection);
onBeforeUnmount(cancelDetection);
function detect() {
  if (props.seg.locked || recognizing.value || !props.seg.reference) return;
  recognizing.value = true;
  timer = setTimeout(() => { props.seg.recognize(true); recognizing.value = false; }, 1200);
}
function prompt(event: Event) {
  const value = (event.target as HTMLTextAreaElement).value;
  if (value !== tr(props.seg.options.prompt)) props.seg.setOption('prompt', canonicalPrompt(props.seg.mode, value));
}
const details = [
  { id: 'coarse', name: 'Simple', zh: '粗略', count: '3–6' },
  { id: 'standard', name: 'Balanced', zh: '标准', count: '6–15' },
  { id: 'fine', name: 'Detailed', zh: '精细', count: '15+' },
] as const;
function navigate(event: KeyboardEvent, index: number) {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return; event.preventDefault();
  const next = (index + step + details.length) % details.length;
  props.seg.setAutomaticDetail(details[next]!.id);
  (event.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
}
</script>
<template>
  <section v-if="!seg.editing" class="segment-composer" :class="{ collapsed: !seg.composerOpen }" aria-label="Split settings">
    <button v-if="!seg.composerOpen" class="composer-reopen" type="button" :disabled="seg.locked" :aria-label="t('Open split settings', '展开拆分输入框')" :title="t('Custom / Auto split', '自定义 / 自动拆分')" :aria-expanded="false" @click="seg.openComposer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 4 2.2 5.8L20 12l-5.8 2.2L12 20l-2.2-5.8L4 12l5.8-2.2Z" /></svg></button>
    <div class="composer-body" :inert="!seg.composerOpen" :aria-hidden="!seg.composerOpen">
      <nav class="composer-tabs" role="tablist" aria-label="Split method">
        <button v-for="method in (['custom', 'auto'] as const)" :id="`composer-${method}-tab`" :key="method" type="button" role="tab" :aria-selected="seg.splitMethod === method" :aria-controls="`composer-${method}-content`" :class="{ active: seg.splitMethod === method }" :disabled="seg.locked || recognizing" @click="seg.setSplitMethod(method)">{{ method === 'custom' ? 'Custom' : 'Auto' }}</button>
        <button v-if="seg.displayPlan" class="composer-close" type="button" :disabled="seg.locked" :aria-label="t('Collapse split settings', '收起拆分输入框')" @click="seg.closeComposer">×</button>
      </nav>
      <div class="composer-card">
        <div v-if="seg.splitMethod === 'custom'" id="composer-custom-content" class="composer-content" role="tabpanel" aria-labelledby="composer-custom-tab">
          <textarea :value="recognizing ? '' : tr(seg.options.prompt)" maxlength="600" :disabled="seg.locked || recognizing || !seg.supported" :placeholder="t(recognizing ? 'Recognizing parts…' : 'Describe the parts you want to split, e.g. head, body, hands…', recognizing ? '智能识别中…' : '描述希望拆出的部件，例如头部、身体、双手…')" :aria-label="t('Split requirements', '拆分要求')" @input="prompt" />
        </div>
        <div v-else id="composer-auto-content" class="composer-content" role="tabpanel" aria-labelledby="composer-auto-tab">
          <div class="compact-precision" role="radiogroup" aria-label="Auto split precision">
            <button v-for="(detail, index) in details" :key="detail.id" type="button" role="radio" :aria-checked="seg.automaticDetail === detail.id" :tabindex="seg.automaticDetail === detail.id ? 0 : -1" :class="[detail.id, { selected: seg.automaticDetail === detail.id }]" :disabled="seg.locked" @click="seg.setAutomaticDetail(detail.id)" @keydown="navigate($event, index)">
              <span class="precision-thumbnail">
                <svg viewBox="0 0 60 60" fill="none"><g stroke="#17181e" stroke-width="1.5"><path d="m22 4 15-2 7 8-2 13-19 1-7-8Z" fill="var(--head)" /><path d="m18 25 25-2 4 22-29 3Z" fill="var(--body)" /><path d="m16 26-8 3-5 18 10 3 7-14Z" fill="var(--left)" /><path d="m45 25 8 3 6 19-9 3-7-14Z" fill="var(--right)" /><path d="m19 46 12-1-2 12H14Z" fill="var(--left)" /><path d="m32 45 13-1 5 13H33Z" fill="var(--right)" /><path v-if="detail.id==='fine'" d="m22 29 10-1v13l-11 1Zm13 0 8-1 1 11-9 1Z" fill="#e9b978" /></g></svg>
              </span><span class="precision-text"><strong>{{ t(detail.name, detail.zh) }}</strong><small>{{ detail.count }} {{ t('parts', '部件') }}</small></span><i />
            </button>
          </div>
        </div>
        <footer class="composer-footer">
          <select v-if="seg.splitMethod === 'custom'" :value="seg.mode" :disabled="seg.locked || recognizing || !seg.supported" aria-label="Split mode" @change="seg.setMode(($event.target as HTMLSelectElement).value as 'parts' | 'colors')"><option value="parts">By Part</option><option value="colors" :disabled="!seg.colorAvailable">By Color</option></select>
          <span v-else class="auto-status" role="status">{{ t(seg.autoBusy ? 'Splitting…' : seg.autoComplete ? '✓ Demo complete' : 'Demo preview', seg.autoBusy ? '拆分中…' : seg.autoComplete ? '✓ 演示完成' : '效果演示') }}</span>
          <button v-if="seg.splitMethod === 'custom'" class="composer-detect" type="button" :disabled="seg.locked || recognizing || !seg.reference" :aria-busy="recognizing" :aria-label="t(recognizing ? 'Detecting parts…' : 'Detect', recognizing ? '正在识别部件…' : '识别')" @click="detect"><svg :class="{ spinning: recognizing }" viewBox="0 0 20 20" aria-hidden="true"><path d="M16.5 8A6.7 6.7 0 1 0 16 13M16.5 3.5V8H12" /></svg>{{ t('Detect', '识别') }}</button>
          <span class="composer-spacer" />
          <button class="composer-split" type="button" :disabled="seg.locked || recognizing || !studio.content || (seg.splitMethod === 'custom' && !seg.supported)" @click="seg.splitMethod === 'custom' ? seg.split() : seg.autoSplit()"><span v-if="seg.busy || seg.autoBusy" class="composer-spinner" />{{ seg.busy || seg.autoBusy ? t('Splitting…', '拆分中…') : 'Split' }}<svg v-if="!seg.busy && !seg.autoBusy" viewBox="0 0 20 20"><path d="m11 2-7 9h6l-1 7 7-10h-6Z" /></svg></button>
        </footer>
      </div>
    </div>
  </section>
</template>
<style scoped>
.composer-body{height:var(--composer-height);transition:opacity .15s ease}.collapsed .composer-body{opacity:0;pointer-events:none}.composer-reopen{position:absolute;top:0;left:0;z-index:1}
.segment-composer{position:absolute;top:0;left:0;width:min(var(--composer-width),100%);height:var(--composer-height);z-index:2;pointer-events:auto;transform-origin:top left;overflow:hidden;border-radius:18px;transition:top .24s ease,width .24s ease,height .24s ease,border-radius .24s ease,background .24s ease}.composer-tabs{display:flex;align-items:center;gap:6px;padding:0 8px 8px;height:var(--composer-tabs-height);white-space:nowrap}.composer-tabs .composer-close{margin-left:auto;padding:2px 8px;font-size:20px;line-height:24px}.composer-tabs button{font:inherit;font-size:12px;border-radius:20px;padding:6px 15px;color:#999}.composer-tabs button.active{background:#2c2d32;color:#f2f2f2}.composer-card{height:156px;background:#0d0e11;border:1px solid #ffffff08;border-radius:18px;padding:12px;box-shadow:0 8px 30px #0003}.composer-content{height:88px}.composer-content textarea{display:block;width:100%;height:88px;resize:none;padding:0;border:0;background:transparent;color:#e0e0e5;font:inherit;font-size:12px;line-height:1.65;outline:none}.composer-content textarea::placeholder{color:#696b74}.composer-content textarea:focus-visible{outline:none}.composer-footer{display:flex;align-items:center;gap:8px;padding-top:8px;height:42px}.composer-footer select{min-width:112px;max-width:135px;border:1px solid #ffffff19;border-radius:20px;background:#0d0e11;color:#dedee5;font:inherit;font-size:11px;padding:5px 9px}.composer-spacer{flex:1}.composer-footer button{border:0;cursor:pointer}.composer-footer .composer-detect{display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:none;height:32px;padding:5px 9px;border-radius:20px;background:#1b1c21;color:#ccc;font-size:11px;white-space:nowrap}.composer-detect:hover:enabled{background:#2a2b31;color:#eee}.composer-detect svg{flex:none;fill:none;stroke:currentColor;stroke-width:1.5;width:16px;height:16px}.composer-footer .composer-split{display:flex;align-items:center;justify-content:center;gap:7px;min-width:91px;height:32px;border-radius:20px;background:#f9cf00;color:#111;font-size:13px;font-weight:600;padding:6px 14px}.composer-split svg{width:14px;height:14px;fill:currentColor}.composer-split:enabled:hover{background:#ffe04b}.auto-status{font-size:10px;color:#9ea393}.compact-precision{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;height:82px}.compact-precision button{position:relative;display:flex;align-items:center;gap:4px;padding:7px 5px;border:1px solid #ffffff12;border-radius:10px;background:#202126;color:#d9dae2;--head:#87c7cf;--body:#87c7cf;--left:#dab876;--right:#a49edc}.compact-precision button.standard{--head:#c39bcd;--body:#88c1b6;--left:#e3b47d;--right:#9bafd9}.compact-precision button.fine{--head:#a1c88a;--body:#87bdce;--left:#cc92b4;--right:#94c99b}.compact-precision button.selected{border-color:#f9cf00;background:#f9cf000b}.precision-thumbnail{width:39px;flex:none}.precision-thumbnail svg{display:block;width:100%;height:52px}.precision-text{display:flex;flex-direction:column;gap:6px;min-width:0;text-align:left}.precision-text strong{font-size:10px;font-weight:500;white-space:nowrap}.precision-text small{font-size:8px;color:#8e929d;white-space:nowrap}.compact-precision i{position:absolute;top:6px;right:6px;width:4px;height:4px;border-radius:50%}.compact-precision .selected i{background:#f9cf00}.segment-composer.collapsed{top:var(--composer-tabs-height);width:var(--composer-dot);height:var(--composer-dot);border-radius:50%;background:#27282bf5;box-shadow:0 4px 18px #0003}.segment-composer .composer-reopen{display:grid;place-items:center;width:var(--composer-dot);height:var(--composer-dot);border:1px solid #ffffff18;border-radius:50%;padding:9px;color:#c5b9ef;background:transparent}.composer-reopen svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.5}.composer-reopen:enabled:hover{background:#a18aff20}.composer-spinner{width:12px;height:12px;border:1.5px solid #0003;border-top-color:#111;border-radius:50%;animation:composer-spin .8s linear infinite}.spinning{animation:composer-spin .8s linear infinite}@keyframes composer-spin{to{transform:rotate(360deg)}}.segment-composer button:disabled{opacity:.4;cursor:not-allowed}.segment-composer :focus-visible{outline:2px solid #f9cf00;outline-offset:3px}
@container(max-width:480px){.compact-precision button{flex-direction:column;justify-content:center;padding:5px}.precision-thumbnail{width:30px}.precision-thumbnail svg{height:32px}.precision-text{align-items:center;gap:2px}}
@media(prefers-reduced-motion:reduce){.segment-composer,.composer-body{transition:none}}
</style>
