<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { Icon, Popover, PopoverClose, PopoverContent, PopoverTrigger, Tooltip, TooltipContent, TooltipTrigger } from '@tripo3d/design';
import { useWorkspace } from '~/@feature/workspace';
import { useLocale } from '~/@base/locale';
import { ModelViewport } from '~/@engine/viewer';
import { useBaseProcessing } from '~/@feature/base-processing';
import BasePanel from '~/@feature/base-processing/view/BasePanel.vue';
import BaseViewport from '~/@feature/base-processing/view/BaseViewport.vue';
import { useSegmentation } from '~/@feature/segmentation/use-segmentation';
import SegmentPanel from '~/@feature/segmentation/view/SegmentPanel.vue';
import SegmentViewport from '~/@feature/segmentation/view/SegmentViewport.vue';
import SegmentPartList from '~/@feature/segmentation/view/SegmentPartList.vue';
import PrintPreparation from '~/@feature/workspace/view/PrintPreparation.vue';
import ModuleTooltip from '~/@base/ui/ModuleTooltip.vue';
import { materialHex, type MaterialRecord } from '~/@feature/materials';
import { filamentName, filamentSubtitle } from '~/@feature/materials/filaments';
import MyFilaments from '~/@feature/materials/view/MyFilaments.vue';
import WorkspaceAssets from './WorkspaceAssets.vue';
import WorkspaceViewTools from './WorkspaceViewTools.vue';
import WorkbenchMorePanel from './WorkbenchMorePanel.vue';
import WorkbenchToolIcon from './WorkbenchToolIcon.vue';
import { defaultTools, insertAt, readTools, slotHeight, storageKey, tools, type ToolId } from './tool-library';
import { useToolDrag } from './use-tool-drag';
import AddPlanFilament from '~/@feature/materials/view/AddPlanFilament.vue';
const { tr } = useLocale();

const studio = useWorkspace();
const segmentation = useSegmentation(studio);
const baseActive = ref(false);
const base = useBaseProcessing(() => studio.content, () => studio.settings.height, () => baseActive.value);
function openBase() {
  if (studio.busy || segmentation.busy || segmentation.editing || preparingRefine.value) return;
  pickerActive.value = false; addPlanOpen.value = false;
  segmentation.curve.end(); baseActive.value = true;
}
const inSegment = computed(() => studio.preparation.activeModule === 'segment');
const segmentActive = computed(() => !baseActive.value && inSegment.value);
const inPrint = computed(() => !baseActive.value && !inSegment.value);
const segmentExpanded = ref(segmentActive.value);
watch(segmentActive, active => {
  segmentExpanded.value = active;
  if (!active) {
    segmentation.closeJoint();
    segmentation.resetFarmerDemo();
  }
});
watch(() => !!segmentation.displayPlan, hasResult => {
  if (segmentActive.value && hasResult) segmentExpanded.value = true;
});
function activateSegment() {
  if (!segmentActive.value) return navigateModule('segment');
  if (segmentation.jointActive) return segmentation.closeJoint();
  segmentExpanded.value = !segmentExpanded.value;
}
const printPanel = useTemplateRef('printPanel');
async function navigateModule(target: 'segment' | 'print') {
  if (studio.busy || segmentation.busy || segmentation.editing) return;
  if (target === (inSegment.value ? 'segment' : 'print')) {
    if (target === 'print' && inPrint.value) resetPrintDemo();
    baseActive.value = false;
    return;
  }
  segmentation.curve.end(); baseActive.value = false;
  if (inSegment.value && segmentation.confirmed && !segmentation.farmerDemo && target !== 'segment') await segmentation.forward(target);
  else await studio.navigateModule(target);
}
const locale = useLocale();
const { t } = locale;
const materialName = (material: MaterialRecord | null) => material ? filamentName(material, locale.language === 'en') : '';
const modelFaces = computed(() => (segmentActive.value ? segmentation.demoModelInfo?.faces : undefined) ?? studio.modelInfo?.nf ?? 0);
const modelVertices = computed(() => (segmentActive.value ? segmentation.demoModelInfo?.vertices : undefined) ?? studio.modelInfo?.nw ?? 0);
const modelReference = computed(() => {
  const project = studio.project;
  if (project?.sourceSample === 'role' || project?.sourceSample === 'segment-role') return '/samples/role-model-reference.jpg';
  if (project?.sourceSample === 'chicken') return '/samples/cartoon-chicken-reference.png';
  return undefined;
});
const upload = useTemplateRef<HTMLInputElement>('upload');
const restore = useTemplateRef<HTMLInputElement>('restore');
const viewport = useTemplateRef('viewport');
const planSection = useTemplateRef<HTMLElement>('planSection');
const brushButton = useTemplateRef<HTMLButtonElement>('brushButton');
const fillButton = useTemplateRef<HTMLButtonElement>('fillButton');
const preparingRefine = ref(false);
const pickerActive = ref(false);
const addPlanOpen = ref(false);

const moreOpen = ref(false);
const toolRail = useTemplateRef<HTMLElement>('toolRail');
const moreButton = useTemplateRef<HTMLButtonElement>('moreButton');
const morePanel = useTemplateRef('morePanel');
const dragCopy = useTemplateRef<HTMLElement>('dragCopy');
const toolOrder = ref<ToolId[]>([...defaultTools]);
const activeTool = computed<ToolId>(() => baseActive.value ? 'base' : !inSegment.value ? 'print' : segmentation.jointActive ? 'joint' : 'segment');
const jointNested = computed(() => {
  const i = toolOrder.value.indexOf('segment');
  return i >= 0 && toolOrder.value[i + 1] === 'joint';
});
const readyTools = computed<Partial<Record<ToolId, boolean>>>(() => {
  const editorBusy = studio.busy || segmentation.busy || segmentation.editing;
  return {
    segment: !segmentation.locked && !segmentation.editing && !!studio.content,
    joint: segmentActive.value && segmentation.canOpenJoint,
    base: !editorBusy && !preparingRefine.value,
    print: !editorBusy && !!studio.content,
  };
});

function saveTools(next: ToolId[]) {
  if (next.length === toolOrder.value.length && next.every((id, i) => id === toolOrder.value[i])) return;
  toolOrder.value = next;
  try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Keep the live configuration when storage is unavailable. */ }
}
function placeTool(id: ToolId, index: number) { saveTools(insertAt(toolOrder.value, id, index)); }
function addTool(id: ToolId) {
  if (!dragging.value && !toolOrder.value.includes(id)) placeTool(id, toolOrder.value.length);
}
function removeTool(id: ToolId) {
  if (!dragging.value) saveTools(toolOrder.value.filter(item => item !== id));
}
const { drag, point: dragPoint, pending: dragPending, moving: dragging, start: startToolDrag, cancel: cancelToolDrag } = useToolDrag(toolRail, toolOrder, placeTool);
// Cursor movement stays independent of Vue's render work for the workspace.
watch([dragCopy, dragPoint], ([el, point]) => {
  if (el) el.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
}, { flush: 'post' });
const previewOrder = computed(() => dragging.value && drag.value?.slot != null
  ? insertAt(toolOrder.value, drag.value.id, drag.value.slot)
  : toolOrder.value);
const placeholderAt = ref(0);
watch(() => drag.value?.slot, slot => { if (slot != null) placeholderAt.value = slot; }, { flush: 'sync' });
const railOffset = (slot: number) => ({ translate: `0 ${slot * slotHeight}px` });
function startLibraryDrag(event: PointerEvent, id: ToolId) { startToolDrag(event, id, 'library'); }

