import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  logLevel: 'error', // Suppress warnings, only show errors
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    proxy: { '/api': 'http://api:3001', '/uploads': 'http://api:3001' },
  },
  preview: {
    proxy: { '/api': 'http://api:3001', '/uploads': 'http://api:3001' },
  },
  plugins: [
    react(),
  ],
  test: {
    globals: true,
    environment: 'node',
  },
});
