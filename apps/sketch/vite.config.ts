import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { moduleApi } from './server/api.ts'

export default defineConfig({
  plugins: [react(), moduleApi()],
  // Localhost only. The module API can hold your provider keys in transit.
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1' },
})
