import { useEffect, useState } from 'react'

export const authColor = (n: number) => (n >= 70 ? 'var(--good)' : n >= 50 ? 'var(--warn)' : 'var(--bad)')

export const age = (ms: number) => {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min` : s < 86400 ? `${Math.floor(s / 3600)} h` : `${Math.floor(s / 86400)} j`
}

/** Re-rend périodiquement (âge des annonces). */
export function useTick(ms = 1000) {
  const [, set] = useState(0)
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms)
    return () => clearInterval(t)
  }, [ms])
}
