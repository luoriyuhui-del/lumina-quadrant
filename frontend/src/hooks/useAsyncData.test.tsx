import { render, screen, waitFor } from '@testing-library/react'
import { useCallback } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearQueryCache, setQueryCache } from '@/stores/queryCache'
import { useAsyncData } from '@/hooks/useAsyncData'

function AsyncHarness({
  queryKey,
  fetcher,
}: {
  queryKey: string
  fetcher: (key: string, signal: AbortSignal) => Promise<string>
}) {
  const loader = useCallback(
    (signal: AbortSignal) => fetcher(queryKey, signal),
    [fetcher, queryKey],
  )
  const { data, loading, revalidating } = useAsyncData(loader, {
    cacheKey: `harness:${queryKey}`,
  })
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="revalidating">{String(revalidating)}</span>
      <span data-testid="data">{data ?? 'empty'}</span>
    </div>
  )
}

describe('useAsyncData with AbortController & SWR cache', () => {
  beforeEach(() => {
    clearQueryCache()
  })

  it('aborts the previous in-flight request when queryKey changes', async () => {
    const signals: AbortSignal[] = []
    let resolveSecond!: (value: string) => void

    const fetcher = vi.fn((key: string, signal: AbortSignal) => {
      signals.push(signal)
      if (key === '7') {
        return new Promise<string>(() => {})
      }
      return new Promise<string>((resolve) => {
        resolveSecond = resolve
      })
    })

    const { rerender } = render(<AsyncHarness queryKey="7" fetcher={fetcher} />)
    expect(signals).toHaveLength(1)
    expect(signals[0].aborted).toBe(false)

    rerender(<AsyncHarness queryKey="30" fetcher={fetcher} />)
    expect(signals[0].aborted).toBe(true)
    expect(signals).toHaveLength(2)
    expect(signals[1].aborted).toBe(false)

    resolveSecond('30天统计')
    await waitFor(() => {
      expect(screen.getByTestId('data')).toHaveTextContent('30天统计')
    })
  })

  it('serves cached SWR data immediately without loading flicker and revalidates in background', async () => {
    setQueryCache('harness:today', '旧缓存数据')
    let resolveFresh!: (value: string) => void
    const fetcher = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFresh = resolve
        }),
    )

    render(<AsyncHarness queryKey="today" fetcher={fetcher} />)

    expect(screen.getByTestId('data')).toHaveTextContent('旧缓存数据')
    expect(screen.getByTestId('loading')).toHaveTextContent('false')
    expect(screen.getByTestId('revalidating')).toHaveTextContent('true')

    resolveFresh('最新实时数据')
    await waitFor(() => {
      expect(screen.getByTestId('data')).toHaveTextContent('最新实时数据')
      expect(screen.getByTestId('revalidating')).toHaveTextContent('false')
    })
  })
})
