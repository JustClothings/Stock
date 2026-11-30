import { Activity, BedDouble, ChevronRight, Droplet, Footprints, HeartPulse, Lightbulb, Thermometer, Timer, Waves, Wind } from 'lucide-react'
import { useMemo } from 'react'
import { Bars, Ring, Sparkline } from '../components/charts'
import { TrendIcon } from '../components/ParamSheet'
import { Badge, Card, Fictive, Pill, SectionTitle, StatusDot, cx } from '../components/ui'
import { PARAM } from '../data/params'
import { SCENARIO } from '../data/scenarios'
import { LEVEL } from '../lib/alerts'
import { DAY, filterRange, fmt, fmtDate, history, rng, statusOf, trendOf } from '../lib/data'
import { adviceFor } from '../lib/insights'
import { useStore } from '../lib/store'
import { useUI } from '../lib/ui'

const VITALS = [
  { id: 'fc', icon: HeartPulse, color: '#C9273B' },
  { id: 'spo2', icon: Wind, color: '#5AB0FF' },
  { id: 'temp', icon: Thermometer, color: '#F29A38' },
  { id: 'vfc', icon: Waves, color: '#34C77B' },
] as const
const LABS = ['hb', 'ht', 'plq', 'leuco', 'crp', 'gly']

export function Home() {
  const { scenario, values, records, index, watch, alerts } = useStore()
  const { openParam, openCartridge, goTab } = useUI()
  const sc = SCENARIO[scenario]
  const advice = adviceFor(scenario)[0]
  const live = watch.state === 'on' ? watch.live : undefined
  const lastRecord = records[records.length - 1]
  const lastLabDate = lastRecord?.date ?? history('hb', scenario, records).at(-1)!.t
  const activeAlerts = alerts.filter(a => !a.resolved && a.level !== 'ok')
  const ringColor = index.level === 'ok' ? '#34C77B' : index.level === 'warn' ? '#F29A38' : '#C9273B'

  const weekSteps = useMemo(() => { const r = rng('steps' + scenario); return Array.from({ length: 7 }, (_, i) => i === 6 ? sc.activity.steps : Math.round(sc.activity.steps * (0.7 + r() * 0.6))) }, [scenario, sc.activity.steps])

  const stability = [
    { label: 'Oxygénation', ids: ['spo2', 'hb'] },
    { label: 'Coagulation', ids: ['plq', 'inr', 'tp'] },
    { label: 'Inflammation', ids: ['crp', 'leuco', 'temp'] },
    { label: 'Métabolisme', ids: ['gly', 'hba1c'] },
  ].map(g => {
    const ss = g.ids.map(id => statusOf(PARAM[id], values[id], scenario))
    return { ...g, s: ss.includes('alert') ? 'alert' as const : ss.includes('warn') ? 'warn' as const : 'ok' as const }
  })

  return <div className="fade-up">
    {/* Indice HEMO */}
    <Card className="relative overflow-hidden p-6">
      <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-blood/20 blur-3xl" />
      <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-center">
        <Ring value={index.score} color={ringColor}>
          <div><div className="font-display text-5xl font-semibold tnum tracking-tight">{index.score}</div><div className="text-xs text-mute">Indice HEMO</div></div>
        </Ring>
        <div className="w-full">
          <div className="flex flex-wrap items-center gap-2"><Badge s={index.level} >{index.label}</Badge><Fictive /></div>
          <p className="mt-3 text-[15px] leading-relaxed text-snow/90">{index.summary}</p>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-2xl bg-white/4 p-3"><div className="text-xs text-mute">Stabilité des valeurs</div><div className="mt-1 font-semibold tnum">{index.stability} / 100</div></div>
            <div className="rounded-2xl bg-white/4 p-3"><div className="text-xs text-mute">Données récentes</div><div className="mt-1 font-semibold tnum">{Math.round(index.availability * 100)} %</div></div>
          </div>
          <p className="mt-3 text-xs text-mute">Score de stabilité et de disponibilité des données. Ce n'est pas un diagnostic de santé.</p>
        </div>
      </div>
    </Card>

    {activeAlerts.length > 0 && <button onClick={() => goTab('alertes')} className={cx('mt-4 flex w-full items-center gap-3 rounded-2xl p-4 text-left', activeAlerts.some(a => a.level === 'alert') ? 'bg-blood/20' : 'bg-warn/12')}>
      <StatusDot s={activeAlerts.some(a => a.level === 'alert') ? 'alert' : 'warn'} />
      <span className="flex-1 text-sm"><strong>{activeAlerts[0].title}</strong>{activeAlerts.length > 1 && <span className="text-mute"> et {activeAlerts.length - 1} autre{activeAlerts.length > 2 ? 's' : ''} alerte{activeAlerts.length > 2 ? 's' : ''}</span>}</span>
      <ChevronRight size={18} className="text-mute" />
    </button>}

    {/* Constantes */}
    <SectionTitle action={<span className="flex items-center gap-2 text-xs text-mute">{live ? <><span className="relative flex size-2"><span className="pulse-ring absolute inset-0 rounded-full bg-ok" /><span className="relative size-2 rounded-full bg-ok" /></span>En direct</> : watch.state === 'connecting' ? 'Connexion…' : 'Montre déconnectée · dernières valeurs'}</span>}>Constantes</SectionTitle>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {VITALS.map(v => {
        const p = PARAM[v.id]
        const val = live ? live[v.id] : values[v.id]
        const pts = filterRange(history(v.id, scenario, records), '7j')
        const s = statusOf(p, val, scenario)
        const Icon = v.icon
        return <Card key={v.id} onClick={() => openParam(v.id)} className="p-4">
          <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-xs font-medium text-mute"><Icon size={15} style={{ color: v.color }} className={v.id === 'fc' && live ? 'heart' : ''} />{p.short}</span><StatusDot s={s} /></div>
          <div className="mt-2 flex items-baseline gap-1"><span className="font-display text-3xl font-semibold tnum tracking-tight">{fmt(val, p.decimals)}</span><span className="text-xs text-mute">{p.unit}</span></div>
          <div className="mt-2"><Sparkline points={pts} color={v.color} refBand={p.ref} /></div>
          <div className="mt-1 text-[11px] text-mute">7 derniers jours</div>
        </Card>
      })}
    </div>

    {/* Stabilité */}
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {stability.map(g => <div key={g.label} className="flex items-center gap-2 rounded-2xl bg-card px-3 py-3 text-sm"><StatusDot s={g.s} /><span className="flex-1">{g.label}</span><span className={cx('text-xs font-semibold', LEVEL[g.s].color)}>{g.s === 'ok' ? 'Stable' : g.s === 'warn' ? 'Vigilance' : 'Alerte'}</span></div>)}
    </div>

    {/* Analyses */}
    <SectionTitle action={<button onClick={() => goTab('sang')} className="flex items-center gap-1 text-sm text-mute hover:text-snow">Mon sang <ChevronRight size={16} /></button>}>Dernières analyses</SectionTitle>
    <Card className="p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 px-5 py-4">
        <div className="flex items-center gap-2 text-sm"><Droplet size={16} className="text-blood" /> {lastRecord ? `Cartouche HEMO ${lastRecord.cartridge}` : 'Bilan HEMO BASIC'} · {fmtDate(lastLabDate, { day: 'numeric', month: 'long' })}</div>
        <button onClick={() => openCartridge()} className="rounded-full bg-blood px-4 py-2 text-sm font-semibold text-white hover:brightness-110">Nouvelle analyse</button>
      </div>
      <div className="grid grid-cols-2 divide-line/60 sm:grid-cols-3 lg:grid-cols-6">
        {LABS.map(id => {
          const p = PARAM[id]; const h = history(id, scenario, records); const v = values[id]; const s = statusOf(p, v, scenario)
          return <button key={id} onClick={() => openParam(id)} className="border-line/60 p-4 text-left transition hover:bg-white/3 [&:not(:last-child)]:border-b sm:border-r">
            <div className="flex items-center justify-between text-xs text-mute">{p.short ?? p.label}<StatusDot s={s} /></div>
            <div className="mt-1.5 flex items-baseline gap-1"><span className="font-display text-xl font-semibold tnum">{fmt(v, p.decimals)}</span><span className="text-[11px] text-mute">{p.unit}</span><TrendIcon t={trendOf(h.slice(-4))} className="ml-auto text-mute" /></div>
            <div className="mt-2"><Sparkline points={h.slice(-8)} height={26} color={s === 'ok' ? '#8A94A6' : s === 'warn' ? '#F29A38' : '#C9273B'} /></div>
          </button>
        })}
      </div>
    </Card>

    {/* Conseil du jour + activité */}
    <div className="mt-8 grid gap-3 lg:grid-cols-[1.1fr_1fr]">
      <Card onClick={() => goTab('conseils')} className="relative overflow-hidden bg-gradient-to-br from-blood/25 to-card">
        <span className="flex items-center gap-2 text-xs font-semibold text-snow/80"><Lightbulb size={15} /> Conseil du jour</span>
        <h3 className="mt-3 font-display text-xl font-semibold leading-snug">{advice.title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-snow/80">{advice.text}</p>
        {advice.why && <Pill className="mt-3">{advice.why}</Pill>}
      </Card>
      <Card>
        <div className="flex items-center justify-between"><h3 className="flex items-center gap-2 font-semibold"><Activity size={17} className="text-blood" /> Activité</h3><span className="text-xs text-mute">Hier</span></div>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <div><div className="flex items-center gap-1.5 text-xs text-mute"><Footprints size={14} /> Pas</div><div className="mt-1 font-display text-2xl font-semibold tnum">{sc.activity.steps.toLocaleString('fr-FR')}</div><div className="mt-2"><Bars values={weekSteps} /></div></div>
          <div className="space-y-3">
            <div><div className="flex items-center gap-1.5 text-xs text-mute"><BedDouble size={14} /> Sommeil</div><div className="font-display text-xl font-semibold tnum">{Math.floor(sc.activity.sleep)} h {String(Math.round((sc.activity.sleep % 1) * 60)).padStart(2, '0')}</div></div>
            <div><div className="flex items-center gap-1.5 text-xs text-mute"><Timer size={14} /> Immobilité</div><div className="font-display text-xl font-semibold tnum">{Math.floor(sc.activity.still / 60)} h {String(sc.activity.still % 60).padStart(2, '0')}</div></div>
            <div><div className="flex items-center gap-1.5 text-xs text-mute"><Activity size={14} /> Minutes actives</div><div className="font-display text-xl font-semibold tnum">{sc.activity.active} min</div></div>
          </div>
        </div>
        <p className="mt-3 text-[11px] text-mute">Pas des 7 derniers jours · mesurés par l'accéléromètre, mis à jour le {fmtDate(Date.now() - DAY, { day: 'numeric', month: 'long' })}.</p>
      </Card>
    </div>
  </div>
}