function titleFor(id: ToolId) {
  if (id === 'segment') return tr('模型拆分');
  if (id === 'joint') return segmentation.displayPlan ? t('Edit connectors', '编辑连接件') : t('Segment the model first', '请先拆分模型');
  if (id === 'base') return t('Base processing', '底面处理');
  if (id === 'print') return tools.print.name;
  return t(`${tools[id].name} · Coming soon`, `${tools[id].name} · 暂未开放`);
}
const panelFor: Partial<Record<ToolId, string>> = { segment: 'segment-panel', joint: 'joint-panel', base: 'base-processing-panel', print: 'print-preparation-panel' };
function openTool(id: ToolId) {
  if (!readyTools.value[id] || dragging.value) return;
  if (moreOpen.value) {
    toggleMore();
    if (id === activeTool.value) return;
  }
  if (id === 'segment') activateSegment();
  else if (id === 'joint') segmentation.beginConnector();
  else if (id === 'base') openBase();
  else if (id === 'print') void navigateModule('print');
}
function toggleMore() {
  if (dragging.value) return;
  moreOpen.value = !moreOpen.value;
}
function handleMoreKey(event: KeyboardEvent) {
  if (!moreOpen.value || dragPending.value || event.key !== 'Escape' || event.defaultPrevented) return;
  event.preventDefault(); event.stopImmediatePropagation();
  if (morePanel.value?.dismissFloating()) return;
  cancelToolDrag();
  moreOpen.value = false;
  void nextTick(() => {
    moreButton.value?.focus({ preventScroll: true });
    moreButton.value?.scrollIntoView({ block: 'nearest' });
  });
}
function moveToolByKey(event: KeyboardEvent, id: ToolId) {
  if (!moreOpen.value) return;
  event.stopPropagation();
  if (dragPending.value || !event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const index = toolOrder.value.indexOf(id) + (event.key === 'ArrowUp' ? -1 : 1);
  placeTool(id, index);
  const rail = toolRail.value;
  if (!rail) return;
  const top = toolOrder.value.indexOf(id) * slotHeight;
  const bottom = top + slotHeight;
  if (top < rail.scrollTop) rail.scrollTop = top;
  else if (bottom > rail.scrollTop + rail.clientHeight) rail.scrollTop = bottom - rail.clientHeight;
}
function closeAddPlan() { addPlanOpen.value = false; }
function toggleAddPlan() {
  if (refineDisabled.value) return;
  pickerActive.value = false;
  studio.previewFill(null);
  addPlanOpen.value = !addPlanOpen.value;
}
const refineMode = computed(() => studio.settings.tool === 'brush' ? 'brush' : studio.settings.tool === 'fill' ? 'color' : null);
// The demo starts in Original even when the project already has saved colors.
const printView = ref<'original' | 'print' | null>(null);
const displayedPrintView = computed(() => printView.value && refineMode.value ? 'print' : printView.value ?? 'original');
const printViewportSettings = computed(() => ({ ...studio.viewportSettings, mode: displayedPrintView.value }));
const refineDisabled = computed(() => printView.value === null || studio.busy || preparingRefine.value || !studio.content || !studio.regions.length);
const brushSize = computed({
  get: () => Math.round(studio.settings.radius / 12 * 100),
  set: value => { if (Number.isFinite(value)) studio.settings.radius = Math.min(100, Math.max(1, value)) / 100 * 12; },
});
const refineIcons = {
  brush: 'm14 4 6 6M10 14l-2-2L17 3a2.1 2.1 0 0 1 3 3l-9 9-1-1ZM8 14c-5-1-3 5-6 6 5 2 9-1 6-6Z',
  bucket: 'm9 3 10 10-8 8-9-9 8-8M3 12h15M6 2l5 5m9 9s-2 2.5-2 4a2 2 0 0 0 4 0c0-1.5-2-4-2-4Z',
  undo: 'M9 5 4 10l5 5M4 10h9a6 6 0 0 1 6 6v3',
  share: 'M8 11l8-5m-8 7 8 5M8 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM21 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm0 14a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  publish: 'M12 16V3m-4 4 4-4 4 4M6 12H4v8h16v-8h-2',
  export: 'M12 3v13m-5-5 5 5 5-5M3 16v5h18v-5',
  close: 'm6 6 12 12M6 18 18 6',
  picker: 'M15 4l5 5M14 5 5 14v3l-3 3 1 1 3-3h3l10-10a2.8 2.8 0 0 0-4-4Z',
};
const myFilamentsOpen = ref(false);
const pendingRegenerate = ref(false);
const printabilityReady = ref(false);
const matchSettingsOpen = ref(false);
const matchingFilaments = ref(false);

const preferOwned = ref(true);
const ownedIds = ref<string[]>([]);

const ownedMaterials = computed(() => studio.allMaterials.filter(material => ownedIds.value.includes(material.id)));
const paletteFilaments = computed(() => {
  const map = new Map<string, { material: MaterialRecord; count: number; indices: number[] }>();
  studio.regions.forEach((region, index) => {
    const key = region.material.id;
    const current = map.get(key) ?? { material: region.material, count: 0, indices: [] };
    current.count += 1;
    current.indices.push(index);
    map.set(key, current);
  });
  return [...map.values()];
});

function isOwned(material: MaterialRecord) { return ownedIds.value.includes(material.id); }
function normalizeColorCount() {
  const count = Number(studio.colorCount);
  studio.colorCount = Number.isFinite(count) && count > 0 ? Math.min(12, Math.max(1, Math.round(count))) : 4;
}
function normalizeDetail() {
  const detail = Number(studio.precision);
  studio.precision = Number.isFinite(detail) && detail > 0 ? Math.min(6, Math.max(1, Math.round(detail))) : 4;
}
const separationRangeStyle = (value: number, min: number, max: number) => ({ '--progress': `${Math.max(0, Math.min(100, (value - min) / (max - min) * 100))}%` });
function returnToPlan() {
  studio.draft = null;
  if (studio.settings.workflow === 'validation') studio.setWorkflow('assignment');
}
async function generatePlan() {
  if (!printabilityReady.value || !studio.content || studio.busy || matchingFilaments.value) return;
  normalizeColorCount();
  normalizeDetail();
  finishRefine();
  returnToPlan();
  matchingFilaments.value = true;
  try {
    await studio.segment({ ownedIds: ownedIds.value, preferOwned: preferOwned.value });
    if (!studio.failure) {
      matchSettingsOpen.value = false;
      printView.value = 'print';
    }
  } finally {
    matchingFilaments.value = false;
  }
}
function requestGenerate() {
  if (!printabilityReady.value || studio.busy || matchingFilaments.value) return;
  if (studio.undoCount > 0) pendingRegenerate.value = true;
  else void generatePlan();
}
function confirmGenerate() { pendingRegenerate.value = false; void generatePlan(); }
function selectPlan(index: number) {
  if (studio.busy) return;
  pickerActive.value = false; closeAddPlan();
  returnToPlan(); studio.selectPlanFilament(index);
}
function pickRefinement(materialIndex: number) {
  if (!pickerActive.value || refineDisabled.value) return;
  if (studio.regions[materialIndex]) {
    studio.selectedRegion = materialIndex;
    studio.clearSelection();
  }
  pickerActive.value = false;
}
function togglePicker() {
  if (refineDisabled.value) return;
  closeAddPlan(); pickerActive.value = !pickerActive.value;
  studio.previewFill(null);
}
async function startRefine(mode: 'brush' | 'color') {
  if (refineDisabled.value || inSegment.value || baseActive.value) return;
  if (refineMode.value === mode) { finishRefine(); return; }
  const contentId = studio.content!.id;
  preparingRefine.value = true;
  try {
    returnToPlan();
    if (!studio.refinement) await studio.prepareRefinement();
    if (!studio.refinement || studio.content?.id !== contentId || inSegment.value || baseActive.value) return;
    pickerActive.value = false;
    studio.clearSelection(); studio.selectionScope = 'color';
    studio.settings.tool = mode === 'brush' ? 'brush' : 'fill';
  } finally { preparingRefine.value = false; }
}
function finishRefine() { closeAddPlan(); pickerActive.value = false; studio.settings.tool = 'orbit'; studio.clearSelection(); }
function closeInlineRefine() {
  const trigger = refineMode.value === 'brush' ? brushButton.value : fillButton.value;
  finishRefine();
  trigger?.focus({ preventScroll: true });
}
function focusPlanFilament() {
  const row = Array.from(planSection.value?.querySelectorAll<HTMLButtonElement>('.plan-row') ?? []).find(button => button.dataset.materialId === studio.selected?.id);
  row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); row?.focus({ preventScroll: true });
}
function finishAutoFix() {
  printabilityReady.value = true;
  matchSettingsOpen.value = true;
}

