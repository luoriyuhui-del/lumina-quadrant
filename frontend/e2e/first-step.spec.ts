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

test('first step is stored and shown under the title', async ({ page }) => {
  const title = `第一步验收 ${Date.now()}`
  const step = '打开文档，写下标题'

  await login(page)
  await page.goto('/tasks')
  await expect(page.locator('.quadrant')).toHaveCount(4)

  await page.getByRole('button', { name: '新建任务' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('标题（必填）').fill(title)
  await dialog.getByRole('textbox', { name: '第一步', exact: true }).fill(step)
  await dialog.getByRole('button', { name: '创建任务' }).click()

  const card = page.getByRole('article').filter({ hasText: title })
  await expect(card).toBeVisible()
  await expect(card.locator('.task-row__step')).toContainText(step)

  // 刚建的任务还没躺够，不该催
  await expect(card.locator('.stuck__bar')).toHaveCount(0)

  await card.getByRole('button', { name: `编辑 ${title}` }).click()
  await expect(
    page
      .getByRole('dialog')
      .getByRole('textbox', { name: '第一步', exact: true }),
  ).toHaveValue(step)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  await card.locator('..').getByRole('button', { name: '删除任务' }).click()
  await page.getByRole('button', { name: '永久删除' }).click()
  await expect(card).toHaveCount(0)
})
