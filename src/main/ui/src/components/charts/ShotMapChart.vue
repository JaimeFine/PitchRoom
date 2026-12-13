<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import EChart from '../EChart.vue'
import { buildShotsOption, visibleShots } from '@/lib/business-options'
import type { ECElementEvent } from '@/lib/echarts'
import type { Shot } from '@/types/data'
const props = withDefaults(defineProps<{ shots: Shot[]; goalsOnly: boolean; teamColors: boolean; team?: string; player?: string }>(), { team: '', player: '' })
const frame = ref<HTMLDivElement>(), width = ref(600), attempt = ref(0), picked = ref<Shot | null>(null)
let observer: ResizeObserver | undefined
const measure = () => { width.value = frame.value?.clientWidth ?? 0 }
onMounted(() => { measure(); if (typeof ResizeObserver !== 'undefined' && frame.value) { observer = new ResizeObserver(measure); observer.observe(frame.value) }; window.addEventListener('resize', measure) })
onBeforeUnmount(() => { observer?.disconnect(); window.removeEventListener('resize', measure) })
const height = computed(() => Math.round(Math.max(0, width.value - 32) * 2 / 3 + 76))
const rows = computed(() => visibleShots(props.shots, props.goalsOnly, props.team, props.player))
const option = computed(() => buildShotsOption(props.shots, props.goalsOnly, props.teamColors, props.team, props.player))
watch(() => [props.shots, props.goalsOnly, props.teamColors, props.team, props.player], () => { picked.value = null })
function clicked(event: ECElementEvent) { picked.value = (event.data as { shot?: Shot })?.shot ?? null }
</script>
<template>
  <div class="business-chart" data-chart-code="G06">
    <div ref="frame" class="pitch-frame"><EChart :key="attempt" :option="option" :height="height" :empty="!rows.length" :label="`射门位置图，当前显示${rows.length}次射门，120乘80坐标`" empty-text="当前筛选下没有具备坐标的射门" @chart-click="clicked" @retry="attempt++" /></div>
    <p class="chart-context-note">点大小表示xG；菱形表示进球，圆点表示未进球。两队射门均按数据源统一的进攻方向显示，不代表实际半场朝向。</p>
    <p v-if="picked" class="shot-selection" role="status">{{ picked.player }} · {{ picked.team }} · {{ picked.minute }}分钟 · xG {{ picked.xg?.toFixed(3) ?? '暂无' }} · {{ picked.outcome }}</p>
    <details class="chart-details"><summary>查看射门明细（{{ rows.length }}）</summary><div class="chart-table-scroll"><table><thead><tr><th>球员</th><th>球队</th><th>分钟</th><th>xG</th><th>结果</th></tr></thead><tbody><tr v-for="shot in rows" :key="`${shot.matchId}-${shot.eventOrder}`"><td>{{ shot.player }}</td><td>{{ shot.team }}</td><td>{{ shot.minute }}</td><td>{{ shot.xg?.toFixed(3) ?? '暂无' }}</td><td>{{ shot.outcome }}</td></tr></tbody></table></div></details>
  </div>
</template>
