import type { ECharts, EChartsOption } from 'echarts'
import { withChartDefaults } from './chart-theme'

type ChartHandle = Pick<ECharts, 'setOption' | 'resize' | 'dispose'>
interface Size { width: number; height: number }
interface Dependencies<T extends ChartHandle> {
  create: (size: Size) => T
  measure: () => Size
  requestFrame: (callback: () => void) => number
  cancelFrame: (id: number) => void
  onReady?: (chart: T) => void
  onDispose?: (chart: T) => void
  onError?: (error: Error) => void
}

/** 管理一个宿主的一份图表实例；将帧合并和销毁逻辑与Vue生命周期分开。 */
export class ChartController<T extends ChartHandle> {
  private chart: T | null = null
  private frame: number | null = null
  private option: EChartsOption | null = null
  private blocked = true
  private dirty = false
  private destroyed = false
  private reducedMotion = false
  private size: Size | null = null

  constructor(private readonly dependencies: Dependencies<T>) {}

  get instance() { return this.chart }

  update(option: EChartsOption | null | undefined, blocked: boolean, reducedMotion = false) {
    if (this.destroyed) return
    this.option = option ?? null
    this.blocked = blocked || !this.option
    this.reducedMotion = reducedMotion
    this.dirty = true
    if (this.blocked) {
      this.cancelPendingFrame()
      this.disposeChart()
    } else this.resize()
  }

  resize() {
    if (this.destroyed || this.blocked || this.frame !== null) return
    this.frame = this.dependencies.requestFrame(() => {
      this.frame = null
      this.flush()
    })
  }

  private flush() {
    if (this.destroyed || this.blocked || !this.option) return
    const size = this.dependencies.measure()
    // Tab隐藏、容器折叠或初始布局尚未完成时，等待下一次尺寸通知。
    if (size.width <= 0 || size.height <= 0) return
    try {
      const isNew = !this.chart
      if (!this.chart) this.chart = this.dependencies.create(size)
      if (isNew || this.dirty) {
        // 整体替换，防止切换赛季、减少系列和更换图表类型后残留旧数据。
        this.chart.setOption(withChartDefaults(this.option, this.reducedMotion), { notMerge: true, lazyUpdate: false })
        this.dirty = false
      }
      if (!isNew && (!this.size || size.width !== this.size.width || size.height !== this.size.height)) {
        this.chart.resize({ width: size.width, height: size.height, animation: { duration: 0 } })
      }
      this.size = size
      if (isNew) this.dependencies.onReady?.(this.chart)
    } catch (cause) {
      this.disposeChart()
      this.dependencies.onError?.(cause instanceof Error ? cause : new Error('图表初始化或更新失败。'))
    }
  }

  private cancelPendingFrame() {
    if (this.frame !== null) this.dependencies.cancelFrame(this.frame)
    this.frame = null
  }

  private disposeChart() {
    if (!this.chart) return
    const chart = this.chart
    this.chart = null
    this.size = null
    this.dependencies.onDispose?.(chart)
    chart.dispose()
  }

  destroy() {
    this.destroyed = true
    this.cancelPendingFrame()
    this.disposeChart()
  }
}
