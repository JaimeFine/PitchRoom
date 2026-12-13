import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const uiRoot = fileURLToPath(new URL('./', import.meta.url))
const proxy = { '/api': process.env.MATCHROOM_API_TARGET || 'http://127.0.0.1:8080' }

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    fs: { strict: true, allow: [uiRoot] },
    proxy,
  },
  preview: { port: 4173, strictPort: true, proxy },
})
