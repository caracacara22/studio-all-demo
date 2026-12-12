<script setup lang="ts">
import { useLocale } from '~/@base/locale';
import { computed, ref, watch } from 'vue';
import type { SegmentationController } from '../use-segmentation';
const { tr, t } = useLocale();
const props = defineProps<{ seg: SegmentationController }>();
const paletteOpen = ref(false), explosionOpen = ref(false);
const painting = computed(() => props.seg.meshTool !== 'select');
const editable = computed(() => props.seg.resultEditing && !props.seg.locked && !props.seg.sourceView);
const outputTitle = computed(() => props.seg.curve.active ? t('Finish curve editing first', '请先完成曲线编辑') : props.seg.confirmed ? undefined : '请先点击 Save 保存并确认当前结果');
const outputDisabled = computed(() => props.seg.locked || props.seg.curve.active || !props.seg.confirmed);
watch(() => [props.seg.meshTool, props.seg.plan, props.seg.sourceView, props.seg.curve.active], () => { paletteOpen.value = false; explosionOpen.value = false; });
function toggleBrush() { explosionOpen.value = false; props.seg.setMeshTool(painting.value ? 'select' : 'brush'); }
const icons = {
  undo: 'M9 5 4 10l5 5M4 10h9a6 6 0 0 1 6 6v3',
  redo: 'm15 5 5 5-5 5m5-5h-9a6 6 0 0 0-6 6v3',
  brush: 'm14 4 6 6M10 14l-2-2L17 3a2.1 2.1 0 0 1 3 3l-9 9-1-1ZM8 14c-5-1-3 5-6 6 5 2 9-1 6-6Z',
  merge: 'M4 3v5c0 4 8 4 8 8m8-13v5c0 4-8 4-8 8m-4 1 4 4 4-4m-4 4v-8',
  print: 'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6ZM17 12h1',
  share: 'M12 16V3m-5 5 5-5 5 5M5 13H3v8h18v-8h-2',
  publish: 'M12 16V4m-4 4 4-4 4 4M4 14v6h16v-6',
  export: 'M12 3v13m-5-5 5 5 5-5M3 16v5h18v-5',
  explode: 'm12 3 8 5v8l-8 5-8-5V8l8-5Zm-8 5 8 5 8-5m-8 5v8',
  picker: 'm14 3 7 7m-5-5 3-3 3 3-3 3M15 6 4 17v3h3L18 9',
};
</script>

