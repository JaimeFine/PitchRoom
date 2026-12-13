<script setup lang="ts">
import { computed, ref } from 'vue'
import EChart from '../EChart.vue'
import { buildRatingOption } from '@/lib/business-options'
import type { TeamRating } from '@/types/data'
const props = defineProps<{ rows: TeamRating[]; season: string }>()
const attempt = ref(0)
const option = computed(() => buildRatingOption(props.rows))
</script>
<template><div class="business-chart" data-chart-code="G12"><EChart :key="attempt" :option="option" :height="490" :empty="!rows.some(r => r.rating !== null)" :label="`${season}赛季球队市场评级前十名`" @retry="attempt++" /></div></template>
