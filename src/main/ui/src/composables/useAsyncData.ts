import { onScopeDispose, ref, shallowRef, watch } from 'vue'
import type { WatchSource } from 'vue'
import { DataServiceError } from '../services/errors'
export function useAsyncData<T>(loader: (signal: AbortSignal) => Promise<T>, sources: WatchSource[] = []) {
  const data = shallowRef<T | null>(null), loading = ref(true), error = ref<string | null>(null)
  const errorCode = ref<string | null>(null)
  let controller: AbortController | undefined
  let sequence = 0
  async function reload() {
    controller?.abort()
    const current = ++sequence
    const request = new AbortController()
    controller = request
    loading.value = true; error.value = null; errorCode.value = null; data.value = null
    try {
      const response = await loader(request.signal)
      if (current === sequence && !request.signal.aborted) data.value = response
    } catch (cause) {
      if (current === sequence && !request.signal.aborted) {
        errorCode.value = cause instanceof DataServiceError ? cause.code : 'REQUEST_FAILED'
        error.value = cause instanceof DataServiceError ? cause.message : '数据文件或服务暂时不可用，请重新加载。'
      }
    } finally {
      if (current === sequence && !request.signal.aborted) loading.value = false
    }
  }
  watch(sources, () => { void reload() }, { immediate: true })
  onScopeDispose(() => { sequence++; controller?.abort() })
  return { data, loading, error, errorCode, reload }
}
