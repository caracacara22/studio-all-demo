<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useLocale } from '~/@base/locale';
import WorkbenchToolIcon from './WorkbenchToolIcon.vue';
import { library, matchToolPreset, toolPresets, tools, type ToolId } from './tool-library';

const props = defineProps<{ order: ToolId[]; dragging: boolean; dragSource: ToolId | null }>();
const emit = defineEmits<{
  add: [id: ToolId];
  dragStart: [event: PointerEvent, id: ToolId];
  applyPreset: [order: ToolId[]];
}>();
const { t } = useLocale();
const panel = useTemplateRef<HTMLElement>('panel');
const rail = useTemplateRef<HTMLElement>('libraryRail');
const presetTrigger = useTemplateRef<HTMLButtonElement>('presetTrigger');
const presets = useTemplateRef<HTMLElement>('presets');
const detailCard = useTemplateRef<HTMLElement>('detailCard');
const presetOpen = ref(false);
const descriptions = computed(() => ({
  general: t('Explore ideas and create everyday assets.', '探索创意，创建日常用的素材。'),
  printing: t('From inspiration to print-ready models.', '从灵感到可供打印的模型。'),
  game: t('Build assets, retopologize, rig and animate.', '创建游戏资产，完成重拓扑、绑定与动画。'),
}));
const current = computed(() => matchToolPreset(props.order));
const hovered = ref<ToolId | null>(null);
const detail = computed(() => hovered.value ? tools[hovered.value] : null);
const detailImage = computed(() => {
  const item = detail.value;
  return item && 'image' in item && typeof item.image === 'string' ? item.image : null;
});
const detailsPosition = ref<Record<string, string>>({});
const presetsPosition = ref<Record<string, string>>({});
let showTimer = 0, hideTimer = 0, frame = 0;
let anchor: HTMLElement | null = null;
let pending: HTMLElement | null = null;
let insideCard = false;

function cancelTimers() {
  window.clearTimeout(showTimer);
  window.clearTimeout(hideTimer);
  pending = null;
}

function clearDetail() {
  cancelTimers();
  hovered.value = null;
  anchor = null;
  insideCard = false;
}

function position(trigger: HTMLElement, width: number, height: number, alignToPanel = false) {
  const rect = trigger.getBoundingClientRect();
  const edge = 12, gap = alignToPanel ? 10 : 6;
  const available = Math.max(0, window.innerWidth - edge * 2);
  const actualWidth = Math.min(width, available);
  const panelRect = panel.value?.getBoundingClientRect() ?? rect;
  const left = Math.max(edge, Math.min(panelRect.right + gap, window.innerWidth - actualWidth - edge));
  const topEdge = panelRect.top;
  const top = Math.max(topEdge, Math.min(alignToPanel ? topEdge : rect.top, panelRect.bottom - height, window.innerHeight - height - edge));
  return { left: `${left}px`, top: `${top}px`, width: `${actualWidth}px` };
}

function placeDetails() {
  if (anchor) detailsPosition.value = position(anchor, 271, detailCard.value?.offsetHeight ?? 248);
}

function placePresets() {
  if (!panel.value) return;
  const rect = panel.value.getBoundingClientRect();
  presetsPosition.value = {
    ...position(panel.value, 271, 0, true),
    maxHeight: `${Math.max(0, Math.min(rect.bottom, window.innerHeight - 12) - rect.top)}px`,
  };
}

function rowIntersectsRail(trigger: HTMLElement) {
  const bounds = rail.value?.getBoundingClientRect();
  const rect = trigger.getBoundingClientRect();
  return bounds && rect.bottom > bounds.top && rect.top < bounds.bottom;
}

function openDetail(id: ToolId, trigger: HTMLElement) {
  if (props.dragging || presetOpen.value || !rowIntersectsRail(trigger)) return;
  anchor = trigger;
  hovered.value = id;
  placeDetails();
}

function queueDetails(event: PointerEvent | FocusEvent, id: ToolId) {
  if (props.dragging || presetOpen.value || ('pointerType' in event && event.pointerType === 'touch')) return;
  const trigger = event.currentTarget as HTMLElement;
  cancelTimers();
  if (hovered.value === id) return;
  pending = trigger;
  if (hovered.value) {
    pending = null;
    openDetail(id, trigger);
    return;
  }
  showTimer = window.setTimeout(() => {
    pending = null;
    openDetail(id, trigger);
  }, 200);
}

