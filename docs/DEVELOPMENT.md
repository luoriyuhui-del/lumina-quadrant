# 开发说明

本文补充 README 未展开的实现约定。内部的阶段性工作笔记不随仓库公开。

## 模块划分

后端按业务域分包（`com.luminaquadrant`）：

| 包 | 职责 |
|---|---|
| `auth` | 单用户登录、会话、所有者账号初始化 |
| `task` | 任务 CRUD、四象限推导、状态流转、顺延、重复任务补生成 |
| `review` | 每日复盘 |
| `statistics` | 每日统计口径与趋势聚合 |
| `common` | 统一错误体、`ApiException`、`@RestControllerAdvice` |
| `config` | 时间、安全、序列化等基础设施 |

前端按职责分层：`src/app`（路由、认证上下文、异步状态）、`src/api`（类型与客户端）、`src/components`、`src/pages`、`src/styles`。

## 任务状态机

状态为 `TODO`、`IN_PROGRESS`、`COMPLETED`、`CANCELLED` 四态。

- `TODO` 可开始、直接完成、取消或顺延
- `IN_PROGRESS` 可完成、取消或顺延
- `COMPLETED` / `CANCELLED` 为终态，第一版不支持恢复

状态动作使用**携带原状态的条件更新**（`UPDATE ... WHERE id = ? AND status = ?`）实现乐观并发控制，重复或越权流转返回 `409`。所有查询强制绑定当前用户，越权资源按 `404` 处理（不泄露资源是否存在）。

## 四象限

象限不落库，由「重要 / 紧急」两个布尔属性实时推导：

| 象限 | 含义 |
|---|---|
| Q1 | 重要且紧急 |
| Q2 | 重要但不紧急 |
| Q3 | 不重要但紧急 |
| Q4 | 不重要且不紧急 |

## 统计口径

- 计划数：当日计划的任务数，**排除已取消**。
- 完成数：按任务**实际完成日**归属，而非计划日。
- 完成率：该计划日期的当前已完成数 / 非取消计划数。
- 分母为 0 时比率返回 `null`，前端不渲染 `NaN`。
- 趋势一次查询 + 内存聚合，不逐日打库。
- 逾期数按**查询时**仍活跃且计划日期早于统计日的任务计算，不虚构历史快照。

## 时间与日期

- 业务日期一律按 `Asia/Shanghai` 计算日界。
- 传输使用 ISO 8601 时间戳，数据库保存 UTC。
- JDBC 连接串需显式设置 `connectionTimeZone=Asia/Shanghai`；驱动时区与库时区不一致会导致全部时间戳偏移。

## 数据库迁移

Flyway 管理，脚本位于 `backend/src/main/resources/db/migration`。

- 新增字段或索引一律新增迁移文件，不修改已执行的历史脚本。
- 涉及唯一约束的迁移需先清理冲突数据，否则索引建不起来。
- 重复任务通过 `series_key` + `(user_id, series_key, planned_date)` 唯一索引保证同一天只补生成一次；并发补生成捕获 `DuplicateKeyException` 后静默退出。

## 测试

| 层 | 工具 | 说明 |
|---|---|---|
| 后端单元 / 集成 | JUnit 5 | 覆盖状态转换、统计口径、时区日界、统一错误体 |
| 前端单元 | Vitest + Testing Library | Store、工具函数、关键组件 |
| 端到端 | Playwright | 核心流程、移动导航、五档屏宽、键盘操作、`prefers-reduced-motion`、空态 / 错误态 / 重试 |

端到端测试会真实写入数据库，**建议使用独立测试库或独立账号**，避免污染日常数据。

## 前端构建注意

- 端口固定 `5174` 且 `strictPort: true`，被占用时直接失败而不是静默换端口。
- 若需通过 `127.0.0.1` 访问（部分测试脚本会硬编码该地址），需在 `vite.config.ts` 的 `server` 中显式设置 `host`，否则 Vite 可能只监听 IPv6 回环。
