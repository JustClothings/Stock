import { useCallback, useEffect, useRef, useState } from 'react'
import { loadApp, saveApp } from './cloud'
import { isSite } from './site'
import type { AppData, Expense, Product, Settings } from '../types'
import { DEFAULT_SETTINGS } from './defaults'

const KEY = 'achat-revente-tracker:v1'

function load(): AppData {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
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
  // mode site : la sauvegarde en ligne fait foi ; on n'écrit rien avant de l'avoir lue
  const cloudReady = useRef(!isSite)

  useEffect(() => {
    if (!isSite) return
    let cancelled = false
    void loadApp().then((cloud) => {
      if (cancelled) return
      if (cloud) setData({ ...cloud, settings: { ...DEFAULT_SETTINGS, ...cloud.settings } })
      cloudReady.current = true
      // première utilisation : on envoie les données déjà présentes dans ce navigateur
      if (!cloud) setData((d) => ({ ...d }))
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
    } catch {
      /* stockage local indisponible ou plein */
    }
    if (isSite && cloudReady.current) saveApp(data)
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
