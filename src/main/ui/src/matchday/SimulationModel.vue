<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import ClubMark from './ClubMark.vue'
import { formatDate, outcomeNames, percentage, seasonLabel, type Fixture, type Simulation } from './api'

const props = defineProps<{ simulation: Simulation; match: Fixture }>()
const emit = defineEmits<{ board: [] }>()
const sections = [
  { id: 'timeline-title', label: '数据与时间切分' },
  { id: 'pipeline-heading', label: '模型方法' },
  { id: 'eval-heading', label: '回测与局限' },
  { id: 'forecast-example-title', label: '本场预测' },
  { id: 'model-references', label: '参考文献与复现' },
] as const
const active = ref<string>(sections[0].id)
const doc = ref<HTMLElement>()
const number = (value: number) => value.toLocaleString('zh-CN')
const season = computed(() => props.simulation.seasonStartYear == null ? '意甲' : `意甲 ${seasonLabel(props.simulation.seasonStartYear)}`)
const elapsed = computed(() => props.simulation.seasonPlayed ?? props.simulation.history.n)
const fraction = computed(() => elapsed.value / (elapsed.value + props.simulation.future.n))

const references = [
  { id: 'model-ref-elo', author: 'Hvattum, L. M., & Arntzen, H. (2010).', title: 'Using ELO ratings for match result prediction in association football.', journal: 'International Journal of Forecasting, 26(3), 460–470.', doi: '10.1016/j.ijforecast.2009.10.002', use: '借鉴用 Elo 评分构建赛果预测特征的思路。原论文用有序逻辑回归；本站用多项逻辑回归，并加入近期表现特征。' },
  { id: 'model-ref-goals', author: 'Maher, M. J. (1982).', title: 'Modelling association football scores.', journal: 'Statistica Neerlandica, 36(3), 109–118.', doi: '10.1111/j.1467-9574.1982.tb00782.x', use: '借鉴用攻防强度和泊松分布描述球队进球数的思路。本站的时间衰减和融合权重见上文。' },
  { id: 'model-ref-score', author: 'Gneiting, T., & Raftery, A. E. (2007).', title: 'Strictly Proper Scoring Rules, Prediction, and Estimation.', journal: 'Journal of the American Statistical Association, 102(477), 359–378.', doi: '10.1198/016214506000001437', use: '对数评分的理论参考。表中数字是 PitchRoom 在自己的样本上算出的平均对数损失，不是论文结果。' },
] as const

let frame = 0
let scrollHost: HTMLElement | null = null
function syncContents() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    const headings = sections.map(section => doc.value?.querySelector<HTMLElement>('#' + section.id))
    const top = (scrollHost?.getBoundingClientRect().top ?? 0) + 46
    active.value = headings.reverse().find(heading => heading && heading.getBoundingClientRect().top <= top)?.id ?? sections[0].id
  })
}
onMounted(() => {
  scrollHost = doc.value?.closest('.route-view') ?? null
  syncContents()
  scrollHost?.addEventListener('scroll', syncContents, { passive: true })
  window.addEventListener('resize', syncContents)
})
onUnmounted(() => {
  cancelAnimationFrame(frame)
  scrollHost?.removeEventListener('scroll', syncContents)
  window.removeEventListener('resize', syncContents)
})
function jump(id: string) {
  const target = doc.value?.querySelector<HTMLElement>('#' + id)
  target?.focus({ preventScroll: true })
  target?.scrollIntoView({ block: 'start' })
}
</script>

