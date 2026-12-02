import { expect, test, type Page } from '@playwright/test'
import { e2eCredentials } from './credentials'

const { username, password } = e2eCredentials()

async function login(page: Page) {
  await page.goto('/login')
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button', { name: '登录工作台' }).click()
  await expect(page).toHaveURL(/\/today/)
}

test('capture bar creates a task in the chosen quadrant', async ({ page }) => {
  const title = `捕捉验收 ${Date.now()}`
  await login(page)
  await page.goto('/tasks')

  await expect(page.locator('.quadrant__rule')).toHaveCount(4)

  await page.getByLabel('快速捕捉任务').fill(title)
  await page.getByLabel('放入 Q3 不重要但紧急').click()
  await page.getByLabel('快速捕捉任务').press('Enter')

  const task = page.getByRole('article').filter({ hasText: title })
  await expect(task).toBeVisible()
  await expect(
    page.locator('[data-quadrant="Q3"]').getByRole('heading', { name: title }),
  ).toBeVisible()

  await task.locator('..').getByRole('button', { name: '删除任务' }).click()
  await page.getByRole('button', { name: '永久删除' }).click()
  await expect(task).toHaveCount(0)
})

test('keyboard shortcuts open capture, dialog and help', async ({ page }) => {
  await login(page)
  await page.goto('/tasks')
  await expect(page.locator('.quadrant')).toHaveCount(4)

  await page.locator('body').click({ position: { x: 640, y: 620 } })
  await page.keyboard.press('n')
  await expect(page.getByLabel('快速捕捉任务')).toBeFocused()

  await page.keyboard.press('Escape')
  await page.locator('body').click({ position: { x: 640, y: 620 } })
  await page.keyboard.press('Shift+N')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.keyboard.press('?')
  await expect(page.locator('.help-drawer')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.help-drawer')).toHaveCount(0)

  await page.keyboard.press('Alt+2')
  await expect(page.locator('[data-quadrant="Q2"]')).toHaveClass(
    /quadrant--pulse/,
  )
})
