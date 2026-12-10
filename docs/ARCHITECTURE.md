# 系统架构设计（ARCHITECTURE）

本文档说明 **Lumina Quadrant 2.0** 的整体系统拓扑、Web / 微信小程序双端双轨鉴权机制、OpenAI 兼容 AI 编排与 SSE 流式传输设计、任务状态机与数据模型口径。

---

## 1. 系统全景拓扑

Lumina Quadrant 采用**模块化单体后端 + 双端独立客户端**架构：桌面 Web 端与微信小程序端共享同一套 REST / SSE 接口与领域模型，但在视觉体系与交互范式上各自原生独立演进。

```mermaid
flowchart TB
    subgraph Clients["双端独立客户端"]
        Web["Web 桌面工作台\nReact 19 + TS + dnd-kit\nInk / Paper Editorial 美学"]
        MP["微信小程序端\nuni-app Vue 3 + Wot Design Uni\nClean Light Bento 美学"]
    end

    subgraph Edge["边缘接入层"]
        Nginx["Nginx 1.27 反向代理\n静态资源托管 + /api 转发\nSSE proxy_buffering off"]
    end

    subgraph Backend["Spring Boot 4.1.2 模块化单体 (Java 21)"]
        Auth["auth 模块\n多用户 / Demo 沙盒 / 双轨鉴权"]
        Task["task 模块\n四象限推导 / 状态机 / 批量入格"]
        Focus["focus 模块\n2 分钟起步与专注时长统计"]
        Review["review 模块\n日复盘 / 周复盘"]
        Stats["statistics 模块\n趋势聚合 / 四象限分布 / 热力图"]
        AI["ai 模块\nAiOrchestrator / 虚拟线程 SSE\n限流 / 审计 / 降级演示引擎"]
    end

    subgraph Infra["独立数据与外部能力"]
        MySQL[("MySQL 8.0\nUTC TIMESTAMP + Asia/Shanghai\nFlyway V1-V10")]
        Redis[("Redis 7.2\nBearer Token 7天持久化\nAI ZSET + 原子 Lua 限流")]
        LLM["OpenAI 兼容大模型 API\nDeepSeek / Qwen / OpenAI / Ollama"]
    end

    Web -->|"HttpOnly Cookie"| Nginx
    MP -->|"Authorization: Bearer"| Nginx
    Nginx --> Backend
    Auth --> MySQL
    Auth -->|"Token 存取/吊销 (异常优雅降级)"| Redis
    Task --> MySQL
    Focus --> MySQL
    Review --> MySQL
    Stats --> MySQL
    AI --> MySQL
    AI -->|"ZSET Lua 滑动窗口限流"| Redis
    AI -.->|"无 Key 时自动降级 HeuristicDemoProvider"| LLM
```

---

## 2. Web + 微信小程序双轨鉴权机制

微信小程序宿主环境不具备浏览器原生 Cookie 托管能力，而 Web 端需要防御 XSS 的 `HttpOnly + SameSite=Lax` 无状态 Cookie 保护。因此系统在 Spring Security 过滤链中实现了**零破坏双轨鉴权**（统一复用 `AuthTokenService` 生成的 **32 字节 `SecureRandom` Base64URL 不透明随机令牌** + Redis 存储主身份快照与吊销态，异常时自动降级本地内存）：

```mermaid
sequenceDiagram
    participant Web as Web 桌面端
    participant MP as 微信小程序端
    participant Filter as BearerTokenAuthenticationFilter
    participant AuthSvc as AuthService & AuthTokenService

    Note over Web,AuthSvc: 轨道 A：Web 端（纯 HttpOnly Cookie）
    Web->>AuthSvc: POST /api/auth/login 或 /api/auth/demo
    AuthSvc-->>Web: Set-Cookie: lumina_access_token (HttpOnly, SameSite=Lax, Secure 按协议推导)
    Web->>Filter: 后续请求自动携带 Cookie
    Filter->>AuthSvc: 反查 Redis（或内存降级）令牌快照，校验 Demo 过期时间与账号有效性
    Filter-->>Web: 写入当前请求 SecurityContext，放行至业务 API

    Note over MP,AuthSvc: 轨道 B：微信小程序端（Bearer 不透明随机令牌）
    MP->>AuthSvc: POST /api/auth/login 或 /api/auth/demo
    AuthSvc-->>MP: JSON 返回用户信息 + token (32 字节 SecureRandom Base64URL)
    MP->>MP: uni.setStorageSync 保存 token
    MP->>Filter: 后续请求携带 Authorization: Bearer <token>
    Filter->>AuthSvc: 反查 Redis（或内存降级）令牌快照，校验有效期与账号有效性
    Filter-->>MP: 写入当前请求 SecurityContext，放行至业务 Controller
```

- **同源与越权防护**：写请求叠加 `SameOriginWriteFilter` 同源校验，所有业务查询与变更均以 `user_id` 强隔离，访问非本人资源统一返回 `404`（不泄露目标 ID 是否存在）。
- **Demo 会话边界**：Demo 账号令牌与 Cookie TTL 严格受限在 `min(24h, 剩余生存时间)` 内，过期后立即吊销并拒绝访问。

---

## 3. AI 编排与跨端 SSE 流式管道

AI 模块（`com.luminaquadrant.ai`）不依赖重型第三方 SDK，直接基于 JDK 21 `java.net.http.HttpClient` 实现标准 OpenAI 兼容协议接入，并借助 Java 21 虚拟线程支撑非阻塞 SSE 推送：

