<script setup lang="ts">
import { computed, ref } from 'vue'
import EChart from '../EChart.vue'
import { buildCalibrationOption } from '@/lib/business-options'
import type { CalibrationBin } from '@/types/data'
const props = defineProps<{ bins: CalibrationBin[]; showSamples: boolean }>()
const attempt = ref(0)
const option = computed(() => buildCalibrationOption(props.bins, props.showSamples))
</script>
<template><div class="business-chart" data-chart-code="G16"><EChart :key="attempt" :option="option" :height="420" :empty="!bins.some(b => b.predictedProbability !== null && b.actualRate !== null)" label="隐含上盘概率与实际上盘打出率校准曲线" @retry="attempt++" /><p class="chart-context-note">虚线为理想参考；{{ showSamples ? '点越大表示分箱样本越多。' : '各分箱使用相同点大小。' }}悬停可查看概率、打出率和样本数。</p></div></template>
