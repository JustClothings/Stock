import { ArrowDownRight, ArrowRight, ArrowUpRight, Bluetooth, Check, Clock, Pause, Pill, Play, Snowflake, Square, Sun, Syringe, Thermometer, Undo2, Wind } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { LineChart } from '../components/charts'
import { Badge, Btn, Card, Fictive, Segmented, cx } from '../components/ui'
import { valuesFor } from '../data/scenarios'
import { SimulatedActuator } from '../devices'
import { fmt, rng } from '../lib/data'
import { useStore } from '../lib/store'
import { useUI } from '../lib/ui'

type Mod = 'compress' | 'dose' | 'thermo' | 'gluco'
const MODS: { id: Mod; label: string; icon: typeof Wind }[] = [
  { id: 'compress', label: 'HEMO-COMPRESS', icon: Wind }, { id: 'dose', label: 'HEMO-DOSE', icon: Pill },
  { id: 'thermo', label: 'THERMO-CARE', icon: Thermometer }, { id: 'gluco', label: 'GLUCO-ACTIVE', icon: Syringe },
]

export function Intervention() {
  const [mod, setMod] = useState<Mod>('compress')
  return <div className="fade-up">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="font-display text-3xl font-semibold tracking-tight">Intervention</h1><p className="mt-1 text-sm text-mute">Modules PRO pour piloter des dispositifs compatibles.</p></div>
      <Fictive />
    </div>
    <div className="mt-4 rounded-2xl border border-warn/40 bg-warn/10 p-3 text-sm text-snow/90">Simulation : aucune action thérapeutique réelle n'est déclenchée. Les réglages d'un vrai dispositif restent ceux de la prescription médicale.</div>
    <div className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0" role="tablist">
      {MODS.map(m => { const I = m.icon; return <button key={m.id} role="tab" aria-selected={mod === m.id} onClick={() => setMod(m.id)}
        className={cx('flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold transition', mod === m.id ? 'bg-snow text-ink' : 'bg-card text-mute hover:text-snow')}><I size={16} />{m.label}</button> })}
    </div>
    <div className="mt-4">{mod === 'compress' ? <Compress /> : mod === 'dose' ? <Dose /> : mod === 'thermo' ? <Thermo /> : <Gluco />}</div>
  </div>
}

function usePair(id: string, kind: 'compression' | 'thermique' | 'glucose') {
  const dev = useMemo(() => new SimulatedActuator(id, kind), [id, kind])
  const [state, setState] = useState<'off' | 'pairing' | 'on'>(() => { try { return localStorage.getItem('hw:pair:' + id) === '1' ? 'on' : 'off' } catch { return 'off' } })
  const pair = () => { setState('pairing'); dev.connect().then(() => { setState('on'); try { localStorage.setItem('hw:pair:' + id, '1') } catch { /* */ } }) }
  const unpair = () => { setState('off'); try { localStorage.removeItem('hw:pair:' + id) } catch { /* */ } }
  return { dev, state, pair, unpair }
}

function PairCard({ name, state, pair, unpair }: { name: string; state: 'off' | 'pairing' | 'on'; pair: () => void; unpair: () => void }) {
  return <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
    <span className="flex items-center gap-3"><span className={cx('grid size-10 place-items-center rounded-full', state === 'on' ? 'bg-ok/15 text-ok' : 'bg-white/6 text-mute')}><Bluetooth size={18} className={state === 'pairing' ? 'animate-pulse' : ''} /></span>
      <span><span className="block text-sm font-semibold">{name}</span><span className="block text-xs text-mute">{state === 'on' ? 'Associé · batterie 82 % (simulé)' : state === 'pairing' ? 'Recherche du dispositif…' : 'Non associé'}</span></span></span>
    {state === 'on' ? <Btn variant="ghost" onClick={unpair}>Dissocier</Btn> : <Btn onClick={pair} disabled={state === 'pairing'}>{state === 'pairing' ? 'Association…' : 'Associer'}</Btn>}
  </Card>
}

