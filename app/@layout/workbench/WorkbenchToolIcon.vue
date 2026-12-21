<script setup lang="ts">
import type { ToolId } from './tool-library';

defineProps<{ id: ToolId | 'more' }>();
</script>

<template>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <g v-if="id === 'image'">
      <path d="M13 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8" />
      <circle cx="8" cy="9" r="1.5" fill="currentColor" stroke="none" />
      <path d="m4 18 5-5 4 4 3-3 5 5M18 2l1.3 3.7L23 7l-3.7 1.3L18 12l-1.3-3.7L13 7l3.7-1.3Z" />
    </g>
    <path v-else-if="id === 'model'" fill="currentColor" stroke="none" d="m9 6 2.7 6.3L18 15l-6.3 2.7L9 24l-2.7-6.3L0 15l6.3-2.7ZM19 0l1.5 4.5L25 6l-4.5 1.5L19 12l-1.5-4.5L13 6l4.5-1.5Z" transform="translate(1 0) scale(.88)" />
    <path v-else-if="id === 'segment'" fill="currentColor" stroke="none" d="M12 2 22 7 12 12 2 7ZM2 10l8.5 4.3V23L2 18.5Zm20 0-8.5 4.3V23l8.5-4.5Z" />
    <g v-else-if="id === 'joint'" stroke-linecap="butt">
      <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" />
      <path d="m5 5 4 4m6 6 4 4M5 19l4-4m6-6 4-4" />
    </g>
    <g v-else-if="id === 'base'" stroke-width="1.6" stroke-linecap="butt">
      <ellipse cx="12" cy="7" rx="9" ry="4" />
      <path d="M3 7v9c0 5 18 5 18 0V7M3 12c0 5 18 5 18 0M8 16v4m8-4v4" />
    </g>
    <g v-else-if="id === 'print'">
      <path d="M3 3h18M6 3v16H3v3h18v-3h-3V3M9 4v4h6V4M12 8v3M6 19h12" />
      <path d="m12 12 3 1.5v3L12 18l-3-1.5v-3Zm0 3v3m-3-4.5 3 1.5 3-1.5" />
    </g>
    <g v-else-if="id === 'more'" fill="currentColor" stroke="none">
      <rect x="3" y="3" width="6" height="6" rx="1" /><rect x="15" y="3" width="6" height="6" rx="1" />
      <rect x="3" y="15" width="6" height="6" rx="1" /><path d="M17 13h2v4h4v2h-4v4h-2v-4h-4v-2h4Z" />
    </g>
    <path v-else-if="id === 'retopo'" d="m12 2 9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5M3 12l9 5 9-5M12 12v10M7.5 4.5l9 5v10m0-15-9 5v10" />
    <path v-else-if="id === 'uv'" d="M2 9.5h5v-5h5v5h10v5H12v5H7v-5H2Zm5 0h5v5H7Zm10 0v5" />
    <path v-else-if="id === 'texture'" d="M9 13 18 3a2.1 2.1 0 0 1 3 3l-10 9M9 13c-5-1-3 6-7 7 5 2 10 0 9-5ZM13 9l2 2" />
    <g v-else-if="id === 'rig'">
      <circle cx="12" cy="4.5" r="2.5" /><circle cx="12" cy="14" r="1.5" />
      <path d="M12 7v5.5M3 8l9 2 9-2M11 15l-4 6m6-6 4 6" />
    </g>
    <g v-else-if="id === 'animation'">
      <rect x="2.5" y="4" width="19" height="16" rx="2" />
      <path d="M7 4v16M17 4v16M2.5 9H7m-4.5 6H7M17 9h4.5M17 15h4.5" />
      <path fill="currentColor" stroke="none" d="m10 8 5.5 4-5.5 4Z" />
    </g>
    <g v-else-if="id === 'multicolor'">
      <circle cx="12" cy="8" r="5" /><circle cx="8" cy="15" r="5" /><circle cx="16" cy="15" r="5" />
    </g>
    <g v-else-if="id === 'render'">
      <path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
      <circle cx="12" cy="13" r="4" />
    </g>
  </svg>
</template>
