import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://host.docker.internal:8083';
const POOL_SIZE = Number(__ENV.USER_POOL || 10);

const tasksReadMs = new Trend('lumina_tasks_read_ms', true);
const trendsAggMs = new Trend('lumina_trends_agg_ms', true);
const taskWriteMs = new Trend('lumina_task_write_ms', true);
const redisAuthMs = new Trend('lumina_redis_auth_ms', true);

export const options = {
  scenarios: {
    core_mixed_workload: {
      executor: 'ramping-vus',
      startVUs: 2,
      stages: [
        { duration: '10s', target: 30 },
        { duration: '30s', target: 30 },
        { duration: '5s', target: 0 },
      ],
      gracefulRampDown: '5s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<200', 'p(99)<500'],
    lumina_tasks_read_ms: ['p(95)<150'],
    lumina_trends_agg_ms: ['p(95)<200'],
    lumina_task_write_ms: ['p(95)<200'],
    lumina_redis_auth_ms: ['p(95)<100'],
  },
};

export function setup() {
  const tokens = [];
  for (let i = 0; i < POOL_SIZE; i += 1) {
    const res = http.post(`${BASE_URL}/api/auth/demo`, null, {
      tags: { endpoint: 'setup_demo' },
    });
    if (res.status !== 200 && res.status !== 201) {
      fail(`Demo bootstrap failed: HTTP ${res.status} ${res.body}`);
    }
    const body = res.json();
    if (!body || !body.token) {
      fail('Demo bootstrap did not return Bearer token');
    }
    tokens.push(body.token);
  }
  return { tokens };
}

export default function (data) {
  const token = data.tokens[(__VU - 1) % data.tokens.length];
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const roll = Math.random();
  if (roll < 0.4) {
    const r1 = http.get(`${BASE_URL}/api/tasks`, { headers, tags: { name: 'GET /api/tasks' } });
    const r2 = http.get(`${BASE_URL}/api/tasks/today`, {
      headers,
      tags: { name: 'GET /api/tasks/today' },
    });
    tasksReadMs.add(r1.timings.duration);
    tasksReadMs.add(r2.timings.duration);
    check(r1, { 'tasks list 200': (r) => r.status === 200 });
    check(r2, { 'tasks today 200': (r) => r.status === 200 });
  } else if (roll < 0.65) {
    const r1 = http.get(`${BASE_URL}/api/statistics/trends?days=30`, {
      headers,
      tags: { name: 'GET /api/statistics/trends?days=30' },
    });
    const r2 = http.get(`${BASE_URL}/api/statistics/trends?days=90`, {
      headers,
      tags: { name: 'GET /api/statistics/trends?days=90' },
    });
    trendsAggMs.add(r1.timings.duration);
    trendsAggMs.add(r2.timings.duration);
    check(r1, { 'trends 30d 200': (r) => r.status === 200 });
    check(r2, { 'trends 90d 200': (r) => r.status === 200 });
  } else if (roll < 0.85) {
    const payload = JSON.stringify({
      title: `k6-task-${__VU}-${__ITER}`,
      important: true,
      urgent: __ITER % 2 === 0,
      plannedDate: '2026-12-02',
      firstStep: '打开任务并完成最小动作',
    });
    const created = http.post(`${BASE_URL}/api/tasks`, payload, {
      headers,
      tags: { name: 'POST /api/tasks' },
    });
    taskWriteMs.add(created.timings.duration);
    const createdOk = check(created, { 'task created 201': (r) => r.status === 201 });
    if (createdOk) {
      const id = created.json('id');
      const started = http.post(`${BASE_URL}/api/tasks/${id}/start`, null, {
        headers,
        tags: { name: 'POST /api/tasks/{id}/start' },
      });
      const completed = http.post(`${BASE_URL}/api/tasks/${id}/complete`, null, {
        headers,
        tags: { name: 'POST /api/tasks/{id}/complete' },
      });
      const deleted = http.del(`${BASE_URL}/api/tasks/${id}`, null, {
        headers,
        tags: { name: 'DELETE /api/tasks/{id}' },
      });
      taskWriteMs.add(started.timings.duration);
      taskWriteMs.add(completed.timings.duration);
      taskWriteMs.add(deleted.timings.duration);
      check(started, { 'task start 200': (r) => r.status === 200 });
      check(completed, { 'task complete 200': (r) => r.status === 200 });
      check(deleted, { 'task delete 204': (r) => r.status === 204 });
    }
  } else {
    const me = http.get(`${BASE_URL}/api/auth/me`, { headers, tags: { name: 'GET /api/auth/me' } });
    const ai = http.get(`${BASE_URL}/api/ai/status`, {
      headers,
      tags: { name: 'GET /api/ai/status' },
    });
    redisAuthMs.add(me.timings.duration);
    redisAuthMs.add(ai.timings.duration);
    check(me, { 'auth me 200': (r) => r.status === 200 });
    check(ai, { 'ai status 200': (r) => r.status === 200 });
  }

  sleep(0.05);
}

export function teardown(data) {
  for (const token of data.tokens) {
    http.post(`${BASE_URL}/api/auth/logout`, null, {
      headers: { Authorization: `Bearer ${token}` },
      tags: { endpoint: 'teardown_logout' },
    });
  }
}
