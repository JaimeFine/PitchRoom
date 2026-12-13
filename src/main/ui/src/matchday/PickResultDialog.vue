<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import ClubMark from './ClubMark.vue'
import { formatDate, outcomeNames, outcomes, pickName, signed, type LedgerFixture, type Replay, type Slip } from './api'

type Details = { fixture: LedgerFixture; entry: Replay; slip: Slip; canReplay: boolean }
const emit = defineEmits<{ replay: [id: string] }>()
const dialog = ref<HTMLDialogElement>()
const details = ref<Details>()
const result = computed(() => details.value?.entry.result)
const tone = computed(() => !result.value ? 'pending' : details.value?.slip.won ? 'won' : 'lost')
const phase = computed(() => tone.value === 'pending'
  ? details.value?.entry.phase === 'LOCKED' ? '已锁定 · 待结算' : '已保存 · 待结算'
  : tone.value === 'won' ? '已结算 · 猜中' : '已结算 · 未中')

async function open(fixture: LedgerFixture, entry: Replay, slip: Slip, canReplay: boolean) {
  details.value = { fixture, entry, slip, canReplay }
  await nextTick()
  if (dialog.value && !dialog.value.open) dialog.value.showModal()
}
function watchReplay(id: string) {
  dialog.value?.close()
  emit('replay', id)
}
defineExpose({ open })
</script>

<template>
  <dialog id="pick-result-dialog" ref="dialog" class="result-dialog crystal-emerald-card crystal-emerald-card--raised" :data-result="tone" aria-labelledby="pick-result-heading" @click.self="dialog?.close()">
    <section v-if="details" class="result-card">
      <header class="result-head">
        <div>
          <time :datetime="details.fixture.date">{{ formatDate(details.fixture.date) }}</time>
          <h2 id="pick-result-heading">{{ result ? '比赛结果' : '竞猜详情' }}</h2>
        </div>
        <button type="button" class="result-close" :aria-label="result ? '关闭比赛结果' : '关闭竞猜详情'" autofocus @click="dialog?.close()">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>
        </button>
      </header>
      <div class="result-scoreboard">
        <div class="result-team"><ClubMark :team="details.fixture.homeAlias" /><strong>{{ details.fixture.homeTeam }}</strong></div>
        <div class="result-score">
          <span>全场比分</span>
          <template v-if="result">
            <strong>{{ result.home }}:{{ result.away }}</strong>
            <span>{{ outcomeNames[outcomes.indexOf(result.outcome)] }}</span>
          </template>
          <span v-else class="result-pending">结算后公布</span>
        </div>
        <div class="result-team"><ClubMark :team="details.fixture.awayAlias" /><strong>{{ details.fixture.awayTeam }}</strong></div>
      </div>
      <dl class="result-details">
        <div><dt>我的竞猜</dt><dd>{{ pickName(details.fixture, details.slip.pick) }}</dd></div>
        <div><dt>结算状态</dt><dd class="result-status"><i aria-hidden="true"></i>{{ phase }}</dd></div>
        <div v-if="result && details.slip.net !== null"><dt>净积分</dt><dd class="result-net">{{ signed(details.slip.net) }} 分</dd></div>
        <div v-else-if="!result"><dt>已占用积分</dt><dd class="result-net">{{ details.slip.stake }} 分</dd></div>
      </dl>
      <button v-if="details.canReplay" type="button" class="button button-line result-replay" @click="watchReplay(details.fixture.id)">{{ result ? '查看赛事回放' : '前往回放结算' }} <span aria-hidden="true">›</span></button>
    </section>
  </dialog>
</template>

<style scoped>
.result-dialog {
  position: fixed;
  inset: 0;
  inline-size: min(440px, calc(100% - 24px));
  max-inline-size: none;
  max-block-size: calc(100dvh - 24px);
  margin: auto;
  padding: 0;
  overflow: auto;
  overscroll-behavior: contain;
  color: var(--ink);
  border-radius: var(--rad);
  --crystal-light: 66 94 81;
}
/* Tint the whole dialog by pick status, not by which team won the match. */
.result-dialog[data-result='lost'] {
  --crystal-light: 95 68 56;
  --crystal-mid: 52 38 32;
  --crystal-deep: 31 23 21;
  --crystal-solid: #30241f;
  --result-inset: #2b201c;
  --result-control: #271e1a;
  --result-control-hover: #3a2a24;
}
.result-dialog[data-result='pending'] {
  --crystal-filter: blur(20px) saturate(0%);
  --crystal-light: 78 80 81;
  --crystal-mid: 42 43 44;
  --crystal-deep: 23 23 23;
  --crystal-solid: #252628;
  --result-inset: #202123;
  --result-control: #242527;
  --result-control-hover: #313235;
  --result-muted: #b9b9bc;
  --result-status-bg: #303134;
  --result-status-edge: #626367;
  --result-status-dot: #9a9b9f;
  --result-status-ink: #d5d5d7;
}
.result-card { padding: clamp(14px, 4vw, 21px); }
.result-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.result-head time { color: var(--result-muted, var(--muted)); font-size: 12px; }
.result-head h2 { font-size: 25px; font-weight: 600; line-height: 1.16; letter-spacing: 0; }
.result-close { display: grid; place-items: center; width: clamp(38px, 10vw, 41px); height: clamp(38px, 10vw, 41px); padding: 0; border: 1px solid var(--edge); border-radius: var(--rad); color: var(--ink); background: var(--result-control, var(--quiet)); }
.result-close:hover { border-color: var(--result-status-dot, var(--record-stripe)); }
.result-close svg { width: 18px; height: 18px; }
.result-scoreboard { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 8px; margin-block: 14px; padding: 12px 8px; background: var(--result-inset, #101d16); border: 1px solid var(--record-edge); border-radius: var(--rad); text-align: center; }
.result-team { display: grid; justify-items: center; gap: 6px; font-size: 13px; overflow-wrap: anywhere; }
.result-team :deep(.club-mark) { width: 38px; height: 38px; }
.result-score { display: grid; justify-items:center; gap: 2px; color: var(--result-muted, var(--muted)); font-size: 11px; }
.result-score strong { color: var(--ink); font: 765 clamp(27px, 8vw, 40px)/1.1 var(--mono); font-variant-numeric: tabular-nums; }
.result-details { margin: 0; }
.result-details > div { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; padding-block: 7px; font-size: 13px; }
.result-details > div + div { border-top: 1px solid var(--line); }
.result-details dt { color: var(--result-muted, var(--muted)); flex: none; }
.result-details dd { margin: 0; text-align: end; font-weight: 700; }
.result-pending { color: var(--result-status-ink, var(--record-ink)); font-size: 15px; font-weight: 750; }
.result-net { color: var(--result-status-ink, var(--record-ink)); font-family: var(--mono); font-variant-numeric: tabular-nums; }
.result-status { display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px; border: 1px solid var(--result-status-edge, var(--record-edge)); border-radius: 99px; background: var(--result-status-bg, var(--record-bg)); color: var(--result-status-ink, var(--record-ink)); font-size: 11px; }
.result-status i { width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--result-status-dot, var(--record-stripe)); }
.result-dialog .result-replay { width: 100%; margin-top: 10px; background: var(--result-control, var(--quiet)); }
.result-dialog .result-replay:hover:not(:disabled) { background: var(--result-control-hover, var(--pressed)); }
</style>
