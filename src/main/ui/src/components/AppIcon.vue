<script setup lang="ts">
withDefaults(defineProps<{ name: string; size?: number }>(), { size: 20 })
const paths: Record<string, string> = {
  pitch: 'M3 4h18v16H3z M12 4v16 M3 9h4v6H3 M21 9h-4v6h4 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  review: 'M3 17l5-6 4 3 6-9 3 3 M3 4v16h18',
  analytics: 'M4 20V10h4v10 M10 20V4h4v16 M16 20v-7h4v7',
  teams: 'M9 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M21 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M1 20v-3a5 5 0 0 1 10 0v3 M13 20v-3a5 5 0 0 1 10 0v3',
  events: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M12 9v6 M9 12h6',
  quality: 'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M8 12l3 3 5-6',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  collapse: 'M9 5l-6 7 6 7 M15 5l6 7-6 7',
  close: 'M6 6l12 12 M18 6L6 18',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 11v6 M12 7v1',
}
</script>
<template><svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[name] || paths.info" /></svg></template>
