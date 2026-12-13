import { appConfig } from '@/config'
import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior: (to, from, saved) => saved || (to.path === from.path ? false : { top: 0 }),
  routes: [
    ...(import.meta.env.DEV ? [{ path: '/dev/states', name: 'state-lab', component: () => import('@/views/StateLabView.vue'), meta: { title: '页面状态验证' } }, {
      path: '/dev/charts', name: 'chart-lab',
      component: () => import('@/views/ChartLabView.vue'),
      meta: { title: '图表组件验证' },
    }] : []),
    { path: '/', redirect: appConfig.dataMode === 'api' ? '/betting' : '/matches/2277873' },
    { path: '/betting/:id?', name: 'betting', component: () => import('@/views/BettingView.vue'), meta: { title: '比赛竞猜' } },
    {
      path: '/matches/:id', name: 'match-review',
      component: () => import('@/views/MatchReviewView.vue'),
      meta: { title: '市场复盘' },
    },
    {
      path: '/analytics', name: 'analytics',
      component: () => import('@/views/AnalyticsView.vue'),
      meta: { title: '市场分析' },
    },
    {
      path: '/team-stats', name: 'team-stats',
      component: () => import('@/views/TeamStatsView.vue'),
      meta: { title: '技术统计' },
    },
    {
      path: '/events', name: 'events',
      component: () => import('@/views/EventsView.vue'),
      meta: { title: '事件分析' },
    },
    {
      path: '/quality', name: 'quality',
      component: () => import('@/views/QualityView.vue'),
      meta: { title: '数据质量' },
    },
    {
      path: '/:pathMatch(.*)*', name: 'not-found',
      component: () => import('@/views/NotFoundView.vue'),
      meta: { title: '页面不存在' },
    },
  ],
})

router.afterEach((to) => {
  document.title = `${String(to.meta.title ?? '赛事数据分析')} · PitchRoom`
})

export default router