function leaveDetails(event: PointerEvent | FocusEvent) {
  if (event.currentTarget !== pending && event.currentTarget !== anchor) return;
  const next = event.relatedTarget;
  if (next instanceof Node && (detailCard.value?.contains(next) || (event.currentTarget as HTMLElement).contains(next))) return;
  if (pending === event.currentTarget) cancelTimers();
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => { if (!insideCard) clearDetail(); }, 145);
}

function holdDetail() {
  insideCard = true;
  cancelTimers();
}

function releaseDetail(event: PointerEvent) {
  insideCard = false;
  if (event.relatedTarget instanceof Node && anchor?.contains(event.relatedTarget)) return;
  cancelTimers();
  hideTimer = window.setTimeout(clearDetail, 145);
}

async function togglePresets(event: MouseEvent) {
  clearDetail();
  presetOpen.value = !presetOpen.value;
  if (!presetOpen.value) return;
  placePresets();
  await nextTick();
  const popup = presets.value;
  if (!popup) return;
  const selected = popup.querySelector<HTMLButtonElement>('[aria-current="true"]') ?? popup.querySelector('button');
  selected?.scrollIntoView({ block: 'nearest' });
  if (event.detail === 0) selected?.focus({ preventScroll: true });
}

function closePresets() {
  presetOpen.value = false;
  presetTrigger.value?.focus({ preventScroll: true });
}

function applyPreset(preset: typeof toolPresets[number]) {
  if (!presetOpen.value || props.dragging) return;
  if (preset.id !== current.value?.id) emit('applyPreset', [...preset.tools]);
  closePresets();
}

function onPointerDown(event: PointerEvent) {
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (presetOpen.value && !presetTrigger.value?.contains(target) && !presets.value?.contains(target)) presetOpen.value = false;
  if (hovered.value && !anchor?.contains(target) && !detailCard.value?.contains(target)) clearDetail();
}

function dismissFloating() {
  if (!(presetOpen.value || hovered.value || pending)) return false;
  clearDetail();
  if (presetOpen.value) closePresets();
  return true;
}
defineExpose({ dismissFloating });

function onScrollOrResize() {
  if (frame || !(presetOpen.value || hovered.value)) return;
  frame = window.requestAnimationFrame(() => {
    frame = 0;
    if (presetOpen.value) placePresets();
    if (!anchor) return;
    if (!rowIntersectsRail(anchor)) clearDetail();
    else placeDetails();
  });
}

function startDrag(event: PointerEvent, id: ToolId) {
  if (!props.order.includes(id)) emit('dragStart', event, id);
}

watch(() => props.dragging, moving => { if (moving) { clearDetail(); presetOpen.value = false; } });
// The library moves when the summary collapses. Drop the old row's tooltip first.
watch(current, clearDetail);
watch(hovered, placeDetails, { flush: 'post' });

onMounted(() => {
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('resize', onScrollOrResize);
  window.addEventListener('scroll', onScrollOrResize, true);
});
onBeforeUnmount(() => {
  cancelTimers();
  window.cancelAnimationFrame(frame);
  window.removeEventListener('pointerdown', onPointerDown, true);
  window.removeEventListener('resize', onScrollOrResize);
  window.removeEventListener('scroll', onScrollOrResize, true);
});
</script>

