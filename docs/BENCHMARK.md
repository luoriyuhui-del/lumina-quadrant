# 性能压测基准报告（BENCHMARK）

本文档记录 **Lumina Quadrant 2.0** 使用 [k6](../perf/README.md) 进行的真实本地单机压测基准结果、Redis Lua 原子限流并发验证结论，以及 MySQL 8 核心热点查询的 `EXPLAIN` 索引审计。

---

## 1. 测试环境与安全隔离说明

| 维度 | 配置 |
|---|---|
| **后端运行时** | Java 21 (Eclipse Temurin / MS OpenJDK 21)、Spring Boot 4.1.2、Tomcat + Java 21 虚拟线程 |
| **数据库与缓存** | Docker `mysql:8.0`（`lumina-mysql:3308`）+ Docker `redis:7.2-alpine`（`lumina-redis:16380`） |
| **压测工具** | 官方容器 `grafana/k6:latest`，通过 `host.docker.internal` 压测独立端口 `8083` |
| **AI 零费用守卫** | 命令行显式传入 `--app.ai.api-key= --app.ai.demo-fallback=true`，且 k6 `setup()` 硬校验 `engineMode === DEMO_FALLBACK`，确保零外部 LLM 费用消耗 |

---

## 2. 场景一：核心混合读写 + 趋势聚合 + Redis 鉴权

- **脚本**：[perf/k6/core-workload.js](../perf/k6/core-workload.js)
- **压力模型**：10 个独立预置 14 天仿真数据的隔离账号池，阶梯拉升至 **30 并发 VU** 持续稳定施压（总时长 45s）。
- **流量配比**：`40%` 任务与今日列表读 / `25%` 30 天 & 90 天趋势聚合 / `20%` 完整乐观锁状态机写入闭环（`POST → start → complete → DELETE`） / `15%` Redis Bearer 鉴权与 Lua 剩余配额读取。

### 实测关键指标

| 指标 | 实测结果 | SLA 阈值 | 达标情况 |
|---|---|---|---|
| **总请求数 / 吞吐量（QPS）** | **30,013 reqs / 641.44 req/s** | — | ✅ |
| **检查通过率（Checks）** | **99.99%**（29,991 / 29,993，0 次 HTTP 4xx/5xx） | `> 99%` | ✅ |
| **全局平均延迟 / P50** | **14.76 ms / 9.08 ms** | — | ✅ |
| **全局 P95 / P99 延迟** | **35.42 ms / 46.20 ms** | `P95 < 200ms`, `P99 < 500ms` | ✅ |
| **Redis Bearer 鉴权 + 配额读取（P95）** | **6.22 ms**（avg `3.17 ms`） | `< 100ms` | ✅ |
| **任务列表 / 今日列表读取（P95）** | **18.33 ms**（avg `8.27 ms`） | `< 150ms` | ✅ |
| **30d & 90d 趋势聚合（P95）** | **21.96 ms**（avg `9.97 ms`） | `< 200ms` | ✅ |
| **状态机完整写入闭环（P95）** | **41.65 ms**（avg `28.14 ms`） | `< 200ms` | ✅ |

> 注：在 30,013 次高并发请求中出现 2 次宿主机容器网桥瞬时 `dial: i/o timeout`（`0.006%`），服务端未出现任何 HTTP 4xx/5xx 或数据库连接池耗尽。

---

## 3. 场景二：Java 21 虚拟线程 SSE 并发 + Redis Lua 精确限流

- **脚本**：[perf/k6/ai-sse-ratelimit.js](../perf/k6/ai-sse-ratelimit.js)
- **子场景 A（虚拟线程 SSE 并发）**：20 并发 VU 并发请求 `POST /api/ai/reviews/daily/stream`（共 60 条流式复盘），校验每条流均完整返回 `HTTP 200`、`event:meta`、`event:delta`、`event:done`。
- **子场景 B（Redis Lua 原子限流防击穿）**：单用户账号在 **20 并发 VU** 下瞬时突发 **40 次** `POST /api/ai/capture-parse` 请求，冲击 `hourlyLimit = 30` 上限。

### 实测关键指标

| 验证项 | 实测结果 | 断言目标 | 结论 |
|---|---|---|---|
| **HTTP 错误率** | **0.00%**（290 / 290 checks 全通过） | `rate == 0` | ✅ |
| **60 条并发 SSE 总耗时 / P95** | 总耗时 **0.3s**，**P95 = 182.79 ms**（avg `105.43 ms`） | `P95 < 2500ms` | ✅ |
| **突发 40 请求放行计数（200）** | **精确 30 次** | `count == 30` | ✅ |
| **突发 40 请求限流计数（429）** | **精确 10 次**（全部返回 `AI_RATE_LIMITED`） | `count == 10` | ✅ |

**核心架构验证结论**：
1. 在 `0.1s` 内 20 线程同时冲击同一用户的 Redis 限流键时，`ZREMRANGEBYSCORE + ZCARD + ZADD + PEXPIRE` 通过**单条原子 Lua 脚本**执行，做到了 **30 放行 / 10 拦截零超发、零并发竞争穿透**。
2. 借助 Java 21 虚拟线程与 `BearerTokenAuthenticationFilter` 异步派发支持，20 并发无 Cookie Bearer SSE 长连接稳定流畅、零 401 误拒。

---

## 4. MySQL 8 核心查询 `EXPLAIN` 索引审计

| 热点表 | 典型查询条件 | 命中索引 | 访问类型 (`type`) | 额外说明 (`Extra`) |
|---|---|---|---|---|
| `tasks` | `user_id = ? AND status IN (...) ORDER BY planned_date` | `uk_task_series_day` / `idx_tasks_user_status_planned` | `ref` | 全部按 `user_id` 强索引隔离，无全表扫 |
| `focus_sessions` | `user_id = ? AND started_at >= ?` | `idx_focus_user_started` | `range` | `Using index condition` |
| `daily_reviews` | `user_id = ? AND review_date BETWEEN ? AND ?` | `uk_daily_reviews_user_date` | `range` | `Using index condition` |

所有核心读路径均无 `type = ALL` 全表扫描；趋势聚合采用「按时间窗单次查询 + 内存聚合」，90 天窗口 P95 仍稳定控制在 `22 ms` 以内。

---

## 5. 复现方式

详见 [perf/README.md](../perf/README.md)，支持在任意安装了 Docker 的机器上一条命令完整复现。
