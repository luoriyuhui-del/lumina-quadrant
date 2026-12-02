import http from 'k6/http';
import { check, fail } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://host.docker.internal:8083';
const SSE_USERS = 10;

const sseDurationMs = new Trend('lumina_sse_stream_ms', true);
const rateLimitAllowed = new Counter('lumina_rl_allowed_200');
const rateLimitRejected = new Counter('lumina_rl_rejected_429');

const rateLimitExpected = http.expectedStatuses(200, 429);

export const options = {
  scenarios: {
    // 场景 A：Java 21 虚拟线程高并发 SSE 流式复盘压力验证（10 账号 × 60 并发流）
    sse_virtual_threads: {
      executor: 'per-vu-iterations',
      exec: 'runSseStream',
      vus: 20,
      iterations: 3,
      maxDuration: '60s',
    },
    // 场景 B：单用户突发 40 并发冲击 30 次/小时限流阈值，验证 Redis Lua ZSET 精确原子性
    redis_lua_ratelimit: {
      executor: 'shared-iterations',
      exec: 'runRateLimitBurst',
      vus: 20,
      iterations: 40,
      startTime: '2s',
      maxDuration: '30s',
    },
  },
  thresholds: {
    http_req_failed: ['rate==0'],
    lumina_sse_stream_ms: ['p(95)<2500'],
    lumina_rl_allowed_200: ['count==30'],
    lumina_rl_rejected_429: ['count==10'],
  },
};

export function setup() {
  const burstRes = http.post(`${BASE_URL}/api/auth/demo`);
  if (burstRes.status !== 200 && burstRes.status !== 201) {
    fail(`Demo bootstrap failed: HTTP ${burstRes.status}`);
  }
  const burstToken = burstRes.json('token');

  // 零费用硬熔断守卫：严禁对真实付费大模型发起压测，防止误消耗 API 额度！
  const aiStatus = http.get(`${BASE_URL}/api/ai/status`, {
    headers: { Authorization: `Bearer ${burstToken}` },
  });
  const mode = aiStatus.json('engineMode');
  const limit = aiStatus.json('hourlyLimit');
  if (mode !== 'DEMO_FALLBACK') {
    http.post(`${BASE_URL}/api/auth/logout`, null, {
      headers: { Authorization: `Bearer ${burstToken}` },
    });
    fail(
      `ABORTED: target backend is in engineMode=${mode} (not DEMO_FALLBACK). Refusing to load-test LIVE LLM API!`,
    );
  }
  if (limit !== 30) {
    fail(`Expected hourlyLimit=30 for atomic rate-limit test, got ${limit}`);
  }

  const sseTokens = [];
  for (let i = 0; i < SSE_USERS; i += 1) {
    const r = http.post(`${BASE_URL}/api/auth/demo`);
    if (r.status !== 200 && r.status !== 201) fail(`SSE demo user ${i} failed: HTTP ${r.status}`);
    sseTokens.push(r.json('token'));
  }

  return { burstToken, sseTokens };
}

export function runSseStream(data) {
  const token = data.sseTokens[(__VU - 1) % data.sseTokens.length];
  const res = http.post(
    `${BASE_URL}/api/ai/reviews/daily/stream`,
    JSON.stringify({ date: '2026-12-02' }),
    {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      tags: { name: 'POST /api/ai/reviews/daily/stream' },
    },
  );
  sseDurationMs.add(res.timings.duration);
  check(res, {
    'SSE HTTP 200': (r) => r.status === 200,
    'SSE has event:meta': (r) => r.body && r.body.includes('event:meta'),
    'SSE has event:delta': (r) => r.body && r.body.includes('event:delta'),
    'SSE has event:done': (r) => r.body && r.body.includes('event:done'),
  });
}

export function runRateLimitBurst(data) {
  const res = http.post(
    `${BASE_URL}/api/ai/capture-parse`,
    JSON.stringify({ input: '明天下午前整理压测报告并预约牙医' }),
    {
      headers: {
        Authorization: `Bearer ${data.burstToken}`,
        'Content-Type': 'application/json',
      },
      responseCallback: rateLimitExpected,
      tags: { name: 'POST /api/ai/capture-parse (burst)' },
    },
  );
  if (res.status === 200) {
    rateLimitAllowed.add(1);
  } else if (res.status === 429) {
    rateLimitRejected.add(1);
    check(res, { '429 code is AI_RATE_LIMITED': (r) => r.json('code') === 'AI_RATE_LIMITED' });
  }
  check(res, { 'burst status is 200 or 429': (r) => r.status === 200 || r.status === 429 });
}

export function teardown(data) {
  const allTokens = [data.burstToken, ...data.sseTokens];
  for (const token of allTokens) {
    http.post(`${BASE_URL}/api/auth/logout`, null, {
      headers: { Authorization: `Bearer ${token}` },
    });
  }
}
