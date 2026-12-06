import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('@dnd-kit')) return 'vendor-dnd'
          if (id.includes('@phosphor-icons')) return 'vendor-icons'
          if (id.includes('motion-dom') || id.includes('motion-utils') || /[\\/]node_modules[\\/]motion[\\/]/.test(id) || id.includes('framer-motion')) {
            return 'vendor-motion'
          }
          if (
            id.includes('react-dom') ||
            id.includes('react-router') ||
            /[\\/]node_modules[\\/]react[\\/]/.test(id)
          ) {
            return 'vendor-react'
          }
          return undefined
        },
      },
    },
  },
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:8082',
      '/actuator': 'http://127.0.0.1:8082',
    },
  },
})
