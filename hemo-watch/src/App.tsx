import { Bell, Droplet, FlaskConical, HeartPulse, Home as HomeIcon, Lightbulb, ShieldAlert, SlidersHorizontal, User, Watch, Zap } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CartridgeFlow } from './components/CartridgeFlow'
import { ParamSheet } from './components/ParamSheet'
import { Btn, Disclaimer, Sheet, cx } from './components/ui'
import { SCENARIOS } from './data/scenarios'
import { useStore } from './lib/store'
import { UICtx, type UI } from './lib/ui'
import { Advice } from './pages/Advice'
import { Alerts } from './pages/Alerts'
import { Blood } from './pages/Blood'
import { Home } from './pages/Home'
import { Intervention } from './pages/Intervention'
import { MODELS, Profile } from './pages/Profile'
import type { CartridgeId, TabId } from './types'

export const SLOGAN = '« Votre sang sait. HEMO WATCH vous prévient. »'
const TABS: { id: TabId; label: string; icon: typeof HomeIcon; pro?: boolean }[] = [
  { id: 'accueil', label: 'Accueil', icon: HomeIcon },
  { id: 'sang', label: 'Mon sang', icon: Droplet },
  { id: 'alertes', label: 'Alertes', icon: ShieldAlert },
  { id: 'conseils', label: 'Conseils', icon: Lightbulb },
  { id: 'intervention', label: 'Intervention', icon: Zap, pro: true },
  { id: 'profil', label: 'Profil', icon: User },
]

export function Logo({ className }: { className?: string }) {
  return <span className={cx('flex items-center gap-2 whitespace-nowrap font-display font-semibold tracking-tight', className)}>
    <span className="relative grid size-8 place-items-center rounded-xl bg-blood"><Droplet size={16} fill="white" className="text-white" /></span>
    <span>HEMO<span className="text-blood"> </span>WATCH</span>
  </span>
}

