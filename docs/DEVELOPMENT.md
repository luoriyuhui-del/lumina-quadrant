# 开发说明（DEVELOPMENT）

本文补充 [README.md](../README.md) 与 [ARCHITECTURE.md](ARCHITECTURE.md) 未展开的实现约定、接口规范与本地开发注意事项。内部协作工作笔记不随公开仓库提交。

---

## 1. 后端模块划分（`com.luminaquadrant`）

| 包 | 职责 |
|---|---|
| `auth` | 多用户注册 / 登录、所有者账号初始化、一键隔离 Demo 沙盒与定时清理、Web 纯 `HttpOnly` Cookie（`lumina_access_token`）+ 小程序 `Bearer` 无状态 Redis Token 单轨鉴权（`SessionCreationPolicy.STATELESS`） |
| `dashboard` | 今日工作台 BFF 聚合接口（`GET /api/dashboard/today`），合并今日任务、近 7 日趋势、昨日复盘、休整态与晨间简报 |
| `task` | 任务 CRUD、批量创建、四象限实时推导、状态流转（含 Reopen）、顺延计数、重复任务补生成、标题质量校验（`TaskTitleValidator`） |
| `restday` | 今日休整模式（幂等 Upsert + 并发 `DuplicateKeyException` 自动恢复） |
| `focus` | 2 分钟起步与专注会话持久化（`POST /api/focus-sessions`、`GET /api/focus-sessions/summary`） |
| `review` | 每日复盘与每周复盘（`GET/PUT /api/reviews/daily/{date}`、`GET/PUT /api/reviews/weekly/{weekStart}`） |
| `statistics` | 每日统计口径、趋势聚合（7/30/90/180/365 天）、四象限完成分布与热力图数据 |
| `sync` | Java 21 虚拟线程 SSE + Redis Pub/Sub 跨端实时同步与本端回声去重（`GET /api/sync/events`、`/api/sync/status`） |
| `ai` | OpenAI 兼容协议客户端、启发式降级引擎、分段流式路由、用户级限流、虚拟线程 SSE 与调用审计 |
| `common` | 统一响应信封 `ApiResponse<T>`、`ErrorCode` 枚举、`TraceIdFilter`、`ApiResponseAdvice`、`GlobalExceptionHandler`、`SlowEndpointLoggingAspect`、`IdempotencyService` |
| `config` | 时间源、无状态安全过滤链与 CORS、Jackson 3 序列化等基础设施 |

---

## 2. 客户端目录分层

### Web 桌面工作台（`frontend/`，统一 `@/*` 路径别名）
- `src/layouts`：全局壳层 `AppShell`（含独立 `.main-scroll` 滚动容器）与路由守卫 `ProtectedRoute`
- `src/contexts`：按域分目录的上下文模块（`auth/`、`motion/`），每个模块对外暴露单一 `index.ts`
- `src/hooks`：通用数据加载与 SWR 缓存 Hook（`useAsyncData`）
- `src/stores`：轻量状态与缓存存储（`queryCache`、`toast`、`ambient`、`focusSession`）
- `src/services`：跨标签页鉴权同步（`authSync`）、离线速记队列（`offlineOutbox`）、SSE 实时同步（`realtimeSync`）、语音采集与资源预加载恢复
- `src/lib`：日期、四象限、导出（`.ics` / `.md`）、标题校验（`taskValidation`）与节流工具
- `src/api`：REST 类型、统一解包 `ApiResponse<T>` + 幂等键封装与 SSE 流式客户端
- `src/components`：核心 UI 组件（含 `AiStatusPopover`、`ErrorBoundary`、`EditorialBreadcrumb`、`ToastViewport`、`TaskElapsedBadge`、`EyeCareNotice` 等 `*.module.css` CSS Modules 作用域隔离）
- `src/pages`：`LoginPage`、`TodayPage`、`TasksPage`、`ReviewPage`、`TrendsPage`
- `src/styles`：23 个分层样式文件（`tokens.css`、`base.css`、`primitives.css`、`tooltip.css`、`motion.css`、`responsive.css` 与各业务域样式），无单一巨型 CSS 文件