<template>
  <div class="segment-result-tools" :class="{ 'curve-active': seg.curve.active }">
    <div v-if="seg.curve.active" class="curve-tools-wrap">
      <p v-if="seg.curve.error" class="curve-tool-error" role="alert">{{ seg.curve.error }}</p>
      <div class="curve-edit-tools tool-surface" role="toolbar" :aria-label="t('Curve split tools', '曲线拆分工具栏')">
        <div class="edit-scroll">
          <button type="button" class="icon-button" :disabled="seg.locked || !seg.curve.canUndo" :aria-label="t('Undo curve point', '撤销曲线控制点')" :title="t('Undo (⌘ / Ctrl + Z)', '撤销（⌘ / Ctrl + Z）')" @click="seg.curve.undo"><svg viewBox="0 0 24 24"><path :d="icons.undo" /></svg></button>
          <button type="button" class="icon-button" :disabled="seg.locked || !seg.curve.canRedo" :aria-label="t('Redo curve point', '重做曲线控制点')" :title="t('Redo (⌘ / Ctrl + Shift + Z)', '重做（⌘ / Ctrl + Shift + Z）')" @click="seg.curve.redo"><svg viewBox="0 0 24 24"><path :d="icons.redo" /></svg></button>
          <i class="divider" />
          <span class="curve-state" :class="{ closed: seg.curve.closed }" role="status" :title="t('Click to place points · Click the first point to close · Drag points to adjust', '点击添加控制点 · 点击首点闭合 · 拖动控制点调整')"><svg viewBox="0 0 24 24"><path d="M5 17C3 8 11 3 19 7M5 17c7 5 17-3 14-10" /><circle cx="5" cy="17" r="2" /><circle cx="19" cy="7" r="2" /></svg>{{ seg.curve.closed ? t('Closed', '已闭合') : t(`${seg.curve.points.length} points`, `${seg.curve.points.length} 个点`) }}</span>
          <button type="button" class="icon-button curve-redraw" :disabled="seg.locked || !seg.curve.points.length" :aria-label="t('Redraw curve', '重新画线')" :title="t('Redraw curve', '重新画线')" @click="seg.curve.clear"><svg viewBox="0 0 24 24"><path d="M20 9a8 8 0 1 0-1 8M20 3v6h-6" /></svg></button>
          <button type="button" class="icon-button curve-invert" :disabled="seg.locked || !seg.curve.faces.length" :aria-pressed="seg.curve.inverted" :class="{ active: seg.curve.inverted }" :aria-label="t('Select other side', '选择另一侧')" :title="t('Select other side', '选择另一侧')" @click="seg.curve.invert"><svg viewBox="0 0 24 24"><path d="M4 8h16l-4-4M20 16H4l4 4M12 3v18" /></svg></button>
          <button v-if="!seg.curve.closed" type="button" class="curve-close-loop" :disabled="seg.locked || seg.curve.points.length < 3" @click="seg.curve.close">{{ t('Close loop', '闭合曲线') }}</button>
        </div>
        <i class="divider" />
        <button type="button" class="save-action curve-split-action" :disabled="seg.locked || !seg.curve.closed || !seg.curve.faces.length || !!seg.curve.error" @click="seg.curve.split">Split</button>
        <button type="button" class="icon-button curve-exit" :disabled="seg.locked" :aria-label="t('Exit curve drawing', '退出曲线绘制')" :title="t('Exit curve drawing', '退出曲线绘制')" @click="seg.endCurve"><svg viewBox="0 0 24 24"><path d="m7 7 10 10M17 7 7 17" /></svg></button>
      </div>
    </div>
    <div v-else class="refine-row" @keydown.esc="paletteOpen = false; explosionOpen = false">
      <div v-if="explosionOpen" class="explosion-popover tool-surface">
        <label>{{ tr('爆炸查看') }}<input :value="seg.explosion" type="range" min="0" max="1" step="0.01" :disabled="!editable" @input="seg.setUi('explosion', Number(($event.target as HTMLInputElement).value))"></label>
        <button type="button" :disabled="!editable" @click="seg.setUi('explosion', 0)">{{ tr('复位') }}</button>
        <button type="button" :aria-label="tr('关闭爆炸查看')" @click="explosionOpen = false">×</button>
      </div>
      <div v-if="paletteOpen && painting" class="part-palette tool-surface" role="group" :aria-label="tr('部件颜色')">
        <button v-for="(group, index) in seg.plan?.groups" :key="group.id" type="button" :aria-label="t(`Paint part ${index + 1}`, `涂抹部件 ${index + 1}`)" :title="t(`Part ${index + 1}`, `部件 ${index + 1}`)" :aria-pressed="!seg.newBrushPart && seg.brushGroup === group.id" :class="{ chosen: !seg.newBrushPart && seg.brushGroup === group.id }" :disabled="!editable" @click="seg.chooseBrushGroup(group.id); paletteOpen = false"><span :style="{ background: group.color }" /></button>
      </div>
      <div class="segment-edit-tools tool-surface" role="toolbar" :aria-label="tr('拆分结果编辑工具栏')">
        <div class="edit-scroll">
          <button type="button" class="icon-button" :aria-label="tr('撤销拆分编辑')" :title="tr('撤销（⌘ / Ctrl + Z）')" :disabled="seg.locked || !seg.canUndo" @click="seg.undo"><svg viewBox="0 0 24 24"><path :d="icons.undo" /></svg></button>
          <button type="button" class="icon-button" :aria-label="tr('重做拆分编辑')" :title="tr('重做（⌘ / Ctrl + Shift + Z）')" :disabled="seg.locked || !seg.canRedo" @click="seg.redo"><svg viewBox="0 0 24 24"><path :d="icons.redo" /></svg></button>
          <i class="divider" />
          <button type="button" class="icon-button" :class="{ active: painting }" :aria-pressed="painting" :disabled="!editable" :aria-label="tr('笔刷精修')" :title="tr('笔刷精修')" @click="toggleBrush"><svg viewBox="0 0 24 24"><path :d="icons.brush" /></svg></button>
          <Transition name="inline-refine">
            <div v-if="painting && seg.resultEditing" class="inline-refine" role="group" :aria-label="tr('笔刷精修工具栏')">
              <div class="brush-controls">
                <button type="button" class="icon-button add-part" :class="{ active: seg.newBrushPart }" :aria-pressed="seg.newBrushPart" :disabled="!editable" :aria-label="tr('新建笔刷部件')" :title="tr('新建部件，涂抹后添加到部件清单')" @click="seg.addBrushPart">+</button>
                <button type="button" class="icon-button" :class="{ active: seg.meshTool === 'picker' }" :aria-pressed="seg.meshTool === 'picker'" :disabled="!editable" :aria-label="tr('取色器')" :title="tr('点击模型取色，选择对应部件')" @click="seg.setMeshTool(seg.meshTool === 'picker' ? 'brush' : 'picker')"><svg viewBox="0 0 24 24"><path :d="icons.picker" /></svg></button>
                <button type="button" class="swatch-button" :disabled="!editable" :aria-label="tr('选择笔刷部件颜色')" :aria-expanded="paletteOpen" :title="tr('选择目标部件颜色')" @click="paletteOpen = !paletteOpen; explosionOpen = false"><span :style="{ background: seg.brushColor }" /><small>⌄</small></button>
                <i class="divider" />
                <input class="brush-size" :value="seg.meshRadius" :aria-label="tr('笔刷大小')" type="range" min="1" max="100" :disabled="!editable" @input="seg.setMeshRadius(Number(($event.target as HTMLInputElement).value))">
                <input class="size-number" :value="seg.meshRadius" :aria-label="tr('笔刷大小数值')" type="number" min="1" max="100" :disabled="!editable" @change="seg.setMeshRadius(Number(($event.target as HTMLInputElement).value))">
                <button type="button" class="icon-button" :aria-label="tr('关闭笔刷精修')" :disabled="seg.locked" @click="seg.setMeshTool('select')"><svg viewBox="0 0 24 24"><path d="m7 7 10 10M17 7 7 17" /></svg></button>
              </div>
            </div>
          </Transition>
          <button type="button" :disabled="!editable || seg.selectedGroups.length < 2" :title="tr(seg.selectedGroups.length < 2 ? '在模型上连续点击，选择至少两个部件' : `合并 ${seg.selectedGroups.length} 个部件`)" @click="seg.merge"><svg viewBox="0 0 24 24"><path :d="icons.merge" /></svg>Merge</button>
          <button type="button" class="icon-button" :class="{ active: explosionOpen }" :disabled="!editable" :aria-expanded="explosionOpen" :aria-label="tr('爆炸查看')" :title="tr('爆炸查看')" @click="explosionOpen = !explosionOpen; paletteOpen = false"><svg viewBox="0 0 24 24"><path :d="icons.explode" /></svg></button>
        </div>
        <i class="divider" />
        <button type="button" class="save-action" :disabled="seg.locked || !seg.resultEditing || seg.confirmed" :title="tr(seg.confirmed ? '当前结果已保存确认' : '保存并确认当前拆分结果')" @click="seg.confirmResult">{{ seg.confirmed ? 'Saved' : 'Save' }}</button>
      </div>
    </div>
    <div class="segment-output-tools tool-surface" role="toolbar" :aria-label="t('Share and export', '分享和导出')">
      <button type="button" disabled :title="tr('分享服务暂未接入')"><svg viewBox="0 0 24 24"><path :d="icons.share" /></svg>Share</button>
      <button type="button" disabled :title="t('Publishing is not available in this demo', 'Demo 暂未接入发布')"><svg viewBox="0 0 24 24"><path :d="icons.publish" /></svg>Publish</button>
      <i class="divider" />
      <button type="button" :disabled="outputDisabled" :title="tr(outputTitle)" @click="seg.forward('print')"><svg viewBox="0 0 24 24"><path :d="icons.print" /></svg>3D Print</button>
      <button type="button" class="export-action" :disabled="outputDisabled" :title="tr(outputTitle ?? '导出当前拆分结果 GLB')" @click="seg.exportResult"><svg viewBox="0 0 24 24"><path :d="icons.export" /></svg>Export</button>
    </div>
  </div>
