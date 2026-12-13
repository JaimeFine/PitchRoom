# EChart 公共组件使用说明

公共组件负责图表实例、响应式更新、尺寸适配和生命周期。业务组件负责统计口径及具体ECharts option。核心业务图表尚未接入，当前可通过开发模式下的 `/dev/charts` 验证公共能力。

## 基本用法

```vue
<script setup lang="ts">
import { computed } from 'vue'
import EChart from '@/components/EChart.vue'
import type { EChartsOption } from '@/lib/echarts'

const props = defineProps<{
  teams: string[]
  values: (number | null)[]
  loading: boolean
  error: string | null
}>()
const emit = defineEmits<{ retry: [] }>()
const option = computed<EChartsOption>(() => ({
  grid: { left: 20, right: 30, top: 20, bottom: 30, containLabel: true },
  tooltip: { trigger: 'axis' },
  xAxis: { type: 'value' },
  yAxis: { type: 'category', inverse: true, data: props.teams },
  series: [{ type: 'bar', data: props.values }],
}))
</script>

<template>
  <EChart
    :option="option"
    label="球队市场评级比较"
    :height="360"
    :loading="loading"
    :empty="teams.length === 0"
    :error="error"
    @retry="emit('retry')"
  />
</template>
```

业务页面仍通过统一数据服务读取数据。EChart不发送请求，不把缺失值补为0，也不自动推断某个系列是否为空。多图复合option的空数据判定由业务层显式传入。

## 输入参数

| 参数 | 默认值 | 用途 |
| --- | --- | --- |
| option | 未传入 | EChartsOption或null；支持整体替换与嵌套数据更新 |
| label | 必填 | 图表的可读说明，用于辅助技术与自动化定位 |
| height | 360 | 数字按px处理，也可传CSS高度字符串；百分比高度需要父容器有确定高度 |
| loading | false | 显示加载状态并销毁旧图，避免显示上一次筛选结果 |
| empty | false | 显示空数据；option缺失时也显示空数据 |
| error | null | 显示可读错误及重试按钮 |
| emptyText | 当前筛选下暂无数据 | 自定义空数据说明 |

状态优先级为错误、加载、空数据、正常。内部绘制失败时显示统一错误并向调用方发出error事件。业务参数更新后可重新初始化。

## 事件与暴露方法

| 名称 | 行为 |
| --- | --- |
| ready | 首次初始化并应用配置后返回ECharts实例；不等同于动画结束 |
| chart-click | 转发ECharts数据项点击事件 |
| disposed | 实例释放时通知调用方；进入加载、空数据或错误状态也可能释放实例 |
| error | 返回内部绘制错误，供业务日志与诊断使用 |
| retry | 用户点击重试按钮；由业务层重新请求或切换状态 |
| resize() | 通过组件ref请求尺寸检查，合并到下一帧 |
| getInstance() | 返回当前实例或null；只在确需派发图表动作时使用 |

实例由组件独占管理。调用方不要再次init、手动dispose或接管窗口监听；后续监听自定义事件时必须自行配对解除，避免长期保留实例引用。

## 更新和生命周期

- 每次数据更新使用notMerge=true整体替换，减少系列或切换类型后不残留旧数据。
- 同一帧内的更新只应用最新配置；调用方option不被修改，formatter函数仍可使用。
- 容器宽高大于0才初始化。隐藏Tab或折叠容器恢复尺寸后，由ResizeObserver继续初始化或调整。
- ResizeObserver监听画布宿主，覆盖侧栏折叠等没有window.resize事件的尺寸变化；窗口resize作为补充。
- 卸载时断开ResizeObserver、移除窗口与动态偏好监听、解绑点击事件、取消待执行帧并dispose。
- KeepAlive停用时释放实例，重新激活后恢复。普通v-show隐藏保留实例，恢复显示后重新检查尺寸。
- 不做入场动画；正常数据更新为250ms。系统偏好减少动态效果时关闭图表动画。

## 统一主题与按需注册

运行时从 `src/lib/echarts.ts` 导入，目前注册Canvas及line、bar、scatter、radar、graph、heatmap、funnel图形，以及图例、时间缩放、标记线等通用组件。需要其他类型时在统一入口新增，不在业务页面改回全量导入。

`src/lib/chart-theme.ts` 提供13色调色板、14px图表字体、暗色轴线、滚动图例相关样式及容器内提示框。主题不是安全的数据解释器；业务仍需准确设置单位、坐标、图例滚动及dataZoom。

提示框默认使用richText并限制在容器内。迁移旧HTML formatter时，应改用适用于richText的文本，避免依赖HTML标签。

## 验证方式

开发服务器启动后访问 `/dev/charts`。该页面只在import.meta.env.DEV为真时注册，不出现在正式功能导航或生产构建中。

验证页使用2014和2022赛季真实评级样例，支持切换条数、图表类型、容器宽高、加载与错误状态、隐藏和卸载。诊断文字显示成功初始化与释放次数；默认只存在一个画布。

```powershell
pnpm test:charts
pnpm test
pnpm build
```

7项组件控制器测试覆盖延迟初始化、最新数据替换、尺寸变化、状态释放、卸载取消、绘制失败恢复和减少动态效果。10项原有数据测试保持不变。

实现参考 [ECharts按需导入](https://echarts.apache.org/handbook/en/basics/import/) 与 [容器尺寸和实例销毁](https://echarts.apache.org/handbook/en/concepts/chart-size/)。
