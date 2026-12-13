<script setup lang="ts">
import { computed, ref } from 'vue'
import EChart from '../EChart.vue'
import { buildXgOption } from '@/lib/extended-options'
import type { XgSeries } from '@/types/data'
const props = defineProps<{ series: XgSeries[] }>()
const option = computed(() => buildXgOption(props.series))
const missing = computed(() => props.series.reduce((n,s) => n + s.missingXgCount,0))
const attempt = ref(0)
</script>
<template><div class="business-chart"><EChart :key="attempt" :option="option" :height="360" :empty="!series.some(s => s.points.length > 1)" label="两队整场累计期望进球阶梯曲线" @retry="attempt++" /><p class="chart-context-note">整场两队累计值，只随比赛切换；不受上方射门球队、球员和进球筛选影响。按半场、分钟及文件事件顺序累加，分钟不额外加45；排除点球大战。<template v-if="missing">缺失 xG 的 {{ missing }} 次事件未计入，累计值可能不完整。</template></p></div></template>