### 微信小程序端（`miniprogram/`）
- `src/api`：`http.ts`（`Bearer` 令牌与自动鉴权）、`stream.ts`（跨端 SSE + 跨分片 UTF-8 安全解码）、`lumina.ts`
- `src/stores`：Pinia 状态管理（`auth`、`tasks`、`ui`）
- `src/components`：`TopNavBar`（含 `#ifdef MP-WEIXIN` 微信胶囊安全避让）、`CustomTabBar`、`TaskCard`、`QuickCaptureSheet`、`StuckCoachSheet`、`QuadrantPickerSheet`、`ProfileSheet`
- `src/pages`：`today`、`quadrant`、`review`、`trends`、`focus`、`login`
- `src/styles`：`tokens.scss`（`page, :root` 清透 Bento + `.theme-dark` 深海暗色）与 `global.scss`

---

## 3. 核心业务规则与状态机

### 任务状态机
状态为 `TODO`、`IN_PROGRESS`、`COMPLETED`、`CANCELLED` 四态：
- `TODO`：可开始、直接完成、取消或顺延
- `IN_PROGRESS`：可停止（`POST /api/tasks/{id}/stop` 退回 `TODO`）、完成、取消或顺延
- `COMPLETED` / `CANCELLED`：可通过 `POST /api/tasks/{id}/reopen` 恢复回 `TODO`
- **重复任务滚动**：所有 `GET` 查询保持纯只读无副作用；重复任务由每日 `00:02`（`Asia/Shanghai`）定时任务、登录/Demo 初始化以及显式接口 `POST /api/tasks/recurring/roll` 触发滚动。
- **统计与热力图**：趋势页通过 `GET /api/statistics/trends?days=7|30|90` 获取区间统计，过去一年热力图走轻量专用接口 `GET /api/statistics/heatmap?days=365`。

状态变更使用携带原状态的条件更新实现乐观并发控制，重复或非法流转返回 `409`；所有资源按当前登录 `user_id` 隔离，越权返回 `404`。

### 四象限推导
象限不落库，由「重要（`important`）/ 紧急（`urgent`）」实时推导：
- `Q1`：重要且紧急
- `Q2`：重要但不紧急
- `Q3`：不重要但紧急
- `Q4`：不重要且不紧急

### 统计与复盘口径
- **计划数**：当日计划的非取消任务数。
- **完成数**：按任务实际完成日（`Asia/Shanghai`）归属，而非计划日。
- **完成率**：当日已完成数 / 非取消计划数；分母为 `0` 时返回 `null`，前端不渲染 `NaN`。
- **逾期数**：按查询时刻仍活跃且 `planned_date` 早于统计日的任务计算，不虚构历史快照。
- **停滞检测**：活跃任务创建满 3 天或 `postpone_count >= 2` 即标记为卡壳候选，可召唤 AI 拖延急救教练。

---

## 4. 数据库迁移与环境隔离约定

- Flyway 脚本位于 `backend/src/main/resources/db/migration`（当前已至 `V9`）。
- **绝不修改已执行的历史迁移脚本**；任何字段或索引变更一律新增下一个版本号脚本。
- **本地开发端口基线**：
  - `lumina-mysql`：`127.0.0.1:3308`（默认库 `lumina_quadrant`）
  - `lumina-redis`：`127.0.0.1:16380`
  - 后端 API：`8082`（启动请显式传 `--server.port=8082` 防止环境变量覆盖）
  - Web 前端：`5174`（`strictPort: true`）
  - 小程序 H5 预览：`5175`
- **环境变量优先级**：`application.yml` 支持从 `backend/.env` 导入配置，并优先读取 `LUMINA_*` 前缀（如 `LUMINA_DB_PASSWORD`），避免被宿主机全局 `DB_PASSWORD` 污染。

---

## 5. AI Prompt 与限流约定

