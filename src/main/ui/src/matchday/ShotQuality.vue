<script setup lang="ts">
import { computed, ref } from 'vue'
import CountPlot from './CountPlot.vue'
import ClubMark from './ClubMark.vue'
import { vRubberSegment } from './rubberSegment'
import type { Curated } from './curated'

const props = defineProps<{
  shots:Curated['events']['shots']; teams:string[]; names:[string,string]; hasExtraTime:boolean; hasPeriods:boolean
}>()
const view=ref('distribution')
const plots=[{key:'timeline',label:'射门时段'},{key:'distribution',label:'机会等级'},{key:'outcomes',label:'射门结果'}]
const valid=computed(()=>props.shots.filter(s=>s.xg != null))
type Shot=Curated['events']['shots'][number]
function count(label:string, accepts:(shot:Shot)=>boolean) {
  const [a,b]=props.teams.map(team=>props.shots.filter(s=>s.team===team && accepts(s)).length)
  return {label,a:a??0,b:b??0}
}
// If an older running API omits period, label the counts by minute instead of guessing halves.
const timeRows=computed(()=>props.hasPeriods ? [
  count('上半场',s=>s.period===1), count('下半场',s=>s.period===2),
  ...(props.hasExtraTime ? [count('加时赛',s=>s.period===3 || s.period===4)] : []),
] : [count('0–44 分',s=>s.minute<45), count('45–89 分',s=>s.minute>=45 && s.minute<90), count('90 分起',s=>s.minute>=90)])
const teamTotals=computed(()=>props.teams.map(team=>props.shots.filter(s=>s.team===team).length))
const bins=computed(()=>[
  count('低于 5%',s=>s.xg!=null && s.xg<.05),
  count('5–<15%',s=>s.xg!=null && s.xg>=.05 && s.xg<.15),
  count('15–<35%',s=>s.xg!=null && s.xg>=.15 && s.xg<.35),
  count('35% 及以上',s=>s.xg!=null && s.xg>=.35),
])
const outcomes=[
  {label:'进球', keys:['Goal']}, {label:'被扑出',keys:['Saved','Saved to Post']},
  {label:'被封堵',keys:['Blocked']}, {label:'未射正',keys:['Off T','Wayward']}, {label:'击中门框',keys:['Post']},
]
const outcomeRows=computed(()=> {
  const rows=outcomes.map(({label,keys})=>count(label,s=>keys.includes(s.outcome)))
  const other=count('其他',s=>!outcomes.some(g=>g.keys.includes(s.outcome)))
  return other.a || other.b ? [...rows, other] : rows
})
</script>

<template>
  <section class="panel work-card quality-card">
    <div class="work-card-head"><div><span class="kicker">比赛射门分析</span><h2>射门质量</h2></div><span class="work-pill">{{ shots.length }} 脚射门</span></div>
    <div class="quality-toolbar">
      <div class="quality-teams" aria-label="两队射门次数">
        <div v-for="(team,i) in teams" :key="team" class="quality-team" :class="i===0?'quality-home':'quality-away'">
          <ClubMark :team="team" /><strong class="team-label">{{ names[i] }}</strong><b>{{ teamTotals[i] }} <small>脚</small></b>
        </div>
      </div>
      <div v-rubber-segment="view" class="work-tabs plot-switch rubber-segment" role="group" aria-label="射门质量图表"><button v-for="p in plots" :key="p.key" :aria-pressed="view===p.key" @click="view=p.key">{{ p.label }}</button></div>
    </div>
    <div class="quality-figures" :data-current="view">
      <CountPlot title="机会有多好？" subtitle="按每脚射门的预期进球概率分组" class="quality-distribution" :rows="bins" />
      <CountPlot title="射门结果" class="quality-outcomes" :rows="outcomeRows" />
      <CountPlot title="射门时段" class="quality-timeline" :rows="timeRows" />
    </div>
    <p class="work-note">条形长度代表射门次数。机会分组只计有预期进球数据的射门。<template v-if="shots.length > valid.length"> {{ shots.length - valid.length }} 脚缺少该数据。</template><template v-else-if="!shots.length"> 当前筛选无射门。</template></p>
  </section>
</template>
