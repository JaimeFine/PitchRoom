<script setup lang="ts">
import brandMark from '../assets/pitchroom-icon.png'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { BetApiError, getBet, getReplay, isBetLocked, saveBet, type Pick, type Replay } from '@/services/betting'

const route = useRoute(), router = useRouter()
const match = ref<Replay>()
const selected = ref<Pick>()
const loading = ref(true), saving = ref(false), message = ref(''), failure = ref('')
const localTime = ref(Date.now()), clockOffset = ref(0)
const controller = new AbortController()
let ticker: ReturnType<typeof setInterval> | undefined, polling: ReturnType<typeof setInterval> | undefined
let reading = false, version = 0, lockRequested = false
const labels = { HOME: '主胜', DRAW: '平局', AWAY: '客胜' }
const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short', hour12: false })
const quote = computed(() => match.value?.quotes.find(q => q.pick === selected.value))
const slip = computed(() => match.value?.slip)
const seconds = computed(() => match.value ? Math.max(0, Math.ceil((Date.parse(match.value.kickoff) - localTime.value - clockOffset.value) / 1000)) : 0)
const open = computed(() => match.value?.status === 'OPEN' && seconds.value > 0)
const countdown = computed(() => {
  const sec = seconds.value
  return [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map(n => String(n).padStart(2, '0')).join(':')
})
const state = computed(() => match.value?.status === 'FINISHED' ? '已结算' : open.value ? '开放下注' : '已封盘')
const estimated = computed(() => quote.value && match.value ? Math.floor((Math.round(Number(quote.value.decimalOdds) * 100) * match.value.stake) / 100) : null)
const percent = (p: number) => `${(p * 100).toFixed(1)}%`
const dateLabel = (d: string) => dateTime.format(new Date(d))
const getError = (error: unknown) => error instanceof BetApiError && error.status === 404 ? '暂无可用预测。请先导入历史回放。' : '无法连接比赛服务，请确认后端已启动。'

function accept(next: Replay) {
  clockOffset.value = Date.parse(next.serverTime) - Date.now()
  localTime.value = Date.now()
  match.value = next
}
async function refresh(show = true) {
  if (reading || saving.value) return
  reading = true
  const revision = version
  if (show) { loading.value = true; failure.value = '' }
  try {
    const id = match.value?.id ?? (typeof route.params.id === 'string' ? route.params.id : '')
    const next = id ? await getBet(id, controller.signal) : await getReplay(controller.signal)
    if (revision === version && !controller.signal.aborted) {
      accept(next)
      if (!id) void router.replace({ name: 'betting', params: { id: next.id } })
      if (!selected.value) selected.value = next.slip?.pick
      failure.value = ''
    }
  } catch (error) { if (show && !controller.signal.aborted && revision === version) failure.value = getError(error) }
  finally { reading = false; loading.value = false }
}
async function submit() {
  if (!match.value || !selected.value || !open.value || saving.value) return
  saving.value = true
  version++
  message.value = ''
  let refreshAfter = false
  try {
    accept(await saveBet(match.value.id, selected.value, controller.signal))
    message.value = '投注已保存。刷新页面也不会丢失。'
  } catch (error) {
    if (controller.signal.aborted) return
    refreshAfter = isBetLocked(error)
    if (refreshAfter && match.value) {
      // Disable the controls immediately if the request reached the server at kickoff.
      match.value = { ...match.value, status: 'LOCKED' }
      selected.value = match.value.slip?.pick
      message.value = '比赛已封盘。原有投注不会更改。'
    } else {
      message.value = '保存失败，请检查连接后重试。'
    }
  } finally { saving.value = false }
  if (refreshAfter) void refresh(false)
}
onMounted(() => {
  void refresh()
  ticker = setInterval(() => {
    localTime.value = Date.now()
    if (match.value?.status === 'OPEN' && seconds.value === 0 && !lockRequested) {
      lockRequested = true
      void refresh(false)
    }
  }, 500)
  polling = setInterval(() => { if (match.value?.status !== 'FINISHED') void refresh(false) }, 2500)
})
onBeforeUnmount(() => { controller.abort(); clearInterval(ticker); clearInterval(polling) })
</script>

<template>
  <div class="arena">
    <a class="arena-skip" href="#match-main">跳到比赛</a>
    <header class="arena-header"><div class="arena-wrap top-row">
      <RouterLink to="/betting" class="wordmark"><img class="mark" :src="brandMark" width="36" height="36" alt="">Pitch<span>Room</span></RouterLink>
      <nav aria-label="主导航"><RouterLink to="/betting" aria-current="page">比赛竞猜</RouterLink><RouterLink to="/analytics">数据分析 <span aria-hidden="true">↗</span></RouterLink></nav>
      <span class="virtual-tag"><i></i> 仅虚拟积分</span>
    </div></header>
    <main id="match-main" class="arena-wrap arena-main">
      <div class="intro"><div class="kicker"><span></span> MATCHROOM / HISTORICAL REPLAY</div><h1>用数据，押一场。</h1><p>赛前看概率，选一个赛果，终场检验你的判断。</p></div>
      <div v-if="loading && !match" class="notice" role="status">正在读取回放…</div>
      <div v-else-if="failure && !match" class="notice" role="status">{{ failure }} <button class="minor" @click="refresh()">重试</button></div>
      <div v-if="match" class="arena-grid">
        <div class="left-column">
          <section class="fixture" aria-label="比赛信息">
            <div class="fixture-meta"><span>{{ match.synthetic ? '测试场次 · 合成概率' : '历史回放 · 1X2' }}</span><span class="phase" :class="{ live: open }"><i></i>{{ state }}</span></div>
            <div class="teams"><div><span class="crest home-crest" aria-hidden="true">主</span><h2>{{ match.homeTeam }}</h2><small>HOME</small></div><div class="versus"><strong v-if="match.status === 'FINISHED'" data-testid="final-score">{{ match.homeScore }} : {{ match.awayScore }}</strong><strong v-else>VS</strong><small>{{ match.originalMatchDate }} 原赛日期</small></div><div><span class="crest away-crest" aria-hidden="true">客</span><h2>{{ match.awayTeam }}</h2><small>AWAY</small></div></div>
            <div class="fixture-foot"><span>回放开球 · {{ dateLabel(match.kickoff) }}</span><strong v-if="open">{{ countdown }}</strong><strong v-else>{{ state }}</strong></div>
          </section>
          <section class="markets" aria-label="独赢赛果">
            <div class="section-label"><h2>独赢 · 1X2</h2><span>模型赔率 / 非庄家报价</span></div>
            <fieldset class="quotes" :disabled="!open || saving">
              <legend class="arena-sr-only">选择赛果</legend>
              <label v-for="q in match.quotes" :key="q.pick" class="quote-card">
                <input v-model="selected" type="radio" name="match-outcome" :value="q.pick" :data-testid="`quote-${q.pick}`" @change="message = ''" />
                <span class="quote-head"><span>{{ labels[q.pick] }}</span><span class="pick-dot" aria-hidden="true"></span></span>
                <strong>{{ q.decimalOdds }}</strong><small>{{ percent(q.probability) }} 模型概率</small>
              </label>
            </fieldset>
          </section>
        </div>
        <aside class="bet-slip" aria-label="投注单">
          <div class="slip-title"><div><div class="kicker"><span></span> YOUR BET SLIP</div><h2>投注单</h2></div><span class="ticket" aria-hidden="true">▤</span></div>
          <div class="slip-preview" v-if="open && quote"><span>{{ labels[quote.pick] }} · 独赢</span><strong>{{ quote.decimalOdds }}</strong></div>
          <div v-else-if="open" class="slip-empty">请选择主胜、平局或客胜。</div>
          <div v-else-if="!slip" class="slip-empty" data-testid="no-bet">本场没有投注。</div>
          <dl v-if="open" class="slip-values"><div><dt>投注额</dt><dd>{{ match.stake }} 积分</dd></div><div><dt>命中预计返还</dt><dd>{{ estimated ?? '—' }}<template v-if="estimated !== null"> 积分</template></dd></div></dl>
          <button v-if="open" class="place" type="button" data-testid="place-bet" :disabled="!selected || saving" @click="submit">{{ saving ? '保存中…' : slip ? '更新投注' : '确认投注' }} <span aria-hidden="true">→</span></button>
          <p v-if="message" class="bet-message" role="status">{{ message }}</p>
          <div v-if="slip" class="receipt" data-testid="saved-slip">
            <div class="receipt-head"><strong>{{ match.status === 'FINISHED' ? slip.won ? '投注命中' : '投注未中' : open ? '已保存' : '已锁定' }}</strong><span>{{ labels[slip.pick] }} @ {{ slip.decimalOdds }}</span></div>
            <small>{{ slip.stake }} 积分 · {{ slip.modelVersion }}</small>
            <dl v-if="slip.grossPoints !== null" class="slip-values" data-testid="settled-points"><div><dt>返还积分</dt><dd>{{ slip.grossPoints }}</dd></div><div><dt>净积分</dt><dd>{{ (slip.netPoints ?? 0) > 0 ? '+' : '' }}{{ slip.netPoints }}</dd></div></dl>
          </div>
          <button v-if="!open" class="minor" type="button" @click="refresh()">刷新比赛状态</button>
          <p class="fine-print">历史回放 · 不涉及真实货币。模型赔率不代表盈利机会。</p>
        </aside>
        <details class="evidence"><summary>为什么是这个预测？</summary><p>{{ match.methodSummary }}</p><div>数据截止：{{ match.featureCutoffDate }} · 模型：{{ match.modelVersion }}</div><RouterLink to="/analytics">浏览完整数据分析 ↗</RouterLink></details>
      </div>
    </main>
    <footer class="arena-wrap arena-footer"><span>MATCHROOM / FOOTBALL LAB</span><span>课程演示 · 仅供学习</span></footer>
  </div>
</template>

<style scoped src="./betting.css"></style>
