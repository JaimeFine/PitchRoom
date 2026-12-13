import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

let server, ChartController, withChartDefaults
before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
  ;({ ChartController } = await server.ssrLoadModule('/src/lib/chart-controller.ts'))
  ;({ withChartDefaults } = await server.ssrLoadModule('/src/lib/chart-theme.ts'))
})
after(async () => { await server?.close() })

function harness(initialSize = { width: 600, height: 360 }) {
  let size = initialSize, frameId = 0, fail = false
  const frames = new Map(), charts = [], ready = [], disposed = [], errors = []
  const controller = new ChartController({
    measure: () => size,
    create: () => {
      const chart = { updates: [], sizes: [], disposals: 0,
        setOption(option, options) { if (fail) throw new Error('invalid option'); this.updates.push({ option, options }) },
        resize(size) { this.sizes.push(size) }, dispose() { this.disposals++ },
      }
      charts.push(chart)
      return chart
    },
    requestFrame: callback => { frames.set(++frameId, callback); return frameId },
    cancelFrame: id => frames.delete(id),
    onReady: chart => ready.push(chart), onDispose: chart => disposed.push(chart), onError: error => errors.push(error),
  })
  return { controller, charts, frames, ready, disposed, errors,
    size: value => { size = value }, fail: value => { fail = value },
    flush: () => { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback()) },
  }
}
const bar = { series: [{ type: 'bar', data: [3, 2, 1] }, { type: 'bar', data: [1, 2, 3] }] }

test('不可见容器不初始化；变为可见后才绘制，重复resize合并到一帧', () => {
  const h = harness({ width: 0, height: 360 })
  h.controller.update(bar, false)
  h.flush()
  assert.equal(h.charts.length, 0)
  h.size({ width: 600, height: 360 })
  h.controller.resize(); h.controller.resize()
  assert.equal(h.frames.size, 1)
  h.flush()
  assert.equal(h.charts.length, 1)
  assert.equal(h.ready.length, 1)
  h.controller.resize(); h.flush()
  assert.equal(h.charts[0].updates.length, 1)
  h.controller.destroy()
})

test('减少系列和切换类型时整体替换，只应用同一帧最新的数据', () => {
  const h = harness()
  h.controller.update(bar, false); h.flush()
  h.controller.update({ series: [{ type: 'line', data: [9, 8] }] }, false)
  h.controller.update({ series: [{ type: 'line', data: [7] }] }, false)
  h.flush()
  const updates = h.charts[0].updates
  assert.equal(updates.length, 2)
  assert.deepEqual(updates[1].option.series, [{ type: 'line', data: [7] }])
  assert.equal(updates[1].options.notMerge, true)
  assert.deepEqual(bar.series[0].data, [3, 2, 1])
  h.controller.destroy()
})

test('容器尺寸变化更新原实例，尺寸未变不重复更新', () => {
  const h = harness()
  h.controller.update(bar, false); h.flush()
  h.size({ width: 320, height: 260 }); h.controller.resize(); h.flush()
  assert.equal(h.charts.length, 1)
  assert.equal(h.charts[0].sizes.length, 1)
  assert.deepEqual(h.charts[0].sizes[0], { width: 320, height: 260, animation: { duration: 0 } })
  h.controller.resize(); h.flush()
  assert.equal(h.charts[0].sizes.length, 1)
  h.controller.destroy()
})

test('加载、空数据或错误阻断绘制，销毁旧图；恢复时可重新初始化', () => {
  const h = harness()
  h.controller.update(bar, false); h.flush()
  h.controller.update(bar, true)
  assert.equal(h.charts[0].disposals, 1)
  assert.equal(h.controller.instance, null)
  h.controller.resize(); h.flush()
  assert.equal(h.charts.length, 1)
  h.controller.update(bar, false); h.flush()
  assert.equal(h.charts.length, 2)
  h.controller.update(null, false)
  assert.equal(h.charts[1].disposals, 1)
  h.controller.destroy()
})

test('卸载取消待执行任务，不再创建实例；重复销毁不会重复释放', () => {
  const h = harness()
  h.controller.update(bar, false)
  const staleCallback = [...h.frames.values()][0]
  h.controller.destroy()
  staleCallback()
  assert.equal(h.charts.length, 0)
  assert.equal(h.frames.size, 0)
  const active = harness()
  active.controller.update(bar, false); active.flush()
  active.controller.destroy(); active.controller.destroy(); active.controller.resize()
  active.controller.update(bar, false); active.flush()
  assert.equal(active.charts.length, 1)
  assert.equal(active.charts[0].disposals, 1)
  assert.equal(active.disposed.length, 1)
})

test('绘制失败释放半成品并报告错误，后续有效配置可以恢复', () => {
  const h = harness()
  h.fail(true); h.controller.update(bar, false); h.flush()
  assert.equal(h.errors[0].message, 'invalid option')
  assert.equal(h.charts[0].disposals, 1)
  assert.equal(h.ready.length, 0)
  h.fail(false); h.controller.update(bar, false); h.flush()
  assert.equal(h.ready.length, 1)
  h.controller.destroy()
})

test('遵循减少动态效果偏好，不修改传入option和formatter函数', () => {
  const formatter = () => 'label'
  const source = { animationDuration: 999, animationDurationUpdate: 999, series: [{ type: 'bar', label: { formatter } }] }
  const normal = withChartDefaults(source)
  const reduced = withChartDefaults(source, true)
  assert.equal(source.animationDuration, 999)
  assert.equal(normal.animationDuration, 0)
  assert.equal(normal.animationDurationUpdate, 250)
  assert.equal(normal.series[0].label.formatter, formatter)
  assert.equal(reduced.animation, false)
  assert.equal(reduced.animationDurationUpdate, 0)
})
