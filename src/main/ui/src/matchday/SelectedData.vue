<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import CompareBars from './CompareBars.vue'
import ClubMark from './ClubMark.vue'
import WorkLine from './WorkLine.vue'
import MarketRoom from './MarketRoom.vue'
import RubberSegment from './RubberSegment.vue'
import { vRubberSegment } from './rubberSegment'
import ShotDetails from './ShotDetails.vue'
import ShotQuality from './ShotQuality.vue'
import InsightsRoom from './InsightsRoom.vue'
import WorkbenchRail from './WorkbenchRail.vue'
import SeasonTeamPicker from './SeasonTeamPicker.vue'
import FixtureChoices from './FixtureChoices.vue'
import { accumulate, mirrorShot } from './chartMath'
import PageTitle from './PageTitle.vue'
import './workbench.css'
import { scoreLabel, type Curated, type FinalScore } from './curated'
import { cn, cnMatch } from './teamLabels'
const input = defineProps<{ samples: Curated }>()
const { stats, events, league } = input.samples

type Mode = 'shots' | 'stats' | 'season' | 'market'
const mode = ref<Mode>('shots')
const modes = [{ key:'shots', name:'射门' }, { key:'stats',name:'技术统计' }, { key:'season', name:'赛季对比' }, { key:'market',name:'历史赔率' }] as const
function moveCategory(event: KeyboardEvent, current: Mode) {
  const index = modes.findIndex(tab => tab.key === current)
  const last = modes.length - 1
  const target = event.key === 'Home' ? 0 : event.key === 'End' ? last
    : event.key === 'ArrowRight' ? (index + 1) % modes.length
    : event.key === 'ArrowLeft' ? (index + last) % modes.length : -1
  const next = modes[target]
  if (!next) return
  event.preventDefault()
  mode.value = next.key
  void nextTick(() => document.getElementById('data-tab-' + next.key)?.focus())
}
const eventId = ref('3869685')
const eventGoals = new Map<string, Map<string, number>>()
const extraTime = new Set<string>()
for (const shot of events.shots) {
  if (shot.period === 3 || shot.period === 4) extraTime.add(shot.matchId)
  if (!shot.isGoal || shot.period < 1 || shot.period > 4) continue
  const tally = eventGoals.get(shot.matchId) ?? new Map<string, number>()
  tally.set(shot.team, (tally.get(shot.team) ?? 0) + 1)
  eventGoals.set(shot.matchId, tally)
}
// The five delivered full-match samples have no own goals. Shootout attempts never count toward the match score.
const shotMatches = events.matches.map(match => {
  const [home, away] = match.label.split(' vs ')
  const tally = eventGoals.get(match.id)
  return {...match, score: {home: tally?.get(home ?? '') ?? 0, away: tally?.get(away ?? '') ?? 0, afterExtraTime: extraTime.has(match.id)} }
})
const event = computed(() => shotMatches.find(m => m.id === eventId.value)!)
const eventTeams = computed(() => event.value.label.split(' vs '))
const shotMarks = computed<[string,string]>(() => [eventTeams.value[0] ?? '', eventTeams.value[1] ?? ''])
const eventTeam = ref('all')
const goalsOnly = ref(false)
const shots = computed(() => events.shots.filter(s => s.matchId === eventId.value))
const active = computed(() => shots.value.filter(s => (eventTeam.value === 'all' || s.team === eventTeam.value) && (!goalsOnly.value || s.isGoal)))
const located = computed(() => active.value.filter(shot => shot.x != null && shot.y != null))
const groups = computed(() => eventTeams.value.map(team => {
  const selected = shots.value.filter(s => s.team === team)
  const valid = selected.filter(s => s.xg != null)
  return { team, count:selected.length, goals:selected.filter(s => s.isGoal).length, xg:valid.reduce((sum,s) => sum + (s.xg ?? 0),0), coverage:valid.length }
}))
watch(eventId, () => { eventTeam.value = 'all' })
const shotColor = (club: string) => club === eventTeams.value[0] ? 'var(--data-fern)' : 'var(--data-light)'
const actionNames: Record<string,string> = { 'Off T':'未射正',Saved:'被扑出',Goal:'进球',Blocked:'被封堵',Post:'击中门框','Saved to Post':'扑救后击中门框',Wayward:'射偏' }
const statsLeague = ref('意甲')
const statId = ref('')
const competitions = [...new Set(stats.matches.map(m => m.leagueName))]
const statScores = new Map<string, Partial<FinalScore>>()
for (const row of stats.rows) {
  if (typeof row.goals !== 'number' || !Number.isInteger(row.goals) || row.goals < 0) continue
  const score = statScores.get(row.fixtureId) ?? {}
  score[row.isHome ? 'home' : 'away'] = row.goals
  statScores.set(row.fixtureId, score)
}
const sampleMatches = computed(() => stats.matches.filter(m => m.leagueName === statsLeague.value).map(m => {
  const score = statScores.get(m.id)
  return {...m, score: score?.home != null && score.away != null ? {home:score.home, away:score.away} : undefined}
}))
const statScore = computed(() => sampleMatches.value.find(m => m.id === statId.value)?.score)
watch(sampleMatches, values => { statId.value=values[0]?.id ?? '' }, { immediate:true })
const teams = computed(() => stats.rows.filter(r => r.fixtureId === statId.value).sort((a,b) => Number(b.isHome)-Number(a.isHome)))
const indicators = [{id:'shots',name:'射门'},{id:'shotsOnGoal',name:'射正'},{id:'possessionPercent',name:'控球率',unit:'%'},{id:'passPercent',name:'传球成功率',unit:'%'},{id:'passes',name:'传球'},{id:'corners',name:'角球'},{id:'fouls',name:'犯规'},{id:'offsides',name:'越位'}] as const
const statsValue = (i:number,key:typeof indicators[number]['id']) => teams.value[i]?.metrics[key]
const teamOne = ref('Barcelona'), teamTwo = ref('Real Madrid')
const seasonClubNames=league.teams.map(t=>t.team)
const seasonTeams = computed(() => [teamOne.value, teamTwo.value].map(id => league.teams.find(t => t.team === id)!))
const seasonMetrics = [{key:'goals',title:'进球'}, {key:'xg',title:'预期进球'}, {key:'shots',title:'射门'}, {key:'passPercent',title:'传球成功率',suffix:'%'}, {key:'pressures',title:'施压'}, {key:'ballRecoveries',title:'夺回球权'}] as const
const shotView = ref<'pitch'|'quality'|'details'>('pitch')
const shotTabs = [{key:'pitch',label:'射门图'},{key:'quality',label:'射门质量'},{key:'details',label:'射门明细'}] as const
const points = computed(() => located.value.flatMap(s => {
  const side = eventTeams.value.indexOf(s.team)
  return side === -1 ? [] : [{...s, ...mirrorShot(s.x!,s.y!,side === 1), side}]
}))
const lastMinute = computed(() => Math.ceil(Math.max(shots.value.some(s => s.period === 3 || s.period === 4) ? 120 : 90, ...shots.value.map(s => s.minute)) / 5) * 5 + 1)
const shotTime = computed(() => eventTeams.value.map(team => ({name:cn(team),points:accumulate(shots.value.filter(s=>s.team===team),lastMinute.value)})))
const minuteTicks = computed(() => [{value:0,label:'开场'}, {value:45,label:'45 分'}, {value:90,label:'90 分'}, ...(lastMinute.value>120 ? [{value:120,label:'120 分'}] : [])])
const maxXg = computed(() => Math.max(1, Math.ceil(Math.max(...groups.value.map(g=>g.xg))*2)/2))
const shotMetric = computed(() => [
  {label:'射门次数', a:groups.value[0]?.count,b:groups.value[1]?.count},
  {label:'进球', a:groups.value[0]?.goals,b:groups.value[1]?.goals},
  {label:'预期进球', a:groups.value[0]?.coverage ? groups.value[0].xg : null,b:groups.value[1]?.coverage ? groups.value[1].xg : null}
])
const shotNames = computed<[string,string]>(()=>[cn(eventTeams.value[0] ?? ''),cn(eventTeams.value[1] ?? '')])
const statRows=computed(()=>indicators.map(m=>({label:m.name,a:statsValue(0,m.id),b:statsValue(1,m.id),...('unit' in m ? {unit:m.unit,cap:100} : {})})))
const seasonRows=computed(()=>seasonMetrics.map(m=>({label:m.title,a:seasonTeams.value[0]?.[m.key],b:seasonTeams.value[1]?.[m.key],...('suffix' in m ? {unit:m.suffix,cap:100} : {})})))
const statNames=computed<[string,string]>(()=>[cn(teams.value[0]?.teamName ?? '主队'),cn(teams.value[1]?.teamName ?? '客队')])
const seasonNames=computed<[string,string]>(()=>[cn(teamOne.value),cn(teamTwo.value)])
function mean(values:(number|null|undefined)[]) {
  const available=values.filter((v):v is number=>v!=null)
  return available.length ? available.reduce((sum,v)=>sum+v,0)/available.length : null
}
const statReference=computed(()=>{
  const other=new Set(sampleMatches.value.filter(m=>m.id!==statId.value).map(m=>m.id))
  const rows=stats.rows.filter(r=>other.has(r.fixtureId))
  return (['shots','possessionPercent'] as const).map((key,i)=>({
    label:i===0?'射门次数':'控球率',unit:i===0?'次':'%',
    values:[statsValue(0,key),statsValue(1,key),mean(rows.map(r=>r.metrics[key]))],
  }))
})
const seasonReference=computed(()=>{
  const others=league.teams.filter(t=>t.team!==teamOne.value && t.team!==teamTwo.value)
  return (['goals','xg'] as const).map((key,i)=>({
    label:i===0?'实际进球':'预期进球',unit:'球',
    values:[seasonTeams.value[0]?.[key],seasonTeams.value[1]?.[key],mean(others.map(t=>t[key]))],
  }))
})
function accuracy(i:number) {
  const shots=statsValue(i,'shots'), onGoal=statsValue(i,'shotsOnGoal')
  return shots!=null && shots>0 && onGoal!=null ? 100*onGoal/shots : null
}
const statDerived=computed(()=>({title:'射正率 · 射正 ÷ 射门',values:[accuracy(0),accuracy(1)] as [number|null,number|null],unit:'%',domain:[0,100] as [number,number]}))
const goalDelta=(i:number)=> {
  const r=seasonTeams.value[i]
  return !r || r.goals==null || r.xg==null ? null : r.goals-r.xg
}
const seasonDerived=computed(()=>{
  const values=[goalDelta(0),goalDelta(1)] as [number|null,number|null]
  const span=Math.max(5,Math.ceil(Math.max(...values.map(n=>Math.abs(n??0)))/5)*5)
  return {title:'终结差值 · 实际进球 − xG',values,domain:[-span,span] as [number,number],signed:true}
})

