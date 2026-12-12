<script setup lang="ts">
import { computed, ref } from 'vue';
import { useLocale } from '~/@base/locale';
import type { SegmentationController } from '../use-segmentation';
const props = defineProps<{ seg: SegmentationController }>();
const { t } = useLocale();
const open = ref(true);
const groups = computed(() => props.seg.displayPlan?.groups ?? []);
const blocked = computed(() => props.seg.locked || props.seg.curve.active);
const selectable = computed(() => !blocked.value && props.seg.resultEditing && !props.seg.sourceView);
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
  <section class="segment-part-list" :class="{ collapsed: !open }" :aria-label="t('Part list', '部件清单')">
    <button v-if="!open" class="reopen-parts" type="button" :aria-label="t('Show part list', '展开部件清单')" @click="open = true"><svg viewBox="0 0 20 20"><path d="M8 5h9M8 10h9M8 15h9M3 5h.1M3 10h.1M3 15h.1" /></svg><span>{{ groups.length }}</span></button>
    <template v-else>
      <header>
        <svg class="grip" viewBox="0 0 20 20" aria-hidden="true"><circle v-for="(point, index) in [[7, 5], [13, 5], [7, 10], [13, 10], [7, 15], [13, 15]]" :key="index" :cx="point[0]" :cy="point[1]" r="1" /></svg>
        <button v-if="seg.hidden.length || seg.solo !== null" class="show-all" type="button" :disabled="blocked" :title="t('Show all parts', '显示全部部件')" :aria-label="t('Show all parts', '显示全部部件')" @click="showAll"><svg viewBox="0 0 20 20"><path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" /><circle cx="10" cy="10" r="2" /></svg></button>
        <button class="close-parts" type="button" :aria-label="t('Collapse part list', '收起部件清单')" @click="open = false"><svg viewBox="0 0 20 20"><path d="m6 6 8 8m0-8-8 8" /></svg></button>
      </header>
      <div class="part-rows">
        <div v-for="(group, index) in groups" :key="group.id" class="part-row" :class="{ selected: seg.selectedGroups.includes(group.id), hidden: hidden(group.id), painting: seg.meshTool !== 'select' && !seg.newBrushPart && seg.brushGroup === group.id }">
          <button type="button" class="part-select" :aria-label="t(`Select part ${index + 1}`, `选择部件 ${index + 1}`)" :aria-pressed="seg.selectedGroups.includes(group.id)" :disabled="!selectable" @click="select(group.id)"><i :style="{ background: group.color }" /><span>{{ index + 1 }}</span></button>
          <button type="button" class="part-visibility" :class="{ isolated: seg.solo === group.id }" :disabled="blocked" :aria-label="t(`${hidden(group.id) ? 'Show' : 'Hide'} part ${index + 1}`, `${hidden(group.id) ? '显示' : '隐藏'}部件 ${index + 1}`)" :title="t('Toggle visibility · Shift-click to isolate', '切换显隐 · Shift + 点击单独查看')" @click="visibility(group.id, $event)"><svg viewBox="0 0 20 20"><path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" /><circle cx="10" cy="10" r="2" /><path v-if="hidden(group.id)" d="m3 3 14 14" /></svg></button>
        </div>
      </div>
    </template>
  </section>
</template>
<style scoped>
.segment-part-list{display:flex;flex-direction:column;min-height:0;max-height:calc(100dvh - 300px);width:100%;padding:6px;border:1px solid #ffffff08;border-radius:16px;background:#1d1e22f5;color:#e3e3e8;pointer-events:auto;box-shadow:0 6px 20px #0002}
header{display:flex;align-items:center;min-height:25px;padding:0 2px 3px;color:#777980}.grip{width:20px;height:20px;fill:currentColor;stroke:none}.close-parts{margin-left:auto}.show-all{margin-left:auto}.show-all+.close-parts{margin-left:0}
button{display:inline-flex;align-items:center;justify-content:center;flex:none;border:0;background:transparent;color:inherit;cursor:pointer;border-radius:7px;padding:5px;font:inherit;font-size:12px}button:hover:enabled{background:#ffffff0b}button:disabled{cursor:not-allowed;opacity:.35}button:focus-visible{outline:2px solid #c1a8ff;outline-offset:-2px}svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.part-rows{display:flex;flex-direction:column;gap:4px;overflow:auto;min-height:0;scrollbar-width:thin;scrollbar-color:#45464c transparent}.part-row{display:flex;align-items:center;gap:4px;border:1px solid transparent;border-radius:9px;padding:3px}.part-row.selected,.part-row.painting{background:#a18aff14;border-color:#a18aff66}.part-select{justify-content:flex-start;flex:1;gap:10px;min-width:0;height:32px;font-variant-numeric:tabular-nums}.part-select i{width:22px;height:22px;border-radius:6px;box-shadow:inset 0 0 0 1px #ffffff20;flex:none}.part-visibility{color:#999ba5}.part-row.hidden .part-select{opacity:.35}.part-visibility.isolated{color:#c6afff}.segment-part-list.collapsed{padding:4px}.reopen-parts{gap:12px;width:100%;height:30px;color:#b5b6be}
</style>
