<script setup lang="ts">
import ClubMark from './ClubMark.vue'
const props = defineProps<{ rows: { label:string; a:number | null | undefined; b:number | null | undefined; unit?:string; cap?:number }[]; teams: [string,string]; marks?: [string,string] }>()
const fmt = (value:number | null | undefined, unit='') => value == null ? '暂无' : `${value.toLocaleString('zh-CN',{maximumFractionDigits:2})}${unit}`
const size = (value:number | null | undefined, ceiling:number) => `${value == null ? 0 : Math.max(0,Math.min(100,value/ceiling*100))}%`
const max = (row:typeof props.rows[number]) => row.cap ?? Math.max(1,row.a ?? 0,row.b ?? 0)
</script>
<template>
  <div class="bar-comparison" role="group" :aria-label="`${teams[0]}与${teams[1]}指标对比`">
    <div class="chart-legend" :class="{ 'team-legend': marks }">
      <span class="legend-a"><ClubMark v-if="marks" :team="marks[0]" /><span class="team-label">{{ teams[0] }}</span></span>
      <span class="legend-b"><ClubMark v-if="marks" :team="marks[1]" /><span class="team-label">{{ teams[1] }}</span></span>
    </div>
    <div class="bar-row" v-for="r in rows" :key="r.label" :aria-label="`${r.label}：${teams[0]} ${fmt(r.a,r.unit)}，${teams[1]} ${fmt(r.b,r.unit)}`">
      <div class="bar-head"><b>{{ fmt(r.a,r.unit) }}</b><strong>{{ r.label }}</strong><b>{{ fmt(r.b,r.unit) }}</b></div>
      <div class="bar-tracks" aria-hidden="true"><span><i :style="{width:size(r.a,max(r))}"></i></span><span><i :style="{width:size(r.b,max(r))}"></i></span></div>
    </div>
  </div>
</template>
