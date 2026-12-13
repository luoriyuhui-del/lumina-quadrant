import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '../api/client'

afterEach(() => vi.unstubAllGlobals())

describe('API client', () => {
  it('preserves backend error details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 400,
            message: '请求参数校验失败',
            details: { title: '标题不能为空' },
          }),
          { status: 400 },
        ),
      ),
    )

    await expect(
      api.createTask({
        title: '',
        notes: null,
        important: true,
        urgent: false,
        plannedDate: null,
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 400,
      details: { title: '标题不能为空' },
    })
  })

  it('turns network failures into a useful error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    await expect(api.me()).rejects.toEqual(
      expect.objectContaining<Partial<ApiError>>({
        status: 0,
        code: 'NETWORK_ERROR',
      }),
    )
  })

  it('notifies the auth context on unauthorized responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 401,
            message: '请先登录',
            details: null,
          }),
          { status: 401 },
        ),
      ),
    )
    const listener = vi.fn()
    window.addEventListener('auth:unauthorized', listener)
    await expect(api.today()).rejects.toThrow('请先登录')
    expect(listener).toHaveBeenCalledOnce()
    window.removeEventListener('auth:unauthorized', listener)
  })

  it('rethrows AbortError when caller cancels the request signal', async () => {
    const controller = new AbortController()
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
      }),
    )

    const pending = api.trends(7, controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('unwraps standard ApiResponse envelope and sends web client type header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 200,
          message: 'ok',
          data: { id: 1, username: 'owner', displayName: '主人', demo: false },
          details: null,
          timestamp: '2026-12-09T03:00:00Z',
          traceId: 'abc123def456',
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const user = await api.me()
    expect(user).toMatchObject({ id: 1, username: 'owner' })
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect((init.headers as Record<string, string>)['X-Lumina-Client-Type']).toBe(
      'web',
    )
  })

  it('captures traceId from standard error envelope on 500 failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 500,
            message: '服务器处理请求时发生错误',
            data: null,
            details: null,
            traceId: 'trace-998877',
          }),
          { status: 500, headers: { 'X-Trace-Id': 'trace-998877' } },
        ),
      ),
    )

    await expect(api.me()).rejects.toMatchObject({
      status: 500,
      code: 500,
      traceId: 'trace-998877',
    })
  })

  it('aborts hung SSE review streams when idle timeout expires', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        expect((init?.headers as Record<string, string>)['X-Lumina-Client-Type']).toBe(
          'web',
        )
        const stream = new ReadableStream<Uint8Array>({
          start() {
            // 故意挂起不发送任何数据，模拟半开 TCP 连接
          },
        })
        return Promise.resolve(
          new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          }),
        )
      }),
    )

    await expect(
      api.streamDailyReview(
        '2026-12-13',
        {},
        { totalMs: 300, idleMs: 60 },
      ),
    ).rejects.toMatchObject({
      status: 408,
      code: 'REQUEST_TIMEOUT',
    })
  })
})
