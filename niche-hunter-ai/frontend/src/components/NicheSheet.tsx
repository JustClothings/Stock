import { Line } from 'react-chartjs-2'
import { Bar as BarChart } from 'react-chartjs-2'
import { ExternalLink, Info } from 'lucide-react'
import { useApi } from '../lib/useApi'
import { country, date, money, pct, ratioPct } from '../lib/format'
import type { NicheDetail } from '../lib/types'
import { AMBER, BLUE, GREEN, GREY } from '../lib/charts'
import { Bar, DemoBadge, ErrorBox, KlassBadge, Modal, Score, Table } from './ui'

const KV = ({ k, v, sub }: { k: string; v: React.ReactNode; sub?: React.ReactNode }) => (
  <div className="rounded-xl bg-panel-2 p-3">
    <div className="text-xs text-muted">{k}</div>
    <div className="num mt-0.5 text-lg font-semibold">{v}</div>
    {sub && <div className="text-xs text-muted">{sub}</div>}
  </div>
)

export function NicheSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: n, error } = useApi<NicheDetail>(`/api/niches/${encodeURIComponent(id)}`)
  return (
    <Modal wide title={n ? n.label : 'Niche'} onClose={onClose}>
      <ErrorBox error={error} />
      {!n ? <p className="text-sm text-muted">Chargement…</p> : <Body n={n} />}
    </Modal>
  )
}

