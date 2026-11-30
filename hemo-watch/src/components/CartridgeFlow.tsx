import { Check, CheckCircle2, Cpu, Droplet, ScanLine } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CARTRIDGES, paramsOfCartridge } from '../data/params'
import { fmt, fmtRef, simulateResult, statusOf } from '../lib/data'
import { useStore } from '../lib/store'
import { useUI } from '../lib/ui'
import type { CartridgeId } from '../types'
import { Badge, Btn, cx, Fictive, Sheet } from './ui'

type Step = 'choose' | 'recognize' | 'select' | 'sample' | 'analyze' | 'results'
const STEPS: { id: Step; label: string }[] = [
  { id: 'choose', label: 'Insertion' }, { id: 'recognize', label: 'Reconnaissance' }, { id: 'select', label: 'Analyses' },
  { id: 'sample', label: 'Prélèvement' }, { id: 'analyze', label: 'Analyse' }, { id: 'results', label: 'Résultats' },
]
const ANALYZE_STEPS = ['Séparation plasma / cellules', 'Comptage optique des cellules', 'Réactions enzymatiques', 'Contrôle qualité interne', 'Calcul des résultats']

export function CartridgeFlow({ open, initial, onClose }: { open: boolean; initial?: CartridgeId; onClose: () => void }) {
  const { scenario, addRecord } = useStore()
  const { toast } = useUI()
  const [step, setStep] = useState<Step>('choose')
  const [cart, setCart] = useState<CartridgeId>(initial ?? 'BASIC')
  const [sel, setSel] = useState<string[]>([])
  const [progress, setProgress] = useState(0)
  const [results, setResults] = useState<{ paramId: string; value: number }[]>([])
  const [saved, setSaved] = useState(false)
  const c = CARTRIDGES.find(x => x.id === cart)!
  const params = paramsOfCartridge(cart)

  useEffect(() => { if (open) { setStep(initial ? 'recognize' : 'choose'); setCart(initial ?? 'BASIC'); setSaved(false); setProgress(0) } }, [open, initial])
  useEffect(() => {
    if (step !== 'recognize') return
    setSel(paramsOfCartridge(cart).map(p => p.id))
    const t = setTimeout(() => setStep('select'), 1800)
    return () => clearTimeout(t)
  }, [step, cart])
  useEffect(() => {
    if (step === 'sample' || step === 'analyze') {
      setProgress(0)
      const total = step === 'sample' ? 3200 : c.duration * 1000
      const t0 = Date.now()
      const iv = setInterval(() => {
        const k = Math.min(1, (Date.now() - t0) / total); setProgress(k)
        if (k >= 1) {
          clearInterval(iv)
          if (step === 'sample') setStep('analyze')
          else { setResults(sel.map(id => ({ paramId: id, value: simulateResult(id, scenario) }))); setStep('results') }
        }
      }, 60)
      return () => clearInterval(iv)
    }
  }, [step, cart, c.duration, sel, scenario])

  const save = () => {
    addRecord({ id: 'r' + Date.now(), date: Date.now(), cartridge: cart, results })
    setSaved(true); toast(`${c.name} : ${results.length} résultats enregistrés dans l'historique`)
  }
  const idx = STEPS.findIndex(s => s.id === step)
  const lot = `L${(cart.charCodeAt(0) * 37 + 4211).toString().slice(0, 4)}-26`

  return <Sheet open={open} onClose={onClose} title="Analyse par cartouche" wide>
    <ol className="no-scrollbar mb-6 flex gap-1 overflow-x-auto" aria-label="Étapes">
      {STEPS.map((s, i) => <li key={s.id} className="flex min-w-[88px] flex-1 flex-col gap-1.5">
        <span className={cx('h-1 rounded-full', i <= idx ? 'bg-blood' : 'bg-white/10')} />
        <span className={cx('text-[11px] font-medium whitespace-nowrap', i === idx ? 'text-snow' : 'text-mute')}>{s.label}</span>
      </li>)}
    </ol>

    {step === 'choose' && <div className="fade-up">
      <p className="text-sm text-mute">Insérez une cartouche dans le module sous le bracelet. Chaque cartouche à usage unique contient une micro-aiguille et les réactifs d'un panel d'analyses.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {CARTRIDGES.map(k => <button key={k.id} onClick={() => setCart(k.id)} aria-pressed={cart === k.id}
          className={cx('flex items-center gap-4 rounded-2xl border p-4 text-left transition', cart === k.id ? 'border-snow bg-card2' : 'border-line bg-card hover:border-mute/50')}>
          <CartridgeArt color={k.color} />
          <span><span className="block font-display font-semibold">{k.name}</span><span className="mt-0.5 block text-xs text-mute">{k.desc}</span>
            <span className="mt-1 block text-xs text-mute">{paramsOfCartridge(k.id).length} analyses · {k.volume} · {k.duration} min</span></span>
        </button>)}
      </div>
      <Btn className="mt-5 w-full" onClick={() => setStep('recognize')}>Insérer {c.name}</Btn>
    </div>}

    {step === 'recognize' && <div className="fade-up grid place-items-center py-8 text-center">
      <div className="relative overflow-hidden rounded-2xl"><CartridgeArt color={c.color} big /><div className="scan absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-transparent via-white/40 to-transparent" /></div>
      <p className="mt-5 flex items-center gap-2 font-semibold"><ScanLine size={18} className="text-blood" /> Lecture de la puce de la cartouche…</p>
      <p className="mt-1 text-sm text-mute">{c.name} · lot {lot} · à utiliser avant 06/2027</p>
    </div>}

    {step === 'select' && <div className="fade-up">
      <div className="flex items-center gap-3 rounded-2xl bg-ok/10 p-3 text-sm text-ok"><CheckCircle2 size={18} /> {c.name} reconnue · lot {lot} · température de conservation conforme</div>
      <div className="mt-4 flex items-center justify-between"><h3 className="font-semibold">Analyses disponibles</h3>
        <button className="text-sm text-mute underline" onClick={() => setSel(sel.length === params.length ? [] : params.map(p => p.id))}>{sel.length === params.length ? 'Tout décocher' : 'Tout cocher'}</button></div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {params.map(p => { const on = sel.includes(p.id); return <button key={p.id} onClick={() => setSel(on ? sel.filter(x => x !== p.id) : [...sel, p.id])} aria-pressed={on}
          className={cx('flex min-h-12 items-center gap-3 rounded-xl border px-3 text-left text-sm', on ? 'border-snow/60 bg-card2' : 'border-line bg-card text-mute')}>
          <span className={cx('grid size-5 place-items-center rounded-md border', on ? 'border-snow bg-snow text-ink' : 'border-mute')}>{on && <Check size={14} />}</span>{p.label}</button> })}
      </div>
      <p className="mt-4 text-xs text-mute">Avant de lancer : mains lavées et réchauffées, bracelet bien ajusté, position assise. Volume prélevé : {c.volume}.</p>
      <Btn className="mt-4 w-full" disabled={!sel.length} onClick={() => setStep('sample')}><Droplet size={16} /> Lancer le prélèvement ({sel.length})</Btn>
    </div>}

    {step === 'sample' && <div className="fade-up grid place-items-center py-6 text-center">
      <div className="relative grid size-40 place-items-center">
        <span className="pulse-ring absolute inset-6 rounded-full border-2 border-blood/60" />
        <div className="relative h-24 w-14 overflow-hidden rounded-b-[28px] rounded-t-lg border-2 border-snow/30">
          <div className="absolute inset-x-0 bottom-0 bg-blood transition-[height] duration-100" style={{ height: `${progress * 100}%` }} />
          <Droplet className="drop absolute left-1/2 top-0 -translate-x-1/2 text-blood" size={16} fill="currentColor" />
        </div>
      </div>
      <p className="mt-2 font-semibold">Micro-prélèvement en cours</p>
      <p className="mt-1 text-sm text-mute">Restez immobile. {Math.round(progress * parseInt(c.volume))} / {c.volume}</p>
    </div>}

    {step === 'analyze' && <div className="fade-up py-4">
      <div className="mx-auto grid size-28 place-items-center rounded-full border border-line"><Cpu className="spin-slow text-blood" size={40} /></div>
      <div className="mx-auto mt-6 h-2 max-w-md overflow-hidden rounded-full bg-white/8"><div className="h-full bg-blood" style={{ width: `${progress * 100}%` }} /></div>
      <ul className="mx-auto mt-5 max-w-md space-y-2 text-sm">
        {ANALYZE_STEPS.map((s, i) => { const done = progress > (i + 1) / ANALYZE_STEPS.length, cur = !done && progress > i / ANALYZE_STEPS.length
          return <li key={s} className={cx('flex items-center gap-3', done ? 'text-snow' : cur ? 'text-snow' : 'text-mute/60')}>
            <span className={cx('grid size-5 place-items-center rounded-full', done ? 'bg-ok text-ink' : cur ? 'border-2 border-blood' : 'border border-line')}>{done && <Check size={12} />}</span>{s}</li> })}
      </ul>
    </div>}

    {step === 'results' && <div className="fade-up">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-display text-lg font-semibold">{c.name} · résultats</h3><Fictive /></div>
      <div className="mt-3 divide-y divide-line/60 rounded-2xl bg-card">
        {results.map(r => { const p = paramsOfCartridge(cart).find(x => x.id === r.paramId)!; const s = statusOf(p, r.value, scenario)
          return <div key={r.paramId} className="flex items-center justify-between gap-3 px-4 py-3">
            <div><div className="text-sm font-medium">{p.label}</div><div className="text-xs text-mute">Réf. {fmtRef(p, scenario)}</div></div>
            <div className="flex items-center gap-3"><span className="tnum font-semibold whitespace-nowrap">{fmt(r.value, p.decimals)} {p.unit}</span><Badge s={s}>{s === 'ok' ? 'Normal' : s === 'warn' ? 'Hors réf.' : 'Alerte'}</Badge></div>
          </div> })}
      </div>
      <p className="mt-3 text-xs text-mute">Résultats simulés à partir du scénario en cours. Un résultat isolé hors des valeurs de référence ne constitue pas un diagnostic.</p>
      {saved ? <div className="mt-4 flex flex-wrap gap-3"><span className="flex items-center gap-2 text-sm text-ok"><CheckCircle2 size={18} /> Enregistré dans l'historique</span><Btn variant="soft" onClick={() => setStep('choose')}>Nouvelle analyse</Btn><Btn onClick={onClose}>Terminer</Btn></div>
        : <Btn className="mt-4 w-full" onClick={save}>Enregistrer dans l'historique</Btn>}
    </div>}
  </Sheet>
}

export function CartridgeArt({ color, big }: { color: string; big?: boolean }) {
  const s = big ? 2 : 1
  return <svg width={44 * s} height={64 * s} viewBox="0 0 44 64" aria-hidden className="shrink-0">
    <rect x="4" y="2" width="36" height="60" rx="10" fill="#1C2431" stroke="#3a4558" />
    <rect x="4" y="2" width="36" height="16" rx="8" fill={color} />
    <rect x="12" y="26" width="20" height="22" rx="4" fill="#080B12" stroke="#3a4558" />
    <circle cx="22" cy="37" r="5" fill={color} opacity=".85" />
    <rect x="16" y="54" width="12" height="3" rx="1.5" fill="#8A94A6" />
  </svg>
}
