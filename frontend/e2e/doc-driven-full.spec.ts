import { expect, test, type Page } from '@playwright/test'

/**
 * 文档驱动全链路端到端测试套件（依据 docs/obsidian-vault/01-需求文档/02-功能需求清单-PRD.md
 * 与 03-用户旅程与演示脚本.md）：
 *
 * - 严格禁用任何 page.route() Mock，全程走真实前端 + 真实后端 + 真实 MySQL 8 + 真实 Redis 7；
 * - 按页面业务域拆分为 4 个独立测试用例 + 共享 Demo 沙盒 Fixture，失败时一眼精准定位故障域。
 */
interface ErrorTracker {
  assertClean: () => void
}

function attachErrorTracker(page: Page): ErrorTracker {
  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  const serverErrors: string[] = []

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text()
      // 未登录访问 /login 与登出后强访 /today 探测 /api/auth/me 预期返回 401，属正常鉴权守卫行为
      if (text.includes('status of 401 (Unauthorized)')) return
      consoleErrors.push(text)
    }
  })
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('response', (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`)
    }
  })

  return {
    assertClean: () => {
      expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([])
      expect(serverErrors, `Unexpected 5xx responses: ${serverErrors.join('; ')}`).toEqual([])
      expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('; ')}`).toEqual([])
    },
  }
}

async function enterDemoWorkspace(page: Page) {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: '把重要的事，留在今天。' })).toBeVisible()
  await page.getByRole('button', { name: '一键进入演示工作台' }).click()
  await expect(page).toHaveURL(/\/today/, { timeout: 15000 })
}

