<script setup lang="ts">
import { computed, defineAsyncComponent, watch } from 'vue'
import { ElOption, ElSelect, ElSwitch } from 'element-plus'
import { pageConfigs } from '@/config/pages'
import type { PageKind } from '@/config/pages'
import { useAsyncData } from '@/composables/useAsyncData'
import { usePageFilters } from '@/composables/usePageFilters'
import { reconcileFilterEntities } from '@/lib/page-filters'
import { filterSnapshots, visibleShots } from '@/lib/business-options'
import { loadWorkspacePage } from '@/services/workspace'
import MetricCard from './MetricCard.vue'
import ChartCard from './ChartCard.vue'
import RequestState from './RequestState.vue'
import AppIcon from './AppIcon.vue'
import DataSourceNotes from './DataSourceNotes.vue'
import ChartModuleState from './ChartModuleState.vue'
import type { Component } from 'vue'
import type { MatchPhase } from '@/lib/business-options'

function chartModule(loader: () => Promise<{ default: Component }>) {
  return defineAsyncComponent({ loader, loadingComponent: ChartModuleState, errorComponent: ChartModuleState, delay: 150, timeout: 15000 })
}
const MatchProgressChart = chartModule(() => import('./charts/MatchProgressChart.vue'))
const OddsTrendChart = chartModule(() => import('./charts/OddsTrendChart.vue'))
const TeamRatingChart = chartModule(() => import('./charts/TeamRatingChart.vue'))
const ShotMapChart = chartModule(() => import('./charts/ShotMapChart.vue'))
const CalibrationChart = chartModule(() => import('./charts/CalibrationChart.vue'))
const DispersionChart = chartModule(() => import('./charts/DispersionChart.vue'))
const TeamComparisonChart = chartModule(() => import('./charts/TeamComparisonChart.vue'))
const CumulativeXgChart = chartModule(() => import('./charts/CumulativeXgChart.vue'))
const QualityStages = chartModule(() => import('./charts/QualityStages.vue'))
const implemented = new Set(['G23', 'G01', 'G12', 'G06', 'G16', 'G09', 'G04', 'G07', 'G19'])

