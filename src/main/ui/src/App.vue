<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AnalysisRoom from './matchday/AnalysisRoom.vue'
import ClubMark from './matchday/ClubMark.vue'
import ModelRoom from './matchday/ModelRoom.vue'
import SimulationModel from './matchday/SimulationModel.vue'
import PageTitle from './matchday/PageTitle.vue'
import SectionGlyph from './matchday/SectionGlyph.vue'
import WalletDialog from './matchday/WalletDialog.vue'
import PickResultDialog from './matchday/PickResultDialog.vue'
import { usePanelSpotlight } from './matchday/panelSpotlight'
import { vRubberSegment } from './matchday/rubberSegment'
import brandMark from './assets/pitchroom-icon.png'
import { act, formatDate, getAnalysis, getCatalog, getAccount, getReplay, MatchdayError, outcomeNames, outcomes, percentage, pickName, seasonLabel, signed, type Action, type Analysis, type Catalog, type Fixture, type LedgerFixture, type Pick, type Replay, type Wallet } from './matchday/api'

const SelectedData = defineAsyncComponent(() => import('./matchday/SelectedArchive.vue'))
type Screen = 'fixtures' | 'data' | 'replay' | 'picks' | 'model'
const board = ref<Catalog>()
const analyses = new Map<string, Analysis>()
const analysis = ref<Analysis>()
const analysisError = ref('')
const matchup = ref<HTMLElement>()
const screen = ref<Screen>('fixtures')
const routeView = ref<HTMLElement>()
watch(screen, () => {
  replayPane.value = 'match'
  routeView.value?.scrollTo({ top: 0, left: 0 })
}, { flush: 'post' })
const replayPane = ref<'match' | 'fixtures'>('match')
const selection = ref('')
const matches = computed(() => board.value?.fixtures ?? [])
const matchIndex = computed(() => new Map(matches.value.map(match => [match.id, match])))
const selected = computed(() => matchIndex.value.get(selection.value))
const ledger = ref<Replay[]>([])
const wallet = ref<Wallet>()
const walletDialog = ref<InstanceType<typeof WalletDialog>>()
const resultDialog = ref<InstanceType<typeof PickResultDialog>>()
const walletWorking = ref(false)
const savedFlash = ref(false)
const { trackSpotlight, clearSpotlight } = usePanelSpotlight()
watch(screen, clearSpotlight)
const pastPicks = ref(new Map<string, LedgerFixture>())
const walletShortfall = computed(() => !!wallet.value && !replay.value?.slip && wallet.value.available < wallet.value.stake)
const slips = computed(() => new Map(ledger.value.map(item => [item.id, item])))
const revealedScores = computed(() => {
  const scores = new Map(ledger.value.flatMap(entry => entry.result ? [[entry.id, entry.result] as const] : []))
  if (replay.value?.result) scores.set(replay.value.id, replay.value.result)
  return scores
})
const replay = ref<Replay>()
const error = ref('')
const actionError = ref('')
const notice = ref('')
const busy = ref(false)
const refreshing = ref(false)
const choice = ref<Pick | null>(null)
watch([screen, selection, choice], () => { savedFlash.value = false }, { flush: 'sync' })
const query = ref('')
const season = ref('all')
const day = ref('all')
const page = ref(0)
const pageSize = 6
const duel = ref<HTMLElement>()
const fixtureTitle = ref<HTMLElement>()
const seasonOf = (date: string) => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 7 ? 1 : 0)
const seasons = computed(() => [...new Set(matches.value.map(match => seasonOf(match.date)))])
const seasonYear = computed(() => board.value?.simulation?.seasonStartYear)
const simulatedSeason = computed(() => seasonYear.value == null ? null : seasonLabel(seasonYear.value))
const simulationLabel = computed(() => board.value?.simulation ? `${simulatedSeason.value ? `意甲 ${simulatedSeason.value} · ` : ''}模拟当下 ${board.value.simulation.asOf}` : null)
const teamFiltered = computed(() => {
  const terms = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return matches.value.filter(match => (season.value === 'all' || seasonOf(match.date) === Number(season.value)) && terms.every(term => `${match.homeTeam} ${match.awayTeam} ${match.homeAlias} ${match.awayAlias} ${match.date}`.toLowerCase().includes(term)))
})
const days = computed(() => [...new Set(teamFiltered.value.map(match => match.date))])
const filtered = computed(() => day.value === 'all' ? teamFiltered.value : teamFiltered.value.filter(match => match.date === day.value))
const visible = computed(() => filtered.value.slice(page.value * pageSize, (page.value + 1) * pageSize))
const pages = computed(() => Math.ceil(filtered.value.length / pageSize))
const phaseText = (entry?: Replay) => entry?.phase === 'FINISHED' ? '已结算' : entry?.phase === 'LOCKED' ? '已锁定' : entry?.slip ? '已保存' : '赛前'
const tabList = [{ key: 'fixtures', title: '赛事分析' }, { key: 'data', title: '数据展示' }, { key: 'replay', title: '虚拟竞猜' }, { key: 'picks', title: '竞猜记录' }, { key: 'model', title: '模型评估' }] as const
const selectedOdds = computed(() => choice.value ? selected.value?.odds[outcomes.indexOf(choice.value)] : null)
const possibleGross = computed(() => selectedOdds.value == null ? null : Math.trunc(Math.round(selectedOdds.value * 100) / 10))
function applyAccount(account: Awaited<ReturnType<typeof getAccount>>) {
  pastPicks.value = new Map(account.history.map(match => [match.id, match]))
  ledger.value = account.picks
  wallet.value = account.wallet
}
const personalPicks = computed(() => ledger.value.flatMap(entry => {
  const historic = pastPicks.value.get(entry.id)
  const fixture = historic ?? matchIndex.value.get(entry.id)
  return fixture && entry.slip ? [{ entry, fixture, slip: entry.slip, historic: !!historic }] : []
}))
let loadId = 0

