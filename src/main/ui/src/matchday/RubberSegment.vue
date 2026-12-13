<script setup lang="ts" generic="T extends string">
import { vRubberSegment } from './rubberSegment'

defineProps<{ modelValue: T; options: readonly { key: T; label: string }[]; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [key: T] }>()
</script>

<template>
  <div v-rubber-segment="modelValue" class="work-tabs rubber-segment" role="group" :aria-label="label">
    <button v-for="option in options" :key="option.key" type="button" :aria-pressed="modelValue === option.key"
      @click="emit('update:modelValue', option.key)">{{ option.label }}</button>
  </div>
</template>
