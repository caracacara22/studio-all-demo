<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import { useLocale } from '~/@base/locale';
import type { SegmentationController } from '../use-segmentation';
const props = defineProps<{ seg: SegmentationController }>();
const { t } = useLocale();
const open = ref(true);
const groups = computed(() => props.seg.displayPlan?.groups ?? []);
const blocked = computed(() => props.seg.locked || props.seg.curve.active);
const selectable = computed(() => !blocked.value && props.seg.resultEditing && !props.seg.sourceView);
const panel = useTemplateRef<HTMLElement>('panel');
const offset = ref({ x: 0, y: 0 });
let drag: { pointer: number; x: number; y: number } | null = null;
let resize: ResizeObserver | undefined;

// Keep the list in the left column's flow so its default position follows
// the reference image. Only the list moves, relative to that position.
function moveTo(x: number, y: number) {
  const el = panel.value, bounds = el?.offsetParent;
  if (!el || !bounds) return;
  const clamp = (value: number, limit: number) => Math.round(Math.max(0, Math.min(value, limit)));
  offset.value = {
    x: clamp(el.offsetLeft + x, bounds.clientWidth - el.offsetWidth) - el.offsetLeft,
    y: clamp(el.offsetTop + y, bounds.clientHeight - el.offsetHeight) - el.offsetTop,
  };
}
function startDrag(event: PointerEvent) {
  if (drag || event.button !== 0 || !event.isPrimary) return;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  drag = { pointer: event.pointerId, x: event.clientX - offset.value.x, y: event.clientY - offset.value.y };
}
function moveDrag(event: PointerEvent) {
  if (drag?.pointer === event.pointerId) moveTo(event.clientX - drag.x, event.clientY - drag.y);
}
function endDrag(event: PointerEvent) {
  if (drag?.pointer === event.pointerId) drag = null;
}
function moveByKey(event: KeyboardEvent) {
  const step = event.shiftKey ? 40 : 10;
  const { x, y } = offset.value;
  switch (event.key) {
    case 'ArrowUp': moveTo(x, y - step); break;
    case 'ArrowDown': moveTo(x, y + step); break;
    case 'ArrowLeft': moveTo(x - step, y); break;
    case 'ArrowRight': moveTo(x + step, y); break;
    case 'Home': moveTo(0, 0); break;
    default: return;
  }
  event.preventDefault();
}
onMounted(() => {
  const el = panel.value;
  if (!el?.offsetParent) return;
  resize = new ResizeObserver(() => moveTo(offset.value.x, offset.value.y));
  resize.observe(el.offsetParent);
  resize.observe(el);
});
onBeforeUnmount(() => resize?.disconnect());

