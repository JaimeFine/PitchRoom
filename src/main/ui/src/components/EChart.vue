<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { init } from '@/lib/echarts'
import type { ECElementEvent, ECharts, EChartsOption } from '@/lib/echarts'
import { chartTheme } from '@/lib/chart-theme'
import { ChartController } from '@/lib/chart-controller'
import AppIcon from './AppIcon.vue'

const props = withDefaults(defineProps<{
  option?: EChartsOption | null
  label: string
  height?: number | string
  loading?: boolean
  empty?: boolean
  error?: string | null
  emptyText?: string
}>(), { height: 360, loading: false, empty: false, error: null, emptyText: '当前筛选下暂无数据' })
const emit = defineEmits<{
  ready: [chart: ECharts]
  disposed: []
  'chart-click': [event: ECElementEvent]
  error: [error: Error]
  retry: []
}>()

const host = ref<HTMLDivElement>()
const internalError = ref<string | null>(null), reducedMotion = ref(false)
const status = computed(() => props.error || internalError.value ? 'error' : props.loading ? 'loading' : props.empty || !props.option ? 'empty' : 'ready')
const heightStyle = computed(() => typeof props.height === 'number' ? `${Math.max(0, props.height)}px` : props.height)
let controller: ChartController<ECharts> | undefined
let observer: ResizeObserver | undefined
let motionQuery: MediaQueryList | undefined
let active = true
const handleClick = (event: ECElementEvent) => emit('chart-click', event)
const resize = () => controller?.resize()
function sync() { controller?.update(props.option, !active || status.value !== 'ready', reducedMotion.value) }
function updateMotion() { reducedMotion.value = motionQuery?.matches ?? false }

watch(() => [props.option, props.loading, props.empty, props.error], () => {
  internalError.value = null
  sync()
}, { deep: true, flush: 'post' })
watch([internalError, reducedMotion], sync, { flush: 'post' })

onMounted(() => {
  if (!host.value) return
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  updateMotion()
  motionQuery.addEventListener('change', updateMotion)
  controller = new ChartController({
    create: size => {
      const chart = init(host.value!, chartTheme, { renderer: 'canvas', width: size.width, height: size.height })
      chart.on('click', handleClick)
      return chart
    },
    measure: () => ({ width: host.value?.clientWidth ?? 0, height: host.value?.clientHeight ?? 0 }),
    requestFrame: callback => window.requestAnimationFrame(callback),
    cancelFrame: id => window.cancelAnimationFrame(id),
    onReady: chart => emit('ready', chart),
    onDispose: chart => { chart.off('click', handleClick); emit('disposed') },
    onError: error => { internalError.value = '图表暂时无法显示，请重试。'; emit('error', error) },
  })
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(resize)
    observer.observe(host.value)
  }
  window.addEventListener('resize', resize)
  sync()
})

onDeactivated(() => { active = false; sync() })
onActivated(() => { active = true; void nextTick(sync) })
onBeforeUnmount(() => {
  active = false
  observer?.disconnect()
  window.removeEventListener('resize', resize)
  motionQuery?.removeEventListener('change', updateMotion)
  controller?.destroy()
  controller = undefined
})

defineExpose({ resize, getInstance: () => controller?.instance ?? null })
</script>

<template>
  <div class="e-chart" :style="{ height: heightStyle }" :data-state="status" :aria-busy="status === 'loading'" role="group" :aria-label="label">
    <div v-show="status === 'ready'" ref="host" class="e-chart__canvas" role="img" :aria-label="label" />
    <div v-if="status === 'loading'" class="e-chart__state" role="status" aria-live="polite"><span class="e-chart__spinner" aria-hidden="true" /><p>正在加载图表数据…</p></div>
    <div v-else-if="status === 'error'" class="e-chart__state" role="alert"><AppIcon name="info" :size="28" /><p>{{ props.error || internalError }}</p><button class="secondary-button" @click="emit('retry')">重新加载图表</button></div>
    <div v-else-if="status === 'empty'" class="e-chart__state" role="status"><AppIcon name="analytics" :size="28" /><p>{{ emptyText }}</p></div>
  </div>
</template>

<style scoped>
.e-chart { position: relative; width: 100%; min-width: 0; }
.e-chart__canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.e-chart__state { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 16px; padding: 20px; text-align: center; color: #a9b7ca; font-size: 1rem; line-height: 1.8; }
.e-chart__state button { font-size: .875rem; }
.e-chart__spinner { width: 26px; height: 26px; border: 2px solid #35435b; border-top-color: #80baff; border-radius: 50%; animation: chart-spin 1s linear infinite; }
@keyframes chart-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .e-chart__spinner { animation: none; border-top-color: #80baff; } }
</style>
