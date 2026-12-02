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

test('trends page shows a year-long contribution heatmap', async ({ page }) => {
  await login(page)
  await page.goto('/trends')

  const heat = page.locator('.heatmap')
  await expect(heat).toBeVisible()
  await expect(page.locator('.heatmap__caption')).toContainText('过去一年')

  const cells = heat.locator('.heatmap__grid .heatmap__cell')
  expect(await cells.count()).toBeGreaterThan(360)
  await expect(heat.locator('.heatmap__legend')).toBeVisible()
  await expect(heat.locator('.heatmap__month').first()).toBeVisible()

  await page.getByRole('button', { name: '近 30 天' }).click()
  await expect(page).toHaveURL(/days=30/)
  await expect(heat).toBeVisible()

  await page.setViewportSize({ width: 375, height: 800 })
  await page.waitForTimeout(300)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
  ).toBe(false)
})
