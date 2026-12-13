<script setup lang="ts">
import { computed } from 'vue'
const props=defineProps<{ title:string; subtitle?:string; rows:{label:string; a:number; b:number}[] }>()
const cap=computed(()=>Math.max(1, ...props.rows.flatMap(r=>[r.a,r.b])))
</script>
<template>
  <figure class="quality-count" :aria-label="title">
    <figcaption>{{ title }} <small>次数</small></figcaption>
    <p v-if="subtitle" class="work-note count-subtitle">{{ subtitle }}</p>
    <div class="count-rows">
      <div v-for="r in rows" :key="r.label" class="count-row" :data-a="r.a" :data-b="r.b" :aria-label="`${r.label}，左队 ${r.a} 次，右队 ${r.b} 次`">
        <b class="count-a">{{ r.a }}</b>
        <span class="count-track count-a" aria-hidden="true"><i :style="{width:`${r.a/cap*100}%`}"></i></span>
        <span class="count-label">{{ r.label }}</span>
        <span class="count-track count-b" aria-hidden="true"><i :style="{width:`${r.b/cap*100}%`}"></i></span>
        <b class="count-b">{{ r.b }}</b>
      </div>
    </div>
  </figure>
</template>
