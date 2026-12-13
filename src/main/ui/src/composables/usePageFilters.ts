import { computed, onMounted, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { PageKind } from '../config/pages'
import { defaultFilters, hasFilterQuery, normalizeFilters, parseFilterQuery, readSavedFilters, saveFilters, serializeFilters, filterQueryKeys } from '../lib/page-filters'
import type { PageFilterState } from '../lib/page-filters'

const routeNames = { review: 'match-review', analytics: 'analytics', events: 'events', teams: 'team-stats', quality: 'quality' }

export function usePageFilters(kind: PageKind) {
  const route = useRoute(), router = useRouter()
  let storage: Storage | undefined
  try { storage = window.sessionStorage } catch { /* 使用URL即可，不阻断页面。 */ }
  const reviewId = () => String(route.params.id || '2277873')
  const initial = hasFilterQuery(kind, route.query) ? parseFilterQuery(kind, route.query, reviewId()) : readSavedFilters(storage, kind, reviewId())
  const state = reactive<PageFilterState>(initial)

  function persist() { saveFilters(storage, kind, state, reviewId()) }
  function syncUrl(push = false) {
    const query = { ...route.query }
    for (const key of filterQueryKeys[kind]) delete query[key]
    Object.assign(query, serializeFilters(kind, state))
    const target = { path: route.path, query, hash: route.hash }
    if (router.resolve(target).fullPath !== route.fullPath) void (push ? router.push(target) : router.replace(target))
  }
  function update(patch: Partial<PageFilterState>, push = false) {
    Object.assign(state, normalizeFilters(kind, { ...state, ...patch }, reviewId()))
    persist(); syncUrl(push)
  }
  function choose(selection: string) {
    if (kind === 'review') { void router.push(`/matches/${encodeURIComponent(selection)}`); return }
    update({ selection, ...(kind === 'events' ? { team: '', player: '' } : {}) }, true)
  }
  const isDefault = computed(() => JSON.stringify(state) === JSON.stringify(defaultFilters(kind, reviewId())))
  function reset() { update(defaultFilters(kind, reviewId())) }

  watch(() => route.fullPath, (_to, from) => {
    if (route.name !== routeNames[kind]) return
    const previousPath = from.split('?')[0]?.split('#')[0]
    const enteringEntity = previousPath !== route.path
    const incoming = enteringEntity && !hasFilterQuery(kind, route.query)
      ? readSavedFilters(storage, kind, reviewId()) : parseFilterQuery(kind, route.query, reviewId())
    if (JSON.stringify(state) !== JSON.stringify(incoming)) Object.assign(state, incoming)
    persist()
    if (enteringEntity) syncUrl()
  })
  onMounted(() => { persist(); syncUrl() })
  return { state, update, choose, reset, isDefault }
}