test.describe('Document-driven full-stack E2E suite (Zero Mock)', () => {
  test('1. Today workspace: one-click Demo, live sync indicator, and AI morning briefing', async ({
    page,
  }) => {
    const tracker = attachErrorTracker(page)

    await enterDemoWorkspace(page)
    await expect(page.getByText('演示空间')).toBeVisible()
    await expect(page.locator('.sync-dot--connected')).toBeVisible({ timeout: 10000 })

    const genBriefingBtn = page.getByRole('button', { name: '生成简报' })
    if (await genBriefingBtn.isVisible()) {
      await genBriefingBtn.click()
      await expect(page.locator('.briefing-card__headline')).toBeVisible({ timeout: 15000 })
    }

    tracker.assertClean()
  })

  test('2. Tasks board: AI capture batch, stuck coach, createdAt guard, FocusTimer lifecycle, and view switch', async ({
    page,
  }) => {
    const tracker = attachErrorTracker(page)

    await enterDemoWorkspace(page)
    await page.getByRole('link', { name: '任务', exact: true }).click()
    await expect(page).toHaveURL(/\/tasks/)
    await expect(page.locator('.quadrant')).toHaveCount(4)

    // PRD Step 2: AI 自然语言拆解并批量入格
    const aiToggleBtn = page.locator('.capture__mode-toggle')
    await aiToggleBtn.click()
    const captureInput = page.locator('.capture__input')
    await captureInput.fill(
      '明晚前要把项目架构文档补完发评审，这周抽空重做一下趋势页图表，另外顺便给快递站取个包裹',
    )
    await captureInput.press('Enter')

    const preview = page.getByRole('region', { name: 'AI 任务拆解预览' })
    await expect(preview).toBeVisible({ timeout: 15000 })
    await preview.getByRole('button', { name: /确认入格/ }).click()
    await expect(preview).toHaveCount(0, { timeout: 15000 })

    // PRD Step 3a: 拖延急救拆解（StuckPrompt）
    const stuckTrigger = page.locator('.stuck__bar').first()
    if (await stuckTrigger.isVisible({ timeout: 5000 }).catch(() => false)) {
      await stuckTrigger.click()
      await page.getByRole('button', { name: 'AI 帮我拆解' }).click()
      const coachGroup = page.getByRole('group', { name: '卡住自诊与 AI 拆解' })
      await expect(coachGroup).toBeVisible({ timeout: 15000 })
      const firstCandidate = coachGroup.locator('.stuck__step-btn, .expand-stack__item').first()
      if (await firstCandidate.isVisible({ timeout: 5000 }).catch(() => false)) {
        await firstCandidate.click()
      }
    }

    // PRD Step 3b: 新建任务无 20800 天误报 + FocusTimer 闲置退出不误计 + 启动倒计时/回到看板/完成/重新打开
    const focusTitle = `端到端专注验收 ${Date.now()}`
    if ((await aiToggleBtn.getAttribute('aria-pressed')) === 'true') {
      await aiToggleBtn.click()
    }
    await captureInput.fill(focusTitle)
    await captureInput.press('Enter')

    const createdCard = page.getByRole('article').filter({ hasText: focusTitle })
    await expect(createdCard).toBeVisible({ timeout: 10000 })
    await expect(createdCard.locator('.stuck__bar')).toHaveCount(0)

    const startBtn = createdCard.locator('button').filter({ hasText: '开始' }).first()
    const stopBtn = createdCard.locator('button').filter({ hasText: '停止' }).first()
    await startBtn.click()

    const timer = page.locator('.focus-timer')
    await expect(timer).toBeVisible({ timeout: 5000 })
    await page.keyboard.press('Escape')
    await expect(timer).toHaveCount(0)
    await expect(startBtn).toBeVisible()
    await expect(stopBtn).toHaveCount(0)

    await startBtn.click()
    await expect(timer).toBeVisible()
    await timer.getByRole('button', { name: '先做 2 分钟' }).click()
    await expect(timer.locator('.focus-timer__clock')).not.toHaveText('02:00', {
      timeout: 5000,
    })
    await timer.getByRole('button', { name: '回到看板' }).click()
    await expect(timer).toHaveCount(0)
    await expect(stopBtn).toBeVisible()

    await createdCard.getByRole('button', { name: '完成', exact: true }).click()
    await expect(createdCard.getByRole('button', { name: '重新打开', exact: true })).toBeVisible({
      timeout: 10000,
    })
    await createdCard.getByRole('button', { name: '重新打开', exact: true }).click()
    await expect(startBtn).toBeVisible({ timeout: 10000 })

    // 网格 <-> 列表 视图切换
    await page.locator('.view-switch__btn').filter({ hasText: '列表' }).click()
    await expect(page.getByRole('region', { name: '四象限优先级列表' })).toBeVisible()
    await page.locator('.view-switch__btn').filter({ hasText: '网格' }).click()
    await expect(page.locator('.matrix')).toBeVisible()

    tracker.assertClean()
  })

  test('3. Review page: daily & weekly SSE AI streaming drafts and persistence', async ({
    page,
  }) => {
    const tracker = attachErrorTracker(page)

    await enterDemoWorkspace(page)
    await page.getByRole('link', { name: '复盘', exact: true }).click()
    await expect(page).toHaveURL(/\/review/)

    await page.getByRole('button', { name: 'AI 生成今日复盘草稿' }).click()
    await expect(page.getByText(/模型：/)).toBeVisible({ timeout: 20000 })

    await page.getByLabel('做得好').fill('完成全栈零 Mock 集成测试与文档驱动端到端验收')
    await page.getByRole('button', { name: '保存复盘' }).click()
    await expect(page.getByText(/复盘已保存|自动保存/)).toBeVisible({ timeout: 10000 })

    await page
      .getByRole('tab', { name: /每周复盘/ })
      .or(page.getByRole('button', { name: /每周复盘/ }))
      .first()
      .click()
    await expect(page).toHaveURL(/mode=weekly/)
    await page.getByRole('button', { name: 'AI 生成本周复盘草稿' }).click()
    await expect(page.getByText(/模型：/)).toBeVisible({ timeout: 20000 })

    tracker.assertClean()
  })

  test('4. Trends, shell controls, mobile viewport zero-overflow, and logout auth guard', async ({
    page,
  }) => {
    const tracker = attachErrorTracker(page)

    await enterDemoWorkspace(page)
    await page.getByRole('link', { name: '趋势', exact: true }).click()
    await expect(page).toHaveURL(/\/trends/)
    await expect(page.getByRole('heading', { name: '过去一年' })).toBeVisible()
    await expect(page.getByRole('heading', { name: /四象限完成分布/ })).toBeVisible()

    await page.getByRole('button', { name: '近 30 天' }).click()
    await expect(page).toHaveURL(/days=30/)
    await page.getByRole('button', { name: '近 90 天' }).click()
    await expect(page).toHaveURL(/days=90/)

    // 侧栏收展 & 墨色/纸本双主题切换
    await page.getByRole('button', { name: '收起侧栏' }).click()
    await expect(page.locator('.app-shell.is-collapsed')).toBeVisible()
    await page.getByRole('button', { name: '展开侧栏' }).click()

    const initialTheme = await page.evaluate(() => document.documentElement.dataset.theme ?? 'dark')
    await page.getByRole('button', { name: /切换到(纸本|墨色)主题/ }).click()
    const nextTheme = await page.evaluate(() => document.documentElement.dataset.theme ?? 'dark')
    expect(nextTheme).not.toBe(initialTheme)

    // 移动端 375x812 视口零横向溢出
    await page.setViewportSize({ width: 375, height: 812 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    )
    expect(overflow).toBe(false)
    await page.setViewportSize({ width: 1280, height: 800 })

    // 退出登录 -> 服务端吊销 -> 访问 /today 被守卫重定向回 /login
    await page.locator('button[aria-label*="退出登录"], button:has-text("退出")').first().click()
    await expect(page).toHaveURL(/\/login/, { timeout: 10000 })
    await page.goto('/today')
    await expect(page).toHaveURL(/\/login/, { timeout: 10000 })

    tracker.assertClean()
  })
})
