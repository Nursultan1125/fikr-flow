import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],

  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },

  // Dev server: proxy /api and /media to Django on :8000
  server: {
    port: 5173,
    proxy: {
      '/api':   { target: 'http://localhost:8000', changeOrigin: true },
      '/media': { target: 'http://localhost:8000', changeOrigin: true },
    },
  },

  // Production build → backend/frontend_build/
  // Django will serve index.html from there for all non-API routes
  build: {
    outDir: path.resolve(__dirname, '../backend/frontend_build'),
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        // split vendor chunks for better caching
        manualChunks: {
          react:    ['react', 'react-dom', 'react-router-dom'],
          query:    ['@tanstack/react-query'],
          charts:   ['recharts'],
          motion:   ['framer-motion'],
          dnd:      ['@hello-pangea/dnd'],
        },
      },
    },
  },
})
