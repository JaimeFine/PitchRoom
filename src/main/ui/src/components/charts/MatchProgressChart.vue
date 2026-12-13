<script setup lang="ts">
import { computed, ref } from 'vue'
import EChart from '../EChart.vue'
import { buildProgressOption, filterSnapshots } from '@/lib/business-options'
import type { MatchPhase } from '@/lib/business-options'
import type { OddsSnapshot, ScoreObservation } from '@/types/data'
const props = defineProps<{ snapshots: OddsSnapshot[]; observations: ScoreObservation[]; companies: string[]; phase: MatchPhase }>()
const attempt = ref(0)
const chart = ref<InstanceType<typeof EChart>>()
function resetZoom() { chart.value?.getInstance()?.dispatchAction({ type: 'dataZoom', start: 0, end: 100 }) }
const option = computed(() => buildProgressOption(props.snapshots, props.observations, props.companies, props.phase))
const empty = computed(() => !filterSnapshots(props.snapshots, props.companies, props.phase).some(s => s.homeOdds !== null) && (props.phase === 'pre' || !props.observations.some(o => o.kind !== 'conflict')))
const conflicts = computed(() => props.observations.filter(o => o.kind === 'conflict').length)
</script>
<template><div class="business-chart" data-chart-code="G23"><div class="chart-toolbar"><button class="secondary-button" :disabled="empty" aria-label="重置赛中图缩放" @click="resetZoom">重置缩放</button></div><EChart :key="attempt" ref="chart" :option="option" :height="440" :empty="empty" label="主队水位与总进球观测双轴时间图" empty-text="当前范围没有赔率或比分观测数据" @retry="attempt++" /><p v-if="phase !== 'pre' && conflicts" class="chart-context-note">{{ conflicts }} 个时刻存在比分冲突，比分线在这些位置断开；竖线仅标记明确的比分变化观测。</p></div></template>