function resetPrintDemo() {
  finishRefine();
  studio.clearPlanHighlight();
  printabilityReady.value = false;
  printView.value = null;
  matchSettingsOpen.value = false;
  myFilamentsOpen.value = false;
  pendingRegenerate.value = false;
  printPanel.value?.resetDemo();
}

// Old saved projects may still be in the removed standalone material preview.
watch(() => studio.settings.workflow, workflow => { if (workflow === 'validation') returnToPlan(); }, { immediate: true });
watch([inPrint, () => studio.content?.id], resetPrintDemo);
watch(() => [studio.settings.tool, studio.preparation.activeModule], () => { pickerActive.value = false; closeAddPlan(); });

async function uploadFiles(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (files.length) await studio.loadFiles(files);
}

async function restoreFiles(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) await studio.restoreBackup(file);
}

function shortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || baseActive.value || moreOpen.value) return;
  if (event.key === 'Escape' && pickerActive.value) { event.preventDefault(); pickerActive.value = false; return; }
  if (event.key === 'Escape' && addPlanOpen.value) { event.preventDefault(); closeAddPlan(); return; }
  if (event.key === 'Escape' && inPrint.value && refineMode.value) {
    event.preventDefault();
    studio.clearPlanHighlight();
    closeInlineRefine();
    return;
  }
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || (event.target as HTMLElement)?.isContentEditable) return;
  if (inSegment.value && segmentation.curve.active && (event.ctrlKey || event.metaKey) && event.key === 'z') { event.preventDefault(); if (event.shiftKey) segmentation.curve.redo(); else segmentation.curve.undo(); return; }
  if (event.key === 'Escape') studio.clearPlanHighlight();
  if ((event.ctrlKey || event.metaKey) && event.key === 'z') { event.preventDefault(); if (inSegment.value) { if (event.shiftKey) segmentation.redo(); else segmentation.undo(); } else if (!addPlanOpen.value && !studio.busy && studio.undoCount) void studio.undo(); }
}

function leave(event: BeforeUnloadEvent) {
  if (!studio.saved || base.unsaved) {
    event.preventDefault();
    event.returnValue = '';
  }
}

onMounted(() => {
  locale.restore();
  toolOrder.value = readTools();
  try {
    const saved = window.localStorage.getItem('tripo-owned-filaments');
    if (saved) { const ids: unknown = JSON.parse(saved); if (Array.isArray(ids)) ownedIds.value = [...new Set(ids.filter((id): id is string => typeof id === 'string'))]; }
  } catch { /* ignore unavailable local storage */ }
  void studio.initialize();
  window.addEventListener('keydown', handleMoreKey, true);
  window.addEventListener('keydown', shortcut);
  window.addEventListener('beforeunload', leave);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleMoreKey, true);
  window.removeEventListener('keydown', shortcut);
  window.removeEventListener('beforeunload', leave);
});
</script>