function useTimer(total: number, running: boolean, onEnd: () => void) {
  const [left, setLeft] = useState(total)
  useEffect(() => { setLeft(total) }, [total])
  useEffect(() => {
    if (!running) return
    setLeft(l => (l <= 0 ? total : l))
    const iv = setInterval(() => setLeft(l => { if (l <= 1) { clearInterval(iv); onEnd(); return 0 } return l - 1 }), 1000)
    return () => clearInterval(iv)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running])
  return [left, setLeft] as const
}
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

function Slider({ label, value, min, max, step = 1, unit, onChange, disabled }: { label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (v: number) => void; disabled?: boolean }) {
  return <label className={cx('block', disabled && 'opacity-50')}>
    <span className="flex justify-between text-sm"><span>{label}</span><span className="tnum font-semibold">{fmt(value, step < 1 ? 1 : 0)} {unit}</span></span>
    <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={e => onChange(Number(e.target.value))} className="mt-2 w-full accent-[#C9273B]" />
    <span className="flex justify-between text-[11px] text-mute"><span>{min} {unit}</span><span>{max} {unit}</span></span>
  </label>
}

function Compress() {
  const { toast } = useUI()
  const p = usePair('compress', 'compression')
  const [mode, setMode] = useState<'sequentiel' | 'continu' | 'intermittent'>('sequentiel')
  const [pressure, setPressure] = useState(30)
  const [duration, setDuration] = useState(20)
  const [running, setRunning] = useState(false)
  const [left] = useTimer(duration * 60, running, () => { setRunning(false); toast('Séance HEMO-COMPRESS terminée (simulation)') })
  const [phase, setPhase] = useState(0)
  useEffect(() => { if (!running) return; const iv = setInterval(() => setPhase(x => (x + 1) % 5), 900); return () => clearInterval(iv) }, [running])
  const start = async () => { await p.dev.apply({ mode, pressure, duration }); setRunning(true) }
  return <div className="grid gap-3 lg:grid-cols-[1fr_1.1fr]">
    <div className="space-y-3">
      <PairCard name="Brassard de compression jambe gauche" {...p} />
      <Card>
        <div className="flex items-center justify-between"><h3 className="font-semibold">État</h3><Badge s={running ? 'ok' : 'none'}>{running ? 'Séance en cours' : 'À l\'arrêt'}</Badge></div>
        <div className="mx-auto mt-6 flex w-28 flex-col-reverse gap-1.5">
          {[0, 1, 2, 3].map(i => { const on = running && (mode === 'continu' || (mode === 'sequentiel' ? phase > i : phase % 2 === 0))
            return <div key={i} className={cx('h-12 rounded-2xl border border-line transition-all duration-500', on ? 'bg-blood/70 scale-x-110' : 'bg-white/5')} /> })}
        </div>
        <p className="mt-2 text-center text-[11px] text-mute">Cheville → cuisse</p>
        <div className="mt-5 grid grid-cols-2 gap-3 text-center">
          <div className="rounded-2xl bg-white/4 p-3"><div className="text-xs text-mute">Pression</div><div className="font-display text-2xl font-semibold tnum">{running ? pressure : 0} <span className="text-sm text-mute">mmHg</span></div></div>
          <div className="rounded-2xl bg-white/4 p-3"><div className="text-xs text-mute">Temps restant</div><div className="font-display text-2xl font-semibold tnum">{mmss(left)}</div></div>
        </div>
      </Card>
    </div>
    <Card className="space-y-5">
      <h3 className="font-semibold">Réglages</h3>
      <div><div className="mb-2 text-sm">Mode</div><Segmented size="sm" value={mode} onChange={setMode} options={[{ id: 'sequentiel', label: 'Séquentiel' }, { id: 'continu', label: 'Continu' }, { id: 'intermittent', label: 'Intermittent' }]} /></div>
      <Slider label="Pression cible" value={pressure} min={20} max={50} unit="mmHg" onChange={setPressure} disabled={running} />
      <Slider label="Durée" value={duration} min={5} max={45} step={5} unit="min" onChange={setDuration} disabled={running} />
      <div className="flex gap-2">{running ? <Btn variant="danger" className="flex-1" onClick={() => setRunning(false)}><Square size={16} /> Arrêter</Btn>
        : <Btn className="flex-1" disabled={p.state !== 'on'} onClick={start}><Play size={16} /> Démarrer la séance simulée</Btn>}</div>
      {p.state !== 'on' && <p className="text-xs text-mute">Associez d'abord le brassard.</p>}
      <p className="text-xs leading-relaxed text-mute">Plafond de sécurité 50 mmHg et arrêt automatique. Ne pas utiliser en cas de suspicion de phlébite, d'artérite ou de plaie : la compression est une prescription médicale.</p>
    </Card>
  </div>
}

function Dose() {
  const { treatments, doseLogs, logDose, scenario } = useStore()
  const { toast } = useUI()
  const today = new Date().toDateString()
  const slots = treatments.flatMap(t => t.times.map(time => ({ t, time }))).sort((a, b) => a.time.localeCompare(b.time))
  const logFor = (tid: string, time: string) => doseLogs.find(l => l.treatmentId === tid && l.time === time && new Date(l.date).toDateString() === today)
  const now = new Date(); const nowStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const next = slots.find(s => !logFor(s.t.id, s.time) && s.time >= nowStr) ?? slots.find(s => !logFor(s.t.id, s.time))
  const mins = next ? (() => { const [h, m] = next.time.split(':').map(Number); let d = h * 60 + m - (now.getHours() * 60 + now.getMinutes()); if (d < 0) d += 1440; return d })() : 0
  const r = rng('adh' + scenario)
  const week = Array.from({ length: 7 }, (_, i) => i === 6 ? (slots.length ? slots.filter(s => logFor(s.t.id, s.time)?.state === 'pris').length / slots.length : 1) : 0.75 + r() * 0.25)
  const adherence = Math.round((week.reduce((a, b) => a + b, 0) / 7) * 100)
  const act = (tid: string, time: string, state: 'pris' | 'reporté') => { logDose({ id: 'd' + Date.now(), treatmentId: tid, time, date: Date.now(), state }); toast(state === 'pris' ? 'Prise enregistrée' : 'Prise reportée de 30 minutes') }
  return <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr]">
    <Card className="p-0">
      <div className="flex items-center justify-between border-b border-line/60 px-5 py-4"><h3 className="font-semibold">Aujourd'hui</h3><span className="text-xs text-mute">{now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
      {slots.length === 0 && <p className="p-5 text-sm text-mute">Aucun traitement déclaré. Ajoutez-en depuis l'onglet Profil.</p>}
      <ul className="divide-y divide-line/60">{slots.map(({ t, time }) => { const l = logFor(t.id, time)
        return <li key={t.id + time} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
          <span className="w-12 font-display font-semibold tnum">{time}</span>
          <div className="flex-1"><div className="font-medium">{t.name}</div><div className="text-xs text-mute">{t.dose}{t.note ? ` · ${t.note}` : ''}</div></div>
          {l ? <span className="flex items-center gap-2"><Badge s={l.state === 'pris' ? 'ok' : 'warn'}>{l.state === 'pris' ? 'Pris' : 'Reporté'}</Badge></span>
            : <span className="flex gap-2"><Btn variant="soft" className="min-h-10 px-3" onClick={() => act(t.id, time, 'reporté')}><Clock size={15} /> Reporter</Btn><Btn className="min-h-10 px-3" onClick={() => act(t.id, time, 'pris')}><Check size={15} /> Pris</Btn></span>}
        </li> })}</ul>
    </Card>
    <div className="space-y-3">
      <Card><div className="text-xs text-mute">Prochaine prise</div>
        {next ? <><div className="mt-1 font-display text-2xl font-semibold">{next.t.name}</div><div className="text-sm text-mute">à {next.time} · dans {Math.floor(mins / 60)} h {String(mins % 60).padStart(2, '0')}</div></> : <div className="mt-1 font-semibold">Toutes les prises du jour sont faites</div>}
      </Card>
      <Card><div className="flex items-center justify-between"><div className="text-xs text-mute">Observance sur 7 jours</div><span className="font-display text-xl font-semibold tnum">{adherence} %</span></div>
        <div className="mt-3 flex items-end gap-1.5" style={{ height: 60 }}>{week.map((w, i) => <span key={i} className={cx('flex-1 rounded', w > 0.9 ? 'bg-ok' : w > 0.6 ? 'bg-warn' : 'bg-blood')} style={{ height: `${Math.max(8, w * 100)}%` }} />)}</div>
        <div className="mt-1 flex justify-between text-[11px] text-mute"><span>J−6</span><span>Aujourd'hui</span></div></Card>
      <Card><h3 className="text-sm font-semibold">Historique</h3>
        <ul className="mt-2 space-y-1.5 text-sm">{doseLogs.slice(0, 6).map(l => { const t = treatments.find(x => x.id === l.treatmentId)
          return <li key={l.id} className="flex justify-between gap-2"><span className="truncate">{t?.name ?? 'Traitement retiré'} · {l.time}</span><span className="text-xs text-mute whitespace-nowrap">{l.state} · {new Date(l.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span></li> })}
          {doseLogs.length === 0 && <li className="text-mute">Aucune prise enregistrée.</li>}</ul></Card>
      <p className="text-xs leading-relaxed text-mute">HEMO-DOSE rappelle les prises prescrites ; il ne calcule ni n'ajuste jamais une dose. {valuesFor(scenario).inr > 3 ? "Votre INR est au-dessus de la cible : contactez votre médecin avant la prochaine prise d'antivitamine K." : ''}</p>
    </div>
  </div>
}

function Thermo() {
  const { toast } = useUI()
  const p = usePair('thermo', 'thermique')
  const [mode, setMode] = useState<'froid' | 'chaud'>('froid')
  const [target, setTarget] = useState(15)
  const [zone, setZone] = useState('Genou')
  const [duration, setDuration] = useState(15)
  const [running, setRunning] = useState(false)
  const [temp, setTemp] = useState(32)
  const [left] = useTimer(duration * 60, running, () => { setRunning(false); toast('THERMO-CARE : séance terminée (simulation)') })
  useEffect(() => { setTarget(mode === 'froid' ? 15 : 40) }, [mode])
  useEffect(() => {
    const goal = running ? target : 32
    const iv = setInterval(() => setTemp(t => Math.abs(t - goal) < 0.15 ? goal : Math.round((t + (goal - t) * 0.12) * 10) / 10), 500)
    return () => clearInterval(iv)
  }, [running, target])
  const start = async () => { await p.dev.apply({ mode, target, zone, duration }); setRunning(true) }
  const pct = (temp - 8) / (44 - 8)
  return <div className="grid gap-3 lg:grid-cols-[1fr_1.1fr]">
    <div className="space-y-3">
      <PairCard name="Patch thermique THERMO-CARE" {...p} />
      <Card className="text-center">
        <div className="relative mx-auto grid size-48 place-items-center rounded-full" style={{ background: `conic-gradient(${mode === 'froid' ? '#5AB0FF' : '#F29A38'} ${pct * 360}deg, rgba(255,255,255,.06) 0)` }}>
          <div className="grid size-40 place-items-center rounded-full bg-card"><div>
            {mode === 'froid' ? <Snowflake className="mx-auto text-[#5AB0FF]" /> : <Sun className="mx-auto text-warn" />}
            <div className="mt-1 font-display text-4xl font-semibold tnum">{fmt(temp, 1)}°</div><div className="text-xs text-mute">Surface · cible {target} °C</div></div></div>
        </div>
        <div className="mt-4 flex justify-center gap-3 text-sm"><Badge s={running ? 'ok' : 'none'}>{running ? (Math.abs(temp - target) < 0.5 ? 'Température atteinte' : mode === 'froid' ? 'Refroidissement…' : 'Réchauffement…') : 'À l\'arrêt'}</Badge><span className="tnum text-mute">{mmss(left)}</span></div>
      </Card>
    </div>
    <Card className="space-y-5">
      <h3 className="font-semibold">Réglages</h3>
      <Segmented value={mode} onChange={m => !running && setMode(m)} options={[{ id: 'froid', label: <span className="flex items-center gap-1.5"><Snowflake size={14} /> Refroidir</span> }, { id: 'chaud', label: <span className="flex items-center gap-1.5"><Sun size={14} /> Réchauffer</span> }]} />
      <Slider label="Température cible" value={target} min={mode === 'froid' ? 10 : 36} max={mode === 'froid' ? 20 : 42} unit="°C" onChange={setTarget} disabled={running} />
      <Slider label="Durée" value={duration} min={5} max={20} step={5} unit="min" onChange={setDuration} disabled={running} />
      <div><div className="mb-2 text-sm">Zone</div><div className="flex flex-wrap gap-2">{['Genou', 'Épaule', 'Cheville', 'Nuque', 'Lombaires'].map(z => <button key={z} disabled={running} onClick={() => setZone(z)} aria-pressed={zone === z} className={cx('min-h-10 rounded-full px-4 text-sm font-medium', zone === z ? 'bg-snow text-ink' : 'bg-white/6 text-mute')}>{z}</button>)}</div></div>
      {running ? <Btn variant="danger" className="w-full" onClick={() => setRunning(false)}><Pause size={16} /> Arrêter</Btn>
        : <Btn className="w-full" disabled={p.state !== 'on'} onClick={start}><Play size={16} /> Démarrer · {zone}</Btn>}
      <p className="text-xs leading-relaxed text-mute">Limites de sécurité : 10 °C et 42 °C, 20 minutes maximum, arrêt automatique. Ne jamais appliquer sur une peau insensible, une plaie ou une zone de mauvaise circulation.</p>
    </Card>
  </div>
}

function Gluco() {
  const { scenario } = useStore()
  const p = usePair('gluco', 'glucose')
  const [unit, setUnit] = useState<'mgdl' | 'gl'>('mgdl')
  const [tick, setTick] = useState(0)
  useEffect(() => { if (p.state !== 'on') return; const iv = setInterval(() => setTick(t => t + 1), 5000); return () => clearInterval(iv) }, [p.state])
  const fasting = valuesFor(scenario).gly * 100
  const curve = useMemo(() => {
    const r = rng('cgm' + scenario); const now = Date.now(); const pts = []
    const meals = [7.5, 12.5, 19.5]; const peak = scenario === 'gly' ? 95 : 45
    for (let i = 96; i >= 0; i--) {
      const t = now - i * 15 * 60_000; const h = new Date(t).getHours() + new Date(t).getMinutes() / 60
      let v = fasting + (r() - 0.5) * 6
      for (const m of meals) { const d = h - m; if (d > 0 && d < 3) v += peak * Math.exp(-((d - 0.8) ** 2) / 0.35) }
      pts.push({ t, v: Math.round(v) })
    }
    return pts
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario, fasting, tick])
  const last = curve[curve.length - 1].v, prev = curve[curve.length - 3].v
  const tir = Math.round(curve.filter(x => x.v >= 70 && x.v <= 180).length / curve.length * 100)
  const avg = Math.round(curve.reduce((a, b) => a + b.v, 0) / curve.length)
  const conv = (v: number) => unit === 'mgdl' ? fmt(v, 0) : fmt(v / 100, 2)
  const u = unit === 'mgdl' ? 'mg/dL' : 'g/L'
  const Trend = last - prev > 4 ? ArrowUpRight : last - prev < -4 ? ArrowDownRight : ArrowRight
  const s = last < 70 || last > 250 ? 'alert' : last > 180 ? 'warn' : 'ok'
  return <div className="space-y-3">
    <PairCard name="Capteur de glucose compatible (CGM)" {...p} />
    {p.state !== 'on' ? <Card className="grid place-items-center py-12 text-center"><div className="relative grid size-24 place-items-center"><span className={cx('absolute inset-0 rounded-full border-2 border-blood/50', p.state === 'pairing' && 'pulse-ring')} /><Syringe className="text-blood" size={32} /></div>
      <p className="mt-4 font-semibold">{p.state === 'pairing' ? 'Approchez le bracelet du capteur…' : 'Aucun capteur associé'}</p><p className="mt-1 max-w-sm text-sm text-mute">Associez un capteur de glucose en continu pour afficher votre glycémie interstitielle toutes les 15 minutes.</p>
      {p.state === 'off' && <Btn className="mt-4" onClick={p.pair}><Bluetooth size={16} /> Associer le capteur</Btn>}</Card>
    : <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="sm:col-span-1"><div className="flex items-center justify-between text-xs text-mute">Glucose actuel<Segmented size="sm" value={unit} onChange={setUnit} options={[{ id: 'mgdl', label: 'mg/dL' }, { id: 'gl', label: 'g/L' }]} /></div>
          <div className="mt-2 flex items-center gap-2"><span className="font-display text-5xl font-semibold tnum">{conv(last)}</span><span className="text-sm text-mute">{u}</span><Trend className="text-snow/80" /></div>
          <div className="mt-2"><Badge s={s}>{s === 'ok' ? 'Dans la cible' : s === 'warn' ? 'Au-dessus de la cible' : last < 70 ? 'Hypoglycémie' : 'Très élevé'}</Badge></div></Card>
        <Card><div className="text-xs text-mute">Temps dans la cible (70 – 180 mg/dL)</div><div className="mt-2 font-display text-3xl font-semibold tnum">{tir} %</div><div className="mt-2 h-2 overflow-hidden rounded-full bg-white/8"><div className={cx('h-full', tir >= 70 ? 'bg-ok' : 'bg-warn')} style={{ width: `${tir}%` }} /></div><div className="mt-1 text-[11px] text-mute">Objectif habituel : plus de 70 %</div></Card>
        <Card><div className="text-xs text-mute">Moyenne sur 24 h</div><div className="mt-2 font-display text-3xl font-semibold tnum">{conv(avg)} <span className="text-sm text-mute">{u}</span></div><div className="mt-1 text-[11px] text-mute">Glycémie à jeun du scénario : {conv(fasting)} {u}</div></Card>
      </div>
      <Card><div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Dernières 24 heures</h3><span className="text-xs text-mute">Repas vers 7 h 30, 12 h 30 et 19 h 30</span></div>
        <LineChart points={curve.map(x => ({ t: x.t, v: unit === 'mgdl' ? x.v : x.v / 100 }))} refBand={unit === 'mgdl' ? [70, 180] : [0.7, 1.8]} unit={u} decimals={unit === 'mgdl' ? 0 : 2} color="#7C8CF8" showTime /></Card>
      <p className="flex items-start gap-2 text-xs leading-relaxed text-mute"><Undo2 size={14} className="mt-0.5 shrink-0" /> Le glucose interstitiel suit la glycémie avec 5 à 15 minutes de retard. Vérifiez par une glycémie capillaire avant toute décision de traitement.</p>
    </>}
  </div>
}
