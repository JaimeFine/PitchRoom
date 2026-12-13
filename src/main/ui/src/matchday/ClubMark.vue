<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import crestFiles from './crest-files.json'
const props = defineProps<{ team: string }>()
const palette: Record<string, [string, string, string]> = {
  'AC Milan': ['MIL','#b62834','#fff'], Atalanta: ['ATA','#1d56a0','#fff'], Bologna: ['BOL','#ac273d','#fff'], Cagliari: ['CAG','#981e3b','#fff'],
  Cremonese: ['CRE','#b32738','#fff'], Empoli: ['EMP','#244baf','#fff'], Fiorentina: ['FIO','#65359b','#fff'], Genoa: ['GEN','#9f2947','#fff'],
  Inter: ['INT','#193da8','#fff'], Juventus: ['JUV','#202420','#fff'], Lazio: ['LAZ','#aedcf2','#133047'], Lecce: ['LEC','#f3d14c','#43201f'],
  Monza: ['MON','#b72a35','#fff'], Napoli: ['NAP','#146e9d','#fff'], Roma: ['ROM','#852637','#fff'], Salernitana: ['SAL','#742838','#fff'],
  Sampdoria: ['SAM','#224d9f','#fff'], Sassuolo: ['SAS','#1d614a','#fff'], Spezia: ['SPE','#efeee5','#252522'], Torino: ['TOR','#782636','#fff'],
  Udinese: ['UDI','#313331','#fff'], Venezia: ['VEN','#1c5949','#fff'], Verona: ['VER','#e9cc44','#1a3158'],
}
const club = computed(() => palette[props.team] ?? [props.team.slice(0, 3).toUpperCase(), '#2f5545', '#fff'])
const imageFailed = ref(false)
watch(() => props.team, () => { imageFailed.value = false })
const image = computed(() => {
  const name = (crestFiles as Record<string,string>)[props.team]
  return name && !imageFailed.value ? `/crests/${name}` : ''
})
</script>
<template>
  <span class="club-mark" :class="{'has-crest':image}" aria-hidden="true" :style="{ '--club': club[1], '--club-text': club[2] }">
    <img v-if="image" :key="image" :src="image" alt="" decoding="async" @error="imageFailed=true">
    <template v-else>{{ club[0] }}</template>
  </span>
</template>