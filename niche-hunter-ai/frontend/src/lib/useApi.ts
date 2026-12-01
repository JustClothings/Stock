import { useCallback, useEffect, useState } from 'react'
import { api } from './api'

/** Charge une ressource de l'API ; `version` permet de recharger après une action. */
export function useApi<T>(path: string | null, version = 0) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!path) return
    let alive = true
    setLoading(true)
    api<T>(path)
      .then((d) => { if (alive) { setData(d); setError(null) } })
      .catch((e: Error) => { if (alive) setError(e.message) })
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [path, version, tick])
  const reload = useCallback(() => setTick((x) => x + 1), [])
  return { data, error, loading, reload }
}
