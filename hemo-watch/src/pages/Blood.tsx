import { ChevronRight, FlaskConical, History, Microscope, Radio } from 'lucide-react'
import { useState } from 'react'
import { CartridgeArt } from '../components/CartridgeFlow'
import { Sparkline } from '../components/charts'
import { Badge, Card, Fictive, SectionTitle, StatusDot, cx } from '../components/ui'
import { CARTRIDGES, CATEGORIES, PARAM, PARAMS, SOURCE_LABEL } from '../data/params'
import { fmt, fmtDateTime, fmtRef, history, refFor, statusOf } from '../lib/data'
import { useStore } from '../lib/store'
import { useUI } from '../lib/ui'
import type { CategoryId } from '../types'

const SRC_ICON = { optique: Radio, cartouche: FlaskConical, laboratoire: Microscope }

export function Blood() {
  const { scenario, values, records } = useStore()
  const { openParam, openCartridge } = useUI()
  const [cat, setCat] = useState<CategoryId>('oxygene')
  const [showHist, setShowHist] = useState(false)
  const c = CATEGORIES.find(x => x.id === cat)!
  const list = PARAMS.filter(p => p.cat === cat)
  const counts = (id: CategoryId) => PARAMS.filter(p => p.cat === id).map(p => statusOf(p, values[p.id], scenario))

  return <div className="fade-up">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="font-display text-3xl font-semibold tracking-tight">Mon sang</h1><p className="mt-1 text-sm text-mute">Laboratoire biologique · {PARAMS.filter(p => !p.notMeasured && p.cat !== 'vital').length} paramètres suivis</p></div>
      <Fictive />
    </div>

    {/* Cartouches */}
    <div className="no-scrollbar -mx-4 mt-5 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0">
      {CARTRIDGES.map(k => <button key={k.id} onClick={() => openCartridge(k.id)} className="flex min-w-[220px] items-center gap-3 rounded-2xl border border-line bg-card p-3 text-left transition hover:border-mute/50 sm:min-w-0">
        <CartridgeArt color={k.color} /><span><span className="block text-sm font-semibold">{k.name}</span><span className="block text-xs text-mute">{k.desc}</span></span>
      </button>)}
    </div>

    {/* Catégories */}
    <div className="no-scrollbar -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="tablist">
      {CATEGORIES.map(k => { const ss = counts(k.id); const s = ss.includes('alert') ? 'alert' : ss.includes('warn') ? 'warn' : 'ok'
        return <button key={k.id} role="tab" aria-selected={cat === k.id} onClick={() => setCat(k.id)}
          className={cx('flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition', cat === k.id ? 'bg-snow text-ink' : 'bg-card text-mute hover:text-snow')}>
          <span className="opacity-60">{k.letter}</span>{k.label}<StatusDot s={s} className="size-2" />
        </button> })}
    </div>

    <Card className="mt-4">
      <h2 className="font-display text-xl font-semibold">{c.letter}. {c.label}</h2>
      <p className="mt-2 text-sm leading-relaxed text-snow/80">{c.intro}</p>
      {c.science && <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {c.science.map((s, i) => <div key={s.title} className={cx('rounded-2xl p-4', i === 3 || i === 4 ? 'bg-blood/10' : 'bg-white/4')}>
          <h3 className="text-sm font-semibold">{s.title}</h3><p className="mt-1.5 text-xs leading-relaxed text-snow/75">{s.text}</p></div>)}
      </div>}
    </Card>

    <div className="mt-3 space-y-2">
      {(cat === 'oxygene' ? [...list.filter(p => p.id !== 'spo2'), PARAM.spo2] : list).map(p => {
        const h = history(p.id, scenario, records); const v = values[p.id]; const s = statusOf(p, v, scenario)
        const Icon = SRC_ICON[p.source]
        return <button key={p.id} onClick={() => openParam(p.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-2xl bg-card p-4 text-left transition hover:bg-card2 sm:grid-cols-[minmax(0,1.6fr)_120px_minmax(0,1fr)_170px]">
          <div>
            <div className="flex items-center gap-2 font-medium">{p.label}{p.short && p.short !== p.label && <span className="text-xs text-mute">{p.short}</span>}</div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mute"><span className="flex items-center gap-1"><Icon size={12} />{SOURCE_LABEL[p.source]}</span><span>Réf. {fmtRef(p, scenario)}</span></div>
          </div>
          <div className="text-right sm:order-3"><span className="font-display text-xl font-semibold tnum">{p.notMeasured ? '—' : fmt(v, p.decimals)}</span> <span className="text-xs text-mute">{p.unit}</span></div>
          <div className="hidden sm:order-2 sm:block"><Sparkline points={h.slice(p.source === 'optique' ? -30 : -10)} height={30} refBand={refFor(p, scenario)} color={s === 'ok' ? '#8A94A6' : s === 'warn' ? '#F29A38' : s === 'alert' ? '#C9273B' : '#3a4558'} /></div>
          <div className="col-span-2 flex items-center justify-between gap-2 sm:order-4 sm:col-span-1"><Badge s={s} /><ChevronRight size={18} className="text-mute" /></div>
        </button>
      })}
    </div>
    {cat === 'avance' && <p className="mt-3 rounded-2xl bg-blood/10 p-4 text-sm leading-relaxed text-snow/85">Aucun biomarqueur de cette section ne permet seul de diagnostiquer un cancer, un infarctus ou une thrombose. HEMO WATCH ne dépiste pas les cancers : ces marqueurs se prescrivent et s'interprètent dans un contexte clinique précis.</p>}

    <SectionTitle action={<button onClick={() => setShowHist(!showHist)} className="text-sm text-mute hover:text-snow">{showHist ? 'Masquer' : 'Afficher'}</button>}><span className="flex items-center gap-2"><History size={18} /> Historique des analyses</span></SectionTitle>
    {showHist && <div className="space-y-2">
      {[...records].reverse().map(r => <Card key={r.id} className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">HEMO {r.cartridge}</strong><span className="text-xs text-mute">{fmtDateTime(r.date)} · {r.results.length} résultats</span></div>
        <div className="mt-2 flex flex-wrap gap-2">{r.results.map(x => { const p = PARAM[x.paramId]; return <button key={x.paramId} onClick={() => openParam(p.id)} className="flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-xs"><StatusDot s={statusOf(p, x.value, scenario)} className="size-1.5" />{p.short ?? p.label} {fmt(x.value, p.decimals)}</button> })}</div>
      </Card>)}
      {history('hb', scenario, []).slice().reverse().slice(0, 6).map(pt => <Card key={pt.t} className="flex flex-wrap items-center justify-between gap-2 p-4">
        <strong className="text-sm">Bilan HEMO BASIC + COAG + INFLAM</strong><span className="text-xs text-mute">{fmtDateTime(pt.t)} · données de démonstration</span>
      </Card>)}
    </div>}
  </div>
}
