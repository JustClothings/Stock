import { AlertTriangle, CheckCircle2, ChevronDown, Phone, Plus, ShieldCheck, Siren } from 'lucide-react'
import { useState } from 'react'
import { Badge, Btn, Card, Fictive, Segmented, Sheet, cx } from '../components/ui'
import { LEVEL, URGENCE } from '../lib/alerts'
import { fmtDateTime } from '../lib/data'
import { useStore } from '../lib/store'
import { useUI } from '../lib/ui'
import type { AlertItem } from '../types'

const SYMPTOMS = [
  { id: 'thorax', label: 'Douleur thoracique', urgent: true },
  { id: 'souffle', label: 'Essoufflement soudain', urgent: true },
  { id: 'malaise', label: 'Malaise grave, perte de connaissance', urgent: true },
  { id: 'saignement', label: 'Saignement abondant ou qui ne s\'arrête pas', urgent: true },
  { id: 'mollet', label: 'Mollet douloureux et gonflé', urgent: false },
  { id: 'fievre', label: 'Fièvre au-delà de 38,5 °C', urgent: false },
  { id: 'fatigue', label: 'Fatigue inhabituelle, essoufflement à l\'effort', urgent: false },
  { id: 'bleus', label: 'Bleus spontanés, saignement des gencives', urgent: false },
]