function Body({ n }: { n: NicheDetail }) {
  const d = n.demand
  const p = n.pricing
  const weeks = d.weekly_sales.map((_, i) => (i === d.weekly_sales.length - 1 ? 'cette sem.' : `S-${d.weekly_sales.length - 1 - i}`))
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Score score={n.score} confidence={n.confidence} />
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2"><KlassBadge klass={n.klass} label={n.class_label} /><span className="text-sm text-muted">{n.level_label} · {n.category || 'toutes catégories'}</span><DemoBadge share={d.demo_share} /></div>
          <p className="text-xs text-muted">Score = rentabilité selon les données observées ; confiance = solidité statistique (échantillon, période, vérification). Ni l’un ni l’autre n’est une garantie de vente.</p>
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold">Pourquoi cette niche</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm">{n.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        {n.missing.length > 0 && <p className="mt-2 flex items-start gap-1.5 text-xs text-warn"><Info size={13} className="mt-0.5 flex-none" />Non mesuré (compte 0 dans le score) : {n.missing.join(' ; ')}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KV k="Prix d’achat maximum" v={<span className="text-good">{money(p.max_buy)}</span>} sub="frais et marge minimale inclus" />
        <KV k="Revente prudente (Q1)" v={money(p.resale_prudent)} sub={`médiane ${money(p.resale_median)}`} />
        <KV k="Bénéfice net estimé" v={money(p.net_margin)} sub={p.typical_buy !== null ? `si achat à ${money(p.typical_buy)} (Q1 annonces)` : 'prix d’achat type non mesuré'} />
        <KV k="Risque d’invendu" v={p.unsold_risk} sub={p.unsold_risk_why.join(' · ') || '—'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold">Demande — marché de référence</h3>
          <div className="grid grid-cols-3 gap-2">
            <KV k="Ventes 7 j" v={d.sold7} /><KV k="Ventes 30 j" v={d.sold30} /><KV k="Ventes 90 j" v={d.sold90} />
            <KV k="Prix moyen" v={money(d.mean_price)} /><KV k="Évolution prix" v={pct(d.price_evolution_pct)} /><KV k="Tendance ventes" v={ratioPct(d.trend)} />
            <KV k="Régularité" v={d.regularity === null ? '—' : `${Math.round(d.regularity * 12)}/12 sem.`} /><KV k="Délai médian" v={d.median_days_to_sell === null ? '—' : `${d.median_days_to_sell} j`} sub={`n = ${d.days_to_sell_n}`} />
            <KV k="Ventes / annonces" v={d.sales_to_active ?? '—'} sub={d.active_measured ? `${d.active} annonces actives` : 'annonces non mesurées'} />
          </div>
          <p className="mt-2 text-xs text-muted">
            n = {d.sold90} ventes confirmées (90 j) · données du {date(d.coverage_from)} au {date(d.coverage_to)} · {d.verified_share === null ? '' : `${Math.round(d.verified_share * 100)} % vérifiées ligne à ligne · `}
            non comptées : {d.disappeared30} disparues, {d.deleted30} supprimées (30 j), {d.estimated90} non vérifiées (90 j) · sources : {d.sources.join(', ')}
          </p>
        </div>
        <div className="h-56">
          <BarChart data={{ labels: weeks, datasets: [{ label: 'Ventes confirmées / semaine', data: d.weekly_sales, backgroundColor: GREEN, borderRadius: 4, maxBarThickness: 22 }] }} options={{ scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } } }} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold">Composantes du score</h3>
          <div className="space-y-2">
            {Object.entries(n.part_labels).map(([k, label]) => {
              const max = { volume: 25, regularity: 15, margin: 20, speed: 15, trend: 10, competition: 10, data_quality: 5 }[k] ?? 10
              return (
                <div key={k} className="grid grid-cols-[1fr_2fr_3.5rem] items-center gap-3 text-sm">
                  <span className="text-muted">{label}</span><Bar value={n.parts[k]} max={max} /><span className="num text-right">{n.parts[k]}/{max}</span>
                </div>
              )
            })}
          </div>
          <p className="mt-2 text-xs text-muted">Pondération modifiable dans Réglages (score ramené sur 100).</p>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">Prix vendus (90 j)</h3>
          {d.q1_price !== null ? (
            <div className="rounded-xl bg-panel-2 p-3 text-sm">
              <div className="relative my-3 h-4">
                <div className="absolute inset-x-0 top-1.5 h-0.5 bg-line" />
                {(() => {
                  const lo = d.min_price!, hi = d.max_price!, x = (v: number) => `${((v - lo) / Math.max(1, hi - lo)) * 100}%`
                  return <><div className="absolute top-0 h-4 rounded border border-info bg-info/25" style={{ left: x(d.q1_price!), width: `calc(${x(d.q3_price!)} - ${x(d.q1_price!)})` }} /><div className="absolute top-0 h-4 w-0.5 bg-info" style={{ left: x(d.median_price!) }} /></>
                })()}
              </div>
              <div className="num flex flex-wrap justify-between gap-2 text-xs text-muted"><span>min {money(d.min_price)}</span><span>Q1 {money(d.q1_price)}</span><b className="text-text">médiane {money(d.median_price)}</b><span>Q3 {money(d.q3_price)}</span><span>max {money(d.max_price)}</span></div>
            </div>
          ) : <p className="text-sm text-muted">Pas assez de ventes confirmées.</p>}
        </div>
      </div>

      {n.country_gaps.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Comparaison européenne</h3>
          <Table head={['Pays', 'Ventes 90 j', 'Médiane vendue', 'Annonces', 'Q1 annonces', 'Écart vs revente prudente']}>
            {n.country_gaps.map((g) => (
              <tr key={g.country}><td>{country(g.country)}</td><td className="num">{g.sold90}</td><td className="num">{money(g.sold_median)}</td><td className="num">{g.active}</td><td className="num">{money(g.active_q1)}</td><td className={`num ${g.gap_vs_home && g.gap_vs_home > 0 ? 'text-good' : ''}`}>{money(g.gap_vs_home)}</td></tr>
            ))}
          </Table>
          <p className="mt-1 text-xs text-muted">Écart brut, hors port international et frais. Devise analysée uniquement.</p>
        </div>
      )}

      {n.deals.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Annonces sous le prix maximum</h3>
          <Table head={['Annonce', 'Pays', 'Prix', 'Bénéfice estimé', 'Risque', '']}>
            {n.deals.slice(0, 15).map((x) => (
              <tr key={x.observation_id}><td>{x.product}<div className="text-xs text-muted">{[x.size, x.condition].filter(Boolean).join(' · ')}</div></td><td>{x.country}</td><td className="num">{money(x.listed_price)}</td><td className="num text-good">{money(x.estimated_profit)}</td><td className={x.risk === 'élevé' ? 'text-bad' : x.risk === 'modéré' ? 'text-warn' : ''}>{x.risk}</td>
                <td>{x.url && <a className="inline-flex items-center gap-1 text-info" href={x.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> voir</a>}</td></tr>
            ))}
          </Table>
        </div>
      )}

      {n.history.length > 1 && (
        <div className="h-52">
          <h3 className="mb-2 text-sm font-semibold">Historique des analyses</h3>
          <Line data={{ labels: n.history.map((h) => date(h.at)), datasets: [
            { label: 'Score', data: n.history.map((h) => h.score), borderColor: GREEN, backgroundColor: GREEN, yAxisID: 'y' },
            { label: 'Ventes 30 j', data: n.history.map((h) => h.sold30), borderColor: BLUE, backgroundColor: BLUE, yAxisID: 'y1' },
            { label: 'Prix max', data: n.history.map((h) => h.max_buy), borderColor: AMBER, backgroundColor: AMBER, yAxisID: 'y1', borderDash: [4, 4] },
          ] }} options={{ scales: { y: { min: 0, max: 100, grid: { color: GREY } }, y1: { position: 'right', beginAtZero: true, grid: { display: false } } } }} />
        </div>
      )}
    </div>
  )
}