<template>
  <section class="model-page snapshot-page" aria-labelledby="model-heading">
    <div class="doc-sidebar">
      <button type="button" class="doc-back" @click="emit('board')"><span aria-hidden="true">←</span> 返回赛事分析</button>
      <nav class="snapshot-doc-nav" aria-label="模型文档目录">
        <h2>本文目录</h2>
        <ol>
          <li v-for="(section, i) in sections" :key="section.id">
            <button type="button" :aria-controls="section.id" :aria-current="active === section.id ? 'location' : undefined" @click="jump(section.id)">
              <span aria-hidden="true">0{{ i + 1 }}</span>{{ section.label }}
            </button>
          </li>
        </ol>
      </nav>
    </div>

    <header class="doc-masthead">
      <div class="doc-masthead-body" data-motion-panel>
        <p class="doc-masthead-meta"><strong>模型文档</strong><span>{{ season }}</span></p>
        <h1 id="model-heading">意甲赛果预测：方法与回测</h1>
        <p class="doc-masthead-summary">从历史比赛生成胜平负概率，再用之后的真实赛果检验。</p>
      </div>
    </header>

    <article ref="doc" class="snapshot-doc" aria-label="固定时间点预测说明">
      <section class="snapshot-doc-section" aria-labelledby="timeline-title">
        <span class="doc-chapter">01 <span></span> 数据与时间切分</span>
        <h2 id="timeline-title" tabindex="-1">先看历史，再猜未来</h2>
        <p>以 <strong>{{ formatDate(simulation.asOf) }}</strong> 为模拟当下，只用这一天之前的数据训练。之后的同赛季比赛共用这份冻结预测。</p>
        <figure class="doc-timeline">
          <figcaption><span>{{ season }} · {{ simulation.seasonPlayed == null ? '数据切分' : '赛季快照' }}</span><time :datetime="simulation.asOf">{{ simulation.asOf }}</time></figcaption>
          <div class="doc-timeline-track" aria-hidden="true"><i :style="{ flex: fraction }"></i><i :style="{ flex: 1 - fraction }"></i></div>
          <ol class="split-list doc-timeline-labels">
            <li><span>{{ simulation.seasonPlayed == null ? '历史训练' : '本赛季已完赛' }}</span><strong>{{ number(elapsed) }}<small> 场</small></strong></li>
            <li><span>剩余可竞猜</span><strong>{{ number(simulation.future.n) }}<small> 场</small></strong></li>
          </ol>
          <div class="doc-timeline-foot"><span>历史训练共 {{ number(simulation.history.n) }} 场</span><span>最近一场历史比赛 · {{ formatDate(simulation.history.max) }}</span></div>
        </figure>
        <details class="doc-fold"><summary>查看数据日期范围</summary><dl><div><dt>历史训练</dt><dd>{{ formatDate(simulation.history.min) }} — {{ formatDate(simulation.history.max) }}</dd></div><div><dt>开放竞猜</dt><dd>{{ formatDate(simulation.future.min) }} — {{ formatDate(simulation.future.max) }}</dd></div></dl><p>赛程沿用交付数据记录的日期。模拟开球或揭晓比分不会更新其他比赛的预测。</p></details>
      </section>

      <section class="snapshot-doc-section" aria-labelledby="pipeline-heading">
        <span class="doc-chapter">02 <span></span> 预测方法</span>
        <h2 id="pipeline-heading" tabindex="-1">球队状态 + 攻防进球</h2>
        <p>一个模型看近期表现，另一个估计两队进球，再把两者合成胜平负概率。</p>
        <ol class="doc-method">
          <li><span class="doc-method-index" aria-hidden="true">1</span><div><h3>Elo 与近期状态</h3><p>用历史比赛计算九项状态特征，训练主胜／平局／客胜多项逻辑回归。<sup><button type="button" class="doc-citation" aria-label="查看参考文献 1：Elo 评分" @click="jump('model-ref-elo')">[1]</button></sup></p></div></li>
          <li><span class="doc-method-index" aria-hidden="true">2</span><div><h3>攻防与比分</h3><p>用历史进失球估计攻防，越近的比赛权重越大（半衰期 {{ simulation.method.scoreHalfLife }} 天），再用泊松模型估计比分概率。<sup><button type="button" class="doc-citation" aria-label="查看参考文献 2：泊松进球模型" @click="jump('model-ref-goals')">[2]</button></sup></p></div></li>
          <li><span class="doc-method-index" aria-hidden="true">3</span><div><h3>冻结并融合</h3><p>攻防模型占 {{ percentage(simulation.method.scoreWeight) }}，Elo 子模型占 {{ percentage(1 - simulation.method.scoreWeight) }}。不使用博彩公司赔率，也不用之后的比赛调参。</p></div></li>
        </ol>
      </section>

      <section class="snapshot-doc-section" aria-labelledby="eval-heading">
        <span class="doc-chapter">03 <span></span> 离线回测 · {{ number(simulation.future.n) }} 场</span>
        <h2 id="eval-heading" tabindex="-1">是否超过历史频率基线？</h2>
        <p>基线只用历史主胜、平局、客胜的平滑频率，每场都给相同的概率。以下是 PitchRoom 在剩余赛程上的回测结果。</p>
        <table class="doc-evaluation">
          <thead><tr><th scope="col">指标</th><th scope="col">融合模型</th><th scope="col">频率基线</th></tr></thead>
          <tbody>
            <tr><th scope="row">对数损失<small>越低越好</small></th><td>{{ simulation.evaluation.modelLogLoss.toFixed(4) }}</td><td>{{ simulation.evaluation.baselineLogLoss.toFixed(4) }}</td></tr>
            <tr><th scope="row">准确率<small>越高越好</small></th><td>{{ percentage(simulation.evaluation.modelAccuracy) }}</td><td>{{ percentage(simulation.evaluation.baselineAccuracy) }}</td></tr>
          </tbody>
        </table>
        <p>对数损失按真实赛果得到的概率评分；非常自信却猜错，扣得更重。<sup><button type="button" class="doc-citation" aria-label="查看参考文献 3：对数评分" @click="jump('model-ref-score')">[3]</button></sup> 准确率只看概率最高的选项猜没猜中。</p>
        <aside class="doc-note"><strong>如何解读</strong><p>这段赛程包含旧版本用过的比赛，不是新的盲测。真实赛果只用于回测评分和个人竞猜结算，不回流到冻结模型。</p></aside>
      </section>

      <section class="snapshot-doc-section" aria-labelledby="forecast-example-title">
        <span class="doc-chapter">04 <span></span> 本场预测 · {{ formatDate(match.date) }}</span>
        <h2 id="forecast-example-title" tabindex="-1" class="doc-match-heading"><ClubMark :team="match.homeAlias" />{{ match.homeTeam }} vs {{ match.awayTeam }}<ClubMark :team="match.awayAlias" /></h2>
        <p>最近一场进入模型的历史比赛：{{ formatDate(match.cutoff) }}。</p>
        <ol class="doc-probabilities" aria-label="本场胜平负概率">
          <li v-for="(name, i) in outcomeNames" :key="name"><span>{{ name }}</span><div aria-hidden="true"><i :style="{ width: percentage(match.probabilities[i]!) }"></i></div><strong>{{ percentage(match.probabilities[i]!) }}</strong></li>
        </ol>
      </section>

      <section class="snapshot-doc-section" aria-labelledby="model-references">
        <span class="doc-chapter">05 <span></span> 来源与复现</span>
        <h2 id="model-references" tabindex="-1">参考文献与复现</h2>
        <ol class="doc-bibliography">
          <li v-for="(entry, i) in references" :id="entry.id" :key="entry.id" tabindex="-1">
            <span class="doc-ref-index" aria-hidden="true">[{{ i + 1 }}]</span>
            <div><span class="doc-ref-byline">{{ entry.author }}</span><a :href="'https://doi.org/' + entry.doi" target="_blank" rel="noopener noreferrer">{{ entry.title }} <span aria-hidden="true">↗</span><span class="sr-only">（在新标签页打开）</span></a><cite>{{ entry.journal }}</cite><p>{{ entry.use }}</p></div>
          </li>
        </ol>
        <h3>PitchRoom 数据与复现</h3>
        <p>数据来自课程交付包的 <code>fact_game_result</code> 表，使用意甲缓存 <code>prediction/data/league_56_matches.csv</code>。以下命令生成冻结预测、评估与封存结果；结果文件只供后端读取。</p>
        <pre><code>python prediction/export_simulation.py</code></pre>
      </section>
    </article>
  </section>
</template>

<style src="./simulation-doc.css"></style>
