<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ClubMark from './ClubMark.vue'
import { vRubberSegment } from './rubberSegment'
import { formatDate, formName, outcomeNames, percentage, type Analysis, type Fixture } from './api'
const input = defineProps<{ fixture: Fixture; asOf?: string; analysis?: Analysis; error: string; final?: { home: number; away: number } | null }>()
const send = defineEmits<{ replay: []; model: []; retry: []; fixtures: [] }>()
const frame = ref<'overview' | 'form' | 'scores'>('overview')
// A slow analysis request can unmount the strip between fixtures.
const previousOdds = ref<Fixture['probabilities']>()
watch(() => input.fixture, (_, prior) => {
  previousOdds.value = prior.probabilities
  frame.value = 'overview'
})
const mainOdds = computed(() => Math.max(...input.fixture.probabilities))
const scoreScale = computed(() => Math.max(...(input.analysis?.grid.flat() ?? [0]), .001))
const topScores = computed(() => (input.analysis?.grid ?? []).flatMap((row, h) => row.map((p, a) => ({ h, a, p }))).sort((x, y) => y.p - x.p).slice(0, 3))
const compare = computed(() => input.analysis ? [
  { label: '近况积分', home: input.analysis.home.recentPts, away: input.analysis.away.recentPts, unit: '分' },
  { label: '近况进球', home: input.analysis.home.recentGf, away: input.analysis.away.recentGf, unit: '球' },
  { label: '近况失球', home: input.analysis.home.recentGa, away: input.analysis.away.recentGa, unit: '球' },
] : [])
const clubs = computed(() => input.analysis ? [
  { club: input.fixture.homeTeam, data: input.analysis.home, alias:input.fixture.homeAlias, venue: '主队' },
  { club: input.fixture.awayTeam, data: input.analysis.away, alias:input.fixture.awayAlias, venue: '客队' },
] : [])
const goalDistribution = computed(() => {
  const totals = [0,0,0,0,0,0]
  if (!input.analysis) return totals
  input.analysis.grid.forEach((row,home) => row.forEach((p,away) => {
    const bucket = Math.min(5,home+away)
    totals[bucket] = (totals[bucket] ?? 0) + p
  }))
  totals[5] = (totals[5] ?? 0) + input.analysis.remaining
  return totals
})
const biggestGoalBucket = computed(() => Math.max(.001,...goalDistribution.value))
const frames = [{ key: 'overview', label: '赛前总览' }, { key: 'form', label: '近期战绩' }, { key: 'scores', label: '比分分布' }] as const
</script>