export default function App() {
  const s = useStore()
  const [tab, setTab] = useState<TabId>(() => { const h = location.hash.slice(1) as TabId; return TABS.some(t => t.id === h) ? h : 'accueil' })
  const [param, setParam] = useState<string | null>(null)
  const [cart, setCart] = useState<{ open: boolean; c?: CartridgeId }>({ open: false })
  const [scen, setScen] = useState(false)
  const [toastMsg, setToastMsg] = useState('')
  const pro = s.settings.model === 'PRO'
  const tabs = TABS.filter(t => !t.pro || pro)

  useEffect(() => { if (tab === 'intervention' && !pro) setTab('accueil') }, [pro, tab])
  useEffect(() => { try { history.replaceState(null, '', '#' + tab) } catch { /* cadre restreint */ } window.scrollTo(0, 0) }, [tab])
  useEffect(() => { const f = () => { const h = location.hash.slice(1) as TabId; if (TABS.some(t => t.id === h)) setTab(h) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { if (!toastMsg) return; const t = setTimeout(() => setToastMsg(''), 2600); return () => clearTimeout(t) }, [toastMsg])

  const toast = useCallback((m: string) => setToastMsg(m), [])
  const ui: UI = useMemo(() => ({ openParam: setParam, openCartridge: c => setCart({ open: true, c }), openScenarios: () => setScen(true), goTab: setTab, toast }), [toast])
  const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  const hour = new Date().getHours()
  const greet = hour < 6 ? 'Bonne nuit' : hour < 18 ? 'Bonjour' : 'Bonsoir'

  return <UICtx.Provider value={ui}>
    <div className="min-h-full lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* Barre latérale (ordinateur) */}
      <aside className="sticky top-0 hidden h-svh flex-col border-r border-line/60 p-5 lg:flex">
        <Logo className="text-lg" />
        <p className="mt-2 text-xs leading-relaxed text-mute">{SLOGAN}</p>
        <nav className="mt-8 space-y-1" aria-label="Navigation principale">
          {tabs.map(t => { const I = t.icon; return <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}
            className={cx('flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition', tab === t.id ? 'bg-card text-snow' : 'text-mute hover:text-snow')}>
            <I size={18} className={tab === t.id ? 'text-blood' : ''} />{t.label}
            {t.id === 'alertes' && s.unread > 0 && <span className="ml-auto rounded-full bg-blood px-2 text-xs text-white">{s.unread}</span>}
            {t.pro && <span className="ml-auto rounded-md bg-white/8 px-1.5 text-[10px]">PRO</span>}
          </button> })}
        </nav>
        <div className="mt-auto space-y-3">
          <button onClick={() => setCart({ open: true })} className="flex w-full items-center gap-2 rounded-xl bg-blood px-3 py-3 text-sm font-semibold text-white"><FlaskConical size={16} /> Analyse par cartouche</button>
          <div className="rounded-xl bg-card p-3 text-xs text-mute">Modèle <strong className="text-snow">HEMO WATCH {s.settings.model}</strong></div>
        </div>
      </aside>

      <div className="min-w-0">
        {/* En-tête */}
        <header className="sticky top-0 z-30 border-b border-line/50 bg-ink/85 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
            <Logo className="lg:hidden" />
            <div className="hidden min-w-0 sm:block lg:block">
              <div className="truncate text-sm font-semibold">{greet} {s.profile.firstName}</div>
              <div className="truncate text-xs capitalize text-mute">{date}</div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <button onClick={() => setScen(true)} className="flex min-h-10 items-center gap-1.5 rounded-full border border-warn/50 px-3 text-xs font-semibold text-warn hover:bg-warn/10" aria-label="Changer de scénario de démonstration">
                <SlidersHorizontal size={14} className="shrink-0" /><span className="hidden sm:inline">Démo · </span><span className="max-w-[92px] truncate sm:max-w-none">{SCENARIOS.find(x => x.id === s.scenario)!.label}</span>
              </button>
              <button onClick={s.watch.toggle} disabled={s.watch.state === 'connecting'} aria-label={s.watch.state === 'on' ? 'Montre connectée, appuyer pour déconnecter' : 'Connecter la montre'}
                className={cx('relative grid size-10 place-items-center rounded-full', s.watch.state === 'on' ? 'bg-ok/15 text-ok' : 'bg-white/6 text-mute')}>
                <Watch size={18} className={s.watch.state === 'connecting' ? 'animate-pulse' : ''} />
                {s.watch.state === 'on' && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-ok" />}
              </button>
              <button onClick={() => setTab('alertes')} aria-label={`Notifications, ${s.unread} non lues`} className="relative grid size-10 place-items-center rounded-full bg-white/6">
                <Bell size={18} />{s.unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-blood px-1 text-[10px] font-bold text-white">{s.unread}</span>}
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 pb-32 pt-5 sm:px-6 lg:pb-16">
          <div className="mb-4 sm:hidden"><div className="text-lg font-semibold">{greet} {s.profile.firstName}</div><div className="text-xs capitalize text-mute">{date}</div></div>
          {tab === 'accueil' && <Home />}
          {tab === 'sang' && <Blood />}
          {tab === 'alertes' && <Alerts />}
          {tab === 'conseils' && <Advice />}
          {tab === 'profil' && <Profile />}
          {tab === 'intervention' && pro && <Intervention />}
          {tab !== 'profil' && <Disclaimer className="mt-10" />}
        </main>
      </div>

      {/* Barre d'onglets (mobile) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line/60 bg-ink/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="Navigation principale">
        <div className="mx-auto flex max-w-xl">
          {tabs.map(t => { const I = t.icon; return <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}
            className={cx('relative flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold', tab === t.id ? 'text-snow' : 'text-mute')}>
            <I size={20} className={tab === t.id ? 'text-blood' : ''} />{t.label}
            {t.id === 'alertes' && s.unread > 0 && <span className="absolute right-[22%] top-2 size-2 rounded-full bg-blood" />}
          </button> })}
        </div>
      </nav>
      <button onClick={() => setCart({ open: true })} aria-label="Lancer une analyse par cartouche" className="fixed bottom-20 right-4 z-40 grid size-14 place-items-center rounded-full bg-blood text-white shadow-lg shadow-blood/30 lg:hidden"><FlaskConical size={22} /></button>
    </div>

    <ParamSheet id={param} onClose={() => setParam(null)} />
    <CartridgeFlow open={cart.open} initial={cart.c} onClose={() => setCart({ open: false })} />

    <Sheet open={scen} onClose={() => setScen(false)} title="Scénarios de démonstration">
      <p className="text-sm text-mute">Les données de Nathan évoluent selon le scénario choisi : constantes, analyses, alertes, conseils et Indice HEMO. Toutes les données sont fictives.</p>
      <div className="mt-4 space-y-2">{SCENARIOS.map(x => <button key={x.id} onClick={() => { s.setScenario(x.id); setScen(false); toast(`Scénario : ${x.label}`) }} aria-pressed={s.scenario === x.id}
        className={cx('w-full rounded-2xl border p-4 text-left transition', s.scenario === x.id ? 'border-blood bg-blood/10' : 'border-line bg-card hover:border-mute/50')}>
        <div className="font-semibold">{x.label}</div><div className="mt-1 text-sm text-mute">{x.summary}</div></button>)}</div>
    </Sheet>

    <Sheet open={!s.settings.onboarded} onClose={() => s.setSettings(x => ({ ...x, onboarded: true }))} title="Bienvenue">
      <div className="text-center"><Logo className="justify-center text-2xl" /><p className="mt-3 font-display text-lg">{SLOGAN}</p>
        <p className="mt-3 text-sm text-mute">Profil de démonstration : Nathan, 22 ans. Aucune montre, aucun compte ni connexion internet n'est nécessaire.</p></div>
      <h3 className="mt-6 text-sm font-semibold">Choisissez votre modèle</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">{MODELS.map(m => <button key={m.id} onClick={() => s.setSettings(x => ({ ...x, model: m.id }))} aria-pressed={s.settings.model === m.id}
        className={cx('rounded-2xl border p-4 text-left', s.settings.model === m.id ? 'border-blood bg-blood/10' : 'border-line bg-card')}>
        <div className="flex items-center gap-2 font-semibold">{m.id === 'PRO' ? <Zap size={16} className="text-blood" /> : <HeartPulse size={16} className="text-blood" />}{m.name}</div>
        <ul className="mt-2 space-y-0.5 text-xs text-mute">{m.features.map(f => <li key={f}>· {f}</li>)}</ul></button>)}</div>
      <p className="mt-3 text-xs text-mute">Modifiable à tout moment dans Profil.</p>
      <Disclaimer className="mt-4" />
      <Btn className="mt-4 w-full" onClick={() => s.setSettings(x => ({ ...x, onboarded: true }))}>Commencer avec {s.settings.model}</Btn>
    </Sheet>

    {toastMsg && <div role="status" className="fade-up fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-snow px-5 py-3 text-sm font-semibold text-ink shadow-xl lg:bottom-8">{toastMsg}</div>}
  </UICtx.Provider>
}
