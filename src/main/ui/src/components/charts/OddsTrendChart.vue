<script setup lang="ts">
import { computed, ref } from 'vue'
import EChart from '../EChart.vue'
import { buildOddsOption, filterSnapshots } from '@/lib/business-options'
import type { OddsSnapshot } from '@/types/data'
const props = defineProps<{ snapshots: OddsSnapshot[]; companies: string[] }>()
const attempt = ref(0)
const chart = ref<InstanceType<typeof EChart>>()
function resetZoom() { chart.value?.getInstance()?.dispatchAction({ type: 'dataZoom', start: 0, end: 100 }) }
const option = computed(() => buildOddsOption(props.snapshots, props.companies))
const empty = computed(() => !filterSnapshots(props.snapshots, props.companies, 'pre').some(s => s.homeOdds !== null))
</script>
<template><div class="business-chart" data-chart-code="G01"><div class="chart-toolbar"><button class="secondary-button" :disabled="empty" aria-label="重置赛前图缩放" @click="resetZoom">重置缩放</button></div><EChart :key="attempt" ref="chart" :option="option" :height="390" :empty="empty" label="各博彩公司赛前主队水位走势" empty-text="当前公司范围没有赛前水位数据" @retry="attempt++" /><p class="chart-context-note">图例仅临时隐藏曲线，不改变样本统计；拖动底部滑块或在图内缩放时间。</p></div></template>
