import { ArrowDownRight, ArrowRight, ArrowUpRight, FlaskConical, Info, Radio, ShieldAlert, Stethoscope } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { PARAM, SOURCE_LABEL } from '../data/params'
import { filterRange, fmt, fmtDate, fmtRef, history, refFor, statusOf, trendOf } from '../lib/data'
import { useStore } from '../lib/store'
import type { Range } from '../types'
import { LineChart } from './charts'
import { Badge, Fictive, Pill, Segmented, Sheet } from './ui'

export const TrendIcon = ({ t, className }: { t: number; className?: string }) =>
  t > 0 ? <ArrowUpRight size={16} className={className} aria-label="En hausse" /> : t < 0 ? <ArrowDownRight size={16} className={className} aria-label="En baisse" /> : <ArrowRight size={16} className={className} aria-label="Stable" />

export function ParamSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { scenario, records } = useStore()
  const p = id ? PARAM[id] : null
  const [range, setRange] = useState<Range>('6m')
  const all = useMemo(() => (p ? history(p.id, scenario, records) : []), [p, scenario, records])
  const pts = useMemo(() => filterRange(all, range), [all, range])
  const [a, setA] = useState<number | ''>('')
  const [b, setB] = useState<number | ''>('')
  useEffect(() => { setRange(p?.source === 'optique' ? '30j' : '6m'); setA(''); setB('') }, [id, p?.source])
  if (!p) return null
  const last = all[all.length - 1]
  const s = statusOf(p, last?.v, scenario)
  const ref = refFor(p, scenario)
  const trend = trendOf(pts)
  const pa = all.find(x => x.t === a), pb = all.find(x => x.t === b)
  const unit = p.unit
  const opts = [...all].reverse().slice(0, p.source === 'optique' ? 60 : 40)
  return <Sheet open={!!id} onClose={onClose} title={p.label} wide>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="flex items-baseline gap-2">
          <span className="font-display text-5xl font-semibold tnum tracking-tight">{last ? fmt(last.v, p.decimals) : '—'}</span>
          <span className="text-mute">{unit}</span>
          {last && <TrendIcon t={trend} className="text-mute" />}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Badge s={s} />
          <Pill>Référence : {fmtRef(p, scenario)}</Pill>
          <Pill>{p.source === 'optique' ? <Radio size={12} /> : <FlaskConical size={12} />}{SOURCE_LABEL[p.source]}</Pill>
        </div>
        {last && <p className="mt-2 text-xs text-mute">Dernière mesure : {fmtDate(last.t, { day: 'numeric', month: 'long', year: 'numeric' })}</p>}
      </div>
      <Fictive />
    </div>

    {p.notMeasured ? <p className="mt-6 rounded-2xl bg-white/4 p-4 text-sm text-mute">Ce paramètre n'est pas dosé dans ce profil. Il ne peut l'être qu'en laboratoire spécialisé, sur prescription.</p> : <>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Segmented size="sm" value={range} onChange={setRange} options={[{ id: '7j', label: '7 jours' }, { id: '30j', label: '30 jours' }, { id: '6m', label: '6 mois' }]} />
        <span className="text-xs text-mute">{pts.length} mesure{pts.length > 1 ? 's' : ''} · touchez la courbe</span>
      </div>
      <div className="mt-3 rounded-2xl bg-card p-3">
        <LineChart points={pts} refBand={ref} unit={unit} decimals={p.decimals} marks={[a, b].filter((x): x is number => x !== '' && pts.some(q => q.t === x))} />
        <p className="mt-1 flex items-center gap-2 text-xs text-mute"><span className="inline-block h-2.5 w-5 rounded bg-ok/25" /> Intervalle de référence indicatif</p>
      </div>

      <div className="mt-4 rounded-2xl bg-card p-4">
        <h3 className="text-sm font-semibold">Comparer deux dates</h3>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {[['A', a, setA], ['B', b, setB]].map(([l, v, set]) => {
            const setter = set as (x: number | '') => void
            return <label key={l as string} className="text-xs text-mute">Mesure {l as string}
              <select value={v as number | ''} onChange={e => setter(e.target.value ? Number(e.target.value) : '')}
                className="mt-1 block w-full rounded-xl border border-line bg-ink px-3 py-2.5 text-snow">
                <option value="">Choisir…</option>
                {opts.map(o => <option key={o.t} value={o.t}>{fmtDate(o.t, { day: 'numeric', month: 'short', year: '2-digit' })} · {fmt(o.v, p.decimals)} {unit}</option>)}
              </select></label>
          })}
        </div>
        {pa && pb ? <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="font-display text-2xl font-semibold tnum">{pb.v - pa.v >= 0 ? '+' : '−'}{fmt(Math.abs(pb.v - pa.v), p.decimals)} {unit}</span>
          <span className="text-sm text-mute">soit {pa.v ? `${pb.v - pa.v >= 0 ? '+' : '−'}${fmt(Math.abs((pb.v - pa.v) / pa.v) * 100, 1)} %` : '—'} entre le {fmtDate(pa.t)} et le {fmtDate(pb.t)}</span>
        </div> : <p className="mt-3 text-xs text-mute">Choisissez deux mesures pour voir l'évolution entre elles. Elles apparaissent sur la courbe (A et B) si elles sont dans la période affichée.</p>}
      </div>
    </>}

    <div className="mt-4 grid gap-3 sm:grid-cols-3">
      {[[Info, 'Ce que c\'est', p.info], [Stethoscope, 'Intérêt clinique', p.interest], [ShieldAlert, 'Limites', p.limits]].map(([I, t, txt]) => {
        const Icon = I as typeof Info
        return <div key={t as string} className="rounded-2xl bg-card p-4"><h3 className="flex items-center gap-2 text-sm font-semibold"><Icon size={16} className="text-blood" />{t as string}</h3><p className="mt-2 text-sm leading-relaxed text-snow/80">{txt as string}</p></div>
      })}
    </div>
  </Sheet>
}
