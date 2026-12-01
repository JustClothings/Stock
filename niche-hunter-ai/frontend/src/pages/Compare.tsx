import { Bar } from 'react-chartjs-2'
import { useMemo, useState } from 'react'
import { qs } from '../lib/api'
import { country, date, money, pct, ratioPct } from '../lib/format'
import type { Demand, Pricing } from '../lib/types'
import { useApi } from '../lib/useApi'
import { BLUE, GREEN } from '../lib/charts'
import { Btn, Card, Empty, ErrorBox, inputCls, Seg, Table } from '../components/ui'

type Dim = 'niche' | 'brand' | 'category' | 'country' | 'period'
interface Opt { niche: { id: string; label: string }[]; brand: string[]; category: string[]; country: string[] }
interface Res { value: string; observations: number; demand: Demand; pricing: Pricing }

const monthAgo = (m: number) => { const d = new Date(); d.setMonth(d.getMonth() - m); return d.toISOString().slice(0, 10) }

export function Compare({ version }: { version: number }) {
  const [dim, setDim] = useState<Dim>('niche')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [pa, setPa] = useState({ from: monthAgo(2), to: monthAgo(1) })
  const [pb, setPb] = useState({ from: monthAgo(1), to: new Date().toISOString().slice(0, 10) })
  const [query, setQuery] = useState<string | null>(null)
  const opts = useApi<Opt>('/api/compare/options', version)
  const res = useApi<Res[]>(query, version)

  const choices: [string, string][] = useMemo(() => {
    const o = opts.data
    if (!o) return []
    if (dim === 'niche') return o.niche.map((n) => [n.id, n.label])
    if (dim === 'country') return o.country.map((c) => [c, country(c)])
    return (dim === 'brand' ? o.brand : dim === 'category' ? o.category : []).map((x) => [x, x])
  }, [opts.data, dim])

  const run = () => {
    const values = dim === 'period' ? [`${pa.from}:${pa.to}`, `${pb.from}:${pb.to}`] : [a, b]
    if (values.some((v) => !v)) return
    setQuery(`/api/compare${qs({ dim, values })}`)
  }
  const label = (v: string) => (dim === 'niche' ? choices.find((c) => c[0] === v)?.[1] ?? v : dim === 'country' ? country(v) : dim === 'period' ? v.split(':').map(date).join(' → ') : v)
  const rows: [string, (r: Res) => React.ReactNode, ((r: Res) => number | null)?][] = [
    ['Observations', (r) => r.observations],
    ['Ventes confirmées 7 / 30 / 90 j', (r) => `${r.demand.sold7} / ${r.demand.sold30} / ${r.demand.sold90}`, (r) => r.demand.sold90],
    ['Prix médian vendu', (r) => money(r.demand.median_price), (r) => r.demand.median_price],
    ['Prix moyen vendu', (r) => money(r.demand.mean_price)],
    ['Évolution des prix', (r) => pct(r.demand.price_evolution_pct), (r) => r.demand.price_evolution_pct],
    ['Tendance des ventes', (r) => ratioPct(r.demand.trend), (r) => r.demand.trend],
    ['Régularité (12 sem.)', (r) => (r.demand.regularity === null ? '—' : `${Math.round(r.demand.regularity * 12)}/12`), (r) => r.demand.regularity],
    ['Délai médian de vente', (r) => (r.demand.median_days_to_sell === null ? '—' : `${r.demand.median_days_to_sell} j`), (r) => (r.demand.median_days_to_sell === null ? null : -r.demand.median_days_to_sell)],
    ['Annonces actives', (r) => (r.demand.active_measured ? r.demand.active : 'non mesuré')],
    ['Ventes / annonces actives', (r) => r.demand.sales_to_active ?? '—', (r) => r.demand.sales_to_active],
    ['Revente prudente', (r) => money(r.pricing.resale_prudent), (r) => r.pricing.resale_prudent],
    ['Prix d’achat maximum', (r) => money(r.pricing.max_buy), (r) => r.pricing.max_buy],
    ['Marge nette estimée', (r) => money(r.pricing.net_margin), (r) => r.pricing.net_margin],
    ['Risque d’invendu', (r) => r.pricing.unsold_risk],
    ['Période couverte', (r) => `${date(r.demand.coverage_from)} → ${date(r.demand.coverage_to)}`],
  ]
  return (
    <div className="flex flex-col gap-4">
      <Card title="Comparer" sub="Mêmes calculs que le radar, appliqués à deux produits, marques, catégories, pays ou périodes (marché de référence sauf pour la comparaison de pays).">
        <div className="flex flex-col gap-3">
          <Seg<Dim> value={dim} onChange={(v) => { setDim(v); setA(''); setB(''); setQuery(null) }} options={[['niche', 'Produits / niches'], ['brand', 'Marques'], ['category', 'Catégories'], ['country', 'Pays'], ['period', 'Périodes']]} />
          {dim === 'period' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[[pa, setPa, 'Période A'], [pb, setPb, 'Période B']].map(([p, set, l]) => {
                const P = p as typeof pa, S = set as typeof setPa
                return <div key={l as string} className="flex items-center gap-2 text-sm"><span className="w-16 text-muted">{l as string}</span><input type="date" className={`${inputCls} w-full`} value={P.from} onChange={(e) => S({ ...P, from: e.target.value })} /><input type="date" className={`${inputCls} w-full`} value={P.to} onChange={(e) => S({ ...P, to: e.target.value })} /></div>
              })}
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {[[a, setA, 'A'], [b, setB, 'B']].map(([v, set, l]) => (
                <select key={l as string} className={`${inputCls} w-full`} value={v as string} onChange={(e) => (set as (x: string) => void)(e.target.value)} aria-label={`Élément ${l}`}>
                  <option value="">Choisir {l as string}…</option>
                  {choices.map(([id, lab]) => <option key={id} value={id}>{lab}</option>)}
                </select>
              ))}
            </div>
          )}
          <div><Btn kind="primary" onClick={run} disabled={dim !== 'period' && (!a || !b)}>Comparer</Btn></div>
        </div>
      </Card>
      <ErrorBox error={res.error ?? opts.error} />
      {query && res.data && (res.data.length ? (
        <>
          <Card>
            <Table head={['', ...res.data.map((r) => label(r.value))]}>
              {rows.map(([l, f, val]) => {
                const vals = val ? res.data!.map(val) : []
                const best = vals.length ? Math.max(...vals.filter((x): x is number => x !== null)) : null
                return <tr key={l}><td className="text-muted">{l}</td>{res.data!.map((r, i) => <td key={r.value} className={`num ${val && vals[i] !== null && vals[i] === best ? 'text-good' : ''}`}>{f(r)}</td>)}</tr>
              })}
            </Table>
            <p className="mt-2 text-xs text-muted">En vert : la meilleure valeur de la ligne.</p>
          </Card>
          <Card title="Ventes confirmées par semaine (12 semaines)">
            <div className="h-60"><Bar data={{ labels: Array.from({ length: 12 }, (_, i) => (i === 11 ? 'cette sem.' : `S-${11 - i}`)), datasets: res.data.map((r, i) => ({ label: label(r.value), data: r.demand.weekly_sales, backgroundColor: i ? BLUE : GREEN, borderRadius: 3, maxBarThickness: 16 })) }} options={{ scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } } }} /></div>
          </Card>
        </>
      ) : <Card><Empty>Pas de données pour cette comparaison.</Empty></Card>)}
    </div>
  )
}
