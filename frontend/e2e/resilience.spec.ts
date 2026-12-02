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

test('all pages fit five viewport widths', async ({ page }, testInfo) => {
  test.setTimeout(120000)
  await login(page)
  for (const width of [375, 768, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    for (const route of ['today', 'tasks', 'review', 'trends']) {
      await page.goto(`/${route}`)
      await expect(page.locator('main h1')).toBeVisible()
      await expect(page.locator('.loading-state')).toHaveCount(0)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      )
      expect(overflow, `${route} overflows at ${width}px`).toBe(false)
      if (width === 375 && route === 'trends') {
        const chartFontSize = await page
          .locator('.chart-label')
          .first()
          .evaluate((element) => parseFloat(getComputedStyle(element).fontSize))
        expect(chartFontSize).toBeGreaterThanOrEqual(11)
        await expect(
          page.locator('tbody td[data-label="复盘"]').first(),
        ).toBeVisible()
      }
      if (width === 768 && route === 'tasks') {
        const overlaps = await page.locator('.task-row').evaluateAll((rows) =>
          rows.some((row) => {
            const content = row
              .querySelector('.task-row__content')
              ?.getBoundingClientRect()
            const actions = row
              .querySelector('.task-row__actions')
              ?.getBoundingClientRect()
            return (
              content &&
              actions &&
              content.left < actions.right &&
              content.right > actions.left &&
              content.top < actions.bottom &&
              content.bottom > actions.top
            )
          }),
        )
        expect(overlaps).toBe(false)
      }
      await page.screenshot({
        path: testInfo.outputPath(`${route}-${width}.png`),
        fullPage: true,
        animations: 'disabled',
      })
    }
  }
})

test('long titles wrap and keyboard dialog navigation works', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await login(page)
  const create = page.getByRole('button', { name: '新建任务' })
  await create.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('标题（必填）')).toBeFocused()
  const title = `长标题验收 ${Date.now()} ${'重要任务需要清晰换行且不能撑破布局'.repeat(8)}`
  await page.keyboard.type(title)
  await page.getByRole('button', { name: '创建任务' }).click()
  const task = page.getByRole('article').filter({ hasText: title })
  await expect(task).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
  ).toBe(false)
  await page.goto('/tasks')
  const managedTask = page.getByRole('article').filter({ hasText: title })
  await managedTask
    .locator('..')
    .getByRole('button', { name: '删除任务' })
    .click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await managedTask
    .locator('..')
    .getByRole('button', { name: '删除任务' })
    .click()
  await page.getByRole('button', { name: '永久删除' }).click()
  await expect(managedTask).toHaveCount(0)
})

test('empty, error and retry states render real API outcomes', async ({
  page,
}) => {
  await login(page)
  await page.route('**/api/tasks/today', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ overdue: [], today: [], completedToday: [] }),
    })
  })
  await page.goto('/today')
  // 今日接口全空，但任务库里还有待办：应当退而给出「下一件」，而不是三句「没有」
  await expect(page.locator('.next-up')).toBeVisible()
  await page.unroute('**/api/tasks/today')
  await page.route('**/api/tasks/today', async (route) => {
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'INTERNAL_ERROR',
        message: '验收模拟读取失败',
        details: {},
      }),
    })
  })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('验收模拟读取失败')
  await page.unroute('**/api/tasks/today')
  await page.getByRole('button', { name: '重新读取' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: '今天，先做重要的事。' }),
  ).toBeVisible()
})

test('reduced motion collapses loading animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.route('**/api/tasks/today', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await page.goto('/today')
  const skeleton = page.locator('.skeleton-line').first()
  await expect(skeleton).toBeVisible()
  const duration = await skeleton.evaluate(
    (element) => getComputedStyle(element).animationDuration,
  )
  expect(['1e-05s', '0.00001s']).toContain(duration)
})

test('task board preserves order, mobile layout and reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('/tasks')
  await expect(page.locator('.loading-state')).toHaveCount(0)
  await expect(
    page.getByRole('group', { name: '四象限任务看板' }),
  ).toBeVisible()
  expect(
    await page
      .locator('.quadrant')
      .evaluateAll((items) =>
        items.map((item) => item.getAttribute('data-quadrant')),
      ),
  ).toEqual(['Q1', 'Q2', 'Q3', 'Q4'])
  const duration = await page
    .locator('.quadrant')
    .first()
    .evaluate((element) => getComputedStyle(element).animationDuration)
  expect(['1e-05s', '0.00001s', '0s']).toContain(duration)

  await page.setViewportSize({ width: 375, height: 812 })
  const columns = await page
    .locator('.matrix')
    .evaluate((element) => getComputedStyle(element).gridTemplateColumns)
  expect(columns.split(' ')).toHaveLength(1)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
  ).toBe(false)
})
