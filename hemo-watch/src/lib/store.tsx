import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_TREATMENTS, SCENARIO, valuesFor } from '../data/scenarios'
import { SimulatedWatch, type LiveVitals } from '../devices'
import type { AlertItem, AnalysisRecord, DoseLog, Profile, ScenarioId, Settings, Treatment } from '../types'
import { liveAlerts, pastAlerts } from './alerts'
import { currentValues } from './data'
import { hemoIndex, type HemoIndex } from './insights'

function useStored<T>(key: string, init: T) {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem('hw:' + key); return s ? { ...init, ...JSON.parse(s) } as T : init } catch { return init }
  })
  useEffect(() => { try { localStorage.setItem('hw:' + key, JSON.stringify(v)) } catch { /* stockage indisponible */ } }, [key, v])
  return [v, setV] as const
}
function useStoredList<T>(key: string, init: T[]) {
  const [v, setV] = useState<T[]>(() => { try { const s = localStorage.getItem('hw:' + key); return s ? JSON.parse(s) as T[] : init } catch { return init } })
  useEffect(() => { try { localStorage.setItem('hw:' + key, JSON.stringify(v)) } catch { /* stockage indisponible */ } }, [key, v])
  return [v, setV] as const
}

export const DEMO_PROFILE: Profile = { firstName: 'Nathan', age: 22, height: 175, weight: 72, bloodGroup: 'Inconnu', history: 'Aucun antécédent déclaré', allergies: 'Pollens de graminées' }
const DEFAULT_SETTINGS: Settings = {
  model: 'PRO', onboarded: false,
  notif: { orange: true, conseils: true, rappels: true, resume: false },
  privacy: { localOnly: true, shareDoctor: false, anonymousStats: false },
}

interface Store {
  scenario: ScenarioId; setScenario: (s: ScenarioId) => void
  settings: Settings; setSettings: (f: (s: Settings) => Settings) => void
  profile: Profile; setProfile: (p: Profile) => void
  treatments: Treatment[]; setTreatments: (t: Treatment[]) => void
  records: AnalysisRecord[]; addRecord: (r: AnalysisRecord) => void
  values: Record<string, number>
  alerts: AlertItem[]; unread: number
  markRead: (id: string) => void; markAllRead: () => void; resolve: (id: string) => void; pushAlert: (a: AlertItem) => void
  doseLogs: DoseLog[]; logDose: (l: DoseLog) => void
  index: HemoIndex
  watch: { state: 'off' | 'connecting' | 'on'; live?: LiveVitals; toggle: () => void }
  resetDemo: () => void
}

const SEV = { alert: 0, warn: 1, ok: 2 } as const
const Ctx = createContext<Store | null>(null)
export const useStore = () => { const c = useContext(Ctx); if (!c) throw new Error('Store manquant'); return c }

export function StoreProvider({ children }: { children: ReactNode }) {
  const [app, setApp] = useStored('app', { scenario: 'stable' as ScenarioId })
  const [settings, setSettingsRaw] = useStored<Settings>('settings', DEFAULT_SETTINGS)
  const [profile, setProfile] = useStored<Profile>('profile', DEMO_PROFILE)
  const [customTreatments, setCustomTreatments] = useStoredList<Treatment>('treatments', DEFAULT_TREATMENTS)
  const [records, setRecords] = useStoredList<AnalysisRecord>('records', [])
  const [extraAlerts, setExtraAlerts] = useStoredList<AlertItem>('alerts-extra', [])
  const [alertState, setAlertState] = useStored<{ read: string[]; resolved: string[] }>('alerts-state', { read: [], resolved: [] })
  const [doseLogs, setDoseLogs] = useStoredList<DoseLog>('doses', [])
  const scenario = app.scenario
  const setScenario = useCallback((s: ScenarioId) => setApp({ scenario: s }), [setApp])
  const setSettings = useCallback((f: (s: Settings) => Settings) => setSettingsRaw(f), [setSettingsRaw])

  const values = useMemo(() => currentValues(scenario, records), [scenario, records])
  const treatments = useMemo(() => [...(SCENARIO[scenario].treatments ?? []), ...customTreatments], [scenario, customTreatments])

  const alerts = useMemo(() => {
    const all = [...extraAlerts, ...liveAlerts(scenario, values), ...pastAlerts()]
    return all.map(a => ({ ...a, read: a.read || alertState.read.includes(a.id), resolved: a.resolved || alertState.resolved.includes(a.id) }))
      .sort((a, b) => Number(a.resolved) - Number(b.resolved) || SEV[a.level] - SEV[b.level] || b.date - a.date)
  }, [extraAlerts, scenario, values, alertState])
  const unread = alerts.filter(a => !a.read && !a.resolved && a.level !== 'ok').length

  // Montre simulée
  const watchRef = useRef<SimulatedWatch | null>(null)
  const [watchState, setWatchState] = useState<'off' | 'connecting' | 'on'>('connecting')
  const [live, setLive] = useState<LiveVitals>()
  const base = useMemo(() => { const v = valuesFor(scenario); return { fc: v.fc, spo2: v.spo2, temp: v.temp, vfc: v.vfc } }, [scenario])
  useEffect(() => {
    const w = new SimulatedWatch(base)
    watchRef.current = w
    const unsub = w.subscribe(setLive)
    w.connect().then(() => setWatchState('on'))
    return () => { unsub(); w.disconnect() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { watchRef.current?.setBase(base) }, [base])
  const toggleWatch = useCallback(() => {
    const w = watchRef.current; if (!w) return
    if (watchState === 'on') { w.disconnect(); setWatchState('off') }
    else if (watchState === 'off') { setWatchState('connecting'); w.connect().then(() => setWatchState('on')) }
  }, [watchState])

  const index = useMemo(() => hemoIndex(scenario, values, records, watchState === 'on'), [scenario, values, records, watchState])

  const store: Store = {
    scenario, setScenario, settings, setSettings, profile, setProfile,
    treatments, setTreatments: t => setCustomTreatments(t.filter(x => !(SCENARIO[scenario].treatments ?? []).some(s => s.id === x.id))),
    records, addRecord: r => setRecords(rs => [...rs, r]),
    values, alerts, unread,
    markRead: id => setAlertState(s => ({ ...s, read: [...new Set([...s.read, id])] })),
    markAllRead: () => setAlertState(s => ({ ...s, read: [...new Set([...s.read, ...alerts.map(a => a.id)])] })),
    resolve: id => setAlertState(s => ({ read: [...new Set([...s.read, id])], resolved: [...new Set([...s.resolved, id])] })),
    pushAlert: a => setExtraAlerts(x => [a, ...x]),
    doseLogs, logDose: l => setDoseLogs(x => [l, ...x].slice(0, 200)),
    index,
    watch: { state: watchState, live, toggle: toggleWatch },
    resetDemo: () => {
      setRecords([]); setExtraAlerts([]); setAlertState({ read: [], resolved: [] }); setDoseLogs([])
      setProfile(DEMO_PROFILE); setCustomTreatments(DEFAULT_TREATMENTS); setApp({ scenario: 'stable' })
    },
  }
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}
