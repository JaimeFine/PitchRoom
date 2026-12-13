export function requestPresentation(code: string | null | undefined) {
  switch (code) {
    case 'NOT_FOUND': return { title: '当前范围没有这项数据', hint: '请检查地址中的比赛或赛季，或恢复默认筛选。重试不会增加样例覆盖范围。' }
    case 'UNSUPPORTED_FILTER': case 'INVALID_ARGUMENT': return { title: '当前筛选无法使用', hint: '请调整筛选条件，或恢复默认筛选后重新加载。' }
    default: return { title: '暂时无法读取数据', hint: '请检查连接后重新加载。若仍失败，可以刷新页面再试。' }
  }
}
