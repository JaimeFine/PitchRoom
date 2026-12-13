<script setup lang="ts">
import { computed, ref } from 'vue'
import EChart from '@/components/EChart.vue'
import ChartCard from '@/components/ChartCard.vue'
import RequestState from '@/components/RequestState.vue'
import { useAsyncData } from '@/composables/useAsyncData'
import { dataService } from '@/services'
import type { ECElementEvent, EChartsOption } from '@/lib/echarts'

const season = ref('2014'), limit = ref(5), seriesType = ref<'bar' | 'line'>('bar')
const state = ref<'ready' | 'loading' | 'empty' | 'error'>('ready')
const mounted = ref(true), hidden = ref(false), narrow = ref(false)
const height = ref(360)
const readyCount = ref(0), disposeCount = ref(0), lastClick = ref('尚未点击数据')
const { data, loading, error, reload } = useAsyncData(async signal => {
  const [a, b] = await Promise.all([
    dataService.analytics.getTeamRatings('2014', { limit: 5 }, { signal }),
    dataService.analytics.getTeamRatings('2022', { limit: 5 }, { signal }),
  ])
  return { '2014': a.data, '2022': b.data }
})
const rows = computed(() => data.value?.[season.value as '2014' | '2022'].slice(0, limit.value) || [])
const option = computed<EChartsOption>(() => ({
  grid: { left: 18, right: 35, top: 25, bottom: 30, containLabel: true },
  tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
  xAxis: { type: 'value', name: '评级', nameLocation: 'middle', nameGap: 24 },
  yAxis: { type: 'category', inverse: true, data: rows.value.map(r => r.teamName), axisLabel: { width: 100, overflow: 'truncate' } },
  series: [{ name: '市场评级', type: seriesType.value, data: rows.value.map(r => r.rating), label: { show: true, position: 'right', color: '#b9d8ff', fontSize: 14, formatter: p => typeof p.value === 'number' ? p.value.toFixed(2) : '暂无' }, itemStyle: { color: '#80baff' } }],
}))
const states = [
  { value: 'ready', label: '正常显示' }, { value: 'loading', label: '模拟加载' },
  { value: 'empty', label: '模拟空数据' }, { value: 'error', label: '模拟错误' },
] as const
function clicked(event: ECElementEvent) { lastClick.value = `${String(event.name)}：${String(event.value)}` }
</script>

<template>
  <div class="chart-lab">
    <header class="page-heading"><div><p class="eyebrow">开发验证</p><h1>公共图表组件</h1><p class="page-description">验证组件行为；此页面仅开发模式可用，不是已完成的业务图表。</p></div><span class="source-badge">真实样例 · 评级数据</span></header>
    <RequestState :loading="loading" :error="error" @retry="reload">
      <section class="lab-controls" aria-label="图表组件验证控件">
        <button class="secondary-button" @click="season = season === '2014' ? '2022' : '2014'">切换赛季（当前{{ season }}）</button>
        <button class="secondary-button" @click="limit = limit === 5 ? 3 : 5">切换条数（当前{{ limit }}）</button>
        <button class="secondary-button" @click="seriesType = seriesType === 'bar' ? 'line' : 'bar'">切换类型（当前{{ seriesType }}）</button>
        <button class="secondary-button" @click="narrow = !narrow">{{ narrow ? '恢复容器宽度' : '缩小容器宽度' }}</button>
        <button class="secondary-button" @click="height = height === 360 ? 260 : 360">切换高度（当前{{ height }}）</button>
        <button class="secondary-button" @click="hidden = !hidden">{{ hidden ? '显示容器' : '隐藏容器' }}</button>
        <button class="secondary-button" @click="mounted = !mounted">{{ mounted ? '卸载图表' : '挂载图表' }}</button>
      </section>
      <div class="lab-controls" aria-label="图表状态"><button v-for="item in states" :key="item.value" class="secondary-button" :aria-pressed="state === item.value" @click="state = item.value">{{ item.label }}</button></div>
      <p class="lab-diagnostics" aria-live="polite">成功初始化 {{ readyCount }} 次 · 已销毁 {{ disposeCount }} 次 · {{ lastClick }}</p>
      <div class="lab-chart-wrapper" :class="{ 'lab-chart-narrow': narrow }">
        <ChartCard code="公共组件" title="响应式图表验证" :description="`${season}赛季前${limit}名球队 · ${seriesType === 'bar' ? '柱状图' : '折线图'}`" note="数据来源：本地真实评级样例。此处仅验证更新、尺寸适配与生命周期。">
          <template #actions><span class="source-badge">{{ season }} 赛季</span></template>
          <div v-show="!hidden" class="lab-chart-surface">
            <EChart v-if="mounted" :option="option" :height="height" :label="`${season}赛季前${limit}名球队市场评级`" :loading="state === 'loading'" :empty="state === 'empty'" :error="state === 'error' ? '这是用于验证错误状态的提示。' : null" @ready="readyCount++" @disposed="disposeCount++" @chart-click="clicked" @retry="state = 'ready'" />
            <p v-else class="lab-removed">图表已卸载，实例和监听已清理。</p>
          </div>
          <p v-if="hidden" class="lab-removed">容器已隐藏；点击“显示容器”验证尺寸恢复。</p>
        </ChartCard>
      </div>
      <div class="lab-source"><h2>当前真实数据</h2><p v-for="row in rows" :key="`${row.teamName}-${row.leagueId}`">{{ row.teamName }} · {{ row.rating?.toFixed(3) ?? '暂无' }}</p></div>
    </RequestState>
  </div>
</template>

<style scoped>
.chart-lab .page-description { font-size: 1rem; }
.lab-controls { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 18px; }
.lab-controls button { font-size: .875rem; min-height: 40px; }
.lab-controls button[aria-pressed="true"] { background: #284c74; border-color: #80baff; color: #e2f0ff; }
.lab-diagnostics { margin-bottom: 18px; color: #b3c3d9; font-size: .875rem; line-height: 1.8; }
.lab-chart-wrapper { width: 100%; min-width: 0; }
.lab-chart-narrow { width: 65%; }
.lab-chart-surface { margin: 16px; min-width: 0; }
.lab-removed { min-height: 140px; display: grid; place-items: center; color: #b3c3d9; padding: 20px; font-size: 1rem; text-align: center; }
.lab-source { margin-top: 24px; padding: 20px; border: 1px solid #35435b; border-radius: 8px; }
.lab-source h2 { font-size: 1rem; margin-bottom: 12px; }
.lab-source p { font-size: .875rem; color: #a9b7ca; line-height: 1.9; }
@media (max-width: 600px) { .lab-chart-narrow { width: 90%; } }
</style>
