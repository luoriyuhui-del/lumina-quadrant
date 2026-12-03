import { defineConfig } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'

export default defineConfig({
  base: process.env.VITE_H5_BASE || '/',
  plugins: [uni()],
  server: {
    port: 5175,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8082',
        changeOrigin: true,
      },
      '/actuator': {
        target: 'http://127.0.0.1:8082',
        changeOrigin: true,
      },
    },
  },
})