<template>
  <main class="studio-shell" @dragover.prevent @drop.prevent="studio.loadFiles(Array.from($event.dataTransfer?.files ?? []))">
    <header class="studio-header">
      <nav class="studio-header-nav">
        <a class="studio-logo" href="/" aria-label="Tripo">
          <Icon icon="i-tripo:tripo" class="size-5" />
          <span>tripo</span>
        </a>
        <button class="workspace-trigger" type="button">
          <span>{{ t('3D Workspace', '3D 工作台') }}</span>
          <Icon icon="i-tripo:caret" class="size-3.5 rotate-180" />
        </button>
        <span class="header-divider" />
        <span class="header-context">{{ tr(studio.project?.name ?? t('Material Studio', '材质工作台')) }}</span>
      </nav>
      <div class="studio-header-actions">
        <button class="header-action header-language-toggle" type="button" :aria-label="t('Switch to Chinese', '切换到英文')" :title="t('Switch to Chinese', '切换到英文')" @click="locale.toggle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18M5 7h14M5 17h14" /></svg>{{ locale.language === 'zh' ? '中 / EN' : 'EN / CN' }}</button>
        <ModuleTooltip :title="t('Import model', '导入模型')" :description="t('Upload a GLB or FBX model and its matching textures.', '上传 GLB 或 FBX 模型及配套贴图。')" side="bottom">
          <button class="header-action header-import" type="button" :disabled="studio.busy || segmentation.busy || segmentation.editing" @click="upload?.click()"><Icon icon="i-tripo:upload" class="size-3.5" />{{ t('Import model', '导入模型') }}</button>
        </ModuleTooltip>
        <input ref="upload" class="hidden-input" type="file" multiple accept=".glb,.fbx,.png,.jpg,.jpeg,.webp,.tga,.bmp" @change="uploadFiles">
        <ModuleTooltip :title="t('Open sample', '打开示例')" :description="t('Load the bundled model for a quick workflow preview.', '打开内置示例模型，快速体验流程。')" side="bottom">
          <button class="header-action" type="button" :disabled="studio.busy || segmentation.busy || segmentation.editing" @click="studio.demo()">{{ t('Sample', '示例') }}</button>
        </ModuleTooltip>
        <ModuleTooltip :title="t('Projects & backups', '项目与备份')" :description="t('Save, reopen or restore local projects.', '保存、打开或恢复本地项目。')" side="bottom">
          <details class="header-menu"><summary>{{ t('Projects', '项目') }} <Icon icon="i-tripo:caret" class="size-3 rotate-180" /></summary><div class="header-menu-pop"><button type="button" :disabled="studio.busy || segmentation.busy || segmentation.editing || !studio.content" @click="studio.save">{{ t('Save project', '保存项目') }}</button><button v-for="item in studio.projects" :key="item.id" type="button" :disabled="studio.busy || segmentation.busy || segmentation.editing" @click="studio.openProject(item.id)">{{ tr(item.name) }}</button><button type="button" :disabled="studio.busy || segmentation.busy || segmentation.editing || !studio.content" @click="studio.backup">{{ t('Backup', '备份') }}</button><button type="button" :disabled="studio.busy || segmentation.busy || segmentation.editing" @click="restore?.click()">{{ t('Restore', '恢复') }}</button><button type="button" :disabled="studio.busy || segmentation.busy || segmentation.editing || !studio.content" @click="studio.selftest">{{ t('3MF self-test', '3MF 自检') }}</button><input ref="restore" class="hidden-input" type="file" accept=".zip" @change="restoreFiles"></div></details>
        </ModuleTooltip>

        <ModuleTooltip :title="baseActive ? t('Export STL', '导出 STL') : t('Export 3MF', '导出 3MF')" :description="baseActive ? t('Export the processed model at its current size.', '按当前尺寸导出底面处理结果。') : t('Export the colored model with millimeter scale and material metadata.', '导出带颜色区域、毫米尺寸和材质参数的模型。')" side="bottom">
          <button class="header-export" type="button" :disabled="studio.busy || segmentation.busy || segmentation.editing || (baseActive ? !base.canExport : inSegment ? !segmentation.confirmed || !!studio.prepSaveError : !studio.display || studio.settings.workflow === 'validation')" :title="tr(baseActive ? 'STL' : inSegment ? (segmentation.confirmed ? '导出已确认的拆分结果' : '请先确认拆分结果') : studio.settings.workflow === 'validation' ? t('Assign region filaments before exporting', '请先在区域应用中分配耗材') : '3MF')" @click="baseActive ? base.exportSTL() : inSegment ? segmentation.exportResult() : studio.export3mf()"><Icon icon="i-tripo:download" class="size-3.5" />{{ tr(!baseActive && inSegment ? '导出部件 GLB' : t('Export', '导出')) }}</button>
        </ModuleTooltip>
      </div>
    </header>

    <div class="studio-body" :class="{ 'studio-body-print': !baseActive && studio.preparation.activeModule === 'print', 'studio-body-base': baseActive }">
      <aside class="studio-left-shell">
        <button class="workspace-switcher" type="button" disabled><span>Manual Mode</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 8h15l-4-4M20 16H5l4 4" /></svg></button>
        <nav ref="toolRail" class="studio-left-menu" :class="{ configuring: moreOpen, 'rail-grabbing': dragging }" aria-label="Studio tools">
          <TransitionGroup tag="div" name="rail-tools" class="tool-rail-list" :style="moreOpen ? { height: `${(previewOrder.length + 1) * slotHeight}px` } : undefined">
            <div
              v-for="id in toolOrder" v-show="moreOpen || id !== 'joint' || !jointNested || segmentExpanded"
              :id="id === 'joint' && jointNested ? 'segment-submenu' : undefined" :key="id" class="tool-rail-entry" :class="{
                'nested-joint': id === 'joint' && jointNested && !moreOpen,
                'segment-entry-wrap': id === 'segment',
                'segment-has-joint': id === 'segment' && jointNested && !moreOpen && activeTool === 'joint',
                'tool-lifted': drag?.origin === 'rail' && drag.id === id && dragging,
                'tool-in-slot': drag?.origin === 'rail' && drag.id === id && dragging && drag.slot !== null,
                'tool-landing': drag?.phase === 'land' && drag.id === id,
              }" :data-tool="id" :style="moreOpen ? railOffset(previewOrder.indexOf(id)) : undefined"
              @pointerdown="moreOpen && !($event.target as Element).closest('.remove-tool') && startToolDrag($event, id, 'rail')"
            >
              <button
                class="studio-menu-item" :class="{ active: !moreOpen && activeTool === id, 'segment-entry': id === 'segment', 'joint-entry': id === 'joint' }"
                type="button" :disabled="!moreOpen && !readyTools[id]" :aria-disabled="moreOpen && !readyTools[id] || undefined"
                :aria-current="!moreOpen && activeTool === id ? 'page' : undefined"
                :aria-expanded="id === 'segment' && jointNested && !moreOpen ? segmentExpanded : undefined"
                :aria-controls="id === 'segment' && jointNested && !moreOpen ? 'segment-submenu' : panelFor[id]"
                :title="moreOpen ? undefined : titleFor(id)" @click="openTool(id)" @keydown="moveToolByKey($event, id)"
              >
                <WorkbenchToolIcon :id="id" class="studio-module-icon" />
                <span>{{ tools[id].name }}</span>
                <svg v-if="id === 'segment' && jointNested && !moreOpen" class="segment-caret" viewBox="0 0 10 6" fill="currentColor" aria-hidden="true"><path d="M1.5 0h7a1 1 0 0 1 .75 1.66l-3.5 4a1 1 0 0 1-1.5 0l-3.5-4A1 1 0 0 1 1.5 0Z" /></svg>
              </button>
              <button
                v-if="moreOpen" class="remove-tool" type="button"
                :aria-label="t(`Remove ${tools[id].name}`, `移除 ${tools[id].name}`)" @click.stop="removeTool(id)"
              >
                <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 6h6" /></svg>
              </button>
            </div>
            <button
              key="more" ref="moreButton" class="studio-menu-item more-entry" :class="{ active: moreOpen }" type="button"
              :style="moreOpen ? railOffset(previewOrder.length) : undefined"
              :aria-expanded="moreOpen" aria-controls="workbench-more-panel" @click="toggleMore"
            >
              <WorkbenchToolIcon id="more" class="studio-module-icon" />
              <span>More</span>
            </button>
            <div
              v-if="moreOpen" key="insertion" class="tool-insertion" :class="{ visible: dragging && drag?.slot != null }"
              :style="railOffset(placeholderAt)" aria-hidden="true"
            >
              <WorkbenchToolIcon v-if="drag" :id="drag.id" class="studio-module-icon" />
            </div>
          </TransitionGroup>
        </nav>

        <WorkbenchMorePanel
          v-if="moreOpen" ref="morePanel" :order="toolOrder" :dragging="dragging"
          :drag-source="drag?.origin === 'library' && dragging ? drag.id : null"
          @add="addTool" @drag-start="startLibraryDrag"
        />
        <BasePanel v-if="baseActive" v-show="!moreOpen" :tool="base" />
        <SegmentPanel v-else-if="inSegment" v-show="!moreOpen" :seg="segmentation" />
        <PrintPreparation v-else v-show="!moreOpen" ref="printPanel" @repair-complete="finishAutoFix">
          <section class="print-multicolor" :aria-label="t('Multicolor', '多色')">
            <h2>{{ t('Multicolor', '多色') }}</h2>
            <div class="match-card">
              <button class="match-summary" type="button" :aria-expanded="matchSettingsOpen" aria-controls="match-settings" :disabled="!printabilityReady || matchingFilaments" @click="matchSettingsOpen = !matchSettingsOpen">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="8" r="5" /><circle cx="8" cy="15" r="5" /><circle cx="16" cy="15" r="5" /></svg>
                <span>{{ t('Match Filaments', '匹配耗材') }}</span>
                <svg class="match-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
              </button>
              <div v-show="matchSettingsOpen" id="match-settings" class="match-settings">
                <label class="multicolor-owned-toggle">
                  <span>{{ t('Use my filaments first', '优先使用我的耗材') }}</span>
                  <input :checked="preferOwned && !!ownedMaterials.length" type="checkbox" role="switch" :disabled="!ownedMaterials.length || studio.busy" :title="!ownedMaterials.length ? t('Add your filaments to enable this option.', '添加耗材后可启用此选项。') : undefined" @change="preferOwned = ($event.target as HTMLInputElement).checked">
                </label>
                <button class="match-library" type="button" :aria-expanded="myFilamentsOpen" aria-controls="my-filaments-panel" :aria-label="t('My filaments', '我的耗材')" @click="myFilamentsOpen = true">
                  <span class="filament-swatches">
                    <i v-for="material in ownedMaterials.slice(0, 4)" :key="material.id" :style="{ backgroundColor: materialHex(material) }" />
                    <span v-if="ownedMaterials.length > 4">+{{ ownedMaterials.length - 4 }}</span>
                    <span v-if="!ownedMaterials.length">{{ t('My filaments', '我的耗材') }}</span>
                  </span>
                  <span class="saved-filaments">{{ t(`${ownedMaterials.length} Saved`, `${ownedMaterials.length} 已保存`) }} <span aria-hidden="true">›</span></span>
                </button>
                <div class="match-count-row">
                  <label for="multicolor-count">{{ t('Filament count', '耗材数量') }}</label>
                  <div class="match-count">
                    <button type="button" :aria-label="t('Decrease filament count', '减少耗材数量')" :disabled="studio.busy || studio.colorCount <= 1" @click="studio.colorCount--">−</button>
                    <input id="multicolor-count" v-model.number="studio.colorCount" type="number" min="1" max="12" step="1" :disabled="studio.busy" @change="normalizeColorCount" @keydown.enter="($event.target as HTMLInputElement).blur()">
                    <button type="button" :aria-label="t('Increase filament count', '增加耗材数量')" :disabled="studio.busy || studio.colorCount >= 12" @click="studio.colorCount++">+</button>
                  </div>
                </div>
                <div class="multicolor-parameter">
                  <div class="multicolor-detail-label"><label for="multicolor-detail-range">{{ t('Detail', '细节') }}</label><ModuleTooltip :title="t('Color detail', '分色细节')" :description="t('Higher values preserve finer color details. Matching may take longer.', '数值越高，保留的颜色细节越多，匹配可能需要更长时间。')" side="right"><button class="multicolor-help" type="button" :aria-label="t('About color detail', '了解分色细节')"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><circle cx="8" cy="8" r="6.5" /><path d="M6.4 6a1.7 1.7 0 0 1 3.3.5c0 1.4-1.7 1.3-1.7 2.5M8 11v.2" /></svg></button></ModuleTooltip></div>
                  <div class="multicolor-slider-row">
                    <input id="multicolor-detail-range" v-model.number="studio.precision" class="multicolor-range" type="range" min="1" max="6" step="1" :style="separationRangeStyle(studio.precision, 1, 6)" :disabled="studio.busy || segmentation.busy || segmentation.editing">
                    <input v-model.number="studio.precision" class="multicolor-value" type="number" min="1" max="6" step="1" :aria-label="t('Detail value', '细节数值')" :disabled="studio.busy || segmentation.busy || segmentation.editing" @change="normalizeDetail" @keydown.enter="($event.target as HTMLInputElement).blur()">
                  </div>
                </div>
                <button class="print-primary multicolor-match" type="button" :disabled="studio.busy || segmentation.busy || segmentation.editing || !studio.content" @click="requestGenerate"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="currentColor" /><path d="m5.5 7 2.3 1.5L10 5.5l2.2 3L14.5 7l-.9 6h-7.2ZM7 15h6" fill="white" stroke="white" stroke-width="1.1" stroke-linejoin="round" /></svg>{{ matchingFilaments ? t('Matching…', '匹配中…') : t('Match Filaments', '匹配耗材') }}</button>
              </div>
            </div>
            <section v-if="displayedPrintView === 'print' && studio.planFilaments.length" ref="planSection" class="multicolor-filament-list plan-section" :aria-label="t('Filament List', '耗材列表')">
              <button v-for="item in studio.planFilaments" :key="item.material.id" type="button" class="plan-row" :data-material-id="item.material.id" :class="{ active: studio.highlightedFilamentId === item.material.id }" :aria-pressed="studio.highlightedFilamentId === item.material.id" :disabled="studio.busy" :title="`${materialName(item.material)} · ${isOwned(item.material) ? t('In My filaments', '已在我的耗材中') : t('Not in My filaments', '未在我的耗材中')}`" @click="selectPlan(item.indices[0]!)">
                <i :style="{ background: materialHex(item.material) }" />
                <span class="plan-filament-name"><strong>{{ tr(materialName(item.material)) }}</strong><small>{{ tr(filamentSubtitle(item.material, t('Custom', '自定义'))) }}</small></span>
                <svg v-if="isOwned(item.material)" class="multicolor-owned-check" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" role="img" :aria-label="t('In My filaments', '已在我的耗材中')"><path d="m4 10 4 4 8-8" /></svg>
              </button>
            </section>
            <div v-if="printabilityReady && studio.preparation.origin === 'print'" class="prep-color-draft">
              <p role="status">{{ tr(studio.prepSaving ? '正在保存…' : studio.prepSaveError ? '草稿保存失败，请重试' : studio.prepDirty ? '草稿待保存' : '草稿已保存 · 完成后确认分色') }}</p>
              <button v-if="studio.prepSaveError" type="button" :disabled="studio.busy" @click="studio.savePreparation">{{ tr('重试保存') }}</button>
              <button class="print-primary" type="button" :disabled="studio.busy || !studio.content" @click="studio.completePrintColors">{{ t('Confirm colors', '确认分色') }}</button>
            </div>
          </section>
          <template #dialogs>
            <MyFilaments v-if="myFilamentsOpen" v-model:owned-ids="ownedIds" :catalog="studio.allMaterials" :busy="studio.busy" :add-filament="studio.addFilament" @close="myFilamentsOpen = false" />
            <div v-if="pendingRegenerate" class="regenerate-dialog"><strong>{{ t('Replace your refinements?', '重新分色会替换精修结果？') }}</strong><p>{{ t('Generating a new color plan resets your color refinements.', '重新生成分色方案会重置精修结果。') }}</p><button type="button" class="print-primary" @click="confirmGenerate">{{ t('Match Filaments', '重新分色') }}</button><button type="button" class="popover-done" @click="pendingRegenerate = false">{{ t('Keep editing', '继续编辑') }}</button></div>
          </template>
        </PrintPreparation>
      </aside>

      <section class="studio-viewer-shell">
        <div class="studio-viewer">
          <ClientOnly><ModelViewport v-show="inPrint" ref="viewport" :content="studio.content" :display="studio.display" :surfaces="studio.surfaces" :settings="printViewportSettings" :validation-surface="studio.validationSurface" :selection="studio.selection" :fill-preview="studio.fillPreview" :plan-highlight="studio.planHighlight" :busy="studio.busy" :picker="pickerActive" :editing-blocked="addPlanOpen" @hover="studio.previewFill" @select="studio.selectRefinement" @pick="pickRefinement" @error="studio.report" @stroke="studio.stroke" @fill="studio.fill" /></ClientOnly>
          <ClientOnly><SegmentViewport v-if="!baseActive && inSegment && studio.content" :key="studio.content.id" :content="studio.content" :seg="segmentation" /></ClientOnly>
          <ClientOnly><BaseViewport v-if="baseActive" :tool="base" /></ClientOnly>
          <WorkspaceViewTools :faces="modelFaces" :vertices="modelVertices" :reference="modelReference">
            <SegmentPartList v-if="segmentActive && segmentation.displayPlan && !segmentation.editing" :key="studio.content?.id" :seg="segmentation" />
          </WorkspaceViewTools>
          <template v-if="inPrint">
          <div v-if="printView !== null && !refineMode" class="viewer-mode-bar">
            <div class="studio-segmented viewer-modes" role="group" :aria-label="t('Model appearance', '模型外观')">
              <ModuleTooltip :title="t('Original model', '原模型')" :description="t('Show the imported model with its source materials.', '显示保留原始材质的导入模型。')" side="bottom">
                <button type="button" :class="{ active: printView === 'original' }" :aria-pressed="printView === 'original'" @click="printView = 'original'">{{ t('Original', '原模型') }}</button>
              </ModuleTooltip>
              <ModuleTooltip :title="t('Preview', '分色预览')" :description="t('Show the material assignments and print appearance.', '显示材质分配和打印外观。')" side="bottom">
                <button type="button" :class="{ active: printView === 'print' }" :aria-pressed="printView === 'print'" @click="printView = 'print'">{{ t('Preview', '预览') }}</button>
              </ModuleTooltip>
            </div>
          </div>

          <details class="viewer-controls legacy-viewer-controls">
          <summary :title="t('More viewport controls', '更多视图工具')" :aria-label="t('More viewport controls', '更多视图工具')">•••</summary>
          <div class="legacy-viewer-content">
          <div class="viewer-gizmo">
            <Popover>
              <PopoverTrigger class="gizmo-button"><Tooltip><TooltipTrigger><Icon icon="i-tripo:env" /></TooltipTrigger><TooltipContent side="left">{{ t('Environment', '环境光') }}</TooltipContent></Tooltip></PopoverTrigger>
              <PopoverContent side="left" align="start" :side-offset="16" class="environment-panel">
                <div class="environment-heading"><span>{{ t('Environment', '环境光') }}</span><PopoverClose><Icon icon="i-tripo:close" /></PopoverClose></div>
                <div class="environment-preview"><span>{{ tr(studio.settings.preview?.preset === 'validation-v1' ? t('FIXED VALIDATION', '固定验证环境') : 'STUDIO') }}</span></div>
                <ModuleTooltip :title="t('Environment preset', '环境预设')" :description="t('Choose the studio lighting preset used by the viewer. Studio HDR with ACES tone mapping. Fixed validation locks exposure and environment settings.', 'Studio HDR 配合 ACES 色调映射。固定验证锁定曝光和环境设置。')" side="left"><label v-if="studio.settings.preview">{{ t('Surrounding', '环境') }}<select v-model="studio.settings.preview.preset" :disabled="studio.settings.workflow === 'validation'"><option value="studio-v1">Studio</option><option value="validation-v1">{{ t('Fixed validation', '固定验证') }}</option></select></label></ModuleTooltip>
                <ModuleTooltip :title="t('Environment strength', '环境光强度')" :description="t('Adjust the brightness of the preview environment. This value is visual only and is not exported as material data.', '调整预览环境的亮度。该值只影响显示，不会导出为材质数据。')" side="left"><label>{{ t('Strength', '强度') }}<input v-if="studio.settings.preview" v-model.number="studio.settings.preview.environmentIntensity" type="range" min="0" max="2" step="0.05" :disabled="studio.settings.preview.preset === 'validation-v1'"></label></ModuleTooltip>
                <ModuleTooltip :title="t('Environment rotation', '环境光旋转')" :description="t('Rotate the environment lighting around the model. It does not change baseColor or region assignments.', '旋转模型周围的环境光。不会改变 baseColor 或区域分配。')" side="left"><label>{{ t('Rotation', '旋转') }}<input v-if="studio.settings.preview" v-model.number="studio.settings.preview.environmentRotation" type="range" min="0" max="360" :disabled="studio.settings.preview.preset === 'validation-v1'"></label></ModuleTooltip>
              </PopoverContent>
            </Popover>
            <span class="gizmo-divider" />
            <Tooltip><TooltipTrigger as-child><button class="gizmo-button" type="button" :title="t('Reset camera', '重置相机')" @click="viewport?.fit()"><Icon icon="i-tripo:camera-reset" /></button></TooltipTrigger><TooltipContent side="left">{{ t('Reset camera', '重置相机') }}</TooltipContent></Tooltip>
            <span class="gizmo-divider" />
            <Tooltip><TooltipTrigger as-child><button class="gizmo-button" type="button" :class="{ active: studio.settings.grid }" @click="studio.settings.grid = !studio.settings.grid"><Icon :icon="studio.settings.grid ? 'i-tripo:line-visible' : 'i-tripo:line-invisible'" /></button></TooltipTrigger><TooltipContent side="left">{{ t('Grid', '网格') }}</TooltipContent></Tooltip>
          </div>
          <Popover>
            <PopoverTrigger as-child><button class="viewer-round-button" type="button" :aria-label="t('Viewer help', '视图操作帮助')" :title="t('Viewer help', '视图操作帮助')">?</button></PopoverTrigger>
            <PopoverContent side="left" align="start" :side-offset="12" class="viewer-help-panel">
              <p>{{ t('Drag to rotate', '拖动旋转') }}</p><p>{{ t('Right-drag to pan', '右键拖动平移') }}</p><p>{{ t('Scroll to zoom', '滚轮缩放') }}</p>
            </PopoverContent>
          </Popover>
          <button class="viewer-round-button viewer-undo" type="button" :disabled="studio.busy || !studio.undoCount" :aria-label="t('Undo', '撤销')" :title="t('Undo', '撤销')" @click="studio.undo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5v5h5M4.5 9a8 8 0 1 1-.3 6M12 7v5l3 2" /></svg><i v-if="studio.undoCount" class="viewer-undo-dot" /></button>
          </div>
          </details>
          <div v-if="studio.busy" class="progress-card" role="status"><span class="spinner" /><strong>{{ t('Processing model', '正在处理模型') }}</strong><small>{{ tr(studio.status) }}</small><div class="progress-track"><i :style="{ width: `${Math.max(5, studio.progress * 100)}%` }" /></div></div>
          <div v-if="studio.failure" role="alert" class="workspace-error"><span>{{ tr(studio.failure) }}</span><button type="button" aria-label="Dismiss error" @click="studio.failure = ''"><Icon icon="i-tripo:close" /></button></div>
          <details v-if="studio.warnings.length" class="warnings"><summary>{{ tr(studio.warnings.length) }} {{ t('import notes', '条导入提示') }}</summary><p v-for="warning in studio.warnings" :key="warning">{{ tr(warning) }}</p></details>

          <div class="print-tools">
            <div v-if="printView !== null" class="print-toolbar" role="group" :aria-label="t('Multicolor tools', '多色工具')">
              <div class="print-tool-group">
                <button class="toolbar-icon" type="button" :disabled="studio.busy || !studio.undoCount" :title="t('Undo', '撤销')" :aria-label="t('Undo', '撤销')" @click="studio.undo">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="refineIcons.undo" /></svg>
                </button>
                <span class="toolbar-divider" />
                <button ref="brushButton" class="toolbar-icon" type="button" :class="{ active: refineMode === 'brush' }" :aria-pressed="refineMode === 'brush'" :disabled="refineDisabled" :title="t('Brush', '画笔')" :aria-label="t('Brush', '画笔')" @click="startRefine('brush')">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="refineIcons.brush" /></svg>
                </button>
                <Tooltip>
                  <TooltipTrigger as-child>
                    <button ref="fillButton" class="toolbar-icon" type="button" :class="{ active: refineMode === 'color' }" :aria-pressed="refineMode === 'color'" :disabled="refineDisabled" :aria-label="t('Color fill', '色块填充')" @click="startRefine('color')">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="refineIcons.bucket" /></svg>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top">{{ t('Choose a filament, then click a region to fill', '选择耗材，点击色块填充') }}</TooltipContent>
                </Tooltip>
              </div>
              <Transition name="inline-refine">
                <div v-if="refineMode" class="inline-refine" role="group" :aria-label="t('Color refinement settings', '分色精修设置')">
                  <div class="print-tool-group inline-refine-controls">
                    <span class="toolbar-divider" />
                    <button class="toolbar-icon" type="button" :class="{ active: addPlanOpen }" :aria-expanded="addPlanOpen" aria-haspopup="dialog" :disabled="refineDisabled" :title="t('Add filament', '添加耗材')" :aria-label="t('Add filament', '添加耗材')" @click="toggleAddPlan">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                    </button>
                    <button class="toolbar-icon" type="button" :class="{ active: pickerActive }" :aria-pressed="pickerActive" :disabled="refineDisabled" :title="t('Pick assigned filament', '吸取已分配耗材')" :aria-label="t('Pick assigned filament', '吸取已分配耗材')" @click="togglePicker">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="refineIcons.picker" /></svg>
                    </button>
                    <button class="toolbar-icon refine-current-color" type="button" :title="materialName(studio.selected)" :aria-label="t('Choose from plan filaments', '从方案耗材选色')" @click="focusPlanFilament">
                      <i :style="{ background: studio.selected ? materialHex(studio.selected) : '#888' }" />
                    </button>
                    <div v-if="refineMode === 'brush'" class="refine-size">
                      <span class="toolbar-divider" />
                      <input v-model.number="brushSize" class="refine-size-slider" type="range" min="1" max="100" :disabled="studio.busy" :aria-label="t('Brush size', '笔刷大小')">
                      <input v-model.number="brushSize" class="refine-size-number" type="number" min="1" max="100" :disabled="studio.busy" :aria-label="t('Brush size value', '笔刷大小数值')">
                    </div>
                    <button class="toolbar-icon" type="button" :title="t('Close tools', '关闭工具')" :aria-label="t('Close tools', '关闭工具')" @click="closeInlineRefine">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="refineIcons.close" /></svg>
                    </button>
                  </div>
                </div>
              </Transition>
              <div class="print-tool-group">
                <span class="toolbar-divider" />
                <button class="toolbar-action" type="button" :disabled="studio.busy || !studio.content || studio.saved" @click="studio.save">
                  {{ t('Save', '保存') }}
                </button>
              </div>
              <AddPlanFilament v-if="addPlanOpen && refineMode" :catalog="studio.allMaterials" :owned-ids="ownedIds" :plan="paletteFilaments.map(item => item.material)" :slot-count="studio.regions.length" :current="studio.selected" :busy="studio.busy" :add="studio.addPlanFilament" @close="closeAddPlan" />
            </div>

            <div class="print-output-toolbar" role="group" :aria-label="t('Share and export', '分享和导出')">
              <button class="toolbar-action" type="button" disabled :title="t('Sharing is not available in this demo', 'Demo 暂未接入分享')">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="refineIcons.share" /></svg>
                {{ t('Share', '分享') }}
              </button>
              <button class="toolbar-action" type="button" disabled :title="t('Publishing is not available in this demo', 'Demo 暂未接入发布')">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="refineIcons.publish" /></svg>
                {{ t('Publish', '发布') }}
              </button>
              <span class="toolbar-divider" />
              <button class="toolbar-action toolbar-primary" type="button" :disabled="studio.busy || !studio.display" @click="studio.export3mf">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="refineIcons.export" /></svg>
                {{ t('Export', '导出') }}
              </button>
            </div>
          </div>
          </template>
        </div>
      </section>

      <WorkspaceAssets />
    </div>
    <Teleport to="body">
      <div v-if="dragging" class="tool-drag-shield" aria-hidden="true" @wheel.stop.prevent />
      <div
        v-if="drag" ref="dragCopy" class="tool-drag-copy" :class="drag.phase" aria-hidden="true"
      >
        <div class="studio-menu-item">
          <WorkbenchToolIcon :id="drag.id" class="studio-module-icon" />
          <span>{{ tools[drag.id].name }}</span>
        </div>
      </div>
    </Teleport>
  </main>
