<script setup lang="ts">
import { onMounted, ref, useId } from 'vue'
import ClubMark from './ClubMark.vue'
import { vRubberSegment } from './rubberSegment'
import { cn } from './teamLabels'
const props = defineProps<{ title:string; teams:readonly string[]; blocked:string; side:'a'|'b' }>()
const selected = defineModel<string>({ required:true })
const heading = useId()
const list = ref<HTMLDivElement>()
onMounted(() => {
  const scroller=list.value
  const active=scroller?.querySelector<HTMLElement>('[aria-pressed="true"]')
  if (active && scroller && active.offsetTop + active.offsetHeight > scroller.clientHeight) {
    scroller.scrollTop=active.offsetTop - (scroller.clientHeight-active.offsetHeight)/2
  }
})
function choose(team:string) {
  if (team!==props.blocked) selected.value=team
}
</script>
<template>
  <section class="panel season-picker" :class="`season-picker-${side}`" :aria-labelledby="heading">
    <header class="season-picker-head">
      <h3 :id="heading">{{ title }}</h3>
      <span class="season-current">{{ cn(selected) }}</span>
    </header>
    <div ref="list" v-rubber-segment="selected" class="season-options rubber-segment" data-segment-rail role="group" :aria-labelledby="heading">
      <button v-for="team in teams" :key="team" type="button" class="season-option" :data-team="team" :aria-pressed="team===selected" :disabled="team===blocked" @click="choose(team)">
        <ClubMark :team="team" /><span>{{ cn(team) }}</span><span class="season-option-end" aria-hidden="true">{{ team===selected ? '✓' : team===blocked ? '–' : '›' }}</span>
      </button>
    </div>
  </section>
</template>
