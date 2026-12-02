import { existsSync } from 'node:fs'

import { defineConfig } from '@playwright/test'

// 本地 E2E 凭据：存在 .env.e2e 时自动加载（该文件不入库，仓库只保留 .env.e2e.example）
if (existsSync('.env.e2e')) {
  process.loadEnvFile('.env.e2e')
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:5174',
    viewport: { width: 1280, height: 800 },
    launchOptions: process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : {},
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'pnpm dev --host 127.0.0.1',
    url: 'http://127.0.0.1:5174',
    reuseExistingServer: true,
  },
})
