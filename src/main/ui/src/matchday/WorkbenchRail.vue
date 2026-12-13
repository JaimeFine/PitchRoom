<script setup lang="ts">
import { ref, useId } from 'vue'
defineProps<{ title:string; summary?:string; persistent?:boolean; count?:number }>()
const open=ref(false)
const id=useId()
const toggle=ref<HTMLButtonElement>()
function close(){open.value=false;toggle.value?.focus()}
</script>
<template>
  <div class="work-rail" :class="{'rail-open':open,'rail-persistent':persistent}" @keydown.esc="open && close()">
    <button v-if="!persistent" ref="toggle" class="rail-toggle" type="button" :aria-expanded="open" :aria-controls="id" @click="open=!open">
      <span>☷ {{ title }}</span><small>{{ summary }}</small><span aria-hidden="true">{{ open ? '−' : '+' }}</span>
    </button>
    <aside :id="id" class="panel work-controls rail-panel crystal-emerald-card" :aria-label="`${title}侧栏`">
      <div class="rail-heading"><strong>{{ title }}</strong><span v-if="count!=null" class="rail-total">{{ count }} 场</span><button v-if="!persistent" class="rail-close" type="button" @click="close">收起</button></div>
      <slot />
    </aside>
  </div>
</template>
