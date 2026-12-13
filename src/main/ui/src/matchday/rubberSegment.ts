import type { ObjectDirective } from 'vue'

type Strip = { observer: ResizeObserver; items: Set<HTMLElement>; active?: HTMLElement }
const strips = new WeakMap<HTMLElement, Strip>()
const itemsSelector = ':scope > :is(button, a), :scope > li > button'
const selectedSelector = ':is([aria-selected="true"], [aria-pressed="true"], [aria-current="page"])'

function alignIndicator(strip: HTMLElement) {
  const state = strips.get(strip)
  if (!state) return
  const active = [...state.items].find(item => item.matches(selectedSelector))
  if (!active || !strip.clientWidth || !active.offsetWidth) {
    strip.removeAttribute('data-segment-ready')
    strip.removeAttribute('data-segment-moving')
    state.active = undefined
    return
  }

  // Offsets ignore transient CSS transforms and remain stable while the list scrolls.
  const line = strip.hasAttribute('data-segment-line')
  const rail = strip.hasAttribute('data-segment-rail')
  const inset = line ? 6 : rail ? 6 : 0
  const left = active.offsetLeft + (rail ? 3 : inset)
  const right = strip.clientWidth - active.offsetLeft - active.offsetWidth + (line ? inset : 0)
  const height = line ? 2 : active.offsetHeight
  const top = active.offsetTop + (line ? active.offsetHeight - height : rail ? inset : 0)
  const bottom = strip.clientHeight - active.offsetTop - active.offsetHeight + (rail ? inset : 0)
  const geometry = { '--segment-left': left, '--segment-right': right, '--segment-top': top, '--segment-height': height, '--segment-bottom': bottom }
  const entries = Object.entries(geometry)
  if (entries.some(([name, value]) => strip.style.getPropertyValue(name) !== `${value}px`)) {
    const axis = rail ? '--segment-top' : '--segment-left'
    const oldPosition = Number.parseFloat(strip.style.getPropertyValue(axis))
    strip.toggleAttribute('data-segment-moving', !!state.active && state.active !== active)
    strip.dataset.segmentDirection = geometry[axis] < oldPosition ? 'start' : 'end'
    for (const [name, value] of entries) strip.style.setProperty(name, `${value}px`)
  }
  state.active = active
  strip.setAttribute('data-segment-ready', '')
}

function updateItems(strip: HTMLElement) {
  const state = strips.get(strip)
  if (!state) return
  const items = new Set(strip.querySelectorAll<HTMLElement>(itemsSelector))
  for (const item of state.items) if (!items.has(item)) state.observer.unobserve(item)
  for (const item of items) if (!state.items.has(item)) state.observer.observe(item)
  state.items = items
  alignIndicator(strip)
}

export const vRubberSegment: ObjectDirective<HTMLElement> = {
  mounted(strip) {
    const observer = new ResizeObserver(() => alignIndicator(strip))
    strips.set(strip, { observer, items: new Set() })
    observer.observe(strip)
    updateItems(strip)
  },
  updated: updateItems,
  unmounted(strip) {
    strips.get(strip)?.observer.disconnect()
    strips.delete(strip)
  },
}
