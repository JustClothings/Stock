import { useMemo, useState } from 'react'
import { AlertTriangle, Coins, Euro, Package, PiggyBank, Percent, Search, ShoppingBag, Target, TrendingUp } from 'lucide-react'
import type { AppData, Product, Status } from '../types'
import { STATUS_LABELS } from '../types'
import { cost, platformFee } from '../lib/calc'
import { fmtDate, money, percent } from '../lib/format'
import { Empty, Kpi, Seg, StatusBadge } from '../components/ui'

type Scope = 'achat' | 'invendus' | 'recus'
const SCOPES: Record<Scope, { label: string; statuses: Status[]; desc: string }> = {
  achat: { label: 'Commande en cours', statuses: ['achat'], desc: 'Articles « en cours d’achat » (pas encore reçus).' },
  invendus: { label: 'Tout l’invendu', statuses: ['achat', 'stock', 'en_vente', 'reserve'], desc: 'Commande en cours + stock pas encore vendu.' },
  recus: { label: 'Stock reçu', statuses: ['stock', 'en_vente', 'reserve'], desc: 'Articles reçus, pas encore vendus.' },
}

const num = (v: string) => (v.trim() === '' ? 0 : Number(v.replace(',', '.')) || 0)

/** Commande en cours : capital investi, chiffre d'affaires et bénéfice potentiels. */
export function Order({ data, onSave, onEdit }: { data: AppData; onSave: (p: Product) => void; onEdit: (p: Product) => void }) {
  const { products, settings } = data
  const [scope, setScope] = useState<Scope>('achat')
  const [q, setQ] = useState('')
  const [platform, setPlatform] = useState(settings.platforms.find((p) => p.name === 'Vinted')?.name ?? settings.platforms[0]?.name ?? '')
  // remise moyenne accordée aux acheteurs (offres, négociation), pour un scénario prudent
  const [discount, setDiscount] = useState(0)

  const items = useMemo(() => {
    const st = SCOPES[scope].statuses
    const ql = q.trim().toLowerCase()
    return products
      .filter((p) => st.includes(p.status) && (!ql || `${p.name} ${p.brand} ${p.sku} ${p.category}`.toLowerCase().includes(ql)))
      .sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || ''))
  }, [products, scope, q])

  const rows = items.map((p) => {
    const pf = settings.platforms.find((x) => x.name === (p.listedPlatforms[0] || platform))
    const price = p.listPrice > 0 ? p.listPrice * (1 - discount / 100) : 0
    const fee = price ? platformFee(price, pf) : 0
    const c = cost(p)
    return { p, c, price, fee, profit: price ? price - fee - c : null, pf: pf?.name ?? '—' }
  })
  const priced = rows.filter((r) => r.profit !== null)
  const missing = rows.filter((r) => r.profit === null)
  const invested = rows.reduce((s, r) => s + r.c, 0)
  const bought = rows.reduce((s, r) => s + (r.p.purchasePrice || 0), 0)
  const fees = rows.reduce((s, r) => s + (r.p.purchaseFees || 0), 0)
  const pricedCost = priced.reduce((s, r) => s + r.c, 0)
  const revenue = priced.reduce((s, r) => s + r.price, 0)
  const saleFees = priced.reduce((s, r) => s + r.fee, 0)
  const profit = revenue - saleFees - pricedCost
  // prix moyen de revente nécessaire pour rentrer dans ses frais (point mort), sur l'ensemble des articles
  const breakEven = rows.length ? invested / rows.length : 0
  const losing = priced.filter((r) => (r.profit ?? 0) < 0)

  const setPrice = (p: Product, v: string) => {
    const n = Math.max(0, Math.round(num(v) * 100) / 100)
    if (n !== p.listPrice) onSave({ ...p, listPrice: n })
  }

  return (
    <>
      <div className="card mb">
        <div className="toolbar" style={{ marginBottom: 8 }}>
          <Seg<Scope> value={scope} onChange={setScope} options={(Object.keys(SCOPES) as Scope[]).map((k) => [k, SCOPES[k].label])} />
        </div>
        <p className="sub" style={{ margin: 0 }}>{SCOPES[scope].desc} Le bénéfice potentiel se calcule avec le <b>prix de revente prévu</b> de chaque article (modifiable ci-dessous), moins la commission de la plateforme et le coût d’achat.</p>
      </div>

      <div className="grid kpis">
        <Kpi label="Capital investi" value={money(invested)} icon={<Coins size={16} />} hint={`${rows.length} article(s) · achat ${money(bought)} + frais ${money(fees)}`} />
        <Kpi label="CA potentiel" value={money(revenue)} icon={<Euro size={16} />} hint={`${priced.length} article(s) avec prix prévu${discount ? ` · remise ${discount} %` : ''}`} />
        <Kpi label="Bénéfice potentiel" value={money(profit)} tone={profit >= 0 ? 'pos' : 'neg'} icon={<PiggyBank size={16} />} hint={`après ${money(saleFees)} de commissions`} />
        <Kpi label="Marge / ROI" value={`${percent(revenue ? profit / revenue : NaN)} · ${percent(pricedCost ? profit / pricedCost : NaN)}`} icon={<Percent size={16} />} hint="marge sur CA · retour sur investissement" />
        <Kpi label="Point mort" value={money(breakEven)} icon={<Target size={16} />} hint="prix de revente moyen pour récupérer l’investissement" />
        <Kpi label="Bénéfice moyen" value={priced.length ? money(profit / priced.length) : '—'} icon={<TrendingUp size={16} />} hint="par article avec prix prévu" />
      </div>

      {(missing.length > 0 || losing.length > 0) && (
        <div className="card mb notice-bad" role="status" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <AlertTriangle size={18} style={{ flex: 'none', marginTop: 2 }} />
          <div>
            {missing.length > 0 && <div>{missing.length} article(s) sans prix de revente prévu ({money(missing.reduce((s, r) => s + r.c, 0))} investis) : ils ne sont pas comptés dans le CA ni le bénéfice potentiels.</div>}
            {losing.length > 0 && <div>{losing.length} article(s) vendus à perte au prix prévu : {losing.map((r) => r.p.name).slice(0, 4).join(', ')}{losing.length > 4 ? '…' : ''}</div>}
          </div>
        </div>
      )}

      <div className="card">
        <div className="toolbar">
          <div className="search"><Search size={16} /><input className="input" placeholder="Rechercher un article…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <label className="fb-switch">Plateforme de revente
            <select className="input" value={platform} onChange={(e) => setPlatform(e.target.value)} style={{ width: 'auto' }}>
              {settings.platforms.map((p) => <option key={p.name}>{p.name}</option>)}
            </select>
          </label>
          <label className="fb-switch">Remise moyenne
            <select className="input" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} style={{ width: 'auto' }}>
              {[0, 5, 10, 15, 20, 30].map((d) => <option key={d} value={d}>{d} %</option>)}
            </select>
          </label>
        </div>
        <p className="muted" style={{ fontSize: '0.82rem', margin: '0 0 10px' }}>La plateforme indiquée sur un article (« Mis en vente sur ») prime sur ce choix. La remise simule les offres acceptées.</p>

        {rows.length ? (
          <div className="table-wrap">
            <table className="order-table">
              <thead>
                <tr>
                  <th>Article</th>
                  <th className="hide-sm">Statut</th>
                  <th className="hide-sm">Achat</th>
                  <th className="num">Coût</th>
                  <th className="num">Revente prévue</th>
                  <th className="num hide-sm">Commission</th>
                  <th className="num">Bénéfice</th>
                  <th className="num hide-sm">ROI</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ p, c, fee, profit: pr, pf }) => (
                  <tr key={p.id}>
                    <td>
                      <button className="link-btn" style={{ textAlign: 'left', color: 'inherit' }} onClick={() => onEdit(p)}>
                        <div className="n" style={{ fontWeight: 600 }}>{p.name || 'Sans nom'}</div>
                        <div className="muted" style={{ fontSize: '0.8rem' }}>{[p.brand, p.size, p.sku].filter(Boolean).join(' · ')}</div>
                      </button>
                    </td>
                    <td className="hide-sm"><StatusBadge status={p.status} /></td>
                    <td className="hide-sm muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(p.purchaseDate)}<br /><small>{p.purchaseSource}</small></td>
                    <td className="num">{money(c)}</td>
                    <td className="num">
                      <input key={`${p.id}-${p.listPrice}`} className="input" inputMode="decimal" aria-label={`Prix de revente prévu pour ${p.name}`} style={{ width: 84, textAlign: 'right' }}
                        defaultValue={p.listPrice ? String(p.listPrice).replace('.', ',') : ''} placeholder="à fixer"
                        onBlur={(e) => setPrice(p, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
                    </td>
                    <td className="num hide-sm muted" title={pf}>{pr === null ? '—' : money(fee)}</td>
                    <td className={`num ${pr === null ? 'muted' : pr >= 0 ? 'pos' : 'neg'}`}>{pr === null ? '—' : money(pr)}</td>
                    <td className="num hide-sm">{pr === null || !c ? '—' : percent(pr / c)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ fontWeight: 700 }}>
                  <td>Total · {rows.length} article(s)</td>
                  <td className="hide-sm" /><td className="hide-sm" />
                  <td className="num">{money(invested)}</td>
                  <td className="num">{money(revenue)}</td>
                  <td className="num hide-sm">{money(saleFees)}</td>
                  <td className={`num ${profit >= 0 ? 'pos' : 'neg'}`}>{money(profit)}</td>
                  <td className="num hide-sm">{percent(pricedCost ? profit / pricedCost : NaN)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <Empty icon={scope === 'achat' ? <ShoppingBag size={36} /> : <Package size={36} />}>
            {scope === 'achat' ? `Aucun article « ${STATUS_LABELS.achat} ». Ajoute un achat (bouton +) ou synchronise ta feuille Google Sheets.` : 'Aucun article invendu.'}
          </Empty>
        )}
      </div>
    </>
  )
}
