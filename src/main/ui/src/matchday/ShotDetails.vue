<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Curated } from './curated'
import { cn } from './teamLabels'

const props = defineProps<{ shots: Curated['events']['shots']; outcomes: Record<string,string> }>()
const area = ref<HTMLElement>()
const limits = ref({ columns: 1, fullRows: 6, pagedRows: 4 })
const page = ref(0)
let observer: ResizeObserver | undefined
const records = computed(() => [...props.shots].sort((a,b) => a.period-b.period || a.minute-b.minute || a.eventOrder-b.eventOrder))
const shouldPage = computed(() => records.value.length > limits.value.columns * limits.value.fullRows)
const rowsPerColumn = computed(() => shouldPage.value ? limits.value.pagedRows : limits.value.fullRows)
const capacity = computed(() => rowsPerColumn.value * limits.value.columns)
const pages = computed(() => Math.max(1, Math.ceil(records.value.length / capacity.value)))
const visible = computed(() => records.value.slice(page.value * capacity.value, (page.value+1)*capacity.value))
const columns = computed(() => {
  const count = Math.max(1, Math.ceil(visible.value.length / rowsPerColumn.value))
  const size = Math.ceil(visible.value.length / Math.max(1,count))
  return Array.from({length:count}, (_,i) => visible.value.slice(i*size,(i+1)*size))
})
watch(() => props.shots, () => { page.value = 0 })
watch(pages, count => { page.value = Math.min(page.value,count-1) })

onMounted(() => {
  const section = area.value
  if (!section) return
  function measure() {
    if (!section) return
    const styles = getComputedStyle(section)
    const row = parseFloat(styles.getPropertyValue('--detail-row'))
    const pager = parseFloat(styles.getPropertyValue('--detail-pager'))
    const width = section.clientWidth, height = section.clientHeight
    limits.value = {
      columns: width >= 960 ? 3 : width >= 550 ? 2 : 1,
      fullRows: Math.max(1, Math.floor((height - 2)/row) - 1),
      pagedRows: Math.max(1, Math.floor((height - pager - 2)/row) - 1),
    }
  }
  observer = new ResizeObserver(measure)
  observer.observe(section)
  measure()
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <section class="panel work-card shot-details" :class="{'details-short':records.length<=6}">
    <div class="work-card-head"><h2>射门明细</h2><span class="work-pill">{{ records.length }} 条</span></div>
    <div ref="area" class="details-area">
      <div v-if="visible.length" class="detail-columns" :style="{gridTemplateColumns:`repeat(${columns.length}, minmax(0,1fr))`}">
        <table v-for="(list,index) in columns" :key="index" class="work-records" :aria-label="`第 ${page*capacity+index*columns[0]!.length+1} 条起的射门记录`">
          <thead><tr><th scope="col">分钟</th><th scope="col">球队</th><th scope="col">结果</th><th scope="col">预期进球</th></tr></thead>
          <tbody><tr v-for="s in list" :key="s.eventOrder" :class="{'detail-goal':s.isGoal}" :data-event-order="s.eventOrder">
            <td>{{ s.minute }}</td><td>{{ cn(s.team) }}</td><td>{{ outcomes[s.outcome] ?? '其他' }}</td><td><span class="detail-xg"><span class="detail-xg-track" aria-hidden="true"><i v-if="s.xg!=null" :style="{width:`${s.xg*100}%`}"></i></span><span>{{ s.xg?.toFixed(3) ?? '暂无' }}</span></span></td>
          </tr></tbody>
        </table>
      </div>
      <p v-else class="work-note">当前筛选没有射门记录。</p>
      <div v-if="pages>1" class="work-pager">
        <button :disabled="page===0" @click="page--">上一页</button>
        <span aria-live="polite">第 {{ page+1 }} / {{ pages }} 页</span>
        <button :disabled="page+1>=pages" @click="page++">下一页</button>
      </div>
    </div>
  </section>
</template>
