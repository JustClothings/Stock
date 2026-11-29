import { useCallback, useEffect, useState } from 'react'
import type { AppData, Expense, Product, Settings } from '../types'
import { DEFAULT_SETTINGS } from './defaults'

const KEY = 'achat-revente-tracker:v1'

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw) as AppData
      return { ...d, settings: { ...DEFAULT_SETTINGS, ...d.settings } }
    }
  } catch {
    /* données corrompues : on repart de zéro */
  }
  return { version: 1, products: [], expenses: [], settings: DEFAULT_SETTINGS }
}

export function useStore() {
  const [data, setData] = useState<AppData>(load)

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data))
  }, [data])

  const upsertProduct = useCallback((p: Product) => {
    setData((d) => {
      const exists = d.products.some((x) => x.id === p.id)
      return { ...d, products: exists ? d.products.map((x) => (x.id === p.id ? p : x)) : [p, ...d.products] }
    })
  }, [])
  const deleteProduct = useCallback((id: string) => {
    setData((d) => ({ ...d, products: d.products.filter((x) => x.id !== id) }))
  }, [])
  const upsertExpense = useCallback((e: Expense) => {
    setData((d) => {
      const exists = d.expenses.some((x) => x.id === e.id)
      return { ...d, expenses: exists ? d.expenses.map((x) => (x.id === e.id ? e : x)) : [e, ...d.expenses] }
    })
  }, [])
  const deleteExpense = useCallback((id: string) => {
    setData((d) => ({ ...d, expenses: d.expenses.filter((x) => x.id !== id) }))
  }, [])
  const updateSettings = useCallback((s: Settings) => setData((d) => ({ ...d, settings: s })), [])
  const replaceAll = useCallback((next: AppData) => setData(next), [])
  /** Remplace tous les articles issus de Google Sheets par la version à jour de la feuille. */
  const applySheet = useCallback((fresh: Product[], summary: string) => {
    setData((d) => ({
      ...d,
      products: [...fresh, ...d.products.filter((p) => p.origin !== 'sheet')],
      settings: { ...d.settings, lastSync: new Date().toISOString(), lastSyncSummary: summary },
    }))
  }, [])

  return { data, upsertProduct, deleteProduct, upsertExpense, deleteExpense, updateSettings, replaceAll, applySheet }
}

export type Store = ReturnType<typeof useStore>
