import { test, expect, type Page } from '@playwright/test'
import { e2eCredentials } from './credentials'

const { username, password } = e2eCredentials()

async function login(page: Page) {
  await page.goto('/login')
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button', { name: '登录工作台' }).click()
  await expect(page).toHaveURL(/\/today/)
}

test('task, review, trend and logout flow', async ({ page }) => {
  await login(page)
  const title = `浏览器验收任务 ${Date.now()}`
  await page.getByRole('button', { name: '新建任务' }).click()
  await page.getByLabel('标题（必填）').fill(title)
  await page.getByRole('button', { name: '创建任务' }).click()
  const task = page.getByRole('article').filter({ hasText: title })
  await expect(task).toBeVisible()
  await task.getByRole('button', { name: '开始', exact: true }).click()
  await expect(
    task.getByRole('button', { name: '开始', exact: true }),
  ).toHaveCount(0)
  await task.getByRole('button', { name: '完成', exact: true }).click()
  await expect(page.getByRole('heading', { name: '已完成' })).toBeVisible()
  await expect(
    page.getByRole('article').filter({ hasText: title }),
  ).toBeVisible()

  await page.getByRole('link', { name: '任务', exact: true }).click()
  const managedTask = page.getByRole('article').filter({ hasText: title })
  await managedTask.getByRole('button', { name: `编辑 ${title}` }).click()
  await page.getByLabel('备注').fill('浏览器编辑验收')
  await page.getByRole('button', { name: '保存修改' }).click()
  await expect(managedTask.getByText('浏览器编辑验收')).toBeVisible()

  await page.getByRole('link', { name: '复盘', exact: true }).click()
  await page.getByLabel('做得好').fill('完成浏览器端到端验收')
  await page.getByLabel('明日改进').fill('继续保持')
  await page.getByRole('button', { name: '保存复盘' }).click()
  await expect(page.getByText('复盘已保存。')).toBeVisible()

  await page.getByRole('link', { name: '趋势', exact: true }).click()
  await expect(page.getByText(/写下 [1-9]\d* 份复盘/)).toBeVisible()
  await page.getByRole('button', { name: '近 30 天' }).click()
  await expect(page).toHaveURL(/days=30/)
  await expect(page.getByRole('button', { name: '近 30 天' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  await page.getByRole('link', { name: '任务', exact: true }).click()
  await managedTask
    .locator('..')
    .getByRole('button', { name: '删除任务' })
    .click()
  await page.getByRole('button', { name: '永久删除' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: '退出登录' }).click()
  await expect(page).toHaveURL(/\/login/)
})

test('mobile navigation and layout stay usable', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await login(page)
  await page.getByRole('link', { name: '趋势', exact: true }).click()
  await expect(page).toHaveURL(/\/trends/)
  await expect(
    page.getByRole('heading', { name: '回看趋势，不只追赶今天。' }),
  ).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(overflow).toBe(false)
})
