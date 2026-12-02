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

test('sidebar collapses to a rail and remembers the choice', async ({
  page,
}) => {
  await login(page)
  await page.goto('/tasks')
  await expect(page.locator('.quadrant')).toHaveCount(4)

  const sidebar = page.locator('.sidebar')
  const expandedWidth = await sidebar.evaluate(
    (element) => element.getBoundingClientRect().width,
  )

  await page.getByRole('button', { name: '收起侧栏' }).click()
  await expect(page.locator('.app-shell')).toHaveClass(/is-collapsed/)
  await expect(page.locator('.nav__item > span').first()).toBeHidden()

  expect(expandedWidth).toBeGreaterThan(150)
  await expect
    .poll(async () =>
      sidebar.evaluate((element) =>
        Math.round(element.getBoundingClientRect().width),
      ),
    )
    .toBeLessThan(80)

  await page.getByRole('link', { name: '趋势' }).click()
  await expect(page).toHaveURL(/\/trends/)

  await page.reload()
  await expect(page.locator('.app-shell')).toHaveClass(/is-collapsed/)

  await page.keyboard.press('[')
  await expect(page.locator('.app-shell')).not.toHaveClass(/is-collapsed/)
  await expect(page.getByRole('button', { name: '收起侧栏' })).toBeVisible()
})