const props = defineProps<{ kind: PageKind }>()
const config = computed(() => pageConfigs[props.kind])
const { state: filters, update, choose, reset, isDefault } = usePageFilters(props.kind)
const selection = computed(() => filters.selection)
const companies = computed({ get: () => filters.companies, set: value => update({ companies: value }) })
const phase = computed({ get: () => filters.phase, set: value => update({ phase: value }) })
const goalsOnly = computed({ get: () => filters.goalsOnly, set: value => update({ goalsOnly: value }) })
const teamColors = computed({ get: () => filters.teamColors, set: value => update({ teamColors: value }) })
const showSamples = computed({ get: () => filters.showSamples, set: value => update({ showSamples: value }) })
const { data, loading, error, errorCode, reload } = useAsyncData(signal => loadWorkspacePage(props.kind, selection.value, signal), [selection])
const pageEmpty = computed(() => !!data.value && (props.kind === 'quality' ? !data.value.metrics.length && !data.value.coverage?.length : !data.value.options.length))
const bookmakers = computed(() => [...new Set(data.value?.snapshots?.map(s => s.bookmakerName) || [])].sort())
const filteredSnapshots = computed(() => filterSnapshots(data.value?.snapshots || [], companies.value, phase.value))
const filteredShots = computed(() => visibleShots(data.value?.shots || [], goalsOnly.value, filters.team, filters.player))
const teams = computed(() => [...new Set(data.value?.shots?.map(s => s.team) || [])].sort())
const players = computed(() => [...new Set(data.value?.shots?.filter(s => !filters.team || s.team === filters.team).map(s => s.player) || [])].sort())
const companyCount = computed(() => companies.value.length || bookmakers.value.length)
watch([data, () => filters.team, () => filters.player, () => filters.companies.join('\0')], () => {
  if (!data.value) return
  const patch = reconcileFilterEntities(filters, bookmakers.value, data.value.shots || [])
  if (Object.keys(patch).length) update(patch)
})
const metrics = computed(() => (data.value?.metrics || []).map((m, i) => {
  if (i === 0 && props.kind === 'review') return { ...m, value: filteredSnapshots.value.length.toLocaleString() }
  if (i === 1 && props.kind === 'review') return { ...m, label: '已选博彩公司', value: companyCount.value, note: `当前样例共${bookmakers.value.length}家，留空表示全部` }
  if (i === 0 && props.kind === 'events') return { ...m, value: filteredShots.value.length, note: goalsOnly.value ? '已筛选为进球射门' : m.note }
  if (i === 1 && props.kind === 'events') return { ...m, label: '整场射门事件中的进球', note: '整场统计，不随筛选改变；不含点球大战' }
  if (i === 2 && props.kind === 'events') return { ...m, label: '整场两队累计 xG', note: '整场统计，不随球队、球员或进球筛选改变' }
  return m
}))
const seasonIndex = computed(() => data.value?.options.findIndex(o => o.id === selection.value) ?? -1)
const modes: { value: MatchPhase; label: string }[] = [{ value: 'all', label: '全部快照' }, { value: 'pre', label: '只看赛前' }, { value: 'live', label: '只看赛中' }]
function chooseTeam(value: string | undefined) { update({ team: value || '', player: '' }) }
function choosePlayer(value: string | undefined) { update({ player: value || '' }) }
function moveSeason(offset: number) { const next = data.value?.options[seasonIndex.value + offset]; if (next) choose(next.id) }
function previews(code: string) {
  const notes = [...(data.value?.previews[code] || [])]
  if (code === 'G23') notes.unshift(`当前筛选 ${filteredSnapshots.value.length.toLocaleString()} 条快照`)
  if (code === 'G01') notes.push(`当前公司范围的赛前快照 ${(data.value?.snapshots?.filter(s => s.phase === 'pre' && (!companies.value.length || companies.value.includes(s.bookmakerName))).length || 0).toLocaleString()} 条`)
  if (code === 'G06') notes.push(`当前筛选 ${filteredShots.value.length} 次射门`)
  return notes
}
</script>

