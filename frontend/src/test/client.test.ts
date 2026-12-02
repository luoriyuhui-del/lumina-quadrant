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
            code: 'VALIDATION_FAILED',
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
      code: 'VALIDATION_FAILED',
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
            code: 'UNAUTHORIZED',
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
})