export function Alerts() {
  const { alerts, markRead, markAllRead, resolve, pushAlert } = useStore()
  const { openParam } = useUI()
  const [view, setView] = useState<'actives' | 'historique'>('actives')
  const [level, setLevel] = useState<'tous' | 'alert' | 'warn' | 'ok'>('tous')
  const [open, setOpen] = useState<string | null>(null)
  const [symOpen, setSymOpen] = useState(false)
  const [sym, setSym] = useState<string[]>([])
  const [urgent, setUrgent] = useState(false)

  const base = alerts.filter(a => view === 'actives' ? !a.resolved : a.resolved)
  const list = base.filter(a => level === 'tous' || a.level === level)
  const hasRed = alerts.some(a => !a.resolved && a.level === 'alert') || urgent

  const declare = () => {
    const chosen = SYMPTOMS.filter(s => sym.includes(s.id))
    const isUrgent = chosen.some(s => s.urgent)
    pushAlert({ id: 'sym' + Date.now(), level: isUrgent ? 'alert' : 'warn', title: isUrgent ? 'Symptômes nécessitant une évaluation urgente' : 'Symptômes déclarés', value: chosen.map(s => s.label).join(', '), date: Date.now(), read: false,
      explanation: isUrgent ? 'Vous avez déclaré un ou plusieurs symptômes qui peuvent traduire une urgence, quelles que soient vos valeurs mesurées.' : 'Symptômes enregistrés et associés à vos mesures du jour.',
      action: isUrgent ? URGENCE : 'Si les symptômes persistent ou s\'aggravent, consultez un médecin. Un mollet douloureux et gonflé justifie un avis médical le jour même.' })
    setUrgent(isUrgent); setSymOpen(false); setSym([]); setView('actives')
  }

  return <div className="fade-up">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="font-display text-3xl font-semibold tracking-tight">Alertes</h1><p className="mt-1 text-sm text-mute">Valeurs mesurées et symptômes déclarés, classés par niveau de vigilance.</p></div>
      <Fictive />
    </div>

    {hasRed && <div className="mt-5 rounded-3xl border border-blood/60 bg-blood/15 p-5">
      <div className="flex items-start gap-3"><Siren className="mt-0.5 shrink-0 text-blood" />
        <div><h2 className="font-semibold">En cas de douleur thoracique, d'essoufflement soudain ou de malaise grave</h2>
          <p className="mt-1 text-sm text-snow/80">N'attendez pas l'application : appelez les secours.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href="tel:15" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-blood px-5 font-semibold text-white"><Phone size={16} /> 15 · SAMU</a>
            <a href="tel:112" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-snow px-5 font-semibold text-ink"><Phone size={16} /> 112 · Urgences UE</a>
          </div></div></div>
    </div>}

    <div className="mt-5 grid grid-cols-3 gap-2">
      {(['ok', 'warn', 'alert'] as const).map(l => <button key={l} onClick={() => setLevel(level === l ? 'tous' : l)} aria-pressed={level === l}
        className={cx('rounded-2xl p-3 text-left transition', LEVEL[l].soft, level === l && 'ring-2 ring-snow/60')}>
        <div className={cx('text-xs font-bold', LEVEL[l].color)}>{l === 'ok' ? 'VERT' : l === 'warn' ? 'ORANGE' : 'ROUGE'}</div>
        <div className="mt-1 text-xs leading-snug text-snow/80">{l === 'ok' ? 'Paramètres stables' : l === 'warn' ? 'Anomalie ou évolution à surveiller' : 'Évaluation urgente nécessaire'}</div>
        <div className="mt-1 font-display text-xl font-semibold tnum">{base.filter(a => a.level === l).length}</div>
      </button>)}
    </div>

    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <Segmented value={view} onChange={setView} options={[{ id: 'actives', label: 'Actives' }, { id: 'historique', label: 'Historique' }]} />
      <div className="flex gap-2"><Btn variant="soft" onClick={markAllRead}>Tout marquer lu</Btn><Btn variant="ghost" onClick={() => setSymOpen(true)}><Plus size={16} /> Symptôme</Btn></div>
    </div>

    <div className="mt-4 space-y-2">
      {list.length === 0 && view === 'actives' && <Card className="flex items-center gap-4 bg-ok/10"><ShieldCheck className="shrink-0 text-ok" size={28} /><div><div className="font-semibold">Paramètres stables</div><p className="text-sm text-snow/75">Aucune alerte active{level !== 'tous' ? ' pour ce niveau' : ''}. Vos valeurs suivies sont dans leurs intervalles de référence.</p></div></Card>}
      {list.length === 0 && view === 'historique' && <Card className="text-sm text-mute">Aucune alerte dans l'historique pour ce filtre.</Card>}
      {list.map(a => <AlertCard key={a.id} a={a} open={open === a.id} onToggle={() => { setOpen(open === a.id ? null : a.id); markRead(a.id) }}
        onParam={a.paramId ? () => openParam(a.paramId!) : undefined} onResolve={() => resolve(a.id)} />)}
    </div>

    <p className="mt-6 text-xs leading-relaxed text-mute">HEMO WATCH ne diagnostique jamais automatiquement une thrombose, un cancer ou une infection à partir d'un biomarqueur isolé. Les alertes invitent à une évaluation médicale ; elles ne la remplacent pas.</p>

    <Sheet open={symOpen} onClose={() => setSymOpen(false)} title="Déclarer un symptôme">
      <p className="text-sm text-mute">Cochez ce que vous ressentez maintenant. Les symptômes marqués d'un point rouge déclenchent un message d'urgence.</p>
      <div className="mt-4 space-y-2">{SYMPTOMS.map(s => { const on = sym.includes(s.id); return <button key={s.id} onClick={() => setSym(on ? sym.filter(x => x !== s.id) : [...sym, s.id])} aria-pressed={on}
        className={cx('flex min-h-12 w-full items-center gap-3 rounded-xl border px-4 text-left text-sm', on ? 'border-snow/60 bg-card2' : 'border-line bg-card')}>
        <span className={cx('grid size-5 place-items-center rounded-md border', on ? 'border-snow bg-snow text-ink' : 'border-mute')}>{on && <CheckCircle2 size={14} />}</span>
        <span className="flex-1">{s.label}</span>{s.urgent && <span className="size-2 rounded-full bg-blood" aria-label="Urgent" />}</button> })}</div>
      {SYMPTOMS.some(s => s.urgent && sym.includes(s.id)) && <p className="mt-4 flex gap-2 rounded-xl bg-blood/15 p-3 text-sm"><AlertTriangle size={18} className="shrink-0 text-blood" /> Appelez le 15 ou le 112 sans attendre.</p>}
      <Btn className="mt-4 w-full" disabled={!sym.length} onClick={declare}>Enregistrer</Btn>
    </Sheet>
  </div>
}

function AlertCard({ a, open, onToggle, onParam, onResolve }: { a: AlertItem; open: boolean; onToggle: () => void; onParam?: () => void; onResolve: () => void }) {
  return <div className={cx('overflow-hidden rounded-2xl border bg-card transition', a.level === 'alert' ? 'border-blood/50' : a.level === 'warn' ? 'border-warn/30' : 'border-line/70')}>
    <button onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-3 p-4 text-left">
      <span className={cx('mt-1.5 size-2.5 shrink-0 rounded-full', LEVEL[a.level].bg)} />
      <span className="flex-1">
        <span className="flex flex-wrap items-center gap-2"><span className={cx('font-semibold', !a.read && !a.resolved && 'text-snow')}>{a.title}</span>{!a.read && !a.resolved && <span className="rounded-full bg-blood px-1.5 text-[10px] font-bold text-white">NOUVEAU</span>}</span>
        <span className="mt-0.5 block text-xs text-mute">{a.value && <span className="tnum font-semibold text-snow/80">{a.value} · </span>}{fmtDateTime(a.date)}</span>
      </span>
      <ChevronDown size={18} className={cx('mt-1 text-mute transition', open && 'rotate-180')} />
    </button>
    {open && <div className="fade-up border-t border-line/60 px-4 pb-4 pt-3 text-sm">
      <div className="flex flex-wrap gap-2"><Badge s={a.level} />{a.resolved && <Badge s="ok">Résolue</Badge>}</div>
      <h4 className="mt-3 text-xs font-semibold text-mute">Explication</h4><p className="mt-1 leading-relaxed text-snow/85">{a.explanation}</p>
      <h4 className="mt-3 text-xs font-semibold text-mute">Conduite à tenir</h4><p className="mt-1 leading-relaxed text-snow/85">{a.action}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {onParam && <Btn variant="soft" onClick={onParam}>Voir la courbe</Btn>}
        {!a.resolved && <Btn variant="ghost" onClick={onResolve}><CheckCircle2 size={16} /> Marquer comme traitée</Btn>}
      </div>
    </div>}
  </div>
}
