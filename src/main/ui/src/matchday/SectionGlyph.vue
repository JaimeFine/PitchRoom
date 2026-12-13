<script setup lang="ts">
defineProps<{ name: 'fixtures' | 'data' | 'replay' | 'picks' | 'model' }>()
</script>

<template>
  <svg class="section-glyph" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
    <path v-if="name === 'fixtures'" d="M3 4h14v12H3zM10 4v12M3 7.5h2V12H3m14-4.5h-2V12h2m-5-2a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z"/>
    <path v-else-if="name === 'data'" d="M4 16V5m0 11h12M7 13V9m4 4V6m4 7V3"/>
    <path v-else-if="name === 'replay'" d="M6 4.5v11L15 10 6 4.5Z"/>
    <path v-else-if="name === 'picks'" d="M5 4h10v12l-2.5-1-2.5 1-2.5-1L5 16zM8 8h4m-4 3h4"/>
    <path v-else d="M5 4h10v12H5zM8 8h4m-4 3h4M8 2.8v2.4m4-2.4v2.4"/>
  </svg>
</template>
