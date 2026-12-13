<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = defineProps<{
  action: string
  disabled: boolean
  resetKey: string
  state: 'idle' | 'busy' | 'done'
}>()
const emit = defineEmits<{ commit: [] }>()
const track = ref<HTMLButtonElement>()
const lane = ref<HTMLElement>()
const thumb = ref<HTMLElement>()
const progress = ref(0)
const dragging = ref(false)
const armed = ref(false)
const enabled = computed(() => !props.disabled && props.state === 'idle')
const caption = computed(() => props.state === 'busy' ? '处理中…' : props.state === 'done' ? `${props.action}完成`
  : armed.value ? `再次按下确认${props.action}` : `滑动确认${props.action}`)

const commitAt = .93
let drag: { id: number; x: number; y: number; travel: number; moved: boolean } | undefined
let ignorePointerClick = false

function stopDrag() {
  const id = drag?.id
  drag = undefined
  dragging.value = false
  progress.value = 0
  if (id !== undefined && track.value?.hasPointerCapture(id)) track.value.releasePointerCapture(id)
}
function start(event: PointerEvent) {
  if (!enabled.value || drag || !event.isPrimary || event.button !== 0) return
  ignorePointerClick = false
  const grip = thumb.value?.getBoundingClientRect()
  const bounds = lane.value?.getBoundingClientRect()
  if (!grip || !bounds || event.clientX < grip.left || event.clientX > grip.right ||
      event.clientY < grip.top || event.clientY > grip.bottom || bounds.width <= grip.width) return
  track.value?.setPointerCapture(event.pointerId)
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, travel: bounds.width - grip.width, moved: false }
}
function move(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  const dx = event.clientX - drag.x
  if (Math.abs(dx) > 6 || Math.abs(event.clientY - drag.y) > 6) {
    drag.moved = true
    dragging.value = true
    armed.value = false
  }
  if (drag.moved) progress.value = Math.min(1, Math.max(0, dx / drag.travel))
}
function finish(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  move(event)
  const bounds = track.value?.getBoundingClientRect()
  const onTrack = bounds && event.clientY >= bounds.top - 12 && event.clientY <= bounds.bottom + 12
  const committed = enabled.value && progress.value >= commitAt && onTrack
  ignorePointerClick = drag.moved
  stopDrag()
  if (committed) emit('commit')
}
function cancel(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  ignorePointerClick = true
  stopDrag()
}
function activate(event: MouseEvent) {
  const fromPointer = event.detail > 0 || (event instanceof PointerEvent && !!event.pointerType)
  if (fromPointer && ignorePointerClick) { ignorePointerClick = false; return }
  if (!enabled.value || dragging.value) return
  if (armed.value) {
    armed.value = false
    emit('commit')
  } else {
    armed.value = true
  }
}
watch([enabled, () => props.resetKey], () => {
  if (drag) ignorePointerClick = true
  armed.value = false
  stopDrag()
})
</script>

<template>
  <button ref="track" class="wallet-slide" type="button" :disabled="!enabled" :aria-label="caption"
    :aria-description="enabled && !armed ? '将滑块拖到右端并松开，或按两次此按钮确认。' : undefined"
    :data-state="state" :data-dragging="dragging || undefined" :data-armed="armed || undefined"
    :style="{ '--slide-progress': state === 'idle' ? progress : 1 }"
    @pointerdown="start" @pointermove="move" @pointerup="finish" @pointercancel="cancel" @lostpointercapture="cancel"
    @click="activate" @blur="armed = false">
    <span class="wallet-slide-fill" aria-hidden="true"></span>
    <span class="wallet-slide-caption" aria-hidden="true">{{ caption }}</span>
    <span ref="lane" class="wallet-slide-lane" aria-hidden="true">
      <span v-if="state === 'idle' && !armed" class="wallet-slide-guide">››</span>
      <span ref="thumb" class="wallet-slide-thumb">
        <svg v-if="state === 'done'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg>
        <svg v-else-if="state === 'busy'" class="wallet-slide-spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-8-8"/></svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13m-5-5 5 5-5 5"/></svg>
      </span>
    </span>
  </button>
</template>
