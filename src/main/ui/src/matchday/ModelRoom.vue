<script setup lang="ts">
import { computed } from 'vue'
import PageTitle from './PageTitle.vue'
import { formatDate, outcomeNames, percentage, type Fixture, type Model } from './api'
const props = defineProps<{ model: Model; match: Fixture }>()
const emit = defineEmits<{ board: [] }>()
const selected = computed(() => props.model.experiment.comparison.find(c => c.family === props.model.experiment.selected)!)
const legacy = computed(() => props.model.experiment.comparison.find(c => c.family === 'elo')!)
const baseline = computed(() => props.model.experiment.comparison.find(c => c.family === 'prior')!)
const splits = [{ key: 'train', title: '训练', text: '拟合逻辑回归和联赛进球基准。' }, { key: 'validation', title: '验证', text: '调节衰减、平滑、比分依赖和融合权重。' }, { key: 'test', title: '留出评估', text: '在较晚的比赛中评估选定版本；此历史区间已用于旧版评估。' }] as const
const featureNames: Record<string,string> = { elo_diff:'主客 Elo 差',home_ppg5:'主队近五场场均积分',away_ppg5:'客队近五场场均积分',ppg_diff5:'两队近五场场均积分差',home_gd5:'主队近五场场均净胜球',away_gd5:'客队近五场场均净胜球',gd_diff5:'两队近五场场均净胜球差',home_matches:'主队历史比赛数',away_matches:'客队历史比赛数' }
</script>
<template>
  <section class="model-page" data-motion-panel aria-labelledby="model-heading">
    <PageTitle heading-id="model-heading" title="概率从哪里来？" kicker="模型评估" description="从历史比分和球队强度出发，比较多种模型，再检验哪一种最适合做赛事分析。">
      <button class="button button-line" @click="emit('board')">← 返回赛事分析</button>
    </PageTitle>
    <div class="model-grid">
      <section class="panel model-card" aria-labelledby="eval-heading"><div class="card-eyebrow"><span>01 / 选型结果</span><span>{{ model.splits.test.n }} 场历史留出比赛</span></div><h2 id="eval-heading">{{ selected.name }}</h2><p>按验证集对数损失选型。融合版验证集为 {{ selected.validation.logLoss.toFixed(4) }}，旧版为 {{ legacy.validation.logLoss.toFixed(4) }}。</p>
        <table class="metrics"><thead><tr><th scope="col">留出集指标</th><th scope="col">融合版</th><th scope="col">旧版</th><th scope="col">频率基线</th></tr></thead><tbody><tr><th scope="row">对数损失<small>越低越好</small></th><td>{{ selected.holdout.logLoss.toFixed(4) }}</td><td>{{ legacy.holdout.logLoss.toFixed(4) }}</td><td>{{ baseline.holdout.logLoss.toFixed(4) }}</td></tr><tr><th scope="row">准确率<small>最高概率赛果</small></th><td>{{ percentage(selected.holdout.accuracy) }}</td><td>{{ percentage(legacy.holdout.accuracy) }}</td><td>{{ percentage(baseline.holdout.accuracy) }}</td></tr></tbody></table>
        <p>新旧版本的对数损失差异，按源日期重采样 95% 区间为 {{ model.experiment.intervalVsElo.low.toFixed(4) }} 至 {{ model.experiment.intervalVsElo.high.toFixed(4) }}。留出集上没有证据显示融合版优于旧版；采用它是为了提供一致的精确比分分布。</p><div class="model-caution"><strong>平局仍是弱项。</strong> 留出集有 {{ selected.holdout.observedDraw }} 场平局；融合版把平局排第一的场次为 {{ selected.holdout.topDraw }}。这里不是实时预测，也不能验证真实投注效果。</div>
      </section>
      <section class="panel model-card" aria-labelledby="pipeline-heading"><div class="card-eyebrow"><span>02 / 计算流程</span><span>仅看比赛日前的数据</span></div><h2 id="pipeline-heading">从球队强度到比分</h2><ol class="method-list">
        <li><span aria-hidden="true">01</span><div><strong>更新攻防强度</strong><p>将球队过去的进球和失球与对手强度对照。老比赛随时间衰减；融合版选定的半衰期为 {{ selected.config.half_life }} 天。</p></div></li>
        <li><span aria-hidden="true">02</span><div><strong>生成比分概率</strong><p>先用泊松分布推算两队进球数，再对低比分的相关性做局部修正。论文启发了修正思路，本站不是论文复现。</p></div></li>
        <li><span aria-hidden="true">03</span><div><strong>融合两种赛果预测</strong><p>融合 {{ percentage(selected.config.score_weight) }} 的攻防比分模型与 {{ percentage(1-selected.config.score_weight) }} 的 Elo 与近期状态模型。再调整各赛果下的比分概率，使其与主胜、平局、客胜概率一致。</p></div></li>
        </ol><p class="rule-note">同一日期的全部比赛先预测，之后才更新球队状态。模型不看所预测的比分，也不使用博彩公司的赔率。</p></section>
      <section class="panel model-card model-wide"><div class="card-eyebrow"><span>03 / 实验对照</span><span>{{ model.experiment.count }} 个候选配置</span></div><h2>比较七类方案</h2><p>每类仅展示验证集选出的配置。按验证结果选型，不按留出集结果重新挑选。</p><div class="research-compare" tabindex="0" aria-label="模型对照表，可横向滚动"><table class="metrics"><thead><tr><th scope="col">方案</th><th scope="col">验证对数损失</th><th scope="col">留出对数损失</th><th scope="col">留出布里尔分</th><th scope="col">留出平局误差</th></tr></thead><tbody><tr v-for="c in model.experiment.comparison" :key="c.family" :class="{ 'selected-model': c.family === model.experiment.selected }"><th scope="row">{{ c.name }}{{ c.family === model.experiment.selected ? ' · 已选' : '' }}</th><td>{{ c.validation.logLoss.toFixed(4) }}</td><td>{{ c.holdout.logLoss.toFixed(4) }}</td><td>{{ c.holdout.brier.toFixed(4) }}</td><td>{{ c.holdout.drawBrier.toFixed(4) }}</td></tr></tbody></table></div><p>布里尔分衡量概率与实际结果的平方误差，平局误差仅计算平局这一列。两项都越低越好。</p></section>
      <section class="panel model-card model-wide"><div class="card-eyebrow"><span>04 / 时间切分</span><span>不随机打乱</span></div><h2>先训练，再用更晚的比赛检验</h2><ol class="split-list"><li v-for="split in splits" :key="split.key"><span>{{ split.title }}</span><strong>{{ model.splits[split.key].n.toLocaleString('zh-CN') }}</strong><small>{{ formatDate(model.splits[split.key].min) }} — {{ formatDate(model.splits[split.key].max) }}</small><p>{{ split.text }}</p></li></ol></section>
      <section class="panel model-card model-wide"><div class="card-eyebrow"><span>05 / 当前比赛实例</span><span>档案编号 {{ match.id }}</span></div><h2>{{ match.homeTeam }} vs {{ match.awayTeam }}</h2><p>{{ formatDate(match.date) }}开赛，输入数据最晚至 {{ formatDate(match.cutoff) }}。以下为融合版最终概率，以及其中 Elo 子模型使用的九项输入。</p><div class="example-probs"><span v-for="(name, i) in outcomeNames" :key="name"><small>{{ name }}</small><strong>{{ percentage(match.probabilities[i]!) }}</strong></span></div><dl class="input-grid"><div v-for="key in model.featureNames" :key="key"><dt>{{ featureNames[key] ?? key }}</dt><dd>{{ match.features[key]?.toLocaleString('zh-CN', { maximumFractionDigits:2 }) }}</dd></div></dl><details class="formula"><summary>查看 Elo 子模型计算中间值</summary><p>先标准化输入，再用每个赛果的权重和截距计算分值。分值经指数归一化得到 Elo 子模型概率，之后才与攻防模型融合。</p><p>归一化前分值：<strong v-for="(name, i) in outcomeNames" :key="name">{{ name }} {{ match.logits[i]!.toFixed(3) }}</strong></p></details></section>
      <section class="panel model-card model-wide"><div class="card-eyebrow"><span>06 / 参考研究</span></div><h2>哪些想法来自论文？</h2><ul class="model-source"><li><a href="https://doi.org/10.1093/jrsssc/qlae050" target="_blank" rel="noreferrer">Michels 等（2024 年在线发表）：扩展低比分相关修正</a></li><li><a href="https://doi.org/10.1093/jrsssc/qlag032" target="_blank" rel="noreferrer">Macrì-Demartino 等（2026）：区分长短期攻防信息</a></li><li><a href="https://doi.org/10.1007/s10994-024-06625-9" target="_blank" rel="noreferrer">Berrar 等（2024）：结合足球领域知识与数据建模</a></li></ul><p>双时间尺度模型参加对照但未被选用；图表展示的是本站的实验结果，不是论文的原始指标。</p></section>
    </div>
  </section>
</template>
