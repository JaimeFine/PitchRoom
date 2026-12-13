<script setup lang="ts">
defineProps<{ headingId: string; title: string; kicker: string; description?: string }>()
</script>

<template>
  <header class="page-title">
    <div class="page-title-copy">
      <span class="kicker">{{ kicker }}</span>
      <h1 :id="headingId">{{ title }}</h1>
      <p v-if="description">{{ description }}</p>
    </div>
    <slot />
  </header>
</template>
