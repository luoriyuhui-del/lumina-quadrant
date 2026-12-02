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

async function createTask(page: Page, title: string, quadrant = 'Q2') {
  await page.goto('/tasks')
  await page.getByRole('button', { name: `在 ${quadrant} 创建任务` }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('标题（必填）').fill(title)
  await dialog.getByRole('button', { name: '创建任务' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(
    page.getByRole('article').filter({ hasText: title }),
  ).toBeVisible()
}

async function deleteTask(page: Page, title: string) {
  const task = page.getByRole('article').filter({ hasText: title })
  await task.locator('..').getByRole('button', { name: '删除任务' }).click()
  await page.getByRole('button', { name: '永久删除' }).click()
  await expect(task).toHaveCount(0)
}

test('complete drawer fields round trip and alternative quadrant move', async ({
  page,
}) => {
  await login(page)
  await page.goto('/tasks')
  const title = `看板完整验收 ${Date.now()}`
  await page.getByRole('button', { name: '在 Q2 创建任务' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('标题（必填）').fill(title)
  await dialog.getByLabel('预计耗时（分钟）').fill('45')
  await dialog.getByLabel('重复').selectOption('weekly')
  await dialog.getByLabel('截止日期').selectOption('exact')
  await dialog.getByLabel('精确日期').fill('2026-10-29')
  await dialog.getByLabel('具体时间（可选）').fill('12:00')
  await dialog.getByLabel('提醒').selectOption('30m')
  await dialog.getByRole('button', { name: '添加子任务' }).click()
  await dialog.getByLabel('子任务 1 标题').fill('第一步')
  await dialog.getByLabel('标签').fill('看板，验收')
  await dialog.getByRole('button', { name: '创建任务' }).click()
  await expect(dialog).toHaveCount(0)

  // 默认视图只看今天，而这条被设成了 10-29：展开筛选、清掉日期再断言
  await page.getByRole('button', { name: /筛选/ }).click()
  await page.getByRole('button', { name: '清除筛选' }).click()
  const task = page.getByRole('article').filter({ hasText: title })
  await expect(task.getByText('45 分钟')).toBeVisible()
  await expect(task.getByText('子任务 0/1')).toBeVisible()
  await expect(task.getByText('看板', { exact: true })).toBeVisible()
  await task.getByRole('button', { name: `编辑 ${title}` }).click()
  await expect(dialog.getByLabel('重复')).toHaveValue('weekly')
  await expect(dialog.getByLabel('提醒')).toHaveValue('30m')
  await expect(dialog.getByLabel('精确日期')).toHaveValue('2026-10-29')
  await expect(dialog.getByLabel('具体时间（可选）')).toHaveValue('12:00')
  await dialog.getByLabel('完成子任务 1').check()
  await dialog.getByRole('button', { name: '保存修改' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(task.getByText('子任务 1/1')).toBeVisible()

  await task.getByLabel(`移动 ${title} 到象限`).selectOption('Q1')
  const target = page.locator('.quadrant[data-quadrant="Q1"]')
  await expect(
    target.getByRole('article').filter({ hasText: title }),
  ).toBeVisible()
  await deleteTask(page, title)
})

test('pointer drag and keyboard sorting update the board', async ({ page }) => {
  await login(page)
  const suffix = Date.now()
  const first = `拖放验收 A ${suffix}`
  const second = `拖放验收 B ${suffix}`
  await createTask(page, first)
  await createTask(page, second)

  const sourceHandle = page.getByRole('button', { name: `拖动 ${first}` })
  await sourceHandle.scrollIntoViewIfNeeded()
  const source = await sourceHandle.boundingBox()
  // 落在 Q1 表头上：表头本身不是拖放目标，落点始终命中整列，
  // 不会因为这一格里已经有多少张任务卡而改变判定。
  const target = await page
    .locator('.quadrant[data-quadrant="Q1"]')
    .boundingBox()
  if (!source || !target) throw new Error('Drag bounds unavailable')
  await page.mouse.move(
    source.x + source.width / 2,
    source.y + source.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(target.x + target.width / 2, target.y + 22, {
    steps: 16,
  })
  const q1 = page.locator('.quadrant[data-quadrant="Q1"]')
  await expect(page.locator('body')).toHaveAttribute('data-dragging', 'true')
  await expect(q1).toHaveClass(/quadrant--over/)
  await page.mouse.up()
  await expect(q1.getByRole('article').filter({ hasText: first })).toBeVisible()

  const moved = q1.getByRole('article').filter({ hasText: first })
  await moved.getByLabel(`移动 ${first} 到象限`).selectOption('Q2')
  const q2 = page.locator('.quadrant[data-quadrant="Q2"]')
  const secondHandle = q2.getByRole('button', { name: `拖动 ${second}` })
  await secondHandle.focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Space')
  await expect
    .poll(async () => {
      const titles = await q2.locator('article h3').allTextContents()
      return titles.indexOf(second) < titles.indexOf(first)
    })
    .toBe(true)

  await deleteTask(page, first)
  await deleteTask(page, second)
})

test('failed move rolls back and reports an error', async ({ page }) => {
  await login(page)
  const title = `移动失败验收 ${Date.now()}`
  await createTask(page, title)
  await page.route('**/api/tasks/*/move', async (route) => {
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'INTERNAL_ERROR',
        message: '模拟移动失败',
        details: {},
      }),
    })
  })
  const task = page.getByRole('article').filter({ hasText: title })
  await task.getByLabel(`移动 ${title} 到象限`).selectOption('Q1')
  await expect(page.getByRole('alert')).toContainText('模拟移动失败')
  const q2 = page.locator('.quadrant[data-quadrant="Q2"]')
  await expect(q2.getByRole('article').filter({ hasText: title })).toBeVisible()
  await page.unroute('**/api/tasks/*/move')
  await deleteTask(page, title)
})

test('quadrant task lists scroll independently', async ({ page }) => {
  await login(page)
  const tasks = Array.from({ length: 24 }, (_, index) => ({
    id: 1000 + index,
    title: `滚动验收 ${index + 1}`,
    notes: null,
    important: true,
    urgent: false,
    quadrant: 'Q2',
    plannedDate: null,
    repeat: { freq: 'never', rrule: null },
    subtasks: [],
    estimateMinutes: null,
    reminder: { preset: 'off', minutesBefore: null, notifyAt: null },
    due: { preset: 'none', date: null, at: null },
    tags: [],
    dependsOn: [],
    order: (index + 1) * 1024,
    status: 'TODO',
    startedAt: null,
    completedAt: null,
    createdAt: '2026-10-28T00:00:00Z',
    updatedAt: '2026-10-28T00:00:00Z',
  }))
  await page.route('**/api/tasks?*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(tasks),
    })
  })
  await page.goto('/tasks')
  const content = page.locator(
    '.quadrant[data-quadrant="Q2"] .quadrant__content',
  )
  await expect(
    content.getByRole('heading', { name: '滚动验收 24', exact: true }),
  ).toBeAttached()
  const dimensions = await content.evaluate((element) => ({
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  }))
  expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight)
  await content.evaluate((element) => {
    element.scrollTop = 240
  })
  expect(
    await content.evaluate((element) => element.scrollTop),
  ).toBeGreaterThan(0)
})
