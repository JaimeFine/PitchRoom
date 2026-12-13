<script setup lang="ts">
import { computed, ref } from 'vue'
import EChart from '../EChart.vue'
import { buildComparisonOption, comparisonMetrics, metricText } from '@/lib/extended-options'
import type { TeamStats } from '@/types/data'
const props = defineProps<{ teams: TeamStats[] }>()
const mode = ref<'radar' | 'bar'>('radar'), attempt = ref(0)
const option = computed(() => buildComparisonOption(props.teams, mode.value))
const complete = computed(() => comparisonMetrics.filter(m => props.teams.every(t => t.metrics[m.key] !== null)))
</script>
<template><div class="business-chart"><div class="chart-toolbar"><div class="segmented" aria-label="技术统计图类型"><button :aria-pressed="mode === 'radar'" :class="{selected:mode === 'radar'}" @click="mode = 'radar'">雷达图</button><button :aria-pressed="mode === 'bar'" :class="{selected:mode === 'bar'}" @click="mode = 'bar'">双柱图</button></div></div><EChart :key="attempt" :option="option" :height="mode === 'radar' ? 420 : 550" :empty="!teams.length || (mode === 'radar' && complete.length < 3)" label="双方技术统计对比" empty-text="完整指标不足3项，请切换双柱图或查看明细" @retry="attempt++" /><p class="chart-context-note">雷达各轴采用独立上限，只展示双方均有值的指标；上限覆盖实际最大值。双柱按指标分别使用原值坐标轴；次数与百分比不共用刻度。犯规、越位较多不代表表现更好。</p><details class="comparison-details"><summary>查看技术指标原值</summary><div class="comparison-scroll"><table class="comparison-table"><thead><tr><th>指标</th><th v-for="t in teams" :key="t.teamName">{{ t.teamName }}</th></tr></thead><tbody><tr v-for="m in comparisonMetrics" :key="m.key"><th>{{ m.label }}</th><td v-for="t in teams" :key="t.teamName">{{ metricText(t.metrics[m.key],m.unit) }}</td></tr></tbody></table></div></details></div></template>
<style scoped>.comparison-details{margin-top:16px;font-size:14px}.comparison-details summary{cursor:pointer;padding:10px 0}.comparison-scroll{overflow-x:auto}.comparison-table{width:100%;border-collapse:collapse;min-width:340px}.comparison-table th,.comparison-table td{padding:10px;text-align:left;border-bottom:1px solid #283449}.comparison-table th{font-weight:500;color:#a9b7ca}</style>