watch([query, season], () => { day.value = 'all'; page.value = 0 })
watch(day, () => { page.value = 0 })
function link(view: Screen, id = selection.value) { return `#${view}${id ? `/${id}` : ''}` }
function fromAddress() {
  const [view, id] = window.location.hash.slice(1).split('/')
  const fallback = matches.value[0]?.id ?? ''
  screen.value = view === 'model' || view === 'picks' || view === 'replay' || view === 'data' ? view : 'fixtures'
  const next = id && matchIndex.value.has(id) ? id : fallback
  if (next !== selection.value) {
    selection.value = next
    choice.value = null
    replay.value = undefined
    actionError.value = ''
    notice.value = ''
    if (next) { void refreshReplay(next); void refreshAnalysis(next) }
  }
}
function navigate(view: Screen, id = selection.value) {
  window.location.hash = link(view, id)
  fromAddress()
}
function chooseFixture(match: { id: string }) {
  if (busy.value) return
  navigate(screen.value === 'fixtures' ? 'fixtures' : 'replay', match.id)
  if (screen.value === 'replay') replayPane.value = 'match'
  if (window.matchMedia('(max-width: 780px)').matches) {
    void nextTick(() => {
      if (screen.value === 'replay') {
        duel.value?.focus({ preventScroll: true })
      } else {
        matchup.value?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
        matchup.value?.focus({ preventScroll: true })
      }
    })
  }
}
async function refreshAnalysis(id: string) {
  analysisError.value = ''
  analysis.value = analyses.get(id)
  if (analysis.value) return
  try {
    const current = await getAnalysis(id)
    analyses.set(id, current)
    if (selection.value === id) analysis.value = current
  } catch {
    if (selection.value === id) analysisError.value = '无法读取这场比赛的赛前分析。'
  }
}
async function refreshReplay(id: string) {
  const token = ++loadId
  refreshing.value = true
  try {
    const current = await getReplay(id)
    if (token !== loadId) return
    replay.value = current
    choice.value = current.slip?.pick ?? null
    const account = await getAccount()
    if (token === loadId) applyAccount(account)
  } catch (err) {
    if (token === loadId) actionError.value = err instanceof MatchdayError ? err.message : '无法读取比赛回放，请重试。'
  } finally { if (token === loadId) refreshing.value = false }
}
async function boot() {
  error.value = ''
  try {
    board.value = await getCatalog()
    fromAddress()
    page.value = Math.max(0, Math.floor(matches.value.findIndex(match => match.id === selection.value) / pageSize))
  } catch { error.value = '赛事服务未启动。请运行 demo.ps1 后重新加载。' }
}
async function perform(action: Action) {
  const id = selection.value
  if (busy.value || refreshing.value || walletWorking.value || !replay.value || !id || (action === 'pick' && !choice.value)) return
  if (action === 'reset' && !window.confirm('确定重置本场比赛并删除本场竞猜记录？')) return
  savedFlash.value = false
  busy.value = true
  notice.value = ''
  actionError.value = ''
  try {
    const updated = await act(id, action, action === 'pick' ? choice.value ?? undefined : undefined)
    if (selection.value !== id) { applyAccount(await getAccount()); return }
    replay.value = updated
    choice.value = replay.value.slip?.pick ?? null
    savedFlash.value = action === 'pick' && !!updated.slip && screen.value === 'replay'
    notice.value = action === 'pick' ? '已保存到竞猜记录。' : action === 'kickoff' ? '比赛已开球，竞猜已锁定。' : action === 'settle' ? '已揭晓最终比分。' : '已重置本场回放。'
    applyAccount(await getAccount())
  } catch (err) {
    actionError.value = err instanceof MatchdayError ? err.message : '无法连接赛事服务，请重试。'
    if (err instanceof MatchdayError && err.code === 'BET_LOCKED') await refreshReplay(id)
  } finally { busy.value = false }
}
function changePage(offset: number) { page.value += offset; fixtureTitle.value?.focus() }
onMounted(() => { window.addEventListener('hashchange', fromAddress); void boot() })
onUnmounted(() => window.removeEventListener('hashchange', fromAddress))
</script>