<template>
  <header class="page-heading"><div><p class="eyebrow">{{ config.section }}</p><h1>{{ config.title }}</h1><p class="page-description">{{ config.description }}</p></div><div class="heading-actions"><span class="source-badge">{{ config.source }}</span><button v-if="kind !== 'quality'" class="secondary-button" :disabled="isDefault" @click="reset">恢复默认筛选</button></div></header>
  <RequestState :loading="loading" :error="error" :error-code="errorCode" :empty="pageEmpty" :can-reset="kind !== 'quality' && !isDefault" empty-text="当前数据源没有可选择的比赛或赛季，请重新加载或恢复默认筛选。" @retry="reload" @reset="reset">
    <template v-if="data">
      <section v-if="kind !== 'quality'" class="filter-panel" aria-label="页面数据筛选">
        <label class="filter-field" :class="kind === 'analytics' ? 'filter-compact' : 'filter-wide'"><span>{{ config.filterLabel }}</span><ElSelect :model-value="selection" :aria-label="config.filterAria" :filterable="kind === 'teams'" @change="choose"><ElOption v-for="option in data.options" :key="option.id" :label="option.label" :value="option.id" /></ElSelect></label>
        <template v-if="kind === 'review'"><label class="filter-field"><span>博彩公司</span><ElSelect v-model="companies" aria-label="筛选博彩公司" multiple collapse-tags :max-collapse-tags="2" collapse-tags-tooltip clearable placeholder="全部博彩公司"><ElOption v-for="name in bookmakers" :key="name" :label="name" :value="name" /></ElSelect></label><div class="filter-shortcut button-pair"><button class="text-button" @click="companies = bookmakers.slice(0, 5)">只看前5家</button><button class="text-button" :disabled="!companies.length" @click="companies = []">全部公司</button></div></template>
        <div v-if="kind === 'analytics'" class="filter-shortcut button-pair"><button class="secondary-button" :disabled="seasonIndex <= 0" @click="moveSeason(-1)">上一季</button><button class="secondary-button" :disabled="seasonIndex >= data.options.length - 1" @click="moveSeason(1)">下一季</button></div>
        <label v-if="kind === 'events'" class="switch-field"><ElSwitch v-model="goalsOnly" aria-label="只看进球射门" /><span>只看进球</span></label>
        <label v-if="kind === 'events'" class="switch-field"><ElSwitch v-model="teamColors" aria-label="按球队着色" /><span>按球队着色</span></label>
        <template v-if="kind === 'events'"><label class="filter-field"><span>射门球队</span><ElSelect :model-value="filters.team" aria-label="筛选射门球队" clearable placeholder="全部球队" @change="chooseTeam"><ElOption v-for="team in teams" :key="team" :label="team" :value="team" /></ElSelect></label><label class="filter-field filter-player"><span>射门球员</span><ElSelect :model-value="filters.player" aria-label="筛选射门球员" filterable clearable placeholder="全部射门球员" @change="choosePlayer"><ElOption v-for="player in players" :key="player" :label="player" :value="player" /></ElSelect></label></template>
        <p v-if="kind === 'teams'" class="filter-hint">{{ data.options.length }} 场样例 · 支持搜索队名</p><p v-if="kind === 'analytics'" class="filter-hint">手动切换，停在你想比较的赛季。</p>
      </section>
      <div v-if="kind !== 'quality'" class="filter-summary" aria-label="当前筛选摘要" aria-live="polite">
        <template v-if="kind === 'review'"><span>{{ modes.find(m => m.value === phase)?.label }}</span><span>{{ companyCount }} 家公司</span><span>{{ filteredSnapshots.length.toLocaleString() }} 条快照</span></template>
        <template v-else-if="kind === 'events'"><span>{{ filters.team || '全部球队' }}</span><span>{{ filters.player || '全部射门球员' }}</span><span>{{ goalsOnly ? '仅进球' : '全部结果' }} · {{ filteredShots.length }} 次射门</span></template>
        <template v-else-if="kind === 'analytics'"><span>{{ selection }}赛季</span><span>评级 Top 10</span><span>校准为全局统计</span></template>
        <template v-else><span>{{ data.context?.label }}</span></template>
      </div>
      <div v-if="kind === 'quality'" class="notice"><AppIcon name="info" /><p>以下规模来自交付材料中的完整历史数据，<strong>不代表当前浏览器可查询的样例数量</strong>。</p></div>
      <section v-if="data.context" class="match-banner"><div><span class="eyebrow">{{ kind === 'review' ? '精选复盘' : '当前比赛' }}</span><h2>{{ data.context.label }}</h2><p>{{ data.context.caption }}</p></div><div class="score-display"><span>{{ data.context.valueLabel }}</span><strong>{{ data.context.value }}</strong></div></section>
      <div class="metrics-grid"><MetricCard v-for="(metric, i) in metrics" :key="metric.label" v-bind="metric" :accent="i === 0" /></div>
      <section v-if="data.coverage" class="coverage-panel"><header><span class="eyebrow">当前可用</span><h2>当前样例覆盖</h2><p>以下数量对应当前可用数据，可以在相应页面选择。</p></header><div class="coverage-grid"><article v-for="item in data.coverage" :key="item.label"><AppIcon :name="item.icon" :size="23" /><h3>{{ item.label }}</h3><p class="coverage-count">{{ item.value }}<span>场</span></p><p>{{ item.description }}</p></article></div></section>
      <div class="chart-grid">
        <ChartCard v-for="chart in config.charts" :key="chart.code" v-bind="chart" :class="{ 'span-full': chart.wide }">
          <template v-if="implemented.has(chart.code)" #actions>
            <div v-if="chart.code === 'G23'" class="segmented" aria-label="快照范围">
              <button v-for="mode in modes" :key="mode.value" :aria-pressed="phase === mode.value" :class="{ selected: phase === mode.value }" @click="phase = mode.value as MatchPhase">{{ mode.label }}</button>
            </div>
            <div v-else-if="chart.code === 'G12'" class="season-buttons" aria-label="评级赛季">
              <button v-for="option in data.options" :key="option.id" :aria-pressed="selection === option.id" :class="{ selected: selection === option.id }" @click="choose(option.id)">{{ option.id }}</button>
            </div>
            <label v-else-if="chart.code === 'G16'" class="switch-field"><ElSwitch v-model="showSamples" aria-label="按样本量显示点大小" /><span>按样本量显示点大小</span></label>
            <span v-else class="source-badge">{{ chart.code === 'G19' ? '等待阶段数据' : '真实样例' }}</span>
          </template>
          <template v-if="implemented.has(chart.code)" #default>
            <MatchProgressChart v-if="chart.code === 'G23'" :snapshots="data.snapshots || []" :observations="data.scoreObservations || []" :companies="companies" :phase="phase" />
            <OddsTrendChart v-else-if="chart.code === 'G01'" :snapshots="data.snapshots || []" :companies="companies" />
            <TeamRatingChart v-else-if="chart.code === 'G12'" :rows="data.rankings || []" :season="selection" />
            <ShotMapChart v-else-if="chart.code === 'G06'" :shots="data.shots || []" :goals-only="goalsOnly" :team-colors="teamColors" :team="filters.team" :player="filters.player" />
            <CalibrationChart v-else-if="chart.code === 'G16'" :bins="data.calibrationBins || []" :show-samples="showSamples" />
            <DispersionChart v-else-if="chart.code === 'G09'" :snapshots="data.snapshots || []" :companies="companies" :phase="phase" />
            <TeamComparisonChart v-else-if="chart.code === 'G04'" :teams="data.teamStats || []" />
            <CumulativeXgChart v-else-if="chart.code === 'G07'" :series="data.xgSeries || []" />
            <QualityStages v-else-if="chart.code === 'G19'" />
          </template>
          <template v-if="chart.code === 'G12' || previews(chart.code).length" #preview>
            <div v-if="chart.code === 'G12'" class="ranking-preview">
              <span class="tiny-label">{{ selection }}赛季 · 当前样例前三名</span>
              <div v-for="(row, i) in data.rankings?.slice(0, 3)" :key="`${row.teamName}-${row.leagueId}`" class="rank-item"><span class="rank-number">{{ i + 1 }}</span><strong>{{ row.teamName }}</strong><span>{{ row.rating?.toFixed(3) ?? '暂无' }}</span></div>
              <p v-if="!data.rankings?.length">当前赛季暂无评级数据。</p>
            </div>
            <span v-for="note in previews(chart.code)" :key="note">{{ note }}</span>
          </template>
        </ChartCard>
      </div>
      <section v-if="kind === 'quality'" class="reading-notes"><h2>阅读这些数据时</h2><div><p><strong>独立的数据来源</strong>市场、技术统计和事件的比赛编号各自独立，目前不做跨层因果分析。</p><p><strong>明确的单位</strong>快照是一条时间记录，比赛是一场赛事；聚合后的数量变化不等于删掉了相同比例的数据。</p><p><strong>可用范围有限</strong>西甲有380场比赛列表，但轻量详情未绑定比赛，不会为所有场次复用同一份数据。</p></div></section>
      <DataSourceNotes :sources="data.sources" :scope="config.scope" />
      <p v-if="kind === 'events'" class="scope-caption">数据来源：<a href="https://github.com/statsbomb/open-data" target="_blank" rel="noopener noreferrer">StatsBomb open-data ↗</a></p>
    </template>
  </RequestState>
  <RouterLink v-if="error && kind === 'review'" class="recovery-link" to="/matches/2277873">返回可用样例比赛 →</RouterLink>
</template>
