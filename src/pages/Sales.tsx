import { useMemo, useState } from 'react'
import { Receipt } from 'lucide-react'
import type { AppData, Product } from '../types'
import { cost, daysToSell, PERIOD_LABELS, periodStart, profit, roi, type Period } from '../lib/calc'
import { fmtDate, money, percent } from '../lib/format'
import { Empty, Kpi, Seg } from '../components/ui'
import { Thumb } from '../components/Photo'

export function Sales({ data, onEdit }: { data: AppData; onEdit: (p: Product) => void }) {
  const [period, setPeriod] = useState<Period>('90')
  const sold = useMemo(() => {
    const start = periodStart(period)
    return data.products.filter((p) => p.status === 'vendu' && p.saleDate >= start).sort((a, b) => b.saleDate.localeCompare(a.saleDate))
  }, [data.products, period])

  const t = sold.reduce(
    (a, p) => ({ rev: a.rev + p.salePrice, fees: a.fees + p.platformFees + p.shippingCost, cost: a.cost + cost(p), profit: a.profit + profit(p) }),
    { rev: 0, fees: 0, cost: 0, profit: 0 },
  )

  return (
    <>
      <div className="toolbar">
        <Seg value={period} onChange={setPeriod} options={Object.entries(PERIOD_LABELS) as [Period, string][]} />
      </div>
      <div className="grid kpis">
        <Kpi label="Ventes" value={String(sold.length)} />
        <Kpi label="Encaissé (brut)" value={money(t.rev)} />
        <Kpi label="Frais (port + commissions)" value={money(t.fees)} />
        <Kpi label="Coût des articles" value={money(t.cost)} />
        <Kpi label="Bénéfice brut" value={money(t.profit)} tone={t.profit >= 0 ? 'pos' : 'neg'} hint={`ROI ${percent(t.cost ? t.profit / t.cost : 0)}`} />
      </div>
      <div className="card">
        {sold.length ? (
          <>
          <div className="m-list">
            {sold.map((p) => (
              <div className="m-item" key={p.id}>
                <button className="m-main" onClick={() => onEdit(p)}>
                  <Thumb photo={p.photo} />
                  <div className="m-txt">
                    <div className="n">{p.name}</div>
                    <div className="m"><span>{[fmtDate(p.saleDate), p.salePlatform].filter(Boolean).join(' · ')}</span></div>
                  </div>
                  <div className="m-num">
                    <div>{money(p.salePrice)}</div>
                    <div className={profit(p) >= 0 ? 'pos' : 'neg'}>{profit(p) >= 0 ? '+' : ''}{money(profit(p))}</div>
                  </div>
                </button>
              </div>
            ))}
          </div>
          <div className="table-wrap desk">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Article</th>
                  <th>Plateforme</th>
                  <th className="num">Coût</th>
                  <th className="num">Vendu</th>
                  <th className="num hide-sm">Frais</th>
                  <th className="num">Bénéfice</th>
                  <th className="num hide-sm">ROI</th>
                  <th className="num hide-sm">Délai</th>
                </tr>
              </thead>
              <tbody>
                {sold.map((p) => (
                  <tr key={p.id} onClick={() => onEdit(p)} style={{ cursor: 'pointer' }}>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(p.saleDate)}</td>
                    <td><div className="prod"><Thumb photo={p.photo} /><div><b>{p.name}</b><div className="muted" style={{ fontSize: '0.8rem' }}>{p.brand}</div></div></div></td>
                    <td>{p.salePlatform || '—'}</td>
                    <td className="num">{money(cost(p))}</td>
                    <td className="num">{money(p.salePrice)}</td>
                    <td className="num hide-sm muted">{money(p.platformFees + p.shippingCost)}</td>
                    <td className={`num ${profit(p) >= 0 ? 'pos' : 'neg'}`}><b>{money(profit(p))}</b></td>
                    <td className="num hide-sm">{percent(roi(p))}</td>
                    <td className="num hide-sm">{daysToSell(p)} j</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        ) : (
          <Empty icon={<Receipt size={32} />}>Aucune vente sur cette période.</Empty>
        )}
      </div>
    </>
  )
}