</template>

<style scoped>
.tool-rail-list { position:relative; flex:none; width:100%; min-height:0 }
.tool-rail-entry { position:relative; width:100%; flex:none }
.tool-rail-list .studio-menu-item { width:100%; transition:background .16s, color .16s }
.tool-rail-list .studio-menu-item:focus-visible { outline-offset:-2px }
.segment-entry-wrap { border-top:1px solid #111216 }
.segment-has-joint .segment-entry { background:#26272c }
.nested-joint { height:62px; overflow:hidden; background:#212226; border-bottom:1px solid #111216; transition:height .18s ease, opacity .15s ease }
.nested-joint:is(.rail-tools-enter-from,.rail-tools-leave-to) { height:0 }
.nested-joint .joint-entry { height:100%; min-height:0; gap:5px }
.nested-joint .studio-module-icon { width:15px; height:15px }
.nested-joint .joint-entry.active { background:#212226 }
.joint-entry:disabled { color:#86878d }
.segment-entry { gap:4px }
.segment-caret { width:7px; height:5px; margin-top:2px; transition:transform .18s ease }
.segment-entry[aria-expanded=false] .segment-caret { transform:rotate(-90deg) }
.configuring { overflow-anchor:none; overscroll-behavior:contain }
.configuring :is(.tool-rail-entry,.more-entry,.tool-insertion) { position:absolute; inset:0 0 auto; width:100%; height:74px; border:0; transition:translate .18s cubic-bezier(.22,.7,.3,1), opacity .16s ease-out }
.configuring :is(.tool-rail-entry,.more-entry) { z-index:1 }
.configuring .tool-rail-entry .studio-menu-item { cursor:grab; touch-action:none; user-select:none }
.rail-grabbing .studio-menu-item { cursor:grabbing; pointer-events:none; background:transparent }
.tool-rail-entry.tool-lifted { opacity:.4 }
.tool-rail-entry.tool-in-slot { opacity:0 }
.remove-tool {
  position:absolute; z-index:2; top:4px; right:3px; width:19px; height:19px;
  display:grid; place-items:center; padding:0; border-radius:50%; opacity:0; pointer-events:none;
  color:#f3f3f4; background:#3c3d41; box-shadow:0 1px 6px #0005; transition:opacity .14s, background .14s;
}
.remove-tool svg { width:12px; height:12px; stroke:currentColor; stroke-width:1.7; stroke-linecap:round }
.tool-rail-entry:hover .remove-tool,.remove-tool:focus-visible { opacity:1; pointer-events:auto }
.remove-tool:hover { background:#525359 }
.rail-grabbing .remove-tool { opacity:0; pointer-events:none }
.rail-tools-enter-from,.rail-tools-leave-to { opacity:0 }
.rail-tools-leave-active { pointer-events:none }
.tool-rail-list .more-entry { border:0 }
.tool-rail-list .more-entry.active { color:#f2f2f2 }
.tool-insertion { display:grid; place-items:center; opacity:0; pointer-events:none; color:var(--yellow) }
.tool-insertion::before { content:''; position:absolute; inset:3px; border:1px dashed var(--yellow); border-radius:10px; background:#ffcf0017 }
.tool-insertion .studio-module-icon { position:relative; opacity:.6 }
.tool-insertion.visible { opacity:1 }
.tool-drag-shield { position:fixed; inset:0; z-index:50; cursor:grabbing; touch-action:none }
.tool-drag-copy { position:fixed; z-index:51; left:0; top:0; pointer-events:none; will-change:transform }
.tool-drag-copy .studio-menu-item {
  translate:-50% -50%; display:flex; width:54px; height:74px; padding:7px 0;
  border-radius:11px; border:1px solid #ffffff24; color:#f8f8f9; background:#303136;
  box-shadow:0 9px 22px #0008; animation:tool-lift .14s ease-out both;
}
.tool-drag-copy:is(.land,.return) { transition:transform .21s cubic-bezier(.22,.76,.26,1) }
.tool-drag-copy:is(.land,.return) .studio-menu-item { animation:tool-land .21s ease-out both }
.tool-landing .studio-menu-item { animation:tool-reveal .22s ease-out both }
@keyframes tool-lift { from { scale:1; opacity:.75 } to { scale:1.08; opacity:1 } }
@keyframes tool-land { 0% { scale:1.08; opacity:1 } 73% { scale:1; opacity:.93 } 100% { scale:.98; opacity:0 } }
@keyframes tool-reveal { from { opacity:.55 } to { opacity:1 } }
.studio-viewer .viewer-mode-bar { right:0 }
@container (max-width:480px) {
  .studio-viewer .viewer-mode-bar { left:124px; right:64px }
  .viewer-mode-bar .viewer-modes { max-width:100% }
}
@media(prefers-reduced-motion:reduce) {
  .tool-rail-list :is(.tool-rail-entry,.studio-menu-item,.segment-caret,.tool-insertion,.remove-tool),.tool-drag-copy:is(.land,.return) { transition:none }
  .tool-drag-copy .studio-menu-item,.tool-drag-copy:is(.land,.return) .studio-menu-item,.tool-landing .studio-menu-item { animation:none }
}
.print-tools {
  position: absolute;
  z-index: 7;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: calc(100% - 24px);
  --tool-size: 34px;
}
.print-toolbar, .print-output-toolbar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  max-width: 100%;
  padding: 5px 8px;
  border: 1px solid #ffffff0d;
  border-radius: 28px;
  background: #27282bf0;
  color: #dedfe2;
  box-shadow: 0 8px 28px #0003;
  backdrop-filter: blur(16px);
}
.print-toolbar { position: relative; z-index: 1; }
.print-tool-group, .refine-size { display: flex; align-items: center; gap: 3px; flex: none; }
.toolbar-icon, .toolbar-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  height: var(--tool-size);
  border-radius: 20px;
}
.toolbar-icon { width: var(--tool-size); }
.toolbar-action { gap: 6px; padding: 0 10px; font-size: 12px; white-space: nowrap; }
.toolbar-icon svg, .toolbar-action svg {
  width: 17px;
  height: 17px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.toolbar-icon:hover:enabled, .toolbar-action:hover:enabled { background: #ffffff0d; color: #fff; }
.toolbar-icon.active { background: #a18aff30; color: #d6c9ff; }
.toolbar-icon:disabled { opacity: .35; }
.toolbar-action:disabled { opacity: .55; }
.toolbar-primary { padding: 0 14px; background: #5436e6; color: #fff; font-weight: 500; }
.toolbar-primary:hover:enabled { background: #684aef; }
.toolbar-divider { width: 1px; height: 18px; margin: 0 2px; flex: none; background: #ffffff1f; }
.refine-current-color i {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  box-shadow: 0 0 0 1px #ffffff35;
}
.inline-refine { display: grid; grid-template-columns: 1fr; min-width: 0; }
.inline-refine-controls { min-width: 0; }
.inline-refine-enter-active, .inline-refine-leave-active {
  overflow: hidden;
  transition: grid-template-columns .16s ease, opacity .14s ease;
}
.inline-refine-enter-from, .inline-refine-leave-to { grid-template-columns: 0fr; opacity: 0; }
.refine-size-slider {
  width: clamp(40px, 13cqw, 92px);
  margin: 0;
  height: 24px;
  accent-color: #b9a8ff;
  cursor: pointer;
}
.refine-size-number {
  width: 34px;
  height: 26px;
  padding: 0 3px;
  border: 1px solid #ffffff15;
  border-radius: 6px;
  background: #17181c;
  color: #f1f1f2;
  text-align: center;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  appearance: textfield;
}
.refine-size-number::-webkit-inner-spin-button, .refine-size-number::-webkit-outer-spin-button { appearance: none; }
.toolbar-icon:focus-visible, .toolbar-action:focus-visible, .refine-size input:focus-visible {
  outline: 2px solid #b9a8ff;
  outline-offset: -2px;
}
.print-toolbar :deep(.add-plan-panel) {
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100cqw - 24px);
  max-height: min(620px, calc(100dvh - 275px));
}
@container (max-width: 440px) {
  .print-tools { --tool-size: 28px; }
  .print-toolbar, .print-output-toolbar { gap: 2px; padding: 4px 6px; }
  .print-tool-group, .refine-size { gap: 1px; }
  .toolbar-action { gap: 4px; padding: 0 8px; font-size: 11px; }
  .toolbar-divider { margin: 0 1px; }
}
@container (max-width: 365px) {
  .print-toolbar, .print-output-toolbar { flex-wrap: wrap; border-radius: 14px; }
  .inline-refine-controls, .inline-refine { max-width: 100%; }
  .inline-refine-controls { justify-content: center; flex-wrap: wrap; }
  .inline-refine-enter-active, .inline-refine-leave-active { transition: none; }
}
@media (prefers-reduced-motion: reduce) {
  .inline-refine-enter-active, .inline-refine-leave-active { transition: none; }
}

.header-language-toggle{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}.header-language-toggle svg{width:14px;height:14px}
.print-multicolor{margin-top:20px;color:#f2f2f2;font-size:12px}
.print-multicolor>h2{margin:0 0 12px;font-size:12px;font-weight:400;line-height:20px}
.match-card{overflow:hidden;border-radius:12px;background:#ffffff08}
.match-summary{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:10px 12px;text-align:left;font-size:12px}
.match-summary>svg{width:16px;height:16px;flex:none}.match-summary>span{flex:1}.match-summary .match-chevron{width:14px;height:14px;transition:transform .18s}.match-summary[aria-expanded=true] .match-chevron{transform:rotate(180deg)}
.match-summary:hover:enabled{background:#ffffff04}.match-settings{padding:0 12px 12px}
.multicolor-owned-toggle{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:20px;margin-top:4px;font-size:11px;cursor:pointer}
.multicolor-owned-toggle input{appearance:none;flex:none;width:28px;height:16px;margin:0;border-radius:99px;background:#48494f;cursor:pointer;transition:background .15s}
.multicolor-owned-toggle input::before{content:'';display:block;width:10px;height:10px;margin:3px;border-radius:50%;background:#f2f2f2;transition:transform .15s}
.multicolor-owned-toggle input:checked{background:#503be3}.multicolor-owned-toggle input:checked::before{transform:translateX(12px)}.multicolor-owned-toggle input:disabled{opacity:.4;cursor:not-allowed}
.match-library{display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;height:36px;margin-top:8px;padding:0 8px;border:1px solid #ffffff08;border-radius:7px;font-size:10px;text-align:left}
.match-library:hover{background:#ffffff05}.match-library .filament-swatches{min-width:0;gap:3px;color:#999}.match-library .filament-swatches i{flex:none;width:14px;height:14px;background-image:radial-gradient(circle at 32% 24%,#fff9,transparent 55%,#0005 100%)}
.saved-filaments{display:flex;align-items:center;gap:6px;flex:none;color:#999;white-space:nowrap}.saved-filaments>span{font-size:17px}
.match-count-row{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:16px;font-size:11px}.match-count{display:flex;align-items:center;height:28px;border:1px solid #ffffff0a;border-radius:6px;overflow:hidden}
.match-count button{width:24px;height:100%;color:#aaa;font-size:16px}.match-count button:hover:enabled{background:#ffffff08}.match-count input{width:28px;min-width:0;padding:0;border:0;background:none;text-align:center;font-size:11px;appearance:textfield;font-variant-numeric:tabular-nums}
.match-count input::-webkit-inner-spin-button,.match-count input::-webkit-outer-spin-button{appearance:none;margin:0}
.multicolor-parameter{margin-top:14px}.multicolor-detail-label{display:flex;align-items:center;gap:6px;font-size:11px;line-height:18px}
.multicolor-help{display:grid;place-items:center;padding:0;width:13px;height:13px;color:#82838a}.multicolor-help svg{width:13px;height:13px}.multicolor-help:hover{color:#b5b6bd}
.multicolor-slider-row{display:flex;align-items:center;gap:10px;margin-top:6px;height:28px}
.multicolor-range{appearance:none;flex:1;width:0;min-width:0;height:4px;border:0;border-radius:99px;margin:0;background:linear-gradient(to right,#d5d5d8 var(--progress),#424348 var(--progress));cursor:pointer}
.multicolor-range::-webkit-slider-thumb{appearance:none;width:12px;height:12px;border:2px solid #f2f2f2;border-radius:50%;background:#101114}.multicolor-range::-moz-range-thumb{width:8px;height:8px;border:2px solid #f2f2f2;border-radius:50%;background:#101114}
.multicolor-value{flex:0 0 42px;min-width:0;width:42px;height:28px;padding:0 6px;border:1px solid #ffffff0a;border-radius:6px;background:transparent;font-size:11px;text-align:center;appearance:textfield;font-variant-numeric:tabular-nums}.multicolor-value::-webkit-inner-spin-button,.multicolor-value::-webkit-outer-spin-button{appearance:none;margin:0}.multicolor-value:focus{border-color:#ffffff40}
.print-multicolor .multicolor-match{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;height:36px;min-height:36px;margin-top:14px;border-radius:99px;background:#f2f2f2;color:#111;font-size:12px;font-weight:600;white-space:nowrap}.multicolor-match svg{width:16px;height:16px;flex:none}.multicolor-match:enabled:hover{background:#fff}
.print-multicolor .multicolor-filament-list{display:grid;gap:4px;margin-top:12px;padding:8px;border-radius:12px;background:#ffffff08}
.print-multicolor .plan-row{gap:8px;padding:4px;margin:0;min-height:44px;border-radius:7px}.print-multicolor .plan-row>i{width:28px;height:28px;border-radius:6px;box-shadow:inset 0 0 0 1px #ffffff08}.print-multicolor .plan-row.active{border-color:transparent;background:#ffffff08}.print-multicolor .plan-row.active>i{outline-offset:1px}.print-multicolor .plan-row:hover:enabled{background:#ffffff06}
.print-multicolor .plan-filament-name strong{color:#f2f2f2;font-size:11px;font-weight:400;line-height:16px}.print-multicolor .plan-filament-name small{margin-top:2px;color:#999;font-size:10px;line-height:14px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.multicolor-owned-check{width:14px;height:14px;flex:none;color:#999}
.prep-color-draft{margin-top:12px;padding:12px 0 0;border-top:1px solid #ffffff14}.prep-color-draft p{margin-bottom:8px;font-size:10px;color:#999;line-height:1.5}.prep-color-draft>button:not(.print-primary){padding:4px 0 8px;font-size:11px}.prep-color-draft .print-primary{font-size:12px}
.match-summary:focus-visible,.match-library:focus-visible,.match-count button:focus-visible,.multicolor-owned-toggle input:focus-visible,.multicolor-match:focus-visible{outline:2px solid #ffdc00;outline-offset:-2px}
@media(prefers-reduced-motion:reduce){.match-summary .match-chevron,.multicolor-owned-toggle input,.multicolor-owned-toggle input::before{transition:none}}
</style>
