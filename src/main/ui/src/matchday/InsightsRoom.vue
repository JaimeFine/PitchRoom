<script setup lang="ts">
import CompareBars from './CompareBars.vue'
import ClubMark from './ClubMark.vue'
import { scoreLabel, type FinalScore } from './curated'
type Row={ label:string; a:number|null|undefined; b:number|null|undefined; unit?:string; cap?:number }
type Benchmark={label:string;unit:string;values:(number|null|undefined)[]}
const props=defineProps<{
  title:string; kicker:string; score?:FinalScore; names:[string,string]; marks:[string,string]; rows:Row[];
  benchmark:Benchmark[]; benchmarkTitle:string; benchmarkLabel:string;
  derived:{ title:string; values:[number|null,number|null]; unit?:string; domain:[number,number]; signed?:boolean }; note:string;
}>()
function chartMax(row:Benchmark) {
  if (row.unit==='%') return 100
  const max=Math.max(1,...row.values.map(x=>x??0))
  const step=10**Math.floor(Math.log10(max))/2
  return Math.ceil(max/step)*step
}
const chartHeight=(row:Benchmark,value:number|null|undefined)=>`${100*(value??0)/chartMax(row)}%`
const benchmarkValue=(value:number|null|undefined,unit:string)=>value==null?'暂无':`${Number(value.toFixed(1))}${unit}`
const pos=(v:number)=>100*(v-props.derived.domain[0])/(props.derived.domain[1]-props.derived.domain[0])
const show=(v:number|null)=>v==null?'暂无':`${props.derived.signed && v>0?'+':''}${v.toFixed(1)}${props.derived.unit ?? ''}`
</script>
<template>
  <section class="panel work-card insights-card">
    <div class="work-card-head"><div><span class="kicker">{{ kicker }}</span><h2>{{ title }}</h2></div><b v-if="score" class="curated-score">{{ scoreLabel(score) }}</b></div>
    <div class="insights-grid">
      <div class="insights-core"><CompareBars :rows="rows" :teams="names" :marks="marks" /></div>
      <div class="insights-extra">
        <figure class="insight-figure insight-derived"><figcaption>{{ derived.title }}</figcaption>
          <div v-for="(value,i) in derived.values" :key="i" class="derived-row" :class="i===0?'insight-a':'insight-b'" :aria-label="`${names[i]} ${show(value)}`">
            <span class="derived-name">{{ names[i] }}</span><span class="derived-track"><i v-if="derived.signed" class="derived-zero" :style="{left:`${pos(0)}%`}"></i><i v-if="value!=null" class="derived-fill" :style="{left:`${pos(Math.min(0,value))}%`,width:`${Math.abs(pos(value)-pos(0))}%`}"></i></span><b>{{ show(value) }}</b>
          </div>
        </figure>
        <figure class="insight-figure insight-benchmark">
          <figcaption>{{ benchmarkTitle }}</figcaption>
          <div class="benchmark-key" aria-label="图例">
            <span v-for="(name,i) in names" :key="name" :class="`benchmark-${i}`"><ClubMark :team="marks[i] ?? ''" />{{ name }}</span>
            <span class="benchmark-key-ref">参照均值</span>
          </div>
          <div class="benchmark-metrics">
            <div v-for="row in benchmark" :key="row.label" class="benchmark-metric" role="group" :aria-label="row.label">
              <strong>{{ row.label }}</strong>
              <div class="benchmark-plot">
                <div class="benchmark-axis" aria-hidden="true"><span>{{ chartMax(row) }}</span><span>0</span></div>
                <div class="benchmark-field">
                  <div class="benchmark-reference" :class="{'benchmark-reference-missing':row.values[2]==null}" :style="{'--level':chartHeight(row,row.values[2])}">
                    <b :aria-label="`参照均值 ${benchmarkValue(row.values[2],row.unit)}`">{{ benchmarkValue(row.values[2],row.unit) }}</b>
                  </div>
                  <div v-for="(value,i) in row.values.slice(0,2)" :key="i" class="benchmark-column" :class="`benchmark-${i}`" :style="{'--level':chartHeight(row,value)}" :aria-label="`${names[i]} ${benchmarkValue(value,row.unit)}`">
                    <i aria-hidden="true"></i><b>{{ benchmarkValue(value,row.unit) }}</b>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <p class="work-note">参照：{{ benchmarkLabel }}</p>
        </figure>
      </div>
    </div>
    <p class="work-note">{{ note }}</p>
  </section>
</template>
