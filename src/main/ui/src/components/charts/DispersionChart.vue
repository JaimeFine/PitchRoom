<script setup lang="ts">
import { computed, ref } from 'vue'
import EChart from '../EChart.vue'
import { buildDispersionOption, calculateDispersion } from '@/lib/extended-options'
import type { MatchPhase } from '@/lib/business-options'
import type { OddsSnapshot } from '@/types/data'
const props = defineProps<{ snapshots: OddsSnapshot[]; companies: string[]; phase: MatchPhase }>()
const points = computed(() => calculateDispersion(props.snapshots, props.companies, props.phase))
const option = computed(() => buildDispersionOption(points.value))
const attempt = ref(0)
</script>
<template><div class="business-chart"><EChart :key="attempt" :option="option" :empty="!points.length" :height="360" label="小时内主队水位样本标准差" empty-text="当前筛选没有至少3条有效水位的小时桶" @retry="attempt++" /><p class="chart-context-note">当前 {{ points.length }} 个有效小时桶。随公司及快照范围重算；每桶至少3条，使用样本标准差（n−1）。记录更新较频繁的公司权重更高，含时间波动，不能据此推断冷门概率。</p></div></template>
