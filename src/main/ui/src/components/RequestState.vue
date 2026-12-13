<script setup lang="ts">
import { ElButton, ElSkeleton } from 'element-plus'
import { computed } from 'vue'
import { requestPresentation } from '@/lib/request-presentation'
const props = withDefaults(defineProps<{ loading: boolean; error: string | null; errorCode?: string | null; empty?: boolean; emptyText?: string; canReset?: boolean }>(), { empty: false, emptyText: '当前数据范围暂无可展示的记录。', canReset: false })
const presentation = computed(() => requestPresentation(props.errorCode))
defineEmits<{ retry: []; reset: [] }>()
</script>
<template><div :aria-busy="loading"><div v-if="loading" class="request-panel" role="status" aria-live="polite"><h2>正在读取数据</h2><p>请稍候，完成后会显示当前选择的内容。</p><ElSkeleton :rows="3" animated /></div><div v-else-if="error" class="request-panel request-error" role="alert"><h2>{{ presentation.title }}</h2><p>{{ error }}</p><p>{{ presentation.hint }}</p><div class="request-actions"><ElButton @click="$emit('retry')">重新加载</ElButton><ElButton v-if="canReset" @click="$emit('reset')">恢复默认筛选</ElButton></div></div><div v-else-if="empty" class="request-panel" role="status" aria-live="polite"><h2>暂无可展示的数据</h2><p>{{ emptyText }}</p><div class="request-actions"><ElButton @click="$emit('retry')">重新加载</ElButton><ElButton v-if="canReset" @click="$emit('reset')">恢复默认筛选</ElButton></div></div><slot v-else /></div></template>
<style scoped>.request-panel h2{font-size:20px;margin-bottom:14px}.request-panel>p{font-size:16px;overflow-wrap:anywhere}.request-actions{display:flex;flex-wrap:wrap;gap:12px}.request-actions :deep(.el-button){margin-left:0}</style>
