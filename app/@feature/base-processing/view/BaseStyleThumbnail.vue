<script setup lang="ts">
import { useId } from 'vue';
import type { BaseShape } from '~/@engine/base-processing';
defineProps<{ shape: BaseShape }>();
const id = useId().replace(/:/g, '');
</script>
<template>
  <img v-if="shape === 'white-cloud' || shape === 'black-disc'" class="base-style-thumbnail"
    :src="`/bases/${shape}-thumb.webp`" alt="" draggable="false"
  >
  <svg v-else viewBox="0 0 160 112" class="base-style-thumbnail" aria-hidden="true">
    <defs>
      <linearGradient :id="id + '-side'" x2="0" y2="1"><stop stop-color="#a2a5ad" /><stop offset="1" stop-color="#4b4e55" /></linearGradient>
    </defs>
    <ellipse cx="80" cy="83" rx="52" ry="10" fill="#111" opacity=".25" />
    <template v-if="shape === 'square' || shape === 'custom'">
      <path d="m25 55 58-25 53 24v23L80 98 25 74Z" :fill="`url(#${id}-side)`" /><path d="m25 55 58-25 53 24-56 24Z" fill="#d1d3d8" /><path d="M80 78v20" stroke="#686c75" />
    </template>
    <template v-else-if="shape === 'hexagon'">
      <path d="m29 45 49-17 49 17 9 30-49 19-49-17Z" :fill="`url(#${id}-side)`" /><path d="m29 45 49-17 49 17 9 12-49 19-49-17Z" fill="#d1d3d8" />
    </template>
    <template v-else>
      <path d="M26 54v19c0 25 108 25 108 0V54Z" :fill="`url(#${id}-side)`" /><ellipse cx="80" cy="54" rx="54" ry="21" fill="#d1d3d8" />
    </template>
  </svg>
</template>
<style scoped>.base-style-thumbnail{display:block;width:100%;height:100%;object-fit:contain}img.base-style-thumbnail{filter:drop-shadow(0 3px 3px #0003)}</style>
