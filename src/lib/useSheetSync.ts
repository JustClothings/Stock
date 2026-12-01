import { useCallback, useEffect, useRef, useState } from 'react'
import type { Store } from './store'
import { fetchSheet } from './sheets'
import { isSite } from './site'

export function useSheetSync(store: Store) {
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
  const productsRef = useRef(store.data.products)
  productsRef.current = store.data.products

  const sync = useCallback(
    async (url = store.data.settings.sheetUrl) => {
      if (!url || isSite) return false
      setSyncing(true)
      setError('')
      try {
        const r = await fetchSheet(url, productsRef.current)
        const summary = `${r.sold} vendus · ${r.buying} en cours d'achat${r.other ? ` · ${r.other} autres` : ''}`
        store.applySheet(r.products, summary)
        setWarnings(r.warnings)
        return true
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        return false
      } finally {
        setSyncing(false)
      }
    },
    [store],
  )

  // synchronisation automatique à l'ouverture de l'app
  const didAuto = useRef(false)
  useEffect(() => {
    if (didAuto.current || !store.data.settings.sheetUrl || isSite) return
    didAuto.current = true
    void sync()
  }, [store.data.settings.sheetUrl, sync])

  return { sync, syncing, error, warnings }
}

export type SheetSync = ReturnType<typeof useSheetSync>