</template>

<style scoped>
.segment-result-tools{position:absolute;top:var(--composer-tabs-height);left:calc(var(--composer-dot) + 8px);right:0;display:flex;flex-direction:column;align-items:flex-start;gap:10px;min-width:0;pointer-events:none;animation:tools-in .2s ease}
.tool-surface{border:1px solid #ffffff12;background:#27282bf5;border-radius:24px;box-shadow:0 6px 24px #0003;color:#dbdce5;pointer-events:auto;backdrop-filter:blur(16px)}
.refine-row{position:relative;max-width:100%;min-width:0}.segment-edit-tools,.segment-output-tools,.curve-edit-tools{display:flex;align-items:center;gap:3px;padding:5px;max-width:100%;box-sizing:border-box;min-height:var(--composer-dot);width:max-content}.edit-scroll{display:flex;align-items:center;gap:3px;overflow-x:auto;min-width:0;scrollbar-width:none}.edit-scroll::-webkit-scrollbar{display:none}.segment-output-tools{margin-left:calc(-1 * (var(--composer-dot) + 8px));max-width:calc(100% + var(--composer-dot) + 8px);overflow-x:auto;scrollbar-width:thin}
.segment-result-tools button{display:inline-flex;align-items:center;justify-content:center;flex:none;gap:6px;border:0;border-radius:18px;background:transparent;color:#dedee7;font-family:inherit;font-size:12px;font-weight:500;line-height:1.2;white-space:nowrap;padding:7px 10px;height:30px;cursor:pointer}
.segment-result-tools button:not(:disabled):hover{background:#ffffff10}.segment-result-tools button:disabled{opacity:.35;cursor:not-allowed}.segment-result-tools button.active{background:#9b7bff22;color:#c6afff}.segment-result-tools .icon-button{width:30px;padding:7px}.segment-result-tools .add-part{font-size:23px;font-weight:300}.segment-result-tools .save-action{background:#7950f2;color:#fff;padding:7px 14px}.segment-result-tools .save-action:not(:disabled):hover{background:#8b65fa}.segment-result-tools .export-action{background:#e8e8ec;color:#22232a;padding:7px 13px}.segment-result-tools .export-action:not(:disabled):hover{background:#fff}
svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;flex:none}.divider{width:1px;height:18px;background:#ffffff1a;flex:none;margin:0 2px}
.inline-refine{display:grid;grid-template-columns:1fr;flex:none;min-width:0}.brush-controls{display:flex;align-items:center;gap:3px;min-width:0;overflow:hidden}.inline-refine-enter-active,.inline-refine-leave-active{overflow:hidden;transition:grid-template-columns .2s ease,opacity .16s ease}.inline-refine-enter-from,.inline-refine-leave-to{grid-template-columns:0fr;opacity:0}
.segment-result-tools .swatch-button{padding:4px 5px;gap:5px}.swatch-button span,.part-palette span{width:20px;height:20px;border-radius:5px;box-shadow:inset 0 0 0 1px #ffffff30}.swatch-button small{color:#9b9ca9}.part-palette{position:absolute;bottom:calc(100% + 10px);left:0;display:grid;grid-template-columns:repeat(4,30px);gap:5px;padding:9px;border-radius:14px;max-height:200px;overflow:auto;z-index:2}.part-palette button{padding:5px;border-radius:8px}.part-palette button.chosen{outline:1px solid #c2aaff;background:#9b7bff25}
.segment-result-tools input[type=range]{width:80px;flex:none;margin:0 4px;accent-color:#a18aff}.size-number{width:34px;height:26px;flex:none;padding:4px 3px;border:1px solid #ffffff14;border-radius:6px;background:#17181c;color:#e4e3ec;text-align:center;font:inherit;font-size:11px;appearance:textfield}.size-number::-webkit-inner-spin-button,.size-number::-webkit-outer-spin-button{appearance:none}.explosion-popover{position:absolute;bottom:calc(100% + 10px);left:0;display:flex;align-items:center;gap:7px;padding:8px 10px;border-radius:14px;max-width:100%;z-index:2}.explosion-popover label{display:flex;align-items:center;gap:7px;font-size:11px}.explosion-popover button{font-size:11px;padding:5px}.segment-result-tools :focus-visible{outline:2px solid #c0a4ff;outline-offset:-2px}
.segment-result-tools.curve-active{left:0}.curve-active .segment-output-tools{margin-left:0;max-width:100%}.curve-tools-wrap{position:relative;max-width:100%;min-width:0}.curve-state{display:flex;align-items:center;gap:6px;flex:none;padding:0 6px;font-size:11px;white-space:nowrap;color:#c5b7f4}.curve-state.closed{color:#a7d6bb}.curve-tool-error{position:absolute;bottom:calc(100% + 10px);left:0;max-width:100%;padding:10px 12px;border:1px solid #e8ab6650;border-radius:10px;background:#282326f5;color:#e8c29a;font-size:11px;line-height:1.6;pointer-events:auto}
@keyframes tools-in{from{opacity:0}to{opacity:1}}
@container(max-width:600px){.segment-result-tools button{font-size:11px;padding:7px}.segment-result-tools .save-action{padding:7px 11px}.segment-edit-tools{gap:1px}.segment-result-tools input[type=range]{width:60px}}
@media(prefers-reduced-motion:reduce){.inline-refine-enter-active,.inline-refine-leave-active{transition:none}.segment-result-tools{animation:none}}
</style>
