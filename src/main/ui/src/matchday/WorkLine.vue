<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { staircase, type DrawPoint } from './chartMath'
const input = defineProps<{
  title: string; series: { name: string; points: DrawPoint[]; side?:number }[]; xDomain: [number, number]; yDomain: [number, number];
  xLabels: {value:number;label:string}[]; places?: number
}>()
const titleId = useId()
const frame = ref<SVGSVGElement>()
const width = ref(600), height = ref(250)
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!frame.value) return
  observer = new ResizeObserver(([entry]) => {
    if (!entry) return
    width.value = Math.max(1, entry.contentRect.width)
    height.value = Math.max(1, entry.contentRect.height)
  })
  observer.observe(frame.value)
})
onBeforeUnmount(() => observer?.disconnect())
const left = 45, top = 11
const right = computed(() => Math.max(left+1,width.value-12))
const bottom = computed(() => Math.max(top+1,height.value-27))
const ticks = computed(() => {
  const intervals = height.value >= 160 ? 4 : 2
  return Array.from({length:intervals+1},(_, i) => input.yDomain[0]+(input.yDomain[1]-input.yDomain[0])*i/intervals)
})
const x = (v:number) => left + ((v-input.xDomain[0]) / (input.xDomain[1]-input.xDomain[0])) * (right.value-left)
const y = (v:number) => bottom.value - ((v-input.yDomain[0]) / (input.yDomain[1]-input.yDomain[0])) * (bottom.value-top)
const path = (p:DrawPoint[]) => staircase(p.map(v => ({x:x(v.x), y:y(v.y)})))
const yLabel = (v:number) => input.places == null ? v.toLocaleString('zh-CN',{maximumFractionDigits:2}) : v.toFixed(input.places)
</script>
<template>
  <svg ref="frame" class="work-line" :viewBox="`0 0 ${width} ${height}`" role="img" :aria-labelledby="titleId">
    <title :id="titleId">{{ title }}；{{ series.map(s=>`${s.name} ${s.points.length} 个观察点`).join('；') }}</title>
    <g v-for="t in ticks" :key="t"><line :x1="left" :x2="right" :y1="y(t)" :y2="y(t)" class="chart-grid"/><text :x="left-8" :y="y(t)+4" text-anchor="end">{{ yLabel(t) }}</text></g>
    <g v-for="(t,i) in xLabels" :key="t.value"><line :x1="x(t.value)" :x2="x(t.value)" :y1="top" :y2="bottom" class="chart-grid faint"/><text :x="x(t.value)" :y="bottom+20" :text-anchor="i===0 ? 'start' : i===xLabels.length-1 ? 'end' : 'middle'">{{ t.label }}</text></g>
    <g v-for="(item,i) in series" :key="item.name" :data-series="item.name" :class="(item.side ?? i)===0 ? 'series-a' : 'series-b'">
        <path v-if="item.points.length > 1" :d="path(item.points)"/>
        <circle v-if="item.points.length" :cx="x(item.points.at(-1)!.x)" :cy="y(item.points.at(-1)!.y)" r="3.5"/>
    </g>
  </svg>
</template>
