import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, Camera, CheckCircle2, Eye, ExternalLink, ImageOff, Star, XCircle, Zap } from 'lucide-react'
import { ChartTip, Modal, useIsMobile } from '../ui'
import { eur, fmtD, scoreColor } from './format'
import { isSite } from '../../lib/site'
import { niche, sendToFastBuy } from '../../niche/useNiche'
import type { NicheSnapshot } from '../../niche/engine'
import { PART_LABELS } from '../../niche/scoring'
import { DAY } from '../../niche/stats'
import { FLAG_LABELS, MARKET_LABELS, OBS_STATUS_LABELS, type MarketStats, type NicheFlag, type NicheResult, type Observation, type ObsStatus, type ScoreParts } from '../../niche/types'

const AXIS = { stroke: 'var(--axis)', tick: { fill: 'var(--text-2)', fontSize: 12 }, tickLine: false }


export function ScoreBadge({ r }: { r: NicheResult }) {
  return (
    <span className="nh-score" title={`Indice de rentabilité ${r.score}/100 — confiance statistique ${Math.round(r.confidence * 100)} %`}>
      <b style={{ color: scoreColor(r.score) }}>{r.score}</b>
      <small>conf. {Math.round(r.confidence * 100)} %</small>
    </span>
  )
}

const FLAG_TONE: Partial<Record<NicheFlag, string>> = { pepite: 'good', emergente: 'accent', a_eviter: 'bad', saturee: 'bad', echantillon_faible: 'muted' }
export function Flags({ flags }: { flags: NicheFlag[] }) {
  if (!flags.length) return null
  return (
    <span className="nh-flags">
      {flags.map((f) => <span key={f} className={`nh-flag ${FLAG_TONE[f] ?? ''}`}>{FLAG_LABELS[f]}</span>)}
    </span>
  )
}

/** Taille d'échantillon, période couverte et date de mise à jour — affichées avec chaque statistique. */
export function DataStamp({ m }: { m: MarketStats }) {
  return (
    <span className="nh-stamp">
      n = {m.sold90} vente{m.sold90 > 1 ? 's' : ''} confirmée{m.sold90 > 1 ? 's' : ''} (90 j) · données du {fmtD(m.coverage.from)} au {fmtD(m.coverage.to)} · MAJ {fmtD(m.lastUpdate)}
    </span>
  )
}

export function NicheRow({ r, onOpen, extra }: { r: NicheResult; onOpen: () => void; extra?: React.ReactNode }) {
  const f = r.fr
  return (
    <button className="nh-row" onClick={onOpen}>
      <ScoreBadge r={r} />
      <span className="nh-row-main">
        <span className="nh-row-top"><b>{r.key.label}</b><span className="muted">{r.key.category || 'Toutes catégories'}</span><Flags flags={r.flags.filter((x) => x !== 'echantillon_faible')} /></span>
        <span className="nh-nums">
          <span><small>Ventes 7/30/90 j</small>{f.sold7} / {f.sold30} / {f.sold90}</span>
          <span><small>Prix vendu médian</small>{eur(f.soldPrice?.median)}</span>
          <span><small>Achat visé</small>{eur(r.profit.buyPrice)}</span>
          <span><small>Net prudent</small><b className={r.profit.net !== null && r.profit.net > 0 ? 'pos' : r.profit.net !== null ? 'neg' : ''}>{eur(r.profit.net)}</b></span>
          <span><small>Délai médian</small>{f.medianDaysToSell === null ? '—' : `${f.medianDaysToSell} j`}</span>
          <span><small>Annonces actives</small>{f.activePrice ? f.active : 'n. m.'}</span>
          {extra}
        </span>
        <DataStamp m={f} />
      </span>
    </button>
  )
}

function PriceBox({ label, p }: { label: string; p: MarketStats['soldPrice'] }) {
  if (!p) return <div className="nh-pricebox"><b>{label}</b><span className="muted">Non mesuré</span></div>
  const span = Math.max(1, p.max - p.min)
  const x = (v: number) => `${((v - p.min) / span) * 100}%`
  return (
    <div className="nh-pricebox">
      <b>{label} <small className="muted">n = {p.n}</small></b>
      <div className="nh-box" aria-hidden="true">
        <i className="whisker" />
        <i className="iqr" style={{ left: x(p.q1), width: `calc(${x(p.q3)} - ${x(p.q1)})` }} />
        <i className="med" style={{ left: x(p.median) }} />
      </div>
      <div className="nh-box-legend">
        <span>min {eur(p.min)}</span><span>Q1 {eur(p.q1)}</span><b>médiane {eur(p.median)}</b><span>Q3 {eur(p.q3)}</span><span>max {eur(p.max)}</span>
      </div>
    </div>
  )
}

