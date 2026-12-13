import { onMounted, onUnmounted } from 'vue'

export function usePanelSpotlight() {
  const allowed = window.matchMedia(
    '(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference) and (prefers-reduced-transparency: no-preference) and (prefers-contrast: no-preference) and (forced-colors: none)',
  )
  let current: HTMLElement | null = null
  let frame = 0
  let x = 0
  let y = 0

  function clearSpotlight() {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    current?.removeAttribute('data-spotlight-active')
    current = null
  }

  function trackSpotlight(event: PointerEvent) {
    const shell = event.currentTarget
    const panel = shell instanceof HTMLElement && shell.hasAttribute('data-spotlight-page')
      ? shell
      : event.target instanceof Element ? event.target.closest<HTMLElement>('.route-view [data-motion-panel]') : null
    if (!allowed.matches || event.pointerType !== 'mouse' || !panel) {
      clearSpotlight()
      return
    }
    if (panel !== current) {
      clearSpotlight()
      current = panel
    }
    x = event.clientX
    y = event.clientY
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (!panel.isConnected) { clearSpotlight(); return }
      const bounds = panel.getBoundingClientRect()
      const px = x - bounds.left - panel.clientLeft
      const py = y - bounds.top - panel.clientTop
      if (panel.classList.contains('crystal-emerald-card--feature')) {
        const distance = Math.min(px, py, panel.clientWidth - px, panel.clientHeight - py)
        panel.style.setProperty('--edge-light', String(Math.max(0, 1 - Math.max(0, distance) / 60)))
      }
      panel.style.setProperty('--spotlight-x', px + 'px')
      panel.style.setProperty('--spotlight-y', py + 'px')
      panel.setAttribute('data-spotlight-active', '')
    })
  }

  onMounted(() => {
    allowed.addEventListener('change', clearSpotlight)
    window.addEventListener('blur', clearSpotlight)
  })
  onUnmounted(() => {
    clearSpotlight()
    allowed.removeEventListener('change', clearSpotlight)
    window.removeEventListener('blur', clearSpotlight)
  })

  return { trackSpotlight, clearSpotlight }
}
