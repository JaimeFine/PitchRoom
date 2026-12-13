<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getMarketSample } from './api'
import { scoreText, type MarketData } from './curated'
import { marketSeries, type MarketField, type MarketWindow } from './chartMath'
import CompareBars from './CompareBars.vue'
import WorkbenchRail from './WorkbenchRail.vue'
import WorkLine from './WorkLine.vue'
import RubberSegment from './RubberSegment.vue'
const data=ref<MarketData>()
const pending=ref(false), failed=ref(false), local=ref(false)
const first=ref('103'), second=ref('')
const view=ref<'fixture'|'coverage'>('fixture')
const marketTabs=[{key:'fixture',label:'单场走势'},{key:'coverage',label:'跨赛事覆盖'}] as const
const leagueA=ref('英超'), leagueB=ref('西甲')
const coverageRows=computed(() => {
  const [a,b]=[leagueA.value,leagueB.value].map(name=>data.value?.coverage.find(row=>row.leagueName===name))
  return [
    {label:'样本比赛',a:a?.games,b:b?.games},
    {label:'平均每场快照',a:a?.averageSnapshots,b:b?.averageSnapshots},
    {label:'盘口标准差',a:a?.handicapDeviation,b:b?.handicapDeviation},
  ]
})
const mean=(name:string)=>data.value?.coverage.find(row=>row.leagueName===name)?.meanHandicap?.toFixed(3) ?? '暂无'
const windowChoice=ref<MarketWindow>('day'), field=ref<MarketField>('homeOdds')
const windows: Record<MarketWindow,string> = { pre:'赛前全程',day:'临场 24 小时',live:'开球后记录' }
const fields: Record<MarketField,string> = { homeOdds:'主队水位',awayOdds:'客队水位',handicapGrade:'主队盘口' }
const providers=computed(() => [...new Map((data.value?.snapshots ?? []).map(s => [s.bookmakerCode,s.bookmakerName])).entries()])
const title=computed(() => data.value?.matches[0]?.label.replace('2022-10-13','2022 年 10 月 13 日') ?? '')
const series=computed(() => [first.value, second.value].filter((c,i,a) => c && a.indexOf(c)===i).map(code => ({ name:providers.value.find(p=>p[0]===code)?.[1] ?? code, points:marketSeries(data.value?.snapshots ?? [],code,windowChoice.value,field.value) })))
const xDomain=computed<[number,number]>(() => windowChoice.value === 'live' ? [0,120] : windowChoice.value === 'day' ? [-1440,0] : [-11520,0])
const xLabels=computed(() => windowChoice.value === 'live' ? [{value:0,label:'开球'},{value:60,label:'开球后 60 分'},{value:120,label:'120 分'}] : windowChoice.value === 'day' ? [{value:-1440,label:'赛前 24 小时'},{value:-720,label:'12 小时'},{value:0,label:'开球'}] : [{value:-11520,label:'赛前 8 天'},{value:-5760,label:'4 天'},{value:0,label:'开球'}])
const yDomain=computed<[number,number]>(() => {
 const values=series.value.flatMap(s=>s.points.map(p=>p.y))
 if (!values.length) return field.value==='handicapGrade' ? [-1,0] : [0,2]
 const floor=Math.min(...values), ceil=Math.max(...values), step=field.value==='handicapGrade' ? .25 : .2
 let lo=Math.floor(floor/step)*step, hi=Math.ceil(ceil/step)*step
 if (hi-lo < step*3) {lo-=step;hi+=step}
 if (field.value!=='handicapGrade') lo=Math.max(0,lo)
 return [lo,hi]
})
const valueLabel=(value:number|undefined)=>value==null?'—':value.toFixed(2)
const direction = (first?: number, last?: number) => {
  if (field.value === 'handicapGrade' || first == null || last == null) return null
  const delta = Math.round(last * 100) - Math.round(first * 100)
  return delta > 0 ? 'drift' : delta < 0 ? 'shorten' : null
}
async function load(){pending.value=true;failed.value=false;try{const result=await getMarketSample();data.value=result.sample;local.value=result.local}catch{failed.value=true}finally{pending.value=false}}
onMounted(load)
</script>
<template>
 <div v-if="failed" class="panel work-card" role="alert"><h2>无法读取历史赔率</h2><p class="work-note">请确认本地演示服务正在运行，然后重试。</p><button class="button button-line" @click="load">重试</button></div>
 <p v-else-if="pending || !data" class="panel work-card" role="status">正在加载历史赔率…</p>
 <div v-else class="market-work rail-stage">
   <WorkbenchRail title="赔率筛选" :summary="view=== 'fixture' ? '巴塞罗那 vs 国际米兰' : `${leagueA} vs ${leagueB}`"><template v-if="view==='fixture'"><label>公司<select v-model="first" aria-label="第一家博彩公司"><option v-for="[id,name] in providers" :key="id" :value="id" :disabled="id===second">{{ name }}</option></select></label><label>对比<select v-model="second" aria-label="对比博彩公司"><option value="">不对比</option><option v-for="[id,name] in providers" :key="id" :value="id" :disabled="id===first">{{ name }}</option></select></label><label>时段<select v-model="windowChoice" aria-label="赔率时段"><option v-for="(label,key) in windows" :key="key" :value="key">{{ label }}</option></select></label><label>指标<select v-model="field" aria-label="赔率指标"><option v-for="(label,key) in fields" :key="key" :value="key">{{ label }}</option></select></label></template>
     <template v-else><label>赛事一<select v-model="leagueA" aria-label="盘口覆盖赛事一"><option v-for="r in data.coverage" :key="r.leagueName" :disabled="r.leagueName===leagueB">{{ r.leagueName }}</option></select></label><label>赛事二<select v-model="leagueB" aria-label="盘口覆盖赛事二"><option v-for="r in data.coverage" :key="r.leagueName" :disabled="r.leagueName===leagueA">{{ r.leagueName }}</option></select></label></template>
     <RubberSegment v-model="view" class="work-subtabs" :options="marketTabs" label="赔率视图" />
   </WorkbenchRail>
   <section v-if="view==='fixture'" class="panel work-card market-card"><div class="work-card-head"><div><span class="kicker">{{ local ? '本地历史样本' : '独立历史样本' }} · {{ providers.length }} 家公司 · {{ data.snapshots.length.toLocaleString('zh-CN') }} 条</span><h2>{{ title }}</h2></div><b v-if="data.lastObservedScore" class="curated-score">样本末次比分 {{ scoreText(data.lastObservedScore) }}</b></div>
     <div class="chart-legend"><span v-for="(s,i) in series" :key="s.name" :class="i===0?'legend-a':'legend-b'">{{ s.name }}</span></div>
     <div class="market-plot"><WorkLine :title="`${fields[field]}历史变化`" :series="series" :x-domain="xDomain" :y-domain="yDomain" :x-labels="xLabels" :places="2" /></div>
     <div class="market-values"><div v-for="(s,i) in series" :key="s.name"><strong :class="i===0?'legend-a':'legend-b'">{{ s.name }}</strong><span v-if="s.points.length">首条 {{ valueLabel(s.points[0]?.y) }} → 末条 {{ valueLabel(s.points.at(-1)?.y) }} · {{ s.points.length }} 条
       <span v-if="direction(s.points[0]?.y, s.points.at(-1)?.y) === 'drift'" class="odds-move" data-direction="drift"><span aria-hidden="true">▲</span> 水位走高</span>
       <span v-else-if="direction(s.points[0]?.y, s.points.at(-1)?.y) === 'shorten'" class="odds-move" data-direction="shorten"><span aria-hidden="true">▼</span> 水位走低</span>
     </span><span v-else>此时段无可用记录</span></div></div>
     <p class="work-note">亚洲让球盘口与原表水位，不是 1X2 胜平负赔率。横轴相对源开球时点；开球后记录不是场上比赛计时。不用于预测或虚拟竞猜结算。</p>
   </section>
   <section v-else class="panel work-card comparison-card">
     <div class="work-card-head"><div><span class="kicker">独立汇总 · {{ data.coverage.length }} 项赛事</span><h2>亚洲让球样本覆盖</h2></div></div>
     <CompareBars :rows="coverageRows" :teams="[leagueA, leagueB]" />
     <p class="work-note">样本平均盘口：{{ leagueA }} {{ mean(leagueA) }}，{{ leagueB }} {{ mean(leagueB) }}。标准差衡量样本内盘口分散程度，不是胜率；这张表没有逐场赔率。</p>
   </section>
 </div>
</template>