function hidden(id: number) { return props.seg.hidden.includes(id) || (props.seg.solo !== null && props.seg.solo !== id); }
function select(id: number) {
  if (!selectable.value) return;
  if (props.seg.meshTool !== 'select') props.seg.chooseBrushGroup(id);
  else props.seg.selectGroup(id, true);
}
function visibility(id: number, event: MouseEvent) {
  if (blocked.value) return;
  if (event.shiftKey) { props.seg.toggleSolo(id); return; }
  const wasHidden = hidden(id);
  if (props.seg.solo !== null) props.seg.setUi('solo', null);
  props.seg.setUi('hidden', wasHidden ? props.seg.hidden.filter(value => value !== id) : [...props.seg.hidden, id]);
}
function showAll() { props.seg.setUi('hidden', []); props.seg.setUi('solo', null); }
</script>
<template>
  <section
    ref="panel" class="segment-part-list" :class="{ collapsed: !open }" :aria-label="t('Part list', '部件清单')"
    :style="{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }"
  >
    <header>
      <button
        class="drag-handle" type="button" :aria-label="t('Move part list', '移动部件清单')"
        :title="t('Drag to move · Double-click to reset', '拖动位置 · 双击复位')"
        @pointerdown="startDrag" @pointermove="moveDrag" @pointerup="endDrag"
        @pointercancel="endDrag" @lostpointercapture="endDrag" @dblclick="moveTo(0, 0)"
        @keydown="moveByKey" @click="!$event.detail && moveTo(0, 0)"
      >
        <svg class="grip" viewBox="0 0 20 20" aria-hidden="true"><circle v-for="(point, index) in [[7, 5], [13, 5], [7, 10], [13, 10], [7, 15], [13, 15]]" :key="index" :cx="point[0]" :cy="point[1]" r="1" /></svg>
      </button>
      <button v-if="!open" class="reopen-parts" type="button" :aria-label="t('Show part list', '展开部件清单')" @click="open = true"><svg viewBox="0 0 20 20"><path d="M8 5h9M8 10h9M8 15h9M3 5h.1M3 10h.1M3 15h.1" /></svg><span>{{ groups.length }}</span></button>
      <template v-else>
        <button v-if="seg.hidden.length || seg.solo !== null" class="show-all" type="button" :disabled="blocked" :title="t('Show all parts', '显示全部部件')" :aria-label="t('Show all parts', '显示全部部件')" @click="showAll"><svg viewBox="0 0 20 20"><path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" /><circle cx="10" cy="10" r="2" /></svg></button>
        <button class="close-parts" type="button" :aria-label="t('Collapse part list', '收起部件清单')" @click="open = false"><svg viewBox="0 0 20 20"><path d="m6 6 8 8m0-8-8 8" /></svg></button>
      </template>
    </header>
    <div v-if="open" class="part-rows">
        <div v-for="(group, index) in groups" :key="group.id" class="part-row" :class="{ selected: seg.selectedGroups.includes(group.id), hidden: hidden(group.id), painting: seg.meshTool !== 'select' && !seg.newBrushPart && seg.brushGroup === group.id }">
          <button type="button" class="part-select" :aria-label="t(`Select part ${index + 1}`, `选择部件 ${index + 1}`)" :aria-pressed="seg.selectedGroups.includes(group.id)" :disabled="!selectable" @click="select(group.id)"><i :style="{ background: group.color }" /><span>{{ index + 1 }}</span></button>
          <button type="button" class="part-visibility" :class="{ isolated: seg.solo === group.id }" :disabled="blocked" :aria-label="t(`${hidden(group.id) ? 'Show' : 'Hide'} part ${index + 1}`, `${hidden(group.id) ? '显示' : '隐藏'}部件 ${index + 1}`)" :title="t('Toggle visibility · Shift-click to isolate', '切换显隐 · Shift + 点击单独查看')" @click="visibility(group.id, $event)"><svg viewBox="0 0 20 20"><path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" /><circle cx="10" cy="10" r="2" /><path v-if="hidden(group.id)" d="m3 3 14 14" /></svg></button>
        </div>
    </div>
  </section>
</template>
<style scoped>
.segment-part-list {
  position:relative;
  pointer-events:auto;
  user-select:none;
  display:flex;
  flex-direction:column;
  width:98px;
  min-height:44px;
  max-height:calc(100% - 106px);
  padding:8px;
  border-radius:12px;
  background:#26272b;
  color:#e3e3e8;
  box-shadow:0 6px 20px #0002;
}
header{display:flex;align-items:center;height:24px;flex:none;color:#96979e}
.drag-handle { flex:1; justify-content:flex-start; padding:3px; cursor:grab; touch-action:none }
.drag-handle:hover:enabled { color:white }
.drag-handle:active { cursor:grabbing }
.grip{width:20px;height:20px;fill:currentColor;stroke:none}
button{display:inline-flex;align-items:center;justify-content:center;flex:none;border:0;background:transparent;color:inherit;cursor:pointer;border-radius:7px;padding:5px;font:inherit;font-size:12px}button:hover:enabled{background:#ffffff0b}button:disabled{cursor:not-allowed;opacity:.35}button:focus-visible{outline:2px solid #c1a8ff;outline-offset:-2px}svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.part-rows{display:flex;flex-direction:column;gap:2px;overflow:auto;min-height:0;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#45464c transparent}
.part-row{display:flex;align-items:center;gap:3px;border:1px solid transparent;border-radius:8px}
.part-row.selected,.part-row.painting{background:#a18aff14;border-color:#a18aff66}
.part-select{justify-content:flex-start;flex:1;gap:7px;min-width:0;height:32px;padding:4px 2px;font-variant-numeric:tabular-nums}
.part-select i{width:24px;height:24px;border-radius:8px;flex:none}
.part-visibility{color:#d3d4db;padding:4px}
.part-visibility svg{width:13px;height:13px}
.part-row.hidden .part-select{opacity:.35}
.part-visibility.isolated{color:#c6afff}
.segment-part-list.collapsed{width:auto;padding:4px;min-height:0}
.collapsed header{height:30px}
.reopen-parts{gap:8px;height:30px;color:#b5b6be}
</style>
