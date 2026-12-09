# Lumina Quadrant 2.0

[![CI](https://github.com/luoriyuhui-del/lumina-quadrant/actions/workflows/ci.yml/badge.svg)](https://github.com/luoriyuhui-del/lumina-quadrant/actions/workflows/ci.yml)

**一款融合 AI 大模型与「低启动阻力」设计哲学的全栈四象限个人效能工作台**（Web 桌面工作台 + 微信小程序双端独立设计）。

> 核心闭环：**自然语言捕获与分象限 → 2 分钟低阻力执行 → AI 每日 / 每周复盘 → 长期趋势反馈**

它不只记录「要做什么」，更致力于解决个人效能管理中最棘手的三个问题：**先做什么、拖延卡壳怎么破冰、长期是否在做真正重要的事**。

---

## 核心特性矩阵

### 1. 双端独立设计语言（共享同一套后端与数据模型）

| 端 | 技术栈 | 设计美学 | 专属交互体验 |
|---|---|---|---|
| **Web 桌面工作台** (`frontend/`) | React 19、TypeScript、Vite 8、dnd-kit、Phosphor Icons | **墨色 / 纸本编辑部（Ink / Paper Editorial）** + 纸页眉批 AI 视觉 | 全局快捷键、三路跨象限拖拽（鼠标/触摸/键盘）、象限聚焦模式、日/周复盘分栏 |
| **微信小程序端** (`miniprogram/`) | uni-app (Vue 3 + TS + Vite)、Wot Design Uni、Pinia | **清透 Bento 模块化卡片** + Soft Aurora 柔雾 AI 胶囊（含深海暗色） | 悬浮 4 Tab + 中央凸起 `+ AI 闪念`、2×2 Bento 迷你矩阵、左滑快捷操作、微信胶囊安全避让 |

### 2. AI 大模型三大效能闭环（零厂商绑定 + 零 Key 可演示）

- **AI 闪念捕获与智能分象限**：输入一段口语或杂乱想法（如「明晚前把文档发评审，另外预约牙医」），AI 自动拆分为结构化任务，预判四象限与日期，并生成 2 分钟可执行「第一步」与子任务，确认后批量入格。
- **AI 拖延急救教练**：任务停留 ≥ 3 天或顺延 ≥ 2 次时自动触发，诊断卡点类型，给出 3 个 2 分钟微小起步动作与战略建议（继续拆小 / 降级象限 / 顺延 / 果断取消）。
- **AI 每日 / 每周流式复盘**：基于真实完成数、逾期数、四象限分布与专注时长，通过 SSE 逐字流式生成「做得好 / 阻塞点 / 明日或下周改进」复盘草稿，支持安全追加/替换，以及建议行动一键转为待办任务。
- **零厂商绑定与降级引擎**：统一接入 OpenAI 兼容协议（自由切换 DeepSeek、通义千问、智谱、OpenAI 或本地 Ollama）；未配置 `LUMINA_AI_API_KEY` 时自动切换内置启发式演示引擎，零门槛体验全部交互流程。

### 3. 工程级全栈亮点

- **多用户 + 一键隔离 Demo 沙盒**：支持标准注册/登录，同时提供「一键进入演示空间」，自动创建独立临时账户并预置 14 天仿真任务、复盘、专注记录与典型卡壳任务，支持随时重置与定时自动清理。
- **双轨无破坏鉴权 + Redis 生产级落地**：Web 端使用 `HttpOnly + SameSite=Strict` 服务端 Session Cookie；微信小程序端使用 `Authorization: Bearer <token>` 并持久化至 Redis（7 天 TTL + 主动吊销，后端重启不掉线）；AI 限流采用 **Redis ZSET + 原子 Lua 脚本**实现分布式滑动窗口限流，同时支持 Redis 故障自动优雅降级为内存模式。
- **低启动阻力与专注闭环**：支持「2 分钟起步」沉浸式专注计时并落库汇总，支持任务完成/取消后重新打开（Reopen）与顺延次数原子追踪。
- **严格时区与并发口径**：数据库统一以 UTC `TIMESTAMP(6)` 存储，业务日界统一按 `Asia/Shanghai` 计算；任务状态机采用带原状态的条件更新实现乐观并发控制。

---

## 技术栈全景

| 层级 | 核心选型 |
|---|---|
| **后端服务** | Java 21（虚拟线程异步 SSE）、Spring Boot 4.1.2、Spring Security、MyBatis-Plus、Flyway（V1–V7） |
| **数据与缓存** | MySQL 8.0（`utf8mb4` + `+08:00` 会话对齐）、Redis 7.2（AOF 持久化、Bearer Token 存储与原子 Lua 分布式限流） |
| **AI 编排层** | JDK 21 原生 `HttpClient`（零重型 SDK 依赖）、版本化中文 Prompt 模板、用户级滑动窗口限流与审计表 |
| **Web 前端** | React 19、TypeScript、Vite 8、React Router、dnd-kit、Phosphor Icons、Vitest、Playwright |
| **微信小程序** | uni-app (Vue 3 + TypeScript + Vite)、Wot Design Uni、Pinia、跨端 SSE 适配器（H5 `fetch` / 微信 `enableChunked`） |
| **工程化部署** | 多阶段 `Dockerfile`（JRE 21 Alpine / Nginx 1.27 Alpine 防缓冲 SSE 代理）、Docker Compose 生产/开发分离、GitHub Actions 四路并行 CI |

---

## 快速开始

### 方式一：Docker 一键全栈部署（推荐快速体验）

只需安装 Docker 与 Docker Compose，无需本地配置 JDK、Node 或 MySQL：

```bash
# 1. 复制生产环境变量模板（可按需填入 LUMINA_AI_API_KEY，留空自动启用内置演示 AI）
cp .env.prod.example .env.prod

# 2. 一键构建并拉起 MySQL + Redis + Spring Boot 后端 + Nginx Web 前端
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
```

启动完成后打开浏览器访问 `http://localhost:18088`，点击 **「一键体验演示空间」** 即可立刻体验全部功能。

### 方式二：本地开发模式（支持 Web + 微信小程序双端联调）

#### 1. 启动本地独立依赖栈（MySQL 3308 + Redis 16380）

```bash
docker compose up -d
```

#### 2. 启动 Spring Boot 后端（端口 `8082`）

```bash
cd backend
cp .env.example .env    # 按需修改本地数据库与 AI 配置（.env 已忽略不入库）

# Linux / macOS
bash run.sh

# Windows PowerShell
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=--server.port=8082"
```

#### 3. 启动 Web 桌面端（端口 `5174`）

```bash
cd frontend
corepack pnpm install
corepack pnpm dev       # http://localhost:5174（自动代理 /api 到 8082）
```

#### 4. 启动微信小程序端（H5 手机预览 + 微信开发者工具编译）

```bash
cd miniprogram
corepack pnpm install

# 手机视口 H5 实时预览（http://localhost:5175）
corepack pnpm dev:h5

# 编译微信小程序原生工程产物（输出至 miniprogram/dist/build/mp-weixin）
# 生产构建前必须设置 HTTPS 后端域名（或复制 miniprogram/.env.production.example 为 .env.production）
VITE_API_BASE_URL=https://your-domain.example.com corepack pnpm build:mp-weixin
```

> [!IMPORTANT]
> **微信小程序正式发布前必做清单**（开源仓库默认保留占位配置，防止泄漏个人 AppID 与生产域名）：
> 1. 将 `miniprogram/src/manifest.json` 中的 `"appid": "touristappid"` 替换为你的真实微信小程序 AppID；
> 2. 复制 `miniprogram/.env.production.example` 为 `miniprogram/.env.production`，填入真实 **HTTPS** 后端域名（`VITE_API_BASE_URL`）；未配置时生产构建会主动中止，防止误打入 `127.0.0.1`；
> 3. 在微信公众平台配置 `request` 与 `uploadFile` 合法域名（`manifest.json` 已默认启用域名校验；仅本地导入微信开发者工具联调 `http://localhost:8082` 时可在工具详情页临时勾选「不校验合法域名」）。

---

## 环境变量说明

本地开发模板见 [backend/.env.example](backend/.env.example)，生产部署模板见 [.env.prod.example](.env.prod.example)。后端支持 `LUMINA_*` 专属前缀（优先于通用变量，避免与其他本地项目冲突）：

| 变量 | 说明 | 默认值 |
|---|---|---|
| `LUMINA_DB_URL` | JDBC 连接串（需保留 `connectionTimeZone=Asia/Shanghai`） | `jdbc:mysql://127.0.0.1:3308/lumina_quadrant...` |
| `LUMINA_DB_USERNAME` / `LUMINA_DB_PASSWORD` | 数据库凭据 | `lumina` / 空 |
| `LUMINA_OWNER_USERNAME` / `LUMINA_OWNER_PASSWORD` | 首次启动自动创建的所有者账号（BCrypt 存库） | 空 |
| `SESSION_COOKIE_SECURE` | 公网 HTTPS 部署时置为 `true` | `false` |
| `LUMINA_AI_ENABLED` | AI 功能总开关 | `true` |
| `LUMINA_AI_BASE_URL` | OpenAI 兼容接口地址（如 DeepSeek / 阿里云百炼 / Ollama） | `https://api.deepseek.com/v1` |
| `LUMINA_AI_API_KEY` | 模型 API Key（留空自动启用启发式演示引擎） | 空 |
| `LUMINA_AI_MODEL` | 模型标识（如 `deepseek-chat`、`qwen-plus`、`gpt-4o-mini`） | `deepseek-chat` |
| `LUMINA_AI_RATE_LIMIT_PER_HOUR` | 单用户每小时 AI 调用限流阈值 | `30` |
| `LUMINA_AI_DEMO_FALLBACK` | 无 Key 时是否回退启发式演示引擎 | `true` |

---

## 质量校验与测试命令

```bash
# 后端单元测试 + 集成测试 + Spotless 代码格式校验（67 项测试）
cd backend && ./mvnw verify

# Web 前端静态检查 + 单元测试 + 生产构建
cd frontend && corepack pnpm lint && corepack pnpm test && corepack pnpm build

# 微信小程序端 TypeScript 校验 + 微信产物构建
cd miniprogram && corepack pnpm type-check && corepack pnpm build:mp-weixin
```

---

## 目录结构

```text
lumina-quadrant/
├── backend/                 Spring Boot 4.1.2 模块化单体后端 + 多阶段 Dockerfile
│   └── src/main/resources/
│       ├── db/migration/    Flyway V1–V7 版本化数据库迁移脚本
│       └── prompts/         版本化中文 AI Prompt 模板
├── frontend/                Web 端 React 19 工作台 + Nginx SSE 代理 + 多阶段 Dockerfile
├── miniprogram/             微信小程序端 uni-app (Vue 3 + TS + Wot Design Uni)
├── design-system/           Web 端「墨色 / 纸本编辑部」设计系统基线
├── docs/
│   ├── ARCHITECTURE.md      系统全景架构、双轨鉴权与 AI SSE 编排详解
│   └── DEVELOPMENT.md       模块约定、状态机、时区口径与开发排障指南
├── docker-compose.yml       本地开发独立依赖栈（MySQL 3308 + Redis 16380）
├── docker-compose.prod.yml  生产一键全栈编排（Nginx + Backend + MySQL + Redis）
└── .env.prod.example        生产部署环境变量模板
```

---

## 延伸阅读

- 系统架构与核心设计决策：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- 研发约定与排障说明：[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
- k6 性能压测基准与索引审计：[docs/BENCHMARK.md](docs/BENCHMARK.md)（30 VU 达 **641 QPS / P95 35.4ms**，Redis Lua 突发 40 并发精确 30 放行 / 10 拦截）
