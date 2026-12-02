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

test('today page pairs tasks with a review sidebar', async ({ page }) => {
  await login(page)
  await page.goto('/today')
  await expect(page.locator('.today-layout')).toBeVisible()

  const aside = page.locator('.today-aside')
  await expect(aside).toBeVisible()
  await expect(aside.locator('.aside-quote')).not.toBeEmpty()

  const columns = await page
    .locator('.today-layout')
    .evaluate((element) => getComputedStyle(element).gridTemplateColumns)
  expect(columns.split(' ')).toHaveLength(2)

  await page.setViewportSize({ width: 900, height: 900 })
  await expect(aside).toHaveCSS('position', 'static')
  const stacked = await page
    .locator('.today-layout')
    .evaluate((element) => getComputedStyle(element).gridTemplateColumns)
  expect(stacked.split(' ')).toHaveLength(1)

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(overflow).toBe(false)
})
