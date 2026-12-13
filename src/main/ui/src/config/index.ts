export const appConfig = {
  dataMode: import.meta.env.VITE_DATA_MODE === 'mock' ? 'mock' : 'api',
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
} as const
