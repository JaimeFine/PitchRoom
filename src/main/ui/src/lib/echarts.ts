// 统一按需注册，业务组件不再从 echarts 全量入口导入运行时代码。
import { use } from 'echarts/core'
import { BarChart, LineChart, ScatterChart, RadarChart, GraphChart, HeatmapChart, FunnelChart } from 'echarts/charts'
import { AriaComponent, DataZoomComponent, DatasetComponent, GraphicComponent, GridComponent, LegendComponent, MarkLineComponent, MarkPointComponent, TitleComponent, TooltipComponent, TransformComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

use([
  BarChart, LineChart, ScatterChart, RadarChart, GraphChart, HeatmapChart, FunnelChart,
  AriaComponent, DataZoomComponent, DatasetComponent, GraphicComponent, GridComponent,
  LegendComponent, MarkLineComponent, MarkPointComponent, TitleComponent, TooltipComponent,
  TransformComponent, CanvasRenderer,
])

export { init, getInstanceByDom, graphic } from 'echarts/core'
export type { ECharts, ECElementEvent } from 'echarts/core'
export type { EChartsOption } from 'echarts'
