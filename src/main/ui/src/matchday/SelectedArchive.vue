<script setup lang="ts">
import { onMounted, ref } from 'vue'
import SelectedData from './SelectedData.vue'
import { getCurated } from './api'
import type { Curated } from './curated'
const data = ref<Curated>()
const error = ref(false)
async function load() {
  error.value = false
  try { data.value = await getCurated() } catch { error.value = true }
}
onMounted(load)
</script>
<template>
  <SelectedData v-if="data" :samples="data" />
  <div v-else-if="error" class="panel standalone" role="alert"><h1>数据展示暂不可用</h1><p>请确认使用 demo.ps1 启动了本地赛事服务。</p><button class="button button-line" @click="load">重新加载</button></div>
  <p v-else class="panel standalone" role="status">正在读取数据展示…</p>
</template>
