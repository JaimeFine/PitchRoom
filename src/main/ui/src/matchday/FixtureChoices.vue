<script setup lang="ts">
import { computed } from 'vue'
import ClubMark from './ClubMark.vue'
import { vRubberSegment } from './rubberSegment'
import { cn } from './teamLabels'
import { scoreLabel, scoreText, type FinalScore } from './curated'
const props=defineProps<{ modelValue:string; matches:{id:string; label:string; score?:FinalScore}[]; label:string }>()
const items=computed(()=>props.matches.map(m=>({...m,teams:m.label.split(' vs ')})))
const emit=defineEmits<{ 'update:modelValue':[id:string] }>()
</script>
<template>
  <div v-rubber-segment="modelValue" class="fixture-choices rubber-segment" data-segment-rail role="group" :aria-label="label">
    <button v-for="m in items" :key="m.id" type="button" class="curated-fixture" :aria-pressed="modelValue===m.id" :data-match-id="m.id" @click="emit('update:modelValue',m.id)">
      <span class="curated-marks"><ClubMark v-for="team in m.teams" :key="team" :team="team" /></span>
      <span class="curated-name"><span>{{ m.teams.map(cn).join(' vs ') }}</span><b v-if="m.score" class="curated-score" :title="scoreLabel(m.score)"><span class="sr-only">{{ m.score.afterExtraTime ? '加时后' : '全场' }} </span>{{ scoreText(m.score) }}</b></span><span class="fixture-caret" aria-hidden="true">›</span>
    </button>
  </div>
</template>
