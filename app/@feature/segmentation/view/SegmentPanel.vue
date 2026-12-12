<script setup lang="ts">
import { useLocale } from '~/@base/locale';
import { useWorkspace } from '~/@feature/workspace';
import type { SegmentationController } from '../use-segmentation';
const { t, tr } = useLocale();
defineProps<{ seg: SegmentationController }>();
const studio = useWorkspace();
</script>
<template>
  <section id="segment-panel" class="segment-panel studio-left-panel">
    <div class="segment-scroll">
      <section class="split-guide custom-guide" aria-labelledby="custom-split-title">
        <h1 id="custom-split-title">Custom Split</h1>
        <img class="split-guide-image" src="/segment/custom-split-guide.png" width="224" height="142" :alt="t('A model separated into individual parts using Custom Split', '通过自定义拆分将模型分成独立部件')">
      </section>
      <section class="split-guide curve-workflow" aria-labelledby="curve-split-title">
        <h2 id="curve-split-title">Curve Split</h2>
        <img class="split-guide-image" src="/segment/curve-split-guide.png" width="1536" height="1024" :alt="t('Draw a curve across the model to split it into two regions', '沿模型绘制曲线，将模型拆为两个区域')">
        <button class="curve-start full" :class="{ active: seg.curve.active }" type="button" :disabled="seg.locked || seg.editing || !studio.content" :aria-pressed="seg.curve.active" @click="!seg.curve.active && seg.beginCurve()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 17C3 8 11 3 19 7M5 17c7 5 17-3 14-10" /><circle cx="5" cy="17" r="2" /><circle cx="19" cy="7" r="2" /></svg>Draw Curve</button>
      </section>
      <div v-if="seg.error || studio.prepSaveError || studio.failure" class="segment-error" role="alert">{{ tr(seg.error || studio.prepSaveError || studio.failure) }}<button v-if="studio.prepSaveError" type="button" :disabled="seg.locked" @click="seg.persist">{{ tr('重试保存') }}</button></div>
    </div>
    <footer class="joint-footer"><button type="button" disabled>Continue to add joint <span>›</span></button></footer>
  </section>
</template>
<style scoped>
.segment-panel{font-size:12px;color:#dedee5;display:flex;flex-direction:column;min-height:0;position:relative}
.segment-scroll{overflow:auto;min-height:0;flex:1;scrollbar-width:thin;scrollbar-color:#46484a transparent}.full{width:100%}.segment-error{font-size:11px;line-height:1.6;color:#eea89b;border:1px solid #e89c8d40;border-radius:6px;padding:10px;margin:12px 0}.segment-error button{color:inherit;text-decoration:underline;padding:8px}
.segment-panel button:disabled{opacity:.35;cursor:not-allowed}.segment-panel button:focus-visible{outline:2px solid #f9cf00;outline-offset:2px}
.segment-scroll{padding:24px 12px 12px}.split-guide h1,.split-guide h2{margin:0;color:#ededf0;font-size:13px;font-weight:500;line-height:20px}.split-guide-image{display:block;width:100%;height:auto;object-fit:contain;margin:24px 0 18px}.curve-workflow{margin-top:24px}.curve-workflow .split-guide-image{margin:20px 0 22px}.curve-start{display:flex;align-items:center;justify-content:flex-start;gap:10px;height:40px;padding:0 12px;border:1px solid transparent;border-radius:14px;background:#2c2d32;color:#e8e8ed;font:inherit;font-size:12px;cursor:pointer}.curve-start svg{width:20px;height:20px;flex:none}.curve-start:hover:enabled{background:#34353b}.curve-start.active{background:#a18aff14;border-color:#a18aff55;color:#d4c6ff}.joint-footer{flex:none;padding:16px 10px 20px;text-align:center}.joint-footer button{font-size:12px;color:#999;opacity:1!important;cursor:default!important}.joint-footer span{margin-left:7px}

</style>
