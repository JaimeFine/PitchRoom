<script setup lang="ts">
import { ref } from 'vue'
import RequestState from '@/components/RequestState.vue'
import ChartModuleState from '@/components/ChartModuleState.vue'
import { useAsyncData } from '@/composables/useAsyncData'
const scenario = ref('success')
let finish: (() => void) | undefined
const { data, loading, error, errorCode, reload } = useAsyncData(async signal => {
  if (scenario.value === 'loading') await new Promise<void>(resolve => {
    finish = resolve
    signal.addEventListener('abort', () => { resolve(); finish = undefined }, { once: true })
  })
  if (scenario.value === 'failure') { scenario.value = 'success'; throw new Error('演示用请求失败') }
  return scenario.value === 'empty' ? [] : ['当前请求已成功完成']
})
function choose(value: string) { scenario.value = value; void reload() }
function complete() { scenario.value = 'success'; finish?.(); finish = undefined }
</script>
<template><section class="state-lab"><h1>页面状态验证</h1><p>仅开发环境可用。这里模拟状态，不修改样例数据或生产接口。</p><div class="state-lab-controls"><button class="secondary-button" @click="choose('loading')">开始加载</button><button class="secondary-button" :disabled="!loading" @click="complete">完成加载</button><button class="secondary-button" @click="choose('empty')">返回空数据</button><button class="secondary-button" @click="choose('failure')">模拟请求失败</button><button class="secondary-button" @click="choose('success')">恢复正常</button></div><RequestState :loading="loading" :error="error" :error-code="errorCode" :empty="data?.length === 0" @retry="scenario = 'success'; reload()"><p role="status">{{ data?.[0] }}</p></RequestState><h2>图表模块失败提示示例</h2><ChartModuleState :error="new Error('演示')" /></section></template>
<style scoped>.state-lab{font-size:16px;line-height:1.8}.state-lab h1{font-size:28px;margin-bottom:16px}.state-lab h2{font-size:20px;margin-top:28px}.state-lab-controls{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0}</style>
