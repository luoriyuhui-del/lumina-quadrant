# Lumina Quadrant 2.0 · k6 性能压测套件

本目录提供两套可复现的 k6 压测脚本，覆盖核心读写与趋势聚合、Redis Bearer 令牌读取、Java 21 虚拟线程 SSE 并发与 Redis Lua 原子滑动窗口限流验证。

> **零费用安全守卫**：压测必须指向 `DEMO_FALLBACK` 模式后端（命令行传入 `--app.ai.api-key= --app.ai.demo-fallback=true`）。`ai-sse-ratelimit.js` 在 `setup()` 阶段内置硬熔断校验，一旦检测到 `engineMode !== DEMO_FALLBACK` 将立即中止，确保绝不误消耗真实大模型 API 额度。

## 1. 启动零费用压测专用后端（示例端口 `8083`）

```bash
cd backend
java -jar target/backend-0.0.1-SNAPSHOT.jar \
  --server.port=8083 \
  --app.ai.api-key= \
  --app.ai.demo-fallback=true \
  --app.ai.demo-rate-limit-per-hour=30 \
  --app.security.auth-rate-limit-enabled=false \
  --app.redis.key-prefix=lumina-bench
```

## 2. 使用 Docker `grafana/k6` 一键执行压测

> Windows / macOS（Rancher Desktop / Docker Desktop）内置 `host.docker.internal` 路由，直接运行下方命令即可；纯 Linux Docker 引擎可额外追加 `--add-host=host.docker.internal:host-gateway`。

### 场景 1：核心混合读写 + 趋势聚合 + Redis 鉴权（30 VU）

```bash
docker run --rm \
  -v "$(pwd)/perf/k6:/scripts:ro" \
  grafana/k6:latest run -e BASE_URL=http://host.docker.internal:8083 /scripts/core-workload.js
```

### 场景 2：Java 21 虚拟线程 SSE 并发 + Redis Lua 原子 429 限流验证

```bash
docker run --rm \
  -v "$(pwd)/perf/k6:/scripts:ro" \
  grafana/k6:latest run -e BASE_URL=http://host.docker.internal:8083 /scripts/ai-sse-ratelimit.js
```

实测数据与 MySQL `EXPLAIN` 索引审计结论见 [docs/BENCHMARK.md](../docs/BENCHMARK.md)。