- Prompt 模板集中存放于 `backend/src/main/resources/prompts/`（`capture-parse.md`、`task-unstuck.md`、`review-daily.md`、`review-weekly.md`），便于独立版本化迭代。
- `OpenAiCompatibleClient` 自动清洗模型输出的 Markdown JSON 代码围栏，并在上游不支持 `response_format` 返回 `400` 时自动降级重试。
- `AiRateLimiter` 基于 **Redis `ZSET` + 原子 Lua 脚本**（`lumina:ai:rl:{userId}`）实现分布式小时级滑动窗口限流，超限返回 `429`；`AuthTokenService` 将小程序 Bearer Token 持久化至 Redis（`lumina:auth:token:{token}`，7 天 TTL + 登出主动吊销）。两者均支持 `LUMINA_REDIS_ENABLED=false` 开关及 Redis 短时不可用时自动降级回内存模式，保障单测零外部依赖与线上防雪崩。

---

## 6. 测试与微信小程序构建指南

| 层 | 命令 | 说明 |
|---|---|---|
| 后端全量验证 | `cd backend && ./mvnw verify` | 单元/集成测试（123 项，含 Mock AI / SSE / 无状态 Cookie & Bearer 鉴权 / 幂等 / 分页与热力图）+ JaCoCo 报告与覆盖率门禁 + Spotless 格式检查 |
| Web 前端验证 | `cd frontend && corepack pnpm lint && corepack pnpm test:coverage && corepack pnpm build` | ESLint、Vitest + Testing Library + V8 覆盖率门禁（25 文件 / 76 项）、TypeScript + Vite 构建 |
| Web E2E（可选） | `cd frontend && corepack pnpm test:e2e` | Playwright 端到端测试（建议连接独立测试库，需配置 `.env.e2e`） |
| 小程序校验与构建 | `cd miniprogram && corepack pnpm type-check && corepack pnpm build:mp-weixin` | `vue-tsc` 静态检查 + 编译微信小程序原生目录 `dist/build/mp-weixin` |
| 生产镜像验证 | `docker compose -f docker-compose.prod.yml config -q && docker compose -f docker-compose.prod.yml build` | 多阶段后端/前端容器镜像校验与构建 |

### 实测测试覆盖率与 CI 门禁基线（2026-12-09）
CI（`.github/workflows/ci.yml`）在每次 `push` / `pull_request` 时强制执行覆盖率门禁，低于阈值直接阻断合并：

| 模块 | 工具与报告路径 | 测试规模 | 实测覆盖率 | CI 强制门禁阈值 |
|---|---|---|---|---|
| 后端（`backend/`） | JaCoCo 0.8.13（`backend/target/site/jacoco/`） | 111 passed | Line **77.30%**（3,385/4,379） · Instruction **78.74%** · Branch **58.35%** · Method **83.12%** · Class **98.51%** | Line ≥ **72%** · Instruction ≥ **74%** · Branch ≥ **54%** |
| Web 前端（`frontend/`） | Vitest V8（`frontend/coverage/`） | 23 files / 67 passed | Lines **63.93%**（2,143/3,352） · Statements **61.70%** · Functions **61.62%** · Branches **54.69%** | Lines ≥ **60%** · Statements ≥ **58%** · Functions ≥ **58%** · Branches ≥ **50%** |

### 微信小程序真机 / 开发者工具注意事项
1. `miniprogram/src/styles/tokens.scss` 同时声明 `page, :root`，确保微信 WXSS 能正确解析 CSS 变量。
2. 微信原生编译产物位于 `miniprogram/dist/build/mp-weixin`；生产构建强制要求配置 `VITE_API_BASE_URL`（HTTPS 后端域名），否则构建脚本将主动阻断，避免上线包误连 `127.0.0.1`。
3. 真机调试或上线前，请在微信小程序后台配置后端 HTTPS 合法域名，替换 `miniprogram/src/manifest.json` 中的 `mp-weixin.appid`，并配置 `miniprogram/.env.production`。