</script>

<template>
  <section class="selected-data data-workbench" aria-labelledby="data-heading">
    <PageTitle class="work-heading" heading-id="data-heading" title="数据展示" kicker="独立样本 · 按主题浏览" />
    <div class="data-book section-book crystal-emerald-card crystal-emerald-card--clear" data-motion-panel>
      <div v-rubber-segment="mode" class="data-index-tabs section-index rubber-segment" data-segment-line role="tablist" aria-label="数据展示分类">
        <button v-for="tab in modes" :id="'data-tab-' + tab.key" :key="tab.key" type="button" role="tab"
          aria-controls="data-sheet" :aria-selected="mode === tab.key" :tabindex="mode === tab.key ? 0 : -1"
          @click="mode = tab.key" @keydown="moveCategory($event, tab.key)">{{ tab.name }}</button>
      </div>
      <div id="data-sheet" class="work-sheet" role="tabpanel" :aria-labelledby="'data-tab-' + mode" tabindex="0">
    <div v-if="mode === 'shots'" class="work-stage shot-stage rail-stage fixture-stage">
      <div class="shot-sidebar">
        <RubberSegment v-model="shotView" class="shot-view-tabs" :options="shotTabs" label="射门视图" />
        <WorkbenchRail title="世界杯比赛" :count="events.matches.length" persistent>
          <FixtureChoices v-model="eventId" :matches="shotMatches" label="世界杯比赛列表" />
          <div class="rail-filters"><label>球队<select v-model="eventTeam" aria-label="查看哪支球队的射门"><option value="all">两队</option><option v-for="t in eventTeams" :key="t" :value="t">{{ cn(t) }}</option></select></label>
          <label class="work-toggle"><input v-model="goalsOnly" type="checkbox">只看进球</label></div>
        </WorkbenchRail>
      </div>
      <div class="shot-work-main">

      <div v-if="shotView==='pitch'" class="shot-content">
        <section class="panel work-card pitch-card"><div class="work-card-head"><div><span class="kicker">{{ cnMatch(event.label) }} · 世界杯</span><h2>射门位置与机会质量</h2></div><div class="match-pills"><b class="curated-score">{{ scoreLabel(event.score) }}</b><span class="work-pill">{{ located.length }} 次有坐标射门</span></div></div>
          <div class="field-legend team-legend">
            <span class="field-team-home">
              <ClubMark :team="shotMarks[0]" /><strong class="team-label">{{ shotNames[0] }}</strong><small>向右进攻 →</small>
            </span>
            <span class="field-team-away">
              <small>← 向左进攻</small><strong class="team-label">{{ shotNames[1] }}</strong><ClubMark :team="shotMarks[1]" />
            </span>
          </div>
          <div class="pitch-fit"><svg class="shot-pitch work-pitch" viewBox="0 0 120 80" role="img" :aria-label="`${cnMatch(event.label)}，${shotNames[0]} 向右、${shotNames[1]} 向左，当前显示 ${located.length} 次射门`">
            <defs><pattern id="shot-work-grass" width="24" height="80" patternUnits="userSpaceOnUse"><rect width="12" height="80" fill="var(--data-fern)" opacity=".055"/></pattern></defs>
            <rect width="120" height="80" fill="url(#shot-work-grass)"/>
            <g stroke="var(--data-soft)" stroke-opacity=".30" fill="none">
              <rect x=".55" y=".55" width="118.9" height="78.9" vector-effect="non-scaling-stroke"/>
              <path d="M60 .55v78.9m-59.45-21.45h18V22h-18m118.9 36h-18V22h18M.55 49h6V31h-6m118.9 18h-6V31h6M18.55 32a10 10 0 0 1 0 16m82.9-16a10 10 0 0 0 0 16" vector-effect="non-scaling-stroke"/>
              <circle cx="60" cy="40" r="9" vector-effect="non-scaling-stroke"/><circle cx="60" cy="40" r=".5"/>
            </g>
            <path d="M67 39h12l-2-2m2 2-2 2M53 41H41l2-2m-2 2 2 2" fill="none" stroke="var(--data-soft)" stroke-opacity=".68" vector-effect="non-scaling-stroke"/>
            <circle v-for="shot in points" :key="shot.eventOrder" :cx="shot.x" :cy="shot.y" :data-side="shot.side" :r="1 + 2.7*Math.sqrt(shot.xg ?? 0)" :fill="shot.isGoal ? 'var(--data-soft)' : shotColor(shot.team)" :stroke="shotColor(shot.team)" :stroke-width="shot.isGoal ? '.8' : '.3'" :fill-opacity="shot.isGoal ? '1' : '.75'"><title>{{ cn(shot.team) }} · 第 {{ shot.minute }} 分钟 · {{ actionNames[shot.outcome] ?? '其他' }} · 预期进球 {{ shot.xg?.toFixed(3) ?? '暂无' }}</title></circle>
          </svg></div>
          <p class="work-note">原坐标两队均朝右；图中将第二队旋转 180°，不代表实际换边。圆越大，预期进球越高；金色为进球。</p>
        </section>
        <section class="panel work-card shot-compare"><div class="work-card-head"><div><span class="kicker">全场 · 两队对比</span><h2>机会对照</h2></div></div>
          <CompareBars :rows="shotMetric" :teams="shotNames" :marks="shotMarks" />
          <div class="work-line-block"><h3>累计预期进球</h3><div><WorkLine title="全场累计预期进球" :series="shotTime" :x-domain="[0,lastMinute]" :y-domain="[0,maxXg]" :x-labels="minuteTicks" /></div></div>
          <p class="work-note">使用整场有记录的数据，不随球场筛选变化；不含点球大战。</p>
        </section>
      </div>
      <ShotQuality v-else-if="shotView==='quality'" :shots="active" :teams="eventTeams" :names="shotNames" :has-extra-time="shots.some(s => s.period === 3 || s.period === 4)" :has-periods="shots.every(s => s.period >= 1 && s.period <= 4)" />
      <ShotDetails v-else :shots="active" :outcomes="actionNames" />
      </div>
    </div>
    <div v-else-if="mode==='stats'" class="work-stage compare-stage rail-stage fixture-stage stats-stage">
      <WorkbenchRail title="技术统计比赛" :count="sampleMatches.length" persistent>
        <label>联赛<select v-model="statsLeague" aria-label="技术统计联赛"><option v-for="name in competitions" :key="name">{{ name }}</option></select></label>
        <FixtureChoices :key="statsLeague" v-model="statId" :matches="sampleMatches" label="技术统计比赛列表" class="stats-fixture-scroll" tabindex="0" />
      </WorkbenchRail>
      <InsightsRoom title="赛后技术统计对照" :score="statScore" :kicker="`${statsLeague} · API-Football · 交付样本共 ${stats.matches.length} 场`" :rows="statRows" :names="statNames" :marks="[teams[0]?.teamName ?? '',teams[1]?.teamName ?? '']" :benchmark="statReference" benchmark-title="对照同联赛样本" benchmark-label="其他样本场次 · 场均（每队）" :derived="statDerived" note="场均值来自同联赛的其他交付样本，不代表整个联赛。技术统计为赛后数据，不用于赛前预测。" />
    </div>
    <div v-else-if="mode==='season'" class="work-stage compare-stage rail-stage season-stage">
      <aside class="season-rail" aria-label="西甲球队选择">
        <SeasonTeamPicker v-model="teamOne" title="球队一" side="a" :teams="seasonClubNames" :blocked="teamTwo" />
        <SeasonTeamPicker v-model="teamTwo" title="球队二" side="b" :teams="seasonClubNames" :blocked="teamOne" />
      </aside>
      <InsightsRoom title="赛季球队对比" :kicker="`2015/16 西甲 · ${league.teams.length} 队 · ${league.matchCount} 场赛事记录`" :rows="seasonRows" :names="seasonNames" :marks="[teamOne,teamTwo]" :benchmark="seasonReference" benchmark-title="对照西甲其他球队" benchmark-label="其他球队 · 赛季总量均值" :derived="seasonDerived" note="独立赛季汇总；380 场赛事记录不代表本站有逐场事件详情。" />
    </div>
    <MarketRoom v-else />
      </div>
    </div>
    <Teleport to="#data-credit"><div class="work-credit"><span>{{ mode==='market' ? '来源：历史盘口快照与赛事汇总 · 非实时数据' : mode==='stats' ? '来源：API-Football 五大联赛样本' : '来源：StatsBomb 开放数据' }}</span><a v-if="mode==='shots' || mode==='season'" href="https://github.com/statsbomb/open-data" target="_blank" rel="noreferrer" aria-label="StatsBomb 开放数据说明"><img src="/statsbomb-open-data-credit.png" alt="StatsBomb" width="90"></a></div></Teleport>
  </section>
</template>