<template>
  <section id="workbench-more-panel" ref="panel" class="studio-left-panel more-panel" :class="{ 'is-dragging': dragging }" :aria-label="t('More tools', '更多工具')">
    <div class="more-content">
      <section class="more-presets" aria-labelledby="workbench-presets-heading">
        <h2 id="workbench-presets-heading" class="more-heading">{{ t('Presets', '预设') }}</h2>
        <button
          ref="presetTrigger" type="button" class="preset-summary" :class="{ 'is-custom': !current }"
          :aria-label="current ? t(`Presets, currently ${current.name}`, `选择预设，当前为${current.name}`) : t('Use presets, currently Custom', '使用预设，当前为自定义')"
          aria-controls="workbench-presets-popup" :aria-expanded="presetOpen" @click="togglePresets"
        >
          <Transition name="summary-fade">
            <span v-if="current" :key="current.id" class="summary-body">
              <span class="preset-cover">
                <img :src="`/workbench/${current.id}-preset.svg`" alt="" draggable="false">
              </span>
              <span class="preset-content">
                <span class="preset-title">{{ current.name }}</span>
                <span class="preset-description">{{ descriptions[current.id] }}</span>
                <span class="preset-icons" :aria-label="t('Included tools', '包含工具')">
                  <WorkbenchToolIcon v-for="id in current.tools" :id="id" :key="id" :title="tools[id].name" />
                </span>
              </span>
              <span class="preset-arrow">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
              </span>
            </span>
            <span v-else key="custom" class="summary-body custom-summary">
              <span class="preset-title">{{ t('Custom', '自定义') }}</span>
              <span class="preset-use">{{ t('Use presets', '使用预设') }}</span>
            </span>
          </Transition>
        </button>
      </section>

      <section class="more-library" aria-labelledby="workbench-library-heading">
        <header class="library-heading">
          <h2 id="workbench-library-heading" class="more-heading">{{ t('Tool library', '工具库') }}</h2>
          <p>{{ t('Drag left to add', '向左拖动添加') }}</p>
        </header>
        <ul ref="libraryRail" class="tool-library" :aria-label="t('All workbench tools', '全部工作台工具')">
          <li
            v-for="id in library"
            :key="id"
            class="library-tool"
            :class="{ 'is-pinned': order.includes(id), 'is-drag-source': dragSource === id }"
            :data-tool="id"
            @pointerenter="queueDetails($event, id)"
            @pointerleave="leaveDetails"
            @focusin="queueDetails($event, id)"
            @focusout="leaveDetails"
            @pointerdown="startDrag($event, id)"
          >
            <span class="library-icon"><WorkbenchToolIcon :id="id" /></span>
            <span class="library-name">{{ tools[id].name }}</span>
            <button
              type="button"
              class="library-add"
              :class="{ 'is-pinned': order.includes(id) }"
              :aria-label="order.includes(id) ? `${tools[id].name} in shortcuts` : `Add ${tools[id].name}`"
              :aria-describedby="hovered === id ? 'workbench-tool-detail' : undefined"
              :aria-disabled="order.includes(id)"
              @click.stop="!order.includes(id) && emit('add', id)"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path v-if="order.includes(id)" d="m6 12 4 4 8-8" />
                <path v-else d="M6 12h12m-6-6v12" />
              </svg>
            </button>
          </li>
        </ul>
      </section>
    </div>
  </section>

  <Teleport to="body">
    <Transition name="more-float">
      <div
        v-if="presetOpen" id="workbench-presets-popup" ref="presets" class="presets-popup"
        role="region" :aria-label="t('Presets', '预设')" :style="presetsPosition"
      >
        <button
          v-for="preset in toolPresets" :key="preset.id" type="button" class="preset-card"
          :aria-current="preset.id === current?.id || undefined" @click="applyPreset(preset)"
        >
          <span class="preset-cover">
            <img :src="`/workbench/${preset.id}-preset.svg`" alt="" draggable="false">
          </span>
          <span class="preset-content">
            <span class="preset-title">{{ preset.name }}</span>
            <span class="preset-description">{{ descriptions[preset.id] }}</span>
            <span class="preset-footer">
              <span class="preset-icons" :aria-label="t('Included tools', '包含工具')">
                <WorkbenchToolIcon v-for="id in preset.tools" :id="id" :key="id" :title="tools[id].name" />
              </span>
              <span v-if="preset.id === current?.id" class="preset-in-use">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8 3 3 7-7" /></svg>
                {{ t('In use', '使用中') }}
              </span>
              <span v-else class="preset-use">{{ t('Use', '使用') }}</span>
            </span>
          </span>
        </button>
      </div>
    </Transition>
    <Transition name="more-float">
      <aside
        v-if="detail && hovered && !dragging"
        id="workbench-tool-detail"
        ref="detailCard"
        class="tool-detail"
        :class="{ 'segment-detail': hovered === 'segment' }"
        role="tooltip"
        :style="detailsPosition"
        @pointerenter="holdDetail"
        @pointerleave="releaseDetail"
      >
        <div class="detail-image" :class="{ 'detail-placeholder': !detailImage }" aria-hidden="true">
          <img v-if="detailImage" :src="detailImage" alt="" draggable="false">
          <WorkbenchToolIcon v-else :id="hovered" />
        </div>
        <div class="detail-content">
          <h3><WorkbenchToolIcon v-if="hovered !== 'segment'" :id="hovered" />{{ detail.name }}</h3>
          <p>{{ detail.description }}</p>
          <ul class="detail-tags">
            <li v-for="tag in detail.tags" :key="tag">{{ tag }}</li>
          </ul>
        </div>
      </aside>
    </Transition>
  </Teleport>