```mermaid
sequenceDiagram
    participant Client as Web / 小程序客户端
    participant Ctrl as AiController
    participant Limit as AiRateLimiter
    participant Orch as AiOrchestrator (Virtual Thread)
    participant Provider as OpenAiCompatibleClient / HeuristicDemoProvider
    participant Router as SectionStreamRouter
    participant DB as ai_invocations 审计表

    Client->>Ctrl: POST /api/ai/reviews/daily/stream
    Ctrl->>Limit: 检查单用户每小时滑动窗口配额
    alt 超出配额
        Limit-->>Client: 429 TOO_MANY_REQUESTS
    else 允许执行
        Ctrl-->>Client: 返回 SseEmitter (text/event-stream)
        Ctrl->>Orch: 派发至虚拟线程异步执行
        Orch-->>Client: event: meta (engineMode / model / quota)
        Orch->>Provider: 读取版本化 Prompt + 当日真实统计上下文
        loop 流式分块输出
            Provider-->>Router: token chunk
            Router-->>Client: event: delta (section + text)
        end
        Orch-->>Client: event: done (结构化草稿 + 建议行动列表)
        Orch->>DB: 写入耗时、模式与状态审计记录
    end
```

### 跨端 SSE 适配细节

- **Web 端 & 生产 Nginx**：前端使用 `fetch` + `ReadableStream` 消费 SSE；生产环境 [nginx.conf](../frontend/nginx.conf) 对 `/api/ai/reviews/.*/stream$` 显式关闭 `proxy_buffering` 与 `proxy_cache`，避免整包缓冲导致打字机效果失效。
- **微信小程序端**：在 [stream.ts](../miniprogram/src/api/stream.ts) 中通过 `#ifdef H5` / `#ifndef H5` 条件编译，微信端走 `uni.request({ enableChunked: true })` + `onChunkReceived`，并内置跨分片 `Utf8ChunkDecoder` 状态缓冲，防止 3/4 字节中文字符被 TCP 分片截断引发解码异常。
- **无 Key 降级**：当 `LUMINA_AI_API_KEY` 为空且 `LUMINA_AI_DEMO_FALLBACK=true` 时，自动路由到确定性中文启发式引擎 `HeuristicDemoProvider`，保证开源拉取与 Demo 空间开箱即用。

---

## 4. 任务状态机与并发控制

```mermaid
stateDiagram-v2
    [*] --> TODO: 创建 / AI 批量入格
    TODO --> IN_PROGRESS: 开始执行 / 启动 2 分钟专注
    TODO --> COMPLETED: 直接完成
    TODO --> CANCELLED: 取消任务
    IN_PROGRESS --> COMPLETED: 完成任务
    IN_PROGRESS --> CANCELLED: 取消任务
    COMPLETED --> TODO: 重新打开 (Reopen)
    CANCELLED --> TODO: 重新打开 (Reopen)
```

- **乐观并发控制**：所有状态流转使用携带原状态的条件更新（`UPDATE tasks SET ... WHERE id = ? AND user_id = ? AND status = ?`），冲突返回 `409 Conflict`。
- **顺延追踪**：每次顺延任务将 `postpone_count` 原子自增，配合创建时间计算停滞天数（停留 ≥ 3 天或顺延 ≥ 2 次触发 AI 拖延急救提示）。

---

## 5. 数据模型与时区契约

数据库由 Flyway 严格按版本演进（`backend/src/main/resources/db/migration/V1`–`V10`）：

| 迁移版本 | 核心表与能力 |
|---|---|
| `V1`–`V4` | `users`、`tasks`（含子任务 JSON、重复序列 `series_key`、第一步 `first_step`）、`daily_reviews` |
| `V5` | 多用户扩展（`display_name`、`is_demo`、`expires_at` 隔离演示空间与过期清理索引） |
| `V6` | `focus_sessions`（专注会话落库）与 `tasks.postpone_count` 顺延计数 |
| `V7` | `weekly_reviews`（周复盘）与 `ai_invocations`（AI 调用审计与限流支撑） |
| `V8` | `rest_days`（今日休整日记录与用户日期唯一约束） |
| `V9` | 清理 `rest_days` 上与唯一索引重复的普通索引 `idx_rest_days_user_date` |
| `V10` | 为 `tasks(repeat_freq, status, user_id)` 建立覆盖索引，支撑重复任务游标分批调度 |

**时区三层一致契约**：
1. **业务日界**：全部「今日 / 逾期 / 本周 / 趋势」计算统一锁定 `Asia/Shanghai`；
2. **传输协议**：API 时间戳统一以 ISO-8601 UTC 字符串序列化；
3. **持久化**：MySQL 容器显式设置 `TZ=Asia/Shanghai` 与 `--default-time-zone=+08:00`，JDBC 连接串强制 `connectionTimeZone=Asia/Shanghai&forceConnectionTimeZoneToSession=true`，彻底消除驱动与库时区错位导致的 8 小时偏移。

---

## 6. 基础设施与多项目隔离设计

- **开发依赖栈**（`docker-compose.yml`）：仅托管独立 `lumina-mysql`（`127.0.0.1:3308`）与 `lumina-redis`（`127.0.0.1:16380`），独立卷 `lumina_mysql_data` / `lumina_redis_data` 与独立网络 `lumina-net`，避开默认 `3306`、`6379`（Windows WinNAT 常见保留段）。
- **生产全栈编排**（`docker-compose.prod.yml`）：独立项目名 `lumina-quadrant-prod`，MySQL / Redis / Backend 仅在内部私有网络互通，对外仅通过 Nginx 暴露单一入口端口（默认 `18088`），支持全链路 `healthcheck` 顺序拉起。
