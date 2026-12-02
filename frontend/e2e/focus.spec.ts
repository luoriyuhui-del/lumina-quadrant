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

test('focus mode isolates one quadrant and runs the timer', async ({
  page,
}) => {
  const title = `聚焦验收 ${Date.now()}`
  await login(page)
  await page.goto('/tasks')
  await expect(page.locator('.quadrant')).toHaveCount(4)

  await page.getByLabel('快速捕捉任务').fill(title)
  await page.getByLabel('放入 Q1 重要且紧急').click()
  await page.getByLabel('快速捕捉任务').press('Enter')
  await expect(
    page.getByRole('article').filter({ hasText: title }),
  ).toBeVisible()

  await page.getByRole('button', { name: '聚焦 Q1 重要且紧急' }).click()
  await expect(page.locator('.focus-view')).toBeVisible()
  await expect(page.locator('.quadrant')).toHaveCount(1)
  await expect(page.locator('.focus-tab')).toHaveCount(3)
  await expect(page.locator('.filter-bar')).toBeHidden()

  // 入口已从聚焦视图的大按钮挪到任务卡的「专注」胶囊
  await expect(page.getByRole('button', { name: '开始专注' })).toHaveCount(0)
  await page.getByRole('button', { name: `专注 ${title}` }).click()
  const timer = page.locator('.focus-timer')
  await expect(timer).toBeVisible()

  await expect(timer.locator('.focus-timer__clock')).toHaveText('02:00')
  await expect(timer.getByRole('button', { name: '先做 2 分钟' })).toBeVisible()
  await expect(timer.locator('.focus-timer__presets')).toContainText('25 分钟')

  await timer.getByRole('button', { name: '25 分钟', exact: true }).click()
  await expect(timer.locator('.focus-timer__clock')).toHaveText('25:00')

  await page.keyboard.press('Escape')
  await expect(page.locator('.focus-timer')).toHaveCount(0)
  await expect(page.locator('.focus-view')).toBeVisible()

  await page.getByRole('button', { name: `专注 ${title}` }).click()
  await expect(page.locator('.focus-timer__clock')).toHaveText('02:00')
  await page
    .locator('.focus-timer')
    .getByRole('button', { name: '先做 2 分钟' })
    .click()
  await expect(page.locator('.focus-timer__clock')).not.toHaveText('02:00', {
    timeout: 4000,
  })

  await page.keyboard.press('Escape')
  await expect(page.locator('.focus-timer')).toHaveCount(0)
  await expect(page.locator('.focus-view')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.locator('.matrix')).toBeVisible()
  await expect(page.locator('.quadrant')).toHaveCount(4)

  await page.keyboard.press('f')
  await expect(page.locator('.focus-view')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.matrix')).toBeVisible()

  const task = page.getByRole('article').filter({ hasText: title })
  await task.locator('..').getByRole('button', { name: '删除任务' }).click()
  await page.getByRole('button', { name: '永久删除' }).click()
  await expect(task).toHaveCount(0)
})
