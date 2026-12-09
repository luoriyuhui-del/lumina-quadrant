import { defineConfig, loadEnv } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const isMpWeixinProdBuild =
    command === 'build' && process.env.UNI_PLATFORM === 'mp-weixin'
  const apiBase = (
    process.env.VITE_API_BASE_URL ||
    env.VITE_API_BASE_URL ||
    process.env.VITE_API_BASE ||
    env.VITE_API_BASE ||
    ''
  ).trim()

  if (
    isMpWeixinProdBuild &&
    !apiBase &&
    process.env.LUMINA_MP_ALLOW_PLACEHOLDER !== 'true'
  ) {
    throw new Error(
      '[Lumina MiniProgram] 构建微信小程序生产包前必须配置 VITE_API_BASE_URL（例如 https://your-domain.com），请先复制 miniprogram/.env.production.example 为 .env.production 并填入真实 HTTPS 域名。',
    )
  }

  return {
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
  }
})
