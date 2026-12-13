<script setup lang="ts">
import AppIcon from './AppIcon.vue'
withDefaults(defineProps<{ code: string; title: string; description: string; note: string; message?: string }>(), { message: '图表将在后续步骤接入' })
</script>
<template><section class="chart-card"><header class="chart-header"><div><span class="chart-code">{{ code }}</span><h2>{{ title }}</h2><p>{{ description }}</p></div><slot name="actions"><span class="pending-badge">待接图表</span></slot></header><slot><div class="chart-placeholder"><div class="placeholder-symbol"><AppIcon name="analytics" :size="28" /></div><strong>{{ message }}</strong><span>当前展示页面框架与真实数据摘要</span></div></slot><div v-if="$slots.preview" class="chart-preview"><slot name="preview" /></div><footer class="chart-note"><AppIcon name="info" :size="15" /><span>{{ note }}</span></footer></section></template>
