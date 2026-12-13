<script setup lang="ts">
defineProps<{ label: string; value: string | number; unit?: string; note: string; accent?: boolean }>()
</script>
<template><article class="metric-card" :class="{ 'metric-accent': accent }"><p class="metric-label">{{ label }}</p><p class="metric-value">{{ value }}<span v-if="unit">{{ unit }}</span></p><p class="metric-note">{{ note }}</p></article></template>