function Parts({ parts, weights }: { parts: ScoreParts; weights: ScoreParts }) {
  return (
    <div className="nh-parts">
      {(Object.keys(PART_LABELS) as (keyof ScoreParts)[]).map((k) => (
        <div key={k}>
          <span>{PART_LABELS[k]} <small className="muted">poids {weights[k]}</small></span>
          <div className="fb-gauge-bar" style={{ width: '100%' }}><i style={{ width: `${parts[k]}%`, background: scoreColor(parts[k]) }} /></div>
          <b>{parts[k]}</b>
        </div>
      ))}
    </div>
  )
}

function weeklySales(obs: Observation[], now: number) {
  const weeks = Array.from({ length: 13 }, (_, i) => ({ key: i, label: '', confirmees: 0, disparues: 0 }))
  for (const w of weeks) w.label = new Date(now - (12 - w.key) * 7 * DAY).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })
  for (const o of obs) {
    if (o.market !== 'FR') continue
    const age = (now - Date.parse(o.statusAt)) / DAY
    if (age < 0 || age >= 91) continue
    const w = weeks[12 - Math.floor(age / 7)]
    if (!w) continue
    if (o.status === 'vendu_confirme') w.confirmees++
    else if (o.status === 'disparu') w.disparues++
  }
  return weeks
}

