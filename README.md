# Lumina Quadrant

一款个人使用的四象限任务管理系统。核心闭环是：

**任务分类 → 今日执行 → 每日复盘 → 趋势反馈**

它不只记录「要做什么」，还试图回答三个更难的问题：先做什么、是否在做重要的事、长期有没有变好。

## 功能

- **四象限看板**：按「重要 / 紧急」自动归入 Q1–Q4，支持鼠标、触摸、键盘三路跨象限拖拽与同列排序。
- **今日执行**：今日任务、逾期未完成、当天已完成三组视图，附「今日一句」与近七日迷你柱状图。
- **启动阻力设计**：任务可填一个「第一步」（两分钟内能开始的物理动作）；躺满 3 天会主动询问卡在哪一步；计时器以「先做 2 分钟」起步，而非一上来要求 25 分钟。
- **每日复盘**：每个自然日一份，记录做得好、问题与阻碍、明日改进，自动统计完成率与逾期数。
- **趋势反馈**：近 7 / 30 / 90 / 180 / 365 天的完成数与完成率曲线，以及 GitHub 风格的日历热力图。
- **其他**：全局快捷键、象限聚焦模式、墨色 / 纸本双主题、响应式布局与 `prefers-reduced-motion` 适配。

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | React 19、TypeScript、Vite 8、React Router、Phosphor Icons、dnd-kit |
| 后端 | Java 21、Spring Boot 4、Spring Web、Spring Security（服务端会话 + HttpOnly Cookie） |
| 持久层 | MyBatis-Plus、MySQL 8、Flyway 版本化迁移 |
| 测试 | JUnit 5、Vitest、Testing Library、Playwright |

## 快速开始

### 前置条件

- JDK 21、Node.js 20+、pnpm
- 本地 MySQL 8（默认库名 `lumina_quadrant`，首次启动自动建库）

### 1. 后端

```bash
cd backend
# 首次启动需要一个所有者账号：密码会用 BCrypt 存库，不会以明文保存
export OWNER_USERNAME=your_username
export OWNER_PASSWORD=your_password
bash run.sh          # http://localhost:8082
```

> `run.sh` 显式传入 `--server.port=8082`：某些运行环境会注入 `SERVER__PORT` 并覆盖配置文件里的端口，命令行参数优先级最高。

### 2. 前端

```bash
cd frontend
pnpm install
pnpm dev             # http://localhost:5174
```

Vite 已把 `/api` 与 `/actuator` 代理到 `http://localhost:8082`。

## 环境变量

复制 `backend/.env.example` 为 `backend/.env` 并按需填写（`.env` 不入库）：

| 变量 | 说明 | 默认值 |
|---|---|---|
| `DB_URL` | JDBC 连接串 | `jdbc:mysql://127.0.0.1:3306/lumina_quadrant...` |
| `DB_USERNAME` | 数据库用户名 | `root` |
| `DB_PASSWORD` | 数据库密码 | 空 |
| `OWNER_USERNAME` | 首次启动创建的所有者账号 | 空 |
| `OWNER_PASSWORD` | 所有者账号密码（BCrypt 存库） | 空 |
| `SESSION_COOKIE_SECURE` | 公网 HTTPS 部署时置为 `true` | `false` |

> 生产部署务必通过环境变量覆盖数据库账号与所有者密码，不要沿用本地默认值。

## 测试

```bash
cd backend && ./mvnw verify                     # 后端单元测试 + Spotless 格式校验
cd frontend && pnpm test && pnpm lint           # 前端单元测试 + 静态检查
```

端到端测试需要另建测试账号，仓库中不保存任何凭据：

```bash
cd frontend
cp .env.e2e.example .env.e2e    # 填入 E2E_USERNAME / E2E_PASSWORD（.env.e2e 不入库）
pnpm test:e2e
```

> 注意：E2E 会真实写入所连接的数据库。建议为测试单独准备数据库或账号，避免污染日常数据。

## 目录结构

```
backend/         Spring Boot 服务（auth / task / review / statistics 模块）
frontend/        React SPA（页面、组件、API 客户端、E2E）
design-system/   设计令牌与版式基线
docs/            开发文档
```

## 开发约定

接口约定：新建返回 `201`、删除 `204`、校验失败 `400`、未登录 `401`、非法状态转换 `409`、资源不存在或越权 `404`；错误体统一为 `code` / `message` / `details`。

时间处理：业务日期统一按 `Asia/Shanghai` 计算，时间戳以 ISO 8601 传输，数据库保存 UTC。

更多实现细节见 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)。
