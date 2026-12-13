<script setup lang="ts">
defineProps<{ error?: Error }>()
function refresh() { window.location.reload() }
</script>
<template><div class="module-state" :role="error ? 'alert' : 'status'" aria-live="polite"><p>{{ error ? '图表模块暂时无法加载' : '正在加载图表模块…' }}</p><template v-if="error"><p>数据摘要仍可阅读。请检查连接，再刷新页面。</p><button class="secondary-button" @click="refresh">刷新页面</button></template></div></template>
<style scoped>.module-state{min-height:220px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;color:#a9b7ca;font-size:16px;line-height:1.8}</style>
