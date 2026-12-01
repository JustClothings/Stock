import { ask } from '../lib/dialogs'
import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Check, Copy, Download, ImageOff, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import type { AppData, Product, Status } from '../types'
import { STATUS_LABELS } from '../types'
import { ageDays, cost, expectedProfit, profit } from '../lib/calc'
import { fmtDate, money, uid } from '../lib/format'
import { download, productsToCsv } from '../lib/io'
import { Empty, StatusBadge } from '../components/ui'

type SortKey = 'name' | 'purchaseDate' | 'cost' | 'listPrice' | 'profit' | 'age'
type Filter = 'actifs' | Status | 'tous'

export function Inventory({ data, onNew, onEdit, onSell, onSave, onDelete }: {
  data: AppData
  onNew: () => void
  onEdit: (p: Product) => void
  onSell: (p: Product) => void
  onSave: (p: Product) => void
  onDelete: (id: string) => void
}) {
  const { products, settings } = data
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<Filter>('actifs')
  const [cat, setCat] = useState('')
  const [plat, setPlat] = useState('')
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'purchaseDate', dir: -1 })

  const val = (p: Product, k: SortKey): number | string => {
    switch (k) {
      case 'name': return p.name.toLowerCase()
      case 'purchaseDate': return p.purchaseDate
      case 'cost': return cost(p)
      case 'listPrice': return p.status === 'vendu' ? p.salePrice : p.listPrice
      case 'profit': return p.status === 'vendu' ? profit(p) : expectedProfit(p, settings.platforms)
      case 'age': return p.status === 'vendu' ? -1 : ageDays(p)
    }
  }

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return products
      .filter((p) => (status === 'tous' ? true : status === 'actifs' ? p.status !== 'vendu' && p.status !== 'retourne' : p.status === status))
      .filter((p) => !cat || p.category === cat)
      .filter((p) => !plat || p.listedPlatforms.includes(plat) || p.salePlatform === plat)
      .filter((p) => !needle || [p.name, p.brand, p.sku, p.notes, p.purchaseSource, p.size].join(' ').toLowerCase().includes(needle))
      .sort((a, b) => {
        const x = val(a, sort.k), y = val(b, sort.k)
        return (x < y ? -1 : x > y ? 1 : 0) * sort.dir
      })
  }, [products, q, status, cat, plat, sort, settings.platforms])

  const totals = useMemo(() => ({
    cost: rows.reduce((s, p) => s + cost(p), 0),
    list: rows.filter((p) => p.status !== 'vendu').reduce((s, p) => s + p.listPrice, 0),
  }), [rows])

  const Th = ({ k, children, num }: { k: SortKey; children: string; num?: boolean }) => (
    <th className={`sortable ${num ? 'num' : ''}`} onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : -1 }))}>
      {children} {sort.k === k && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
    </th>
  )

  const duplicate = (p: Product) => {
    onSave({ ...p, id: uid(), sku: p.sku + '-B', status: 'stock', salePrice: 0, saleDate: '', salePlatform: '', shippingCost: 0, platformFees: 0 })
  }

  return (
    <>
      <div className="toolbar">
        <div className="search">
          <Search size={16} />
          <input className="input" placeholder="Rechercher un article…" type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="filters">
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value as Filter)} aria-label="Statut">
          <option value="actifs">Invendus</option>
          <option value="tous">Tous les statuts</option>
          {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="input" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Catégorie">
          <option value="">Toutes catégories</option>
          {settings.categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="input" value={plat} onChange={(e) => setPlat(e.target.value)} aria-label="Plateforme">
          <option value="">Toutes plateformes</option>
          {settings.platforms.map((p) => <option key={p.name}>{p.name}</option>)}
        </select>
        </div>
        <div style={{ flex: 1 }} className="hide-sm" />
        <button className="btn hide-sm" onClick={() => download(`stock-${new Date().toISOString().slice(0, 10)}.csv`, productsToCsv(rows), 'text/csv;charset=utf-8')}>
          <Download size={16} /> <span className="hide-sm">Export CSV</span>
        </button>
        <button className="btn primary hide-sm" onClick={onNew}><Plus size={16} /> Ajouter</button>
      </div>

      <div className="card">
        <p className="sub">
          {rows.length} article{rows.length > 1 ? 's' : ''} · coût total {money(totals.cost)} · valeur affichée (invendus) {money(totals.list)}
        </p>
        {rows.length ? (
          <>
          <div className="m-list">
            {rows.map((p) => {
              const sold = p.status === 'vendu'
              const pr = sold ? profit(p) : expectedProfit(p, settings.platforms)
              const age = ageDays(p)
              const showProfit = sold || p.listPrice > 0
              return (
                <div className="m-item" key={p.id}>
                  <button className="m-main" onClick={() => onEdit(p)}>
                    {p.photo ? <img className="thumb" src={p.photo} alt="" loading="lazy" /> : <div className="thumb"><ImageOff size={16} /></div>}
                    <div className="m-txt">
                      <div className="n">{p.name}</div>
                      <div className="m">
                        <StatusBadge status={p.status} />
                        <span>{sold ? fmtDate(p.saleDate) : `${age} j`}</span>
                      </div>
                    </div>
                    <div className="m-num">
                      <div>{money(sold ? p.salePrice : cost(p))}</div>
                      {showProfit && <div className={pr >= 0 ? 'pos' : 'neg'}>{sold ? '' : '≈ '}{pr >= 0 ? '+' : ''}{money(pr)}</div>}
                      {!showProfit && <div className="muted">coût</div>}
                    </div>
                  </button>
                  {!sold && (
                    <button className="m-sell" onClick={() => onSell(p)} aria-label={`Marquer ${p.name} vendu`}>
                      <Check size={18} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          <div className="table-wrap desk">
            <table>
              <thead>
                <tr>
                  <Th k="name">Article</Th>
                  <th>Statut</th>
                  <th className="hide-sm">Plateformes</th>
                  <Th k="purchaseDate">Achat</Th>
                  <Th k="cost" num>Coût</Th>
                  <Th k="listPrice" num>Prix</Th>
                  <Th k="profit" num>Bénéfice</Th>
                  <Th k="age" num>Âge</Th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const sold = p.status === 'vendu'
                  const pr = sold ? profit(p) : expectedProfit(p, settings.platforms)
                  const age = ageDays(p)
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="prod" onClick={() => onEdit(p)} style={{ cursor: 'pointer' }}>
                          {p.photo ? <img className="thumb" src={p.photo} alt="" /> : <div className="thumb"><ImageOff size={16} /></div>}
                          <div>
                            <div className="n">{p.name}</div>
                            <div className="m">{[p.brand, p.size, p.sku].filter(Boolean).join(' · ')}</div>
                          </div>
                        </div>
                      </td>
                      <td><StatusBadge status={p.status} /></td>
                      <td className="hide-sm muted">{sold ? p.salePlatform : p.listedPlatforms.join(', ') || '—'}</td>
                      <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(p.purchaseDate)}<br /><small>{p.purchaseSource}</small></td>
                      <td className="num">{money(cost(p))}</td>
                      <td className="num">{sold || p.listPrice ? money(sold ? p.salePrice : p.listPrice) : <span className="muted">—</span>}</td>
                      {!sold && !p.listPrice ? (
                        <td className="num muted" title="Pas encore de prix de vente prévu">—</td>
                      ) : (
                        <td className={`num ${pr >= 0 ? 'pos' : 'neg'}`}>{sold ? '' : '≈ '}{money(pr)}</td>
                      )}
                      <td className="num">
                        {sold ? <span className="muted">—</span> : <span style={{ color: age >= settings.dormantDays ? 'var(--bad)' : undefined }}>{age} j</span>}
                      </td>
                      <td>
                        <div className="actions">
                          {!sold && <button className="icon-btn" title="Marquer vendu" aria-label="Marquer vendu" onClick={() => onSell(p)}><Check size={16} /></button>}
                          <button className="icon-btn" title="Modifier" aria-label="Modifier" onClick={() => onEdit(p)}><Pencil size={16} /></button>
                          <button className="icon-btn" title="Dupliquer" aria-label="Dupliquer" onClick={() => duplicate(p)}><Copy size={16} /></button>
                          <button className="icon-btn" title="Supprimer" aria-label="Supprimer" onClick={() => void ask(`Supprimer « ${p.name} » ?`).then((ok) => ok && onDelete(p.id))}><Trash2 size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          </>
        ) : (
          <Empty icon={<Search size={32} />}>Aucun article ne correspond.</Empty>
        )}
      </div>
    </>
  )
}
