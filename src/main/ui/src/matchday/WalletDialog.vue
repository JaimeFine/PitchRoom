<script setup lang="ts">
import { computed, ref } from 'vue'
import SlideCommit from './SlideCommit.vue'
import { MatchdayError, signed, transferPoints, type Account, type Wallet, type WalletOperation } from './api'

type Feedback = { kind: 'success' | 'error'; text: string }
const props = defineProps<{ wallet?: Wallet; blocked: boolean }>()
const emit = defineEmits<{ updated: [account: Account]; pending: [busy: boolean] }>()
const dialog = ref<HTMLDialogElement>()
const operation = ref<WalletOperation>('deposit')
const amount = ref('')
const slideSession = ref(0)
const busy = ref(false)
const feedback = ref<Feedback>()
const points = computed(() => /^[0-9]{1,6}$/.test(amount.value) ? Number(amount.value) : 0)
const valid = computed(() => points.value >= 1 && points.value <= 100_000)
const overBalance = computed(() => operation.value === 'withdraw' && points.value > (props.wallet?.available ?? 0))
const canSubmit = computed(() => !!props.wallet && !props.blocked && !busy.value && valid.value && !overBalance.value)
const amountHint = computed(() => overBalance.value ? '只能提取可用积分，已占用的积分不能提现。' : '单次 1–100,000 分，仅限整数。')

function open() {
  if (!dialog.value || dialog.value.open) return
  if (!busy.value) {
    slideSession.value++
    operation.value = 'deposit'
    amount.value = ''
    feedback.value = undefined
  }
  dialog.value.showModal()
}
function choose(mode: WalletOperation) {
  operation.value = mode
  feedback.value = undefined
}
async function submit() {
  if (!canSubmit.value) return
  busy.value = true
  emit('pending', true)
  feedback.value = undefined
  const mode = operation.value, value = points.value
  try {
    const account = await transferPoints(mode, value)
    emit('updated', account)
    amount.value = ''
    feedback.value = { kind: 'success', text: `${mode === 'deposit' ? '充值' : '提现'}成功 · ${value.toLocaleString('zh-CN')} 分` }
  } catch (error) {
    feedback.value = { kind: 'error', text: error instanceof MatchdayError ? error.message : '暂时无法连接钱包，请重试。' }
  } finally {
    busy.value = false
    emit('pending', false)
  }
}
defineExpose({ open })
</script>

<template>
  <dialog id="wallet-dialog" ref="dialog" class="wallet-dialog crystal-emerald-card crystal-emerald-card--raised" aria-labelledby="wallet-heading" aria-describedby="wallet-disclaimer" @click.self="dialog?.close()" @close="slideSession++">
    <section class="wallet-card">
      <header class="wallet-card-head">
        <div><span class="wallet-eyebrow">PitchRoom</span><h2 id="wallet-heading">虚拟钱包</h2></div>
        <button type="button" class="wallet-close" aria-label="关闭钱包" autofocus @click="dialog?.close()">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>
        </button>
      </header>
      <p id="wallet-disclaimer" class="wallet-disclaimer">仅用于课堂演示。虚拟积分不可兑换现金。</p>
      <template v-if="wallet">
        <dl class="wallet-balances">
          <div><dt>可用积分</dt><dd>{{ wallet.available.toLocaleString('zh-CN') }}</dd></div>
          <div><dt>已占用</dt><dd>{{ wallet.reserved.toLocaleString('zh-CN') }}</dd></div>
          <div><dt>竞猜净积分</dt><dd>{{ signed(wallet.realized) }}</dd></div>
        </dl>
        <form class="wallet-form" @submit.prevent>
          <div class="wallet-modes" role="group" aria-label="积分操作">
            <button type="button" :aria-pressed="operation === 'deposit'" :disabled="busy" @click="choose('deposit')">充值</button>
            <button type="button" :aria-pressed="operation === 'withdraw'" :disabled="busy" @click="choose('withdraw')">提现</button>
          </div>
          <label for="wallet-amount">积分数量</label>
          <div class="wallet-amount-field">
            <input id="wallet-amount" v-model.trim="amount" type="text" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="例如 50" aria-describedby="wallet-amount-hint" :aria-invalid="(amount !== '' && !valid) || overBalance ? 'true' : undefined" :disabled="busy" @input="feedback = undefined">
            <span aria-hidden="true">分</span>
          </div>
          <p id="wallet-amount-hint" :class="{ 'wallet-error': overBalance || (amount !== '' && !valid) }">{{ amountHint }}</p>
          <SlideCommit :action="operation === 'deposit' ? '充值' : '提现'" :disabled="!canSubmit"
            :state="busy ? 'busy' : feedback?.kind === 'success' ? 'done' : 'idle'"
            :reset-key="`${slideSession}:${operation}:${amount}`" @commit="submit" />
          <p v-if="feedback?.kind === 'error'" class="wallet-message wallet-error" role="alert">{{ feedback.text }}</p>
          <p v-else class="wallet-message" role="status">{{ feedback?.text ?? '' }}</p>
        </form>
      </template>
      <p v-else class="wallet-message" role="status">{{ blocked ? '正在读取钱包…' : '暂时无法读取钱包，请刷新页面。' }}</p>
    </section>
  </dialog>
</template>
