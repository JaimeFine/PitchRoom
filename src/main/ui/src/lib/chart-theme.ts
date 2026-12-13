import type { EChartsOption } from 'echarts'

export const chartPalette = ['#80baff', '#efb66d', '#77cdb3', '#f48e95', '#bba2ee', '#7bcbd9', '#d9c783', '#d3a6be', '#b1cb85', '#e69c7e', '#8db9d0', '#d7aee8', '#d0d88c']

const axis = {
  axisLine: { lineStyle: { color: '#3b4960' } },
  axisTick: { show: false },
  axisLabel: { color: '#a9b7ca', fontSize: 14, hideOverlap: true },
  nameTextStyle: { color: '#a9b7ca', fontSize: 14 },
  splitLine: { lineStyle: { color: '#283449', type: 'dashed' } },
}

export const chartTheme = {
  color: chartPalette,
  backgroundColor: 'transparent',
  textStyle: { color: '#dce7f6', fontFamily: '"Segoe UI", "Microsoft YaHei", sans-serif', fontSize: 14 },
  title: { textStyle: { color: '#e6ebf5', fontSize: 16 }, subtextStyle: { color: '#a9b7ca', fontSize: 14 } },
  legend: { textStyle: { color: '#b6c5da', fontSize: 14 }, pageTextStyle: { color: '#b6c5da' }, pageIconColor: '#80baff', pageIconInactiveColor: '#52627b' },
  tooltip: { renderMode: 'richText', confine: true, backgroundColor: '#1b2537', borderColor: '#40516b', textStyle: { color: '#e6ebf5', fontSize: 14 } },
  categoryAxis: axis, valueAxis: axis, timeAxis: axis, logAxis: axis,
  radar: { axisName: { color: '#b6c5da', fontSize: 14 }, splitLine: { lineStyle: { color: '#35435b' } }, splitArea: { areaStyle: { color: ['#1d293a', '#162131'] } }, axisLine: { lineStyle: { color: '#35435b' } } },
  dataZoom: { borderColor: '#35435b', backgroundColor: '#121b2a', fillerColor: '#80baff26', handleStyle: { color: '#80baff' }, textStyle: { color: '#a9b7ca', fontSize: 14 } },
}

export function withChartDefaults(option: EChartsOption, reducedMotion = false): EChartsOption {
  // 不修改调用方的响应式option；不做入场动画，更新最多250ms。
  return {
    ...option,
    animation: reducedMotion ? false : (option.animation ?? true),
    animationDuration: 0,
    animationDurationUpdate: reducedMotion ? 0 : 250,
    backgroundColor: option.backgroundColor ?? 'transparent',
  }
}
