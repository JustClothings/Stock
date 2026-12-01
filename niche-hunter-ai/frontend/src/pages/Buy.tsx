import { ExternalLink, ShoppingCart } from 'lucide-react'
import { useState } from 'react'
import { qs } from '../lib/api'
import { country, date, money } from '../lib/format'
import type { Deal } from '../lib/types'
import { useApi } from '../lib/useApi'
import { Card, DemoBadge, Empty, ErrorBox, inputCls, Seg, Table } from '../components/ui'

export function Buy({ version, open }: { version: number; open: (id: string) => void }) {
  const [risk, setRisk] = useState('modéré')
  const [c, setC] = useState('')
  const [minProfit, setMinProfit] = useState(0)
  const [demo, setDemo] = useState(true)
  const { data, error } = useApi<Deal[]>(`/api/buy${qs({ max_risk: risk, country: c, min_profit: minProfit, include_demo: demo })}`, version)
  const countries = [...new Set((data ?? []).map((d) => d.country))]
  return (
    <div className="flex flex-col gap-4">
      <Card title="Opportunités d’achat" sub="Annonces actives (importées légalement) dont le prix est sous le prix d’achat maximum de leur niche, ou anormalement bas (signalées à risque). Aucun achat n’est effectué par l’application.">
        <div className="flex flex-wrap items-center gap-2">
          <Seg value={risk} onChange={setRisk} options={[['faible', 'Risque faible'], ['modéré', 'Jusqu’à modéré'], ['élevé', 'Tous']]} />
          <select className={`${inputCls} w-auto`} value={c} onChange={(e) => setC(e.target.value)} aria-label="Pays"><option value="">Tous pays</option>{countries.map((x) => <option key={x} value={x}>{country(x)}</option>)}</select>
          <label className="flex items-center gap-2 text-sm text-muted">Bénéfice min. <input className={`${inputCls} w-20`} inputMode="decimal" value={minProfit} onChange={(e) => setMinProfit(Number(e.target.value.replace(',', '.')) || 0)} /> €</label>
          <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} /> inclure la démo</label>
        </div>
      </Card>
      <ErrorBox error={error} />
      {data && (data.length ? (
        <Card>
          <Table head={['Produit', 'Pays', 'Prix affiché', 'Revente prudente', 'Achat max', 'Bénéfice estimé', 'Score niche', 'Risque', 'Source / justificatif']}>
            {data.map((d) => (
              <tr key={d.observation_id} className="align-top">
                <td><div className="font-medium">{d.product}</div><div className="text-xs text-muted">{[d.brand, d.size, d.condition].filter(Boolean).join(' · ')} · vue le {date(d.observed_at)}</div>
                  <button className="text-xs text-info hover:underline" onClick={() => open(d.niche_id)}>Niche : {d.niche_label}</button> <DemoBadge share={d.is_demo ? 1 : 0} />
                  {d.url && <a className="ml-2 inline-flex items-center gap-1 text-xs text-info" href={d.url} target="_blank" rel="noreferrer"><ExternalLink size={12} /> annonce</a>}</td>
                <td>{d.country}</td>
                <td className="num">{money(d.listed_price)}</td>
                <td className="num">{money(d.resale_prudent)}</td>
                <td className="num text-good">{money(d.max_buy)}</td>
                <td className="num font-semibold text-good">{money(d.estimated_profit)}</td>
                <td className="num">{Math.round(d.niche_score)}</td>
                <td className={d.risk === 'élevé' ? 'text-bad' : d.risk === 'modéré' ? 'text-warn' : 'text-good'}>{d.risk}{d.risks.length > 0 && <div className="max-w-56 text-xs text-muted">{d.risks.join(' · ')}</div>}</td>
                <td className="max-w-64 text-xs text-muted">{d.source}<br />{d.evidence}</td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : <Card><Empty icon={<ShoppingCart size={30} />}>Aucune opportunité avec ces filtres. Il faut des annonces actives récentes (≤ 14 jours) dans des niches assez documentées.</Empty></Card>)}
    </div>
  )
}