export function NicheDetail({ r, snap, onClose, notify }: { r: NicheResult; snap: NicheSnapshot; onClose: () => void; notify: (m: string) => void }) {
  const mobile = useIsMobile()
  const obs = useMemo(() => niche.observationsOf(r.key), [r.key])
  const now = Date.parse(r.computedAt)
  const weeks = useMemo(() => weeklySales(obs, now), [obs, now])
  const review = snap.reviews.find((x) => x.nicheId === r.key.id)
  const [note, setNote] = useState(review?.note ?? '')
  const followed = snap.settings.followed.some((k) => k.id === r.key.id)
  const counts = obs.reduce<Record<ObsStatus, number>>((m, o) => ({ ...m, [o.status]: m[o.status] + 1 }), { vendu_confirme: 0, disparu: 0, supprime: 0, actif: 0 })
  const listings = obs.filter((o) => o.market === 'FR' && o.status === 'actif').sort((a, b) => a.price - b.price).slice(0, 12)
  const providers = [...new Set(obs.map((o) => o.provider))]
  const f = r.fr

  return (
    <Modal title={r.key.label} onClose={onClose} footer={
      <div className="toolbar" style={{ margin: 0, width: '100%' }}>
        <button className="btn" onClick={() => { niche.follow(r.key, !followed); notify(followed ? 'Niche retirée du suivi' : 'Niche suivie : elle restera dans les calculs') }}><Star size={16} /> {followed ? 'Ne plus suivre' : 'Suivre'}</button>
        <button className="btn" disabled={!listings.some((l) => l.photos.length)} onClick={() => void niche.analyzePhotos(listings.map((l) => l.id), true)}><Camera size={16} /> Analyser les photos</button>
        <button className="btn primary" onClick={() => notify(sendToFastBuy(r, snap.settings))}><Zap size={16} /> Surveiller dans Fast Buy</button>
      </div>
    }>
      <div className="nh-detail-head">
        <ScoreBadge r={r} />
        <div>
          <div className="muted">{r.key.category || 'Toutes catégories'}{r.key.brand ? ` · marque ${r.key.brand}` : ''} · origine : {ORIGIN[r.key.origin]}</div>
          <Flags flags={r.flags} />
        </div>
      </div>
      <p className="notice">L’indice classe les niches selon les données observées ; ce n’est pas une probabilité de vente. La confiance ({Math.round(r.confidence * 100)} %) dépend de la taille de l’échantillon et de la période couverte. Sources : {providers.join(', ') || '—'}.</p>

      <h3 className="nh-h3">Ventes en France</h3>
      <div className="nh-kpis">
        <div><small>Confirmées 7 j</small><b>{f.sold7}</b></div>
        <div><small>Confirmées 30 j</small><b>{f.sold30}</b></div>
        <div><small>Confirmées 90 j</small><b>{f.sold90}</b></div>
        <div><small>Délai médian avant vente</small><b>{f.medianDaysToSell === null ? '—' : `${f.medianDaysToSell} j`}</b><small className="muted">n = {f.daysToSellN}</small></div>
        <div><small>Tendance (30 j vs 30 j préc.)</small><b className={f.trend === null ? '' : f.trend >= 0 ? 'pos' : 'neg'}>{f.trend === null ? 'n. c.' : `${f.trend >= 0 ? '+' : ''}${Math.round(f.trend * 100)} %`}</b></div>
        <div><small>Annonces actives (vues ≤ 14 j)</small><b>{f.activePrice ? f.active : 'n. m.'}</b><small className="muted">{r.supplyMonths !== null ? `≈ ${r.supplyMonths} mois d’offre` : ''}</small></div>
      </div>
      <DataStamp m={f} />

      <div className="nh-status-split">
        <span className="nh-st">Tous marchés, tout l’historique :</span>
        {(Object.keys(OBS_STATUS_LABELS) as ObsStatus[]).map((st) => <span key={st} className={`nh-st ${st}`}><b>{counts[st]}</b> {OBS_STATUS_LABELS[st]}</span>)}
        {f.favouritesMedian !== null && <span className="nh-st"><b>{f.favouritesMedian}</b> favoris (médiane) — jamais comptés comme achats</span>}
      </div>

      <div className="card nh-chart">
        <b>Ventes confirmées par semaine (France, 13 semaines)</b>
        <ResponsiveContainer width="100%" height={mobile ? 160 : 190}>
          <BarChart data={weeks} margin={{ left: -24, right: 4, top: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" minTickGap={10} />
            <YAxis allowDecimals={false} {...AXIS} axisLine={false} />
            <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={<ChartTip fmt={(n) => String(n)} />} />
            <Bar dataKey="confirmees" name="Ventes confirmées" fill="var(--s1)" radius={[3, 3, 0, 0]} maxBarSize={22} />
            <Bar dataKey="disparues" name="Disparues (non comptées)" fill="var(--text-2)" radius={[3, 3, 0, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <PriceBox label="Prix réellement vendus (90 j)" p={f.soldPrice} />
      <PriceBox label="Prix des annonces actives" p={f.activePrice} />

      <h3 className="nh-h3">Rentabilité estimée (par article)</h3>
      <div className="calc-box nh-calc">
        <div><span>Prix de revente prudent (Q1 des ventes confirmées)</span><b>{eur(r.profit.resalePrudent)}</b></div>
        <div><span>Prix d’achat visé <small className="muted">— {r.profit.buySource}</small></span><b>− {eur(r.profit.buyPrice)}</b></div>
        <div><span>Frais (protection acheteur, commission de revente)</span><b>− {eur(r.profit.fees)}</b></div>
        <div><span>Port</span><b>− {eur(r.profit.shipping)}</b></div>
        <div><span>Préparation</span><b>− {eur(r.profit.prep)}</b></div>
        <div className="total"><span>Bénéfice net estimé</span><b className={r.profit.net !== null && r.profit.net > 0 ? 'pos' : 'neg'}>{eur(r.profit.net)}{r.profit.marginPct !== null ? ` · ${Math.round(r.profit.marginPct)} %` : ''}</b></div>
      </div>

      <h3 className="nh-h3">Composantes de l’indice</h3>
      <Parts parts={r.parts} weights={snap.settings.weights} />
      {r.photo.n > 0 && <p className="muted" style={{ fontSize: '0.85rem' }}>Photos analysées : {r.photo.n} annonce(s) · qualité produit {r.photo.product ?? '—'}/100 · présentation {r.photo.presentation ?? '—'}/100</p>}

      {(r.reasons.length > 0 || r.warnings.length > 0) && (
        <div className="fb-lists">
          {r.reasons.length > 0 && <div className="fb-list"><h3>Pourquoi</h3><ul className="pos">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul></div>}
          {r.warnings.length > 0 && <div className="fb-list"><h3>Limites des données</h3><ul>{r.warnings.map((x) => <li key={x}>{x}</li>)}</ul></div>}
        </div>
      )}

      <h3 className="nh-h3">Comparaison européenne</h3>
      <MarketTable rows={[f, ...r.markets]} />

      <h3 className="nh-h3">Annonces actives les moins chères (France)</h3>
      {listings.length ? (
        <div className="nh-listings">{listings.map((o) => <ListingTile key={o.id} o={o} snap={snap} resale={r.profit.resalePrudent} />)}</div>
      ) : <p className="muted">Aucune annonce active observée récemment dans cette niche.</p>}

      <h3 className="nh-h3">Validation humaine</h3>
      <div className="nh-review">
        <textarea className="input" rows={2} placeholder="Ton retour terrain : achats faits, ventes obtenues, pièges…" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="toolbar" style={{ margin: 0 }}>
          <button className={`btn ${review?.verdict === 'validee' ? 'primary' : ''}`} onClick={() => niche.review(r.key, 'validee', note)}><CheckCircle2 size={16} /> Validée</button>
          <button className={`btn ${review?.verdict === 'a_surveiller' ? 'primary' : ''}`} onClick={() => niche.review(r.key, 'a_surveiller', note)}><Eye size={16} /> À surveiller</button>
          <button className={`btn ${review?.verdict === 'rejetee' ? 'primary' : ''}`} onClick={() => niche.review(r.key, 'rejetee', note)}><XCircle size={16} /> Rejetée</button>
        </div>
        {review && <small className="muted">Dernier avis le {fmtD(review.at)}</small>}
      </div>
    </Modal>
  )
}

const ORIGIN: Record<NicheResult['key']['origin'], string> = { decouverte: 'découverte automatique', marque: 'marque', categorie: 'catégorie', suivie: 'suivie', hypothese_ia: 'hypothèse IA (à vérifier)' }

export function MarketTable({ rows }: { rows: MarketStats[] }) {
  const fr = rows.find((x) => x.market === 'FR')
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Marché</th><th className="num">Ventes 30 j</th><th className="num">Ventes 90 j</th><th className="num">Médiane vendue</th><th className="num">Q1 – Q3</th><th className="num">Délai</th><th className="num">Actives</th><th className="num">Écart vs FR</th><th>Période</th></tr></thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.market}>
              <td><b>{MARKET_LABELS[m.market] ?? m.market}</b></td>
              <td className="num">{m.sold30}</td>
              <td className="num">{m.sold90}</td>
              <td className="num">{eur(m.soldPrice?.median)}</td>
              <td className="num">{m.soldPrice ? `${eur(m.soldPrice.q1)} – ${eur(m.soldPrice.q3)}` : '—'}</td>
              <td className="num">{m.medianDaysToSell === null ? '—' : `${m.medianDaysToSell} j`}</td>
              <td className="num">{m.activePrice ? m.active : 'n. m.'}</td>
              <td className="num">{m.market !== 'FR' && fr?.soldPrice && m.soldPrice ? `${m.soldPrice.median - fr.soldPrice.median >= 0 ? '+' : ''}${Math.round(((m.soldPrice.median - fr.soldPrice.median) / fr.soldPrice.median) * 100)} %` : '—'}</td>
              <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtD(m.coverage.from)} → {fmtD(m.coverage.to)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ListingTile({ o, snap, resale, net }: { o: Observation; snap: NicheSnapshot; resale?: number | null; net?: number }) {
  const ph = snap.photos.get(o.id)
  return (
    <div className="nh-tile">
      {o.photos[0] && (!isSite || o.photos[0].startsWith('data:')) ? <img src={o.photos[0]} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <div className="nh-noimg"><ImageOff size={18} /></div>}
      <div className="nh-tile-txt">
        <b title={o.title}>{o.title || 'Sans titre'}</b>
        <span className="muted">{[o.brand, o.condition, o.size].filter(Boolean).join(' · ')}</span>
        <span><b>{eur(o.price)}</b>{resale ? <span className="muted"> · revente prudente {eur(resale)}</span> : null}{net !== undefined ? <b className="pos"> · net ≈ {eur(net)}</b> : null}</span>
        <span className="muted">{o.photos.length} photo(s) · vue le {fmtD(o.statusAt)} · {o.provider}</span>
        {ph && (
          <span className="nh-ph">
            Produit <b style={{ color: ph.product === null ? undefined : scoreColor(ph.product) }}>{ph.product ?? '—'}</b>
            <small className="muted">({ph.productSource === 'ia' ? 'IA photos' : ph.productSource === 'etat_declare' ? 'état déclaré' : 'non mesuré'})</small>
            · Présentation <b style={{ color: ph.presentation === null ? undefined : scoreColor(ph.presentation) }}>{ph.presentation ?? '—'}</b>
            {ph.error && <small className="muted" title={ph.error}> <AlertTriangle size={12} /> pixels non lisibles</small>}
          </span>
        )}
        {ph && ph.visibleDefects.length > 0 && <span className="neg nh-small">Défauts : {ph.visibleDefects.join(', ')}</span>}
        {ph && ph.missingDetails.length > 0 && <span className="muted nh-small">Manque : {ph.missingDetails.join(', ')}</span>}
        {o.url && <a className="fb-link" href={o.url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Voir l’annonce</a>}
      </div>
    </div>
  )
}