<template>
  <div class="page-shell" :data-spotlight-page="screen === 'model' ? '' : undefined" @pointermove.passive="trackSpotlight" @pointerleave="clearSpotlight" :class="{ 'inner-shell': screen !== 'fixtures', 'data-shell': screen === 'data', 'replay-shell': screen === 'replay', 'fixture-shell': screen === 'fixtures', 'picks-shell': screen === 'picks', 'model-shell': screen === 'model' }">
  <a href="#main-area" class="skip" @click.prevent="($refs.mainArea as HTMLElement)?.focus()">跳转到主要内容</a>
  <header class="site-head">
    <div class="frame head-inner">
      <a :href="link('fixtures')" class="wordmark" aria-label="PitchRoom首页" @click.prevent="navigate('fixtures')"><img class="wordmark-icon" :src="brandMark" width="35" height="35" alt="">PitchRoom</a>
      <nav v-rubber-segment="screen" class="rubber-segment" data-segment-line aria-label="主要导航"><a v-for="tab in tabList" :key="tab.key" :href="link(tab.key)" :aria-current="screen === tab.key ? 'page' : undefined" @click.prevent="navigate(tab.key)"><SectionGlyph :name="tab.key" /><span>{{ tab.title }}</span></a></nav>
      <button type="button" class="workspace-wallet" aria-label="打开虚拟钱包" title="虚拟钱包" aria-haspopup="dialog" aria-controls="wallet-dialog" @click="walletDialog?.open()">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M19 7V5a1.5 1.5 0 0 0-1.9-1.45L5.6 6.43A2 2 0 0 0 4 8.37V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2m0-5v-2a2 2 0 0 0-2-2H6"/><path d="M22 11h-5a2.5 2.5 0 0 0 0 5h5zM17 13.5h.1"/></svg>
      </button>
    </div>
  </header>
  <main id="main-area" ref="mainArea" tabindex="-1" class="frame main-frame">
    <div ref="routeView" class="route-view" :data-screen="screen" tabindex="0" role="region" :aria-label="tabList.find(tab => tab.key === screen)?.title">
    <div v-if="error" class="panel standalone" role="alert"><h1>无法加载比赛档案</h1><p>{{ error }}</p><button class="button button-primary" @click="boot">重试</button></div>
    <p v-else-if="!board || !selected" class="panel standalone" role="status">正在加载赛事数据…</p>
    <template v-else>
      <PageTitle v-if="screen === 'replay'" heading-id="replay-heading" title="虚拟竞猜" :kicker="simulationLabel ?? '历史回放 · 虚拟积分'">
        <button class="button button-line replay-return" @click="navigate('fixtures')">← 返回本场分析</button>
        <div v-rubber-segment="replayPane" class="replay-switch rubber-segment" role="group" aria-label="竞猜工作区">
          <button class="button button-line" :aria-pressed="replayPane === 'match'" aria-controls="replay-card" @click="replayPane = 'match'">本场竞猜</button>
          <button class="button button-line" :aria-pressed="replayPane === 'fixtures'" aria-controls="fixture-board" @click="replayPane = 'fixtures'">选比赛</button>
        </div>
      </PageTitle>
      <div v-if="screen === 'fixtures' || screen === 'replay'" class="fan-layout" :class="{ 'replay-layout': screen === 'replay' }" :data-pane="screen === 'replay' ? replayPane : undefined">
        <section id="fixture-board" class="panel board fan-board crystal-emerald-card" aria-labelledby="board-title">
          <header class="panel-head"><div><h2 id="board-title" ref="fixtureTitle" tabindex="-1">{{ board.simulation ? '模拟未来赛程' : '比赛列表' }}</h2></div><span class="tag">{{ matches.length }} 场</span></header>
          <div class="filters">
            <label class="search-field"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/></svg><input v-model="query" type="search" placeholder="搜索球队，如尤文图斯" aria-label="搜索球队或对阵"></label>
            <span v-if="simulatedSeason" class="fixture-season" aria-label="竞猜赛季">意甲 {{ simulatedSeason }}</span>
            <select v-else v-model="season" aria-label="赛季"><option value="all">所有赛季</option><option v-for="year in seasons" :key="year" :value="year">{{ seasonLabel(year) }}</option></select>
            <select v-model="day" aria-label="比赛日期"><option value="all">所有日期</option><option v-for="date in days" :key="date" :value="date">{{ formatDate(date) }}</option></select>
          </div>
          <p class="row-caption"><span>球队对阵</span><span>最可能赛果</span></p>
          <ul v-if="visible.length" v-rubber-segment="selection" class="fixture-list rubber-segment" data-segment-rail>
            <li v-for="fixture in visible" :key="fixture.id"><button type="button" class="fixture" :class="{ 'is-active': fixture.id === selection }" :aria-pressed="fixture.id === selection" :disabled="busy" @click="chooseFixture(fixture)">
              <span class="club-stack"><ClubMark :team="fixture.homeAlias" /><ClubMark :team="fixture.awayAlias" /></span>
              <span class="fixture-names"><strong :title="`${fixture.homeTeam} vs ${fixture.awayTeam}`">{{ fixture.homeTeam }} <span>vs</span> {{ fixture.awayTeam }}</strong><small><time :datetime="fixture.date">{{ formatDate(fixture.date) }}</time><span class="fixture-status" v-if="slips.get(fixture.id)?.phase === 'LOCKED' || slips.get(fixture.id)?.phase === 'FINISHED'"> · {{ phaseText(slips.get(fixture.id)) }}</span></small></span>
              <span v-if="revealedScores.has(fixture.id)" class="fixture-lean fixture-final"><strong>{{ revealedScores.get(fixture.id)?.home }}:{{ revealedScores.get(fixture.id)?.away }}</strong><small>全场</small></span>
              <span v-else class="fixture-lean"><strong>{{ percentage(Math.max(...fixture.probabilities)) }}</strong><small>{{ outcomeNames[fixture.probabilities.indexOf(Math.max(...fixture.probabilities))] }}</small></span><span class="chevron" aria-hidden="true">›</span>
            </button></li>
          </ul>
          <div v-else class="empty"><strong>暂时没有找到比赛</strong><p>换支球队，或试试其他比赛日期。</p><button class="button button-line" @click="query = ''; season = 'all'; day = 'all'">清除筛选</button></div>
          <footer class="board-foot"><span aria-live="polite">{{ filtered.length ? `第 ${page * pageSize + 1}–${Math.min((page + 1) * pageSize, filtered.length)} 场，共 ${filtered.length} 场` : '0 场比赛' }}</span><div class="pager"><button class="button button-line" :disabled="page === 0" aria-label="上一页" @click="changePage(-1)">←</button><button class="button button-line" :disabled="page + 1 >= pages" aria-label="下一页" @click="changePage(1)">→</button></div></footer>
        </section>
        <div v-if="screen === 'fixtures'" ref="matchup" tabindex="-1" class="matchup"><AnalysisRoom :fixture="selected" :as-of="board.simulation?.asOf" :analysis="analysis" :error="analysisError" :final="revealedScores.get(selected.id)" @replay="navigate('replay')" @model="navigate('model')" @retry="refreshAnalysis(selection)" @fixtures="fixtureTitle?.scrollIntoView({ block: 'start' }); fixtureTitle?.focus({ preventScroll: true })" /></div>
        <section v-else id="replay-card" ref="duel" tabindex="-1" class="replay-match" aria-labelledby="match-title" :aria-busy="busy || refreshing">
          <div class="replay-event-card crystal-emerald-card crystal-emerald-card--feature" data-motion-panel>
            <span class="crystal-rim" aria-hidden="true"></span>
            <header class="duel-head">
              <div class="duel-meta">
                <span class="kicker">{{ formatDate(selected.date) }} · {{ board.simulation ? '模拟赛程' : '历史回放' }}</span>
                <span class="phase" :data-phase="replay?.phase"><i></i>{{ replay ? phaseText(replay) : '加载中' }}</span>
              </div>
              <h2 id="match-title" class="duel">
                <span><ClubMark :team="selected.homeAlias" />{{ selected.homeTeam }}</span>
                <b v-if="replay?.result" class="score" :aria-label="`最终比分 ${replay.result.home} 比 ${replay.result.away}`">{{ replay.result.home }}:{{ replay.result.away }}</b>
                <b v-else class="versus">vs</b>
                <span><ClubMark :team="selected.awayAlias" />{{ selected.awayTeam }}</span>
              </h2>
            </header>
            <div class="replay-market" aria-label="模型赛前概率">
              <div class="section-row"><h3 class="replay-title">赛前胜平负概率</h3><button class="text-button" @click="navigate('model')">了解预测模型 ↗</button></div>
              <div class="prob-strip" aria-hidden="true"><span v-for="(value, i) in selected.probabilities" :key="i" :style="{ flexGrow: value }"></span></div>
              <ul class="prob-labels" :key="selected.id">
                <li v-for="(name, i) in outcomeNames" :key="name"><span>{{ name }}</span><strong>{{ percentage(selected.probabilities[i]!) }}</strong></li>
              </ul>
            </div>
          </div>
          <section class="replay-controls crystal-emerald-card crystal-emerald-card--raised" aria-labelledby="replay-slip-heading">
            <header class="replay-slip-head"><h3 id="replay-slip-heading">竞猜单</h3><button v-if="wallet" type="button" class="text-button slip-wallet" @click="walletDialog?.open()" aria-haspopup="dialog" title="打开虚拟积分钱包">余额 {{ wallet.available }} 分 ↗</button><span v-else>仅虚拟积分</span></header>
            <fieldset class="markets" :disabled="!replay || replay.phase !== 'OPEN' || busy || refreshing">
              <legend class="sr-only">选择虚拟竞猜赛果</legend>
              <label v-for="(outcome, i) in outcomes" :key="outcome" :class="{ 'market-active': choice === outcome }">
                <input v-model="choice" type="radio" name="outcome" :value="outcome">
                <span class="market-name">{{ outcomeNames[i] }}</span>
                <strong class="market-quote">{{ selected.odds[i]!.toFixed(2) }}<span class="sr-only"> 倍返还</span></strong>
              </label>
            </fieldset>
            <div class="replay-slip">
              <div class="ticket">
                <div><span class="kicker">{{ choice && choice !== replay?.slip?.pick ? '尚未保存' : '所选赛果' }}</span><strong>{{ choice ? pickName(selected, choice) : replay?.slip ? pickName(selected, replay.slip.pick) : '尚未选择' }}</strong></div>
                <div class="ticket-number">
                  <template v-if="replay?.slip?.net != null"><strong :class="{ loss: replay.slip.net < 0 }">{{ signed(replay.slip.net) }} 分</strong><small>净积分 · 返还 {{ replay.slip.gross }} 分</small></template>
                  <template v-else><strong>{{ wallet?.stake ?? 10 }} 分</strong><small>{{ possibleGross != null ? `猜中可返还 ${possibleGross} 分` : '每场固定使用 10 积分' }}</small></template>
                </div>
              </div>
              <button v-if="replay?.phase === 'OPEN'" class="button button-primary save" :class="{ 'save-confirmed': savedFlash }" @animationend="savedFlash = false" :disabled="busy || refreshing || walletShortfall || !choice || replay.slip?.pick === choice" @click="perform('pick')">{{ walletShortfall ? '可用积分不足' : replay.slip?.pick === choice && choice ? '竞猜已保存' : replay.slip ? '更新竞猜' : '保存竞猜' }} <span aria-hidden="true">↗</span></button>
              <p v-else-if="replay?.phase === 'LOCKED'" class="state-note">已开球，不能再修改竞猜。</p>
              <p v-else-if="replay?.phase === 'FINISHED'" class="state-note">全场 · {{ pickName(selected, replay.result!.outcome) }}<template v-if="replay.result!.outcome !== 'DRAW'">获胜</template><template v-if="replay.slip"> · {{ replay.slip.won ? '猜中' : '未猜中' }}</template></p>
            </div>
            <div class="operator">
              <div><strong>{{ board.simulation ? '本场模拟' : '历史回放' }}</strong><small>{{ !replay ? '正在读取本场回放。' : replay.phase === 'OPEN' ? '准备好后，模拟比赛开球。' : replay.phase === 'LOCKED' ? '揭晓档案中的真实比分。' : '本场回放已结束。' }}</small></div>
              <button v-if="replay?.phase === 'OPEN'" class="button button-line" :disabled="busy || refreshing" @click="perform('kickoff')">模拟开球</button>
              <button v-else-if="replay?.phase === 'LOCKED'" class="button button-line" :disabled="busy || refreshing" @click="perform('settle')">揭晓比分</button>
              <button v-else-if="replay?.phase === 'FINISHED'" class="button button-line" :disabled="busy || refreshing" @click="perform('reset')">重置本场</button>
            </div>
            <p v-if="actionError" class="message error" role="alert">{{ actionError }} <button v-if="!replay" class="text-button" @click="refreshReplay(selection)">重试</button></p>
            <p v-else-if="notice" class="sr-only" role="status">{{ notice }}</p>
          </section>
        </section>
      </div>
      <SelectedData v-else-if="screen === 'data'" />
      <template v-else-if="screen === 'model'">
        <SimulationModel v-if="board.simulation" :simulation="board.simulation" :match="selected" @board="navigate('fixtures')" />
        <ModelRoom v-else-if="board.model" :model="board.model" :match="selected" @board="navigate('fixtures')" />
      </template>
      <section v-else class="picks-page" aria-labelledby="picks-heading">
        <PageTitle heading-id="picks-heading" title="竞猜记录" :kicker="simulationLabel ?? '我的历史回放'">
          <button class="button button-line" @click="navigate('fixtures')">← 返回赛事分析</button>
        </PageTitle>
        <section class="panel picks-panel picks-personal crystal-emerald-card crystal-emerald-card--clear" data-motion-panel aria-label="我的竞猜">
          <header class="panel-head">
            <div><div class="kicker">我的竞猜</div><h2>{{ personalPicks.length }} 场已保存</h2></div>
            <div v-if="wallet" class="wallet-strip" role="group" aria-label="虚拟积分钱包" :title="'起始 ' + wallet.opening + ' 分，仅供课堂演示'">
              <span class="wallet-label">虚拟钱包</span>
              <span class="wallet-available">可用 <b>{{ wallet.available }}</b></span>
              <span class="wallet-reserved">占用 <b>{{ wallet.reserved }}</b></span>
              <span class="wallet-realized" :data-net="wallet.realized > 0 ? 'gain' : wallet.realized < 0 ? 'loss' : undefined">净积分 <b>{{ signed(wallet.realized) }}</b></span>
            </div>
          </header>
          <ul v-if="personalPicks.length" class="picks-list">
            <li v-for="{ entry, fixture, slip, historic } in personalPicks" :key="entry.id">
              <button type="button" class="pick-row" :data-historic="historic ? '' : undefined" :data-result="slip.won === null ? 'pending' : slip.won ? 'won' : 'lost'"
                aria-haspopup="dialog" aria-controls="pick-result-dialog" @click="resultDialog?.open(fixture, entry, slip, !historic)">
                <span class="club-stack"><ClubMark :team="fixture.homeAlias" /><ClubMark :team="fixture.awayAlias" /></span>
                <span>
                  <strong>{{ fixture.homeTeam }} vs {{ fixture.awayTeam }}</strong>
                  <small>{{ formatDate(fixture.date) }} · 竞猜：{{ pickName(fixture, slip.pick) }} · {{ slip.odds.toFixed(2) }} {{ historic ? '模拟倍数' : '倍' }}<template v-if="entry.result"> · <span class="pick-score">全场 {{ entry.result.home }}:{{ entry.result.away }}</span></template></small>
                </span>
                <span class="phase" :data-phase="entry.phase"><i></i>{{ phaseText(entry) }}<template v-if="slip.won !== null"> · {{ slip.won ? '猜中' : '未中' }}</template></span>
                <b class="pick-net" :class="{ loss: (slip.net ?? 0) < 0 }">{{ slip.net === null ? '待结算' : `${signed(slip.net)} 分` }}</b>
                <span class="chevron" aria-hidden="true">›</span>
              </button>
            </li>
          </ul>
          <div v-else class="empty">
            <strong>还没有竞猜记录</strong><p>从一场感兴趣的比赛开始吧。</p>
            <button class="button button-primary" @click="navigate('replay')">前往虚拟竞猜 →</button>
          </div>
        </section>
      </section>
    </template>
    </div>
  </main>
  <footer class="frame site-foot">
    <strong>PitchRoom</strong>
    <div class="site-foot-meta">
      <span v-if="board?.simulation" class="workspace-clock"><i aria-hidden="true"></i><span>模拟当下</span><time :datetime="board.simulation.asOf">{{ board.simulation.asOf }}</time></span>
      <div v-show="screen === 'data'" id="data-credit" class="site-foot-detail"></div>
      <span v-if="screen !== 'data'" class="site-foot-note"><span class="site-foot-note-detail">课程演示 · 非实时赛况 · </span>仅虚拟积分</span>
    </div>
  </footer>
  <WalletDialog ref="walletDialog" :wallet="wallet" :blocked="busy || refreshing" @updated="applyAccount" @pending="walletWorking = $event" />
  <PickResultDialog ref="resultDialog" @replay="chooseFixture({ id: $event })" />
  </div>
</template>