<template>
  <section aria-labelledby="analysis-heading" class="analysis-stage">
    <header class="banner analysis-hero crystal-emerald-card crystal-emerald-card--feature" data-motion-panel>
      <span class="crystal-rim" aria-hidden="true"></span>
      <div class="banner-inner"><div class="kicker banner-kicker"><span></span> 意甲 · {{ formatDate(fixture.date) }}</div>
        <h1 id="analysis-heading" :style="{ '--match-units': fixture.homeTeam.length + fixture.awayTeam.length + 3.8 }"><span class="hero-team"><ClubMark :team="fixture.homeAlias" /><span class="hero-team-name">{{ fixture.homeTeam }}</span></span><span class="join"> vs </span><span class="hero-team"><ClubMark :team="fixture.awayAlias" /><span class="hero-team-name">{{ fixture.awayTeam }}</span></span></h1>
        <p>回到开球前，看看两队的状态与胜算。</p>
        <div class="hero-tools"><button type="button" class="secondary-cta switch-fixture" @click="$emit('fixtures')">选择其他比赛 ↓</button><span class="archive-badge" :data-settled="final ? '' : undefined">{{ final ? `全场 ${final.home}:${final.away}` : '历史赛事 · 赛前视角' }}</span><button type="button" class="secondary-cta" @click="send('replay')">竞猜本场 <span aria-hidden="true">↗</span></button></div>
      </div>
    </header>
    <div class="analysis-book section-book crystal-emerald-card crystal-emerald-card--clear">
      <div v-rubber-segment="frame" class="analysis-filters section-index rubber-segment" data-segment-line role="group" aria-label="切换分析内容"><button v-for="tab in frames" :key="tab.key" :aria-pressed="frame === tab.key" @click="frame = tab.key">{{ tab.label }}</button></div>
      <div class="analysis-sheet">
        <div v-if="error" class="standalone" role="alert"><p>{{ error }}</p><button class="button button-line" @click="send('retry')">重新加载</button></div>
        <p v-else-if="!analysis" class="standalone" role="status">正在读取赛前数据…</p>
        <template v-else>
          <div v-if="frame === 'overview'" class="analysis-grid overview-grid">
            <section class="insight" aria-labelledby="forecast-title">
              <div class="insight-top"><div><span class="kicker">赛果预测</span><h2 id="forecast-title">主胜、平局与客胜</h2></div><button class="text-button" @click="send('model')">模型怎么计算？<span aria-hidden="true"> ↗</span></button></div>
              <div class="prob-strip" aria-hidden="true"><span v-for="(value, i) in fixture.probabilities" :key="i" :style="{ flexGrow: value, '--previous-share': previousOdds?.[i] ?? value }"></span></div>
              <div class="forecast-triplet" :key="fixture.id"><div v-for="(name, i) in outcomeNames" :key="name" :class="{ fav: fixture.probabilities[i] === mainOdds }"><span>{{ name }}</span><strong>{{ percentage(fixture.probabilities[i]!) }}</strong></div></div>
              <p class="analysis-foot">数据截点：{{ formatDate(fixture.cutoff) }}；不使用比赛当天的结果。</p>
            </section>
            <section class="insight" aria-labelledby="form-title">
              <div class="insight-top"><div><span class="kicker">两队近况</span><h2 id="form-title">最近五场意甲</h2></div><button class="text-button" @click="frame = 'form'">查看战绩 →</button></div>
              <div class="compare-header"><span><ClubMark :team="fixture.homeAlias" />{{ fixture.homeTeam }}</span><span><ClubMark :team="fixture.awayAlias" />{{ fixture.awayTeam }}</span></div>
              <div v-for="row in compare" :key="row.label" class="compare-row"><strong>{{ row.home }}<small>{{ row.unit }}</small></strong><span>{{ row.label }}</span><strong>{{ row.away }}<small>{{ row.unit }}</small></strong></div>
              <div class="pair-form" aria-label="从最近一场开始的比赛结果"><span v-for="club in clubs" :key="club.club" class="inline-form" :aria-label="`${club.club}：${club.data.recent.map(r => formName[r.form]).join('、')}`"><small>{{ club.venue }}</small><span v-for="r in club.data.recent" :key="r.date + r.opponent" class="form-chip" :data-form="r.form">{{ formName[r.form] }}</span></span></div>
            </section>
            <section class="insight" aria-labelledby="season-title"><span class="kicker">联赛进度</span><h2 id="season-title">赛前赛季表现</h2><table class="season-table"><thead><tr><th>球队</th><th>排名参考</th><th>已赛</th><th>积分</th><th>净胜球</th></tr></thead><tbody><tr v-for="club in clubs" :key="club.club"><th scope="row">{{ club.club }}</th><td>{{ club.data.season.rank ?? '—' }}</td><td>{{ club.data.season.played }}</td><td>{{ club.data.season.pts }}</td><td>{{ club.data.season.gf - club.data.season.ga }}</td></tr></tbody></table><p class="analysis-foot">{{ asOf ? `截至模拟当下 ${asOf}，不含其后赛果。` : '档案排名按积分、净胜球、进球数排列，不等同官方并列规则。' }}</p></section>
            <section class="insight" aria-labelledby="likely-scores"><div class="insight-top"><div><span class="kicker">精确比分概率</span><h2 id="likely-scores">最可能出现的比分</h2></div><button class="text-button" @click="frame = 'scores'">查看分布 →</button></div><div class="forecast-triplet score-candidates"><div v-for="item in topScores" :key="`${item.h}:${item.a}`"><span>{{ item.h }} : {{ item.a }}</span><strong>{{ percentage(item.p) }}</strong></div></div><p class="analysis-foot">比分顺序为主队 : 客队。最可能的单一比分，也不等于最可能的赛果。</p></section>
          </div>
          <div v-else-if="frame === 'form'" class="analysis-grid history-grid">
            <section v-for="club in clubs" :key="club.club" class="insight history"><span class="kicker">{{ club.venue }}最近五场</span><h2 class="history-team"><ClubMark :team="club.alias" />{{ club.club }}</h2><p v-if="!club.data.recent.length" class="analysis-foot">暂无历史比赛。</p><ul v-else><li v-for="r in club.data.recent" :key="r.date+r.opponent"><span class="form-chip" :data-form="r.form">{{ formName[r.form] }}</span><span><strong>{{ r.opponent }}</strong><small>{{ formatDate(r.date) }} · {{ r.venue === 'HOME' ? '主场' : '客场' }}</small></span><b>{{ r.gf }} : {{ r.ga }}</b></li></ul><p class="analysis-foot">比分按本队进球 : 失球显示。</p></section>
            <section class="insight history" aria-labelledby="meetings-title"><span class="kicker">意甲历史交锋</span><h2 id="meetings-title" class="history-team"><ClubMark :team="fixture.homeAlias" /><ClubMark :team="fixture.awayAlias" />最近五次交手</h2><p v-if="!analysis.headToHead.length" class="analysis-foot">档案没有找到本场之前的直接交锋。</p><ul v-else><li v-for="(r, i) in analysis.headToHead" :key="`${r.date}-${i}`"><span class="form-chip" :data-form="r.form">{{ formName[r.form] }}</span><span><strong>{{ fixture.homeTeam }} vs {{ fixture.awayTeam }}</strong><small>{{ formatDate(r.date) }} · 当时{{ fixture.homeTeam }}为{{ r.venue === 'HOME' ? '主队' : '客队' }}</small></span><b>{{ r.home }} : {{ r.away }}</b></li></ul><p class="analysis-foot">比分和胜平负按本场主队 {{ fixture.homeTeam }} 的视角列出。</p></section>
          </div>
          <div v-else class="score-layout">
            <section class="insight score-room" aria-labelledby="score-title"><span class="kicker">赛前概率 · 非实际赛果</span><h2 id="score-title">比分概率矩阵</h2>
            <table class="heatmap"><caption>行：{{ fixture.homeTeam }}进球 · 列：{{ fixture.awayTeam }}进球</caption><thead><tr><th scope="col">主／客</th><th v-for="n in 6" :key="n" scope="col">{{ n - 1 }}</th></tr></thead><tbody><tr v-for="(row, h) in analysis.grid" :key="h"><th scope="row">{{ h }}</th><td v-for="(p, a) in row" :key="a" :style="{ '--cell': p / scoreScale }">{{ percentage(p) }}</td></tr></tbody></table>
            <p class="analysis-foot">颜色越深，概率越高。任一队进球数超过 5 的其余比分合计 {{ percentage(analysis.remaining) }}。总进球达到 3 球或以上的概率为 {{ percentage(analysis.overTwo) }}。</p>
            </section>
            <section class="insight score-extras" aria-labelledby="total-title">
              <div><span class="kicker">由比分矩阵汇总</span><h2 id="total-title">总进球数分布</h2></div>
              <div class="goal-distribution" role="group" aria-label="总进球数分布">
                <div v-for="(p,i) in goalDistribution" :key="i" class="goal-bucket" :data-probability="p"><span>{{ i === 5 ? '5+ 球' : `${i} 球` }}</span><span class="goal-track" aria-hidden="true"><i :style="{width:`${p/biggestGoalBucket*100}%`}"></i></span><strong>{{ percentage(p) }}</strong></div>
              </div>
              <dl class="score-projections">
                <div v-for="(club,i) in clubs" :key="club.club"><dt><ClubMark :team="club.alias" />{{ club.club }}预测进球</dt><dd>{{ analysis.means[i]?.toFixed(2) }}</dd></div>
                <div><dt>双方均进球概率</dt><dd>{{ percentage(analysis.bothScore) }}</dd></div>
              </dl>
            </section>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>


