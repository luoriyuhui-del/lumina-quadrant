/**
 * E2E 登录凭据。
 *
 * 仓库内不保存任何真实账号或密码，只从环境变量读取。
 * 本地运行前把 .env.e2e.example 复制为 .env.e2e（已被 .gitignore 忽略）并填入测试账号，
 * playwright.config.ts 启动时会自动加载该文件。
 */
export function e2eCredentials(): { username: string; password: string } {
  const username = process.env.E2E_USERNAME
  const password = process.env.E2E_PASSWORD

  if (!username || !password) {
    throw new Error(
      '缺少 E2E 凭据：请将 frontend/.env.e2e.example 复制为 frontend/.env.e2e，' +
        '并填写 E2E_USERNAME / E2E_PASSWORD 后重试。',
    )
  }

  return { username, password }
}