</template>

<style scoped>
.more-panel { min-height: 0; overflow: hidden; color: #f1f1f3; }
.more-content { flex:1; min-height:0; display:flex; flex-direction:column; overflow:hidden; padding:16px 12px 12px; }
.more-content section { width: 100%; max-width: 224px; margin-inline: auto; }
.more-heading { margin: 0; color: #f4f4f6; font-size: 12px; font-weight: 400; line-height: 18px; }
.more-presets { flex:none; margin-bottom:16px; }
.preset-summary,.preset-card { width:100%; overflow:hidden; border-radius:12px; text-align:left; transition:background .16s, border-color .16s; }
.preset-summary {
  display:grid; align-content:start; align-items:start; margin-top:6px; padding:11px; border:1px solid #ffffff1a;
  height:192px; transition:height .18s cubic-bezier(.22,.7,.3,1), background .16s, border-color .16s;
}
.preset-summary.is-custom { height:52px; }
.preset-summary:is(:hover,[aria-expanded=true]) { border-color:#ffffff36; background:#ffffff04; }
.summary-body { position:relative; grid-area:1/1; min-width:0; }
.custom-summary { display:flex; align-items:center; justify-content:space-between; padding-left:4px; }
.custom-summary .preset-use { width:auto; padding:0 12px; }
.summary-fade-enter-active,.summary-fade-leave-active { transition:opacity .16s ease, transform .18s ease-out; }
.summary-fade-enter-from { opacity:0; transform:translateY(3px); }
.summary-fade-leave-to { opacity:0; transform:translateY(-3px); }
.preset-cover { display:block; height: 80px; overflow: hidden; border-radius: 12px; background: #2c3037; }
.preset-cover img { display: block; width: 100%; height: 100%; object-fit: cover; }
.preset-content { display:block; padding: 10px 28px 0 8px; }
.preset-title { display:block; font-size: 14px; font-weight: 700; line-height: 20px; }
.preset-description,.library-heading p { display:block; margin: 6px 0 0; color: #a5a6af; font-size: 12px; line-height: 16px; }
.preset-summary .preset-description { min-height:32px; }
.preset-icons { display: flex; align-items:center; gap: 8px; margin-top: 8px; color: #f4f4f6; font-size:11px; line-height:12px; }
.preset-icons svg { width: 12px; height: 12px; flex: none; }
.preset-arrow,.library-add { display: grid; place-items: center; border: 0; color: #e4e4e9; }
.preset-summary:is(:hover,[aria-expanded=true]) .preset-arrow,.library-add:hover:not(.is-pinned) { background: #ffffff18; color: #fff; }
.library-add:focus-visible { outline: 2px solid #f9d459; outline-offset: 2px; }
.preset-arrow { position: absolute; bottom: 25px; right: 1px; width: 24px; height: 26px; border-radius: 7px; transition:background .15s, transform .15s; }
.preset-summary[aria-expanded=true] .preset-arrow { transform:translateX(2px); color:var(--yellow); }
.preset-arrow svg { width: 12px; height: 12px; }
.library-heading { margin-bottom: 8px; }
.more-library { flex:1; min-height:0; display:flex; flex-direction:column; }
.library-heading { flex:none; }
.tool-library { display:grid; align-content:start; gap:8px; min-height:0; margin:0; padding:0; list-style:none; overflow-y:auto; overscroll-behavior:contain; scrollbar-width:none; }
.tool-library::-webkit-scrollbar { display:none }
.library-tool { display: flex; align-items: center; gap: 10px; height: 56px; min-width: 0; padding: 0 6px 0 12px; border-radius: 12px; background: #313236; cursor: grab; touch-action: pan-y; user-select: none; transition: background .14s, opacity .14s; }
.more-panel:not(.is-dragging) .library-tool:is(:hover,:focus-within) { background:#383940; }
.library-tool.is-pinned { cursor: default; }
.library-tool.is-drag-source { opacity: .38; cursor: grabbing; }
.library-icon { display: grid; flex: none; place-items: center; width: 32px; height: 32px; border-radius: 12px; background: #ffffff08; color: #f4f4f6; }
.library-icon svg { width: 16px; height: 16px; }
.library-name { flex: 1; min-width: 0; overflow: hidden; color: #f1f1f4; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.library-add { flex: none; width: 26px; height: 26px; padding: 0; border-radius: 7px; }
.library-add.is-pinned { color: #b0b0b8; background: transparent; cursor: default; }
.library-add svg { width: 14px; height: 14px; }
.presets-popup,.tool-detail { position: fixed; border: 1px solid #ffffff19; border-radius: 14px; background: #292a30; box-shadow: 0 12px 34px #0007; color: #f3f3f5; }
.presets-popup {
  z-index: 26; display: flex; flex-direction: column; gap: 12px; padding: 12px;
  border: 0; border-radius: 16px; background: #26272c;
  overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none;
}
.presets-popup::-webkit-scrollbar { display:none; }
.preset-card { position:relative; flex:none; padding:0; background:#313236; }
.preset-card:hover { background:#3a3b41; }
.preset-card[aria-current=true]::after { content:''; position:absolute; inset:0; border:1px solid var(--yellow); border-radius:inherit; pointer-events:none; }
.preset-card .preset-content { padding: 12px; }
.preset-card .preset-description { margin-top: 4px; }
.preset-footer { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 6px; }
.preset-footer .preset-icons { margin-top: 0; gap:7px; }
.preset-use,.preset-in-use { display:inline-flex; align-items:center; justify-content:center; gap:4px; width:78px; height:28px; border-radius:14px; color:var(--yellow); font-size:12px; }
.preset-in-use svg { width:14px; height:14px; }
.preset-use { background:#ffffff0d; transition:background .15s, color .15s; }
:is(.preset-card,.preset-summary):is(:hover,:focus-visible,[aria-expanded=true]) .preset-use { background:var(--yellow); color:#17181b; }
.tool-detail { z-index:27; max-height:calc(100dvh - 122px); padding:12px; border:0; border-radius:16px; background:#25262a; transition:top .17s ease-out; }
.tool-detail::before { position:absolute; inset:0 auto 0 -8px; width:8px; content:''; }
.detail-image { height:100px; overflow:hidden; border-radius:9px; }
.detail-image img { display:block; width:100%; height:100%; object-fit:contain; }
.segment-detail .detail-image img { width:min(100%, 179px); margin-inline:auto; object-fit:fill; }
.detail-placeholder { display:grid; place-items:center; background:radial-gradient(ellipse at 50% 55%,#393b40,#202126 74%); color:#d5d5dc; }
.detail-placeholder svg { width:40px; height:40px; }
.detail-content { padding-top:12px; }
.detail-content h3 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 14px; font-weight: 400; line-height: 20px; }
.detail-content h3 svg { width: 18px; height: 18px; flex: none; }
.detail-content p { margin: 6px 0 10px; color: #a5a6af; font-size: 12px; line-height: 17px; }
.detail-tags { display: flex; flex-wrap: wrap; gap: 12px 8px; margin: 0; padding: 0; list-style: none; }
.detail-tags li { padding: 6px 16px; border-radius: 999px; background: #ffffff0d; color: #f4f4f6; font-size: 12px; line-height: 16px; }
.more-float-enter-active,.more-float-leave-active { transition:opacity .14s, transform .14s, top .17s ease-out; }
.more-float-enter-from,.more-float-leave-to { opacity: 0; transform: translateX(-4px); }
.more-float-leave-active { pointer-events: none; }
@media (prefers-reduced-motion: reduce) {
  .library-tool,.tool-detail,.more-float-enter-active,.more-float-leave-active,
  .preset-summary,.summary-body,.preset-card,.preset-arrow,.preset-use { transition:none; }
}
@media (max-height:765px) {
  .preset-card .preset-cover { height:clamp(48px, calc(33dvh - 174px), 80px); }
}
@media (max-width:900px) {
  .preset-summary { height:208px; }
  .preset-summary .preset-icons { gap:6px; }
  .preset-summary .preset-description { min-height:48px; }
}
@media (max-height:530px) {
  .more-content { overflow:auto; }
  .more-library { min-height:160px; }
  .detail-image { height:clamp(44px, 22vh, 109px); }
}
</style>
