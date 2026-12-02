import { useCallback, useEffect, useState } from 'react'

export function useAsyncData<T>(loader: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fetching, setFetching] = useState(true)
  const [settledLoader, setSettledLoader] = useState<(() => Promise<T>) | null>(
    null,
  )
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => {
    setFetching(true)
    setError(null)
    setVersion((value) => value + 1)
  }, [])

  useEffect(() => {
    let active = true
    loader()
      .then((result) => active && setData(result))
      .catch((reason: Error) => active && setError(reason.message))
      .finally(() => {
        if (active) {
          setSettledLoader(() => loader)
          setFetching(false)
        }
      })
    return () => {
      active = false
    }
  }, [loader, version])

  return {
    data,
    error,
    loading: fetching || settledLoader !== loader,
    reload,
    setData,
  }
}
