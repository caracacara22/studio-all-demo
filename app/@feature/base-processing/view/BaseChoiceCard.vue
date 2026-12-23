<script setup lang="ts">
import type { BaseShape } from '~/@engine/base-processing';
import BaseStyleThumbnail from './BaseStyleThumbnail.vue';

defineProps<{
  shape: BaseShape;
  label: string;
  selected: boolean;
  tile?: boolean;
  detail?: string;
}>();
</script>

<template>
  <button type="button" class="base-choice" :class="{ tile }" :aria-pressed="selected" :title="label">
    <span class="choice-image"><BaseStyleThumbnail :shape="shape" /></span>
    <span class="choice-info">
      <span>{{ label }}</span>
      <small v-if="detail">{{ detail }}</small>
    </span>
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6" :fill="selected ? 'currentColor' : 'none'" stroke="currentColor" />
      <path v-if="selected" d="m5 8 2 2 4-4" fill="none" stroke="#26272c" stroke-width="1.4" />
    </svg>
  </button>
</template>

<style scoped>
.base-choice {
  display:grid; grid-template-columns:46px minmax(0,1fr) 16px; align-items:center; gap:8px;
  width:100%; min-width:0; padding:11px; border:1px solid #ffffff0d; border-radius:12px;
  color:#f2f2f2; font-size:12px; line-height:16px; text-align:left;
  transition:background .15s,border-color .15s;
}
.base-choice:hover:enabled { border-color:#ffffff40; background:#ffffff03; }
.base-choice[aria-pressed=true],.base-choice[aria-pressed=true]:hover:enabled {
  border-color:#6749f5; background:#503be31a;
}
.choice-image {
  display:block; width:100%; min-width:0; aspect-ratio:1; overflow:hidden;
  border-radius:8px; background:radial-gradient(#515357,#27282c);
}
.choice-info { min-width:0; }
.choice-info span { display:block; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.choice-info small { display:block; margin-top:2px; font-size:11px; color:#b4b5bd; }
.base-choice > svg { width:16px; height:16px; }
.tile { grid-template-columns:minmax(0,1fr) 16px; gap:8px 4px; }
.tile .choice-image { grid-column:1/-1; aspect-ratio:1.4; }
@media (prefers-reduced-motion:reduce) { .base-choice { transition:none; } }
</style>
