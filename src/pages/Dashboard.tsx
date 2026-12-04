import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, Clock, Coins, Euro, Package, PiggyBank, Repeat, ShoppingBag, Target, TrendingUp } from 'lucide-react'
import type { AppData, Product } from '../types'
import { STATUS_LABELS, type Status } from '../types'
import { ageDays, cost, groupBy, isUnsold, monthly, PERIOD_LABELS, periodStart, profit, summarize, type Period } from '../lib/calc'
import { fmtDate, money, money0, monthLabel, percent, shortMoney } from '../lib/format'
import { Thumb } from '../components/Photo'
import { ChartTip, Empty, Kpi, Seg, STATUS_COLORS, StatusBadge, useIsMobile } from '../components/ui'

const AXIS = { stroke: 'var(--axis)', tick: { fill: 'var(--text-2)', fontSize: 12 }, tickLine: false }

export function Dashboard({ data, onOpen }: { data: AppData; onOpen: (p: Product) => void }) {
  const [period, setPeriod] = useState<Period>('365')
  const mobile = useIsMobile()
  const { products, expenses, settings } = data
  const s = useMemo(() => summarize(products, expenses, period), [products, expenses, period])
  const months = useMemo(() => monthly(products, expenses, period === '30' ? 3 : period === '90' ? 6 : 12), [products, expenses, period])
  const byPlatform = useMemo(() => groupBy(s.sold, (p) => p.salePlatform).slice(0, 6), [s.sold])
  const byCategory = useMemo(() => groupBy(s.sold, (p) => p.category).slice(0, 6), [s.sold])
  const topSales = useMemo(() => [...s.sold].sort((a, b) => profit(b) - profit(a)).slice(0, 5), [s.sold])
  const dormant = useMemo(
    () => products.filter((p) => isUnsold(p) && ageDays(p) >= settings.dormantDays).sort((a, b) => ageDays(b) - ageDays(a)),
    [products, settings.dormantDays],
  )
  const statusCounts = useMemo(() => {
    const order: Status[] = ['achat', 'stock', 'en_vente', 'reserve', 'vendu', 'retourne']
    return order.map((st) => ({ status: st, name: STATUS_LABELS[st], count: products.filter((p) => p.status === st).length }))
  }, [products])

  const monthKey = new Date().toISOString().slice(0, 7)
  const thisMonth = monthly(products, expenses, 1)[0]
  const goal = settings.monthlyProfitGoal
  const goalRatio = goal > 0 ? Math.max(0, Math.min(1, thisMonth.profit / goal)) : 0

  if (!products.length) {
    return (
      <div className="card">
        <Empty icon={<Package size={36} />}>
          <h2>Aucun article pour l'instant</h2>
          <p>Ajoute ton premier achat dans « Stock », ou charge des données de démo dans « Réglages » pour explorer le dashboard.</p>
        </Empty>
      </div>
    )
  }

  return (
    <>
      <div className="toolbar">
        <Seg value={period} onChange={setPeriod} options={Object.entries(PERIOD_LABELS) as [Period, string][]} />
        <span className="muted hide-sm" style={{ fontSize: '0.85rem' }}>
          Depuis le {period === 'all' ? 'début' : fmtDate(periodStart(period))}
        </span>
      </div>

      <div className="grid kpis">
        <Kpi icon={<Euro size={15} />} label="Chiffre d'affaires" value={money0(s.revenue)} hint={`${s.soldCount} ventes · panier moy. ${money0(s.avgBasket)}`} />
        <Kpi icon={<TrendingUp size={15} />} label="Bénéfice net" value={money0(s.netProfit)} tone={s.netProfit >= 0 ? 'pos' : 'neg'} hint={`après ${money0(s.expenseTotal)} de dépenses`} />
        <Kpi icon={<Coins size={15} />} label="Marge nette" value={percent(s.margin)} hint={`${money(s.avgProfit)} / article vendu`} />
        <Kpi icon={<Repeat size={15} />} label="ROI moyen" value={percent(s.roi)} hint="bénéfice ÷ coût des articles vendus" />
        <Kpi icon={<Package size={15} />} label="Stock (valeur d'achat)" value={money0(s.stockValue)} hint={`${s.stockCount} articles · potentiel ${money0(s.stockPotential)}`} />
        <Kpi icon={<ShoppingBag size={15} />} label="Investi en achats" value={money0(s.invested)} hint={`taux d'écoulement ${percent(s.sellThrough)}`} />
        <Kpi icon={<Clock size={15} />} label="Délai moyen de vente" value={`${Math.round(s.avgDays)} j`} hint="de l'achat à la vente" />
        <div className="card kpi">
          <div className="label"><Target size={15} />Objectif du mois ({monthLabel(monthKey)})</div>
          <div className="value">{money0(thisMonth.profit)}<span className="muted" style={{ fontSize: '0.95rem', fontWeight: 500 }}> / {money0(goal)}</span></div>
          <div className="progress" role="progressbar" aria-valuenow={Math.round(goalRatio * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ width: `${goalRatio * 100}%` }} />
          </div>
          <div className="hint">{Math.floor(goalRatio * 100)} % atteint</div>
        </div>
      </div>

      <div className="grid cols-2 mb">
        <div className="card">
          <h2>Chiffre d'affaires et bénéfice par mois</h2>
          <p className="sub">Bénéfice net des dépenses du mois</p>
          <div className="legend">
            <span><i style={{ background: 'var(--s1)' }} />Chiffre d'affaires</span>
            <span><i style={{ background: 'var(--s2)' }} />Bénéfice net</span>
          </div>
          <ResponsiveContainer width="100%" height={mobile ? 220 : 280}>
            <BarChart data={months} barGap={2} margin={{ left: mobile ? -16 : -8, right: 4, top: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="key" tickFormatter={monthLabel} {...AXIS} interval="preserveStartEnd" minTickGap={8} />
              <YAxis tickFormatter={shortMoney} {...AXIS} axisLine={false} width={mobile ? 52 : 64} />
              <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={<ChartTip fmt={money} labelFmt={monthLabel} />} />
              <Bar dataKey="revenue" name="Chiffre d'affaires" fill="var(--s1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="profit" name="Bénéfice net" fill="var(--s2)" radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <h2>Répartition du stock</h2>
          <p className="sub">Nombre d'articles par statut (tous)</p>
          <ResponsiveContainer width="100%" height={mobile ? 220 : 280}>
            <BarChart data={statusCounts} layout="vertical" margin={{ left: 0, right: 30 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="name" width={80} {...AXIS} axisLine={false} />
              <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={<ChartTip fmt={(n) => `${n} articles`} />} />
              <Bar isAnimationActive={false} dataKey="count" name="Articles" radius={[0, 4, 4, 0]} maxBarSize={26} label={{ position: 'right', fill: 'var(--text-2)', fontSize: 12 }}>
                {statusCounts.map((d) => <Cell key={d.status} fill={STATUS_COLORS[d.status]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid cols-2e mb">
        <RankChart title="Bénéfice par plateforme" rows={byPlatform} color="var(--s3)" />
        <RankChart title="Bénéfice par catégorie" rows={byCategory} color="var(--s7)" />
      </div>

      <div className="grid cols-2e">
        <div className="card">
          <h2>Top ventes</h2>
          <p className="sub">Les plus rentables sur la période</p>
          {topSales.length ? (
            <div className="list">
              {topSales.map((p) => (
                <div className="list-row" key={p.id} style={{ cursor: 'pointer' }} onClick={() => onOpen(p)}>
                  <Thumb photo={p.photo} />
                  <div className="grow">
                    <div><b>{p.name}</b> <span className="muted">· {p.brand}</span></div>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>
                      {[`${money(cost(p))} → ${money(p.salePrice)}`, p.salePlatform, fmtDate(p.saleDate)].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <b className="pos">+{money(profit(p))}</b>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">Aucune vente sur la période.</p>
          )}
        </div>

        <div className="card">
          <h2>Stock dormant</h2>
          <p className="sub">Invendus depuis plus de {settings.dormantDays} jours — pense à baisser le prix ou republier</p>
          {dormant.length ? (
            <div className="list">
              {dormant.slice(0, 6).map((p) => (
                <div className="list-row" key={p.id} style={{ cursor: 'pointer' }} onClick={() => onOpen(p)}>
                  <Thumb photo={p.photo} />
                  <div className="grow">
                    <AlertTriangle size={13} color="var(--warn)" aria-label="Alerte" style={{ float: 'right', marginTop: 3 }} />
                    <div><b>{p.name}</b> <span className="muted">· {p.brand}</span></div>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>
                      {ageDays(p)} jours · coût {money(cost(p))} · affiché {money(p.listPrice)}
                    </div>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
              ))}
              {dormant.length > 6 && <p className="muted" style={{ fontSize: '0.85rem' }}>+ {dormant.length - 6} autres articles</p>}
            </div>
          ) : (
            <p className="alert"><PiggyBank size={16} /> Rien qui dort, ton stock tourne bien.</p>
          )}
        </div>
      </div>
    </>
  )
}

function RankChart({ title, rows, color }: { title: string; rows: { name: string; profit: number; count: number }[]; color: string }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      <p className="sub">Sur la période sélectionnée</p>
      {rows.length ? (
        <ResponsiveContainer width="100%" height={Math.max(160, rows.length * 42)}>
          <BarChart data={rows} layout="vertical" margin={{ left: 0, right: 60 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="name" width={120} {...AXIS} axisLine={false} />
            <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={<ChartTip fmt={money} />} />
            <Bar
              isAnimationActive={false}
              dataKey="profit"
              name="Bénéfice"
              fill={color}
              radius={[0, 4, 4, 0]}
              maxBarSize={24}
              label={{ position: 'right', fill: 'var(--text-2)', fontSize: 12, formatter: (v: unknown) => shortMoney(Number(v)) }}
            />
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <p className="muted">Pas encore de ventes.</p>
      )}
    </div>
  )
}
