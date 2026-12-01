import { useEffect, useSyncExternalStore } from 'react'
import type { Platform, Product } from '../types'
import { FastBuyEngine } from './engine'
import { isSite } from '../lib/site'
import { loadDoc, saveDoc } from '../lib/cloud'
import { analyzeSite, siteAiReady } from './ai-site'
import { playSound } from './notify'

/** Instance unique : la surveillance continue quand on change de page. */
export const engine = new FastBuyEngine(
  isSite
    ? {
        // site privé : IA via le compte Claude, alerte = bannière + son (pas de notification système)
        analyze: analyzeSite,
        hasAiKey: siteAiReady,
        notify: (o, s, update) => {
          if (update || !s.notify.sound) return true
          playSound(o.final.verdict === 'risque' ? s.notify.soundRisk : o.final.priority === 'urgente' ? s.notify.soundUrgent : s.notify.soundOpportunity, s.notify.volume)
          return true
        },
      }
    : {},
)

if (isSite) {
  void loadDoc('fastbuy').then((d) => {
    if (d) engine.importState(d)
    let t: ReturnType<typeof setTimeout> | undefined
    engine.subscribe(() => {
      clearTimeout(t)
      t = setTimeout(() => saveDoc('fastbuy', engine.exportState() as unknown as Record<string, unknown>), 2500)
    })
  })
}

export function useFastBuy(products: Product[], platforms: Platform[]) {
  useEffect(() => engine.setContext(products, platforms), [products, platforms])
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot)
}

/** Réduit une image importée (capture d'écran d'annonce) pour l'analyse IA et le stockage local. */
export async function downscaleImage(file: File, max = 1280, quality = 0.85): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = rej
      i.src = url
    })
    const k = Math.min(1, max / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k)
    c.height = Math.round(img.height * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', quality)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Garde l'écran allumé pendant la surveillance (si le navigateur le permet). */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false
    const acquire = async () => {
      try {
        if (document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen')
        if (cancelled) void lock?.release()
      } catch {
        /* refusé (batterie faible…) */
      }
    }
    void acquire()
    const onVis = () => document.visibilityState === 'visible' && void acquire()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVis)
      void lock?.release()
    }
  }, [active])
}
