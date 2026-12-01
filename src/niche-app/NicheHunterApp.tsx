import { useEffect, useMemo, useState } from 'react'
import { ArrowDownUp, Camera, Compass, Database, Gem, Rocket, Search, ShoppingCart, Sparkles, TrendingUp } from 'lucide-react'
import type { Platform } from '../types'
import { Empty, Seg } from '../components/ui'
import { DataStamp, ListingTile, MarketTable, NicheDetail, NicheRow } from '../components/niche/NicheViews'
import { eur, fmtD } from '../components/niche/format'
import { HypothesesPanel, LearningPanel, NicheSettingsPanel, SourcesPanel } from '../components/niche/NichePanels'
import { isEmergingBrand, type NicheSnapshot } from '../niche/engine'
import { niche, useNiche } from '../niche/useNiche'
import { FLAG_LABELS, MARKET_LABELS, type NicheFlag, type NicheResult } from '../niche/types'

type Tab = 'radar' | 'comparer' | 'acheter' | 'tableau' | 'niches' | 'europe' | 'pistes' | 'donnees' | 'apprentissage' | 'reglages'
type Sort = 'score' | 'sold30' | 'net' | 'speed' | 'trend' | 'confidence'

const solid = (r: NicheResult) => !r.flags.includes('echantillon_faible')

const NO_PRODUCTS: never[] = []

export function NicheHunterApp({ platforms, notify }: { platforms: Platform[]; notify: (m: string) => void }) {
  const snap = useNiche(NO_PRODUCTS, platforms)
  const [tab, setTab] = useState<Tab>('radar')
  const [openId, setOpenId] = useState<string | null>(null)
  const open = openId ? snap.results.find((r) => r.key.id === openId) ?? null : null

  // réévaluation mensuelle automatique dès qu'elle est due (calcul local, sans réseau)
  useEffect(() => {
    if (snap.loaded && snap.monthlyDue) {
      const r = niche.runMonthly()
      if (r.evaluated.length) notify(`Réévaluation mensuelle : ${r.evaluated.length} évaluation(s) de précision disponible(s)`)
    }
  }, [snap.loaded, snap.monthlyDue, notify])

  const confirmed = snap.statusCounts.vendu_confirme
  const hasData = confirmed + snap.statusCounts.actif > 0
  return (
    <>
      <div className="card mb nh-head">
        <div className="nh-head-kpis">
          <div><small>Ventes confirmées</small><b>{confirmed}</b></div>
          <div><small>Disparues (non comptées)</small><b>{snap.statusCounts.disparu + snap.statusCounts.supprime}</b></div>
          <div><small>Annonces actives</small><b>{snap.statusCounts.actif}</b></div>
          <div><small>Niches analysées</small><b>{snap.results.length}</b></div>
          <div><small>Pépites</small><b className="pos">{snap.results.filter((r) => r.flags.includes('pepite')).length}</b></div>
          <div><small>Calcul</small><b>{fmtD(snap.computedAt)}</b></div>
        </div>
        <p className="muted nh-small">
          Chiffres issus uniquement des observations importées. Une annonce disparue n’est jamais comptée comme vendue ; les favoris ne sont jamais comptés comme achats ;
          aucune tendance générale ne remplace une vente observée.
        </p>
      </div>

      <div className="mb nh-tabs"><Seg<Tab> value={tab} onChange={setTab} options={[
        ['radar', 'Radar'], ['comparer', 'Comparer'], ['acheter', 'Acheter'], ['tableau', 'Classements'], ['niches', `Niches ${snap.results.length}`], ['europe', 'Europe'],
        ['pistes', 'Pistes IA'], ['donnees', 'Données'], ['apprentissage', 'Apprentissage'], ['reglages', 'Réglages'],
      ]} /></div>

      {!snap.loaded && <div className="card"><Empty icon={<Database size={36} />}>Chargement des observations…</Empty></div>}
      {snap.loaded && !hasData && ['radar', 'comparer', 'acheter', 'tableau'].includes(tab) && <Onboarding onGo={() => setTab('donnees')} />}
      {snap.loaded && hasData && tab === 'radar' && <Radar snap={snap} onOpen={setOpenId} />}
      {snap.loaded && hasData && tab === 'comparer' && <Compare snap={snap} onOpen={setOpenId} />}
      {snap.loaded && hasData && tab === 'acheter' && <><BuyList snap={snap} onOpen={setOpenId} /><Deals snap={snap} /></>}
      {snap.loaded && hasData && tab === 'tableau' && <Board snap={snap} onOpen={setOpenId} />}
      {snap.loaded && tab === 'niches' && <NicheList snap={snap} onOpen={setOpenId} />}
      {snap.loaded && tab === 'europe' && <Europe snap={snap} onOpen={setOpenId} />}
      {tab === 'pistes' && <HypothesesPanel snap={snap} notify={notify} />}
      {tab === 'donnees' && <SourcesPanel snap={snap} notify={notify} />}
      {tab === 'apprentissage' && <LearningPanel snap={snap} notify={notify} />}
      {tab === 'reglages' && <NicheSettingsPanel s={snap.settings} platforms={platforms} />}

      {open && <NicheDetail key={open.key.id} r={open} snap={snap} onClose={() => setOpenId(null)} notify={notify} />}
    </>
  )
}

function Onboarding({ onGo }: { onGo: () => void }) {
  return (
    <div className="card">
      <Empty icon={<Compass size={36} />}>
        <b>Aucune donnée de vente importée.</b>
        <ol className="fb-steps" style={{ textAlign: 'left', margin: '12px auto', maxWidth: 560 }}>
          <li>Ajoute une source dans <b>Données</b> : Comps (API d’historique de ventes), PLOTT Data (jeux d’annonces CSV) ou tout export CSV/JSON.</li>
          <li>Accepte ses conditions d’utilisation et, si tu l’as vérifié, indique qu’elle observe réellement les ventes.</li>
          <li>Lance l’exploration automatique ou importe un fichier : le moteur découvre seul les types de produits qui se vendent.</li>
          <li>Tu peux aussi importer ton propre historique de ventes (CSV) : ce sont des ventes confirmées.</li>
        </ol>
        <button className="btn primary" onClick={onGo}><Database size={16} /> Connecter des données</button>
      </Empty>
    </div>
  )
}

function Section({ title, icon, desc, items, onOpen, empty, extra }: { title: string; icon?: React.ReactNode; desc: string; items: NicheResult[]; onOpen: (id: string) => void; empty?: string; extra?: (r: NicheResult) => React.ReactNode }) {
  return (
    <div className="card nh-section">
      <h2 className="nh-sec-title">{icon}{title} <small className="muted">{items.length}</small></h2>
      <p className="sub">{desc}</p>
      {items.length ? <div className="nh-rows">{items.map((r) => <NicheRow key={r.key.id} r={r} onOpen={() => onOpen(r.key.id)} extra={extra?.(r)} />)}</div> : <p className="muted">{empty ?? 'Rien pour l’instant avec les données disponibles.'}</p>}
    </div>
  )
}

function Board({ snap, onOpen }: { snap: NicheSnapshot; onOpen: (id: string) => void }) {
  const rs = snap.results
  const lastPred = useMemo(() => new Set(snap.predictions.map((p) => p.key.id)), [snap.predictions])
  const now = snap.computedAt ? Date.parse(snap.computedAt) : 0
  const ranked = rs.filter((r) => solid(r) && !r.flags.includes('a_eviter') && r.key.origin !== 'categorie')
  const top = ranked.slice(0, 20)
  const fresh = ranked.filter((r) => r.flags.includes('emergente') || (!lastPred.has(r.key.id) && lastPred.size > 0) || (r.firstSeen && now - Date.parse(r.firstSeen) < 45 * 86_400_000)).slice(0, 10)
  const demand = [...ranked].sort((a, b) => b.fr.sold30 - a.fr.sold30).filter((r) => r.flags.includes('forte_demande')).slice(0, 10)
  const lowComp = rs.filter((r) => solid(r) && r.flags.includes('faible_concurrence')).sort((a, b) => (a.supplyMonths ?? 9) - (b.supplyMonths ?? 9)).slice(0, 10)
  const under = rs.filter((r) => solid(r) && r.flags.includes('sous_evaluee')).slice(0, 10)
  const brands = rs.filter((r) => solid(r) && isEmergingBrand(r)).sort((a, b) => (b.fr.trend ?? 0) - (a.fr.trend ?? 0)).slice(0, 10)
  const avoid = rs.filter((r) => solid(r) && r.flags.includes('a_eviter')).sort((a, b) => b.fr.sold90 - a.fr.sold90).slice(0, 10)
  const cats = snap.categoryTrends.filter((c) => c.stats.trend !== null && c.stats.trend > 0 && c.stats.sold30 >= 3).slice(0, 10)
  const pepites = rs.filter((r) => r.flags.includes('pepite'))

  return (
    <div className="nh-board">
      {pepites.length > 0 && (
        <div className="card nh-pepites">
          <h2 className="nh-sec-title"><Gem size={18} /> Pépites détectées</h2>
          <p className="sub">Prix d’achat bas, demande et vitesse observées, marge nette prudente suffisante, concurrence raisonnable — selon tes seuils.</p>
          <div className="nh-rows">{pepites.slice(0, 6).map((r) => <NicheRow key={r.key.id} r={r} onOpen={() => onOpen(r.key.id)} />)}</div>
        </div>
      )}
      <Section title="Top 20 des niches rentables" icon={<Sparkles size={18} />} desc="Classées par indice /100 (hors échantillons trop faibles et niches à éviter)." items={top} onOpen={onOpen} />
      <Section title="Nouvelles niches détectées" icon={<Compass size={18} />} desc="Émergentes (ventes en hausse, offre encore limitée) ou apparues depuis la dernière réévaluation." items={fresh} onOpen={onOpen} />
      <Section title="Produits à forte demande" icon={<TrendingUp size={18} />} desc="Au moins 15 ventes confirmées en France sur 30 jours." items={demand} onOpen={onOpen} />
      <Section title="Produits à faible concurrence" desc="Moins d’un mois d’offre : annonces actives ≤ ventes mensuelles." items={lowComp} onOpen={onOpen}
        extra={(r) => <span><small>Mois d’offre</small>{r.supplyMonths}</span>} />
      <Section title="Produits sous-évalués" desc="Le quart le moins cher des annonces actives est à ≤ 60 % du prix vendu médian." items={under} onOpen={onOpen}
        extra={(r) => <span><small>Q1 annonces</small>{eur(r.fr.activePrice?.q1)}</span>} />
      <Section title="Marques émergentes" desc="Marques hors des grandes marques grand public, dont les ventes confirmées progressent." items={brands} onOpen={onOpen}
        extra={(r) => <span><small>Tendance</small>{r.fr.trend === null ? '—' : `${Math.round(r.fr.trend * 100)} %`}</span>} />
      <div className="card nh-section">
        <h2 className="nh-sec-title"><TrendingUp size={18} /> Catégories en progression <small className="muted">{cats.length}</small></h2>
        <p className="sub">Ventes confirmées des 30 derniers jours comparées aux 30 jours précédents (France).</p>
        {cats.length ? (
          <div className="table-wrap"><table>
            <thead><tr><th>Catégorie</th><th className="num">Ventes 30 j</th><th className="num">Tendance</th><th className="num">Médiane vendue</th><th>Échantillon et période</th></tr></thead>
            <tbody>{cats.map((c) => (
              <tr key={c.category}><td><b>{c.category}</b></td><td className="num">{c.stats.sold30}</td><td className="num pos">+{Math.round((c.stats.trend ?? 0) * 100)} %</td><td className="num">{eur(c.stats.soldPrice?.median)}</td><td><DataStamp m={c.stats} /></td></tr>
            ))}</tbody>
          </table></div>
        ) : <p className="muted">Tendance non calculable : il faut au moins 60 jours de ventes confirmées récentes.</p>}
      </div>
      <Section title="Produits à éviter" desc="Bénéfice net prudent négatif, délai de vente long (> 45 j) ou marché saturé." items={avoid} onOpen={onOpen} />
    </div>
  )
}

function NicheList({ snap, onOpen }: { snap: NicheSnapshot; onOpen: (id: string) => void }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<Sort>('score')
  const [flag, setFlag] = useState<NicheFlag | ''>('')
  const [showLow, setShowLow] = useState(false)
  const key: Record<Sort, (r: NicheResult) => number> = {
    score: (r) => r.score, sold30: (r) => r.fr.sold30, net: (r) => r.profit.net ?? -1e9, speed: (r) => -(r.fr.medianDaysToSell ?? 1e9), trend: (r) => r.fr.trend ?? -1e9, confidence: (r) => r.confidence,
  }
  const rows = snap.results
    .filter((r) => (showLow || solid(r)) && (!flag || r.flags.includes(flag)) && (!q || `${r.key.label} ${r.key.category} ${r.key.brand}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => key[sort](b) - key[sort](a))
  return (
    <>
      <div className="toolbar">
        <div className="search"><Search size={16} /><input className="input" placeholder="Rechercher une niche…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Trier">
          <option value="score">Tri : indice</option><option value="sold30">Ventes 30 j</option><option value="net">Bénéfice net</option>
          <option value="speed">Vitesse</option><option value="trend">Tendance</option><option value="confidence">Confiance</option>
        </select>
        <select className="input" value={flag} onChange={(e) => setFlag(e.target.value as NicheFlag | '')} aria-label="Filtrer">
          <option value="">Toutes</option>{(Object.keys(FLAG_LABELS) as NicheFlag[]).map((f) => <option key={f} value={f}>{FLAG_LABELS[f]}</option>)}
        </select>
        <label className="fb-switch"><input type="checkbox" checked={showLow} onChange={(e) => setShowLow(e.target.checked)} /> Inclure les échantillons faibles</label>
        <ArrowDownUp size={16} className="muted" />
      </div>
      {rows.length ? <div className="nh-rows">{rows.slice(0, 200).map((r) => <NicheRow key={r.key.id} r={r} onOpen={() => onOpen(r.key.id)} />)}</div>
        : <div className="card"><Empty icon={<Search size={32} />}>Aucune niche ne correspond{!showLow ? ' (essaie d’inclure les échantillons faibles)' : ''}.</Empty></div>}
    </>
  )
}

function Deals({ snap }: { snap: NicheSnapshot }) {
  const [onlyPoor, setOnlyPoor] = useState(false)
  const list = snap.deals.filter((d) => !onlyPoor || d.poorPresentation)
  return (
    <>
      <div className="card mb">
        <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Camera size={18} /> Annonces sous-évaluées</h2>
        <p className="sub">
          Annonces actives en France, dans des niches à échantillon suffisant, dont le prix laisse un bénéfice net prudent ≥ ton seuil.
          L’analyse photo donne deux scores séparés : <b>qualité du produit</b> (état visuel par l’IA, sinon état déclaré) et <b>présentation</b> (luminosité, netteté, contraste, résolution, nombre de photos).
          « Mal présentée » = présentation &lt; 50 mais produit ≥ 65 : souvent une affaire que les autres acheteurs ratent.
        </p>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <button className="btn" disabled={snap.photoJob.running || !list.length} onClick={() => void niche.analyzePhotos(list.slice(0, 40).map((d) => d.obs.id), true)}>
            <Camera size={16} /> {snap.photoJob.running ? `Analyse ${snap.photoJob.done}/${snap.photoJob.total}…` : 'Analyser les photos (40 premières)'}
          </button>
          <label className="fb-switch"><input type="checkbox" checked={onlyPoor} onChange={(e) => setOnlyPoor(e.target.checked)} /> Seulement les annonces mal présentées en bon état</label>
        </div>
      </div>
      {list.length ? (
        <div className="nh-listings">{list.map((d) => (
          <div key={d.obs.id} className={d.poorPresentation ? 'nh-deal poor' : 'nh-deal'}>
            <small className="muted">Niche : {d.niche.key.label} · indice {d.niche.score}{d.poorPresentation ? ' · mal présentée, bon état' : ''}</small>
            <ListingTile o={d.obs} snap={snap} resale={d.niche.profit.resalePrudent} net={d.net} />
          </div>
        ))}</div>
      ) : <div className="card"><Empty icon={<Camera size={32} />}>Aucune annonce active sous-évaluée dans les données actuelles. Importe des annonces actives (ex. PLOTT Data) pour alimenter cette vue.</Empty></div>}
    </>
  )
}

function Europe({ snap, onOpen }: { snap: NicheSnapshot; onOpen: (id: string) => void }) {
  const markets = Object.keys(snap.marketCounts).sort((a, b) => (a === 'FR' ? -1 : b === 'FR' ? 1 : (snap.marketCounts[b] ?? 0) - (snap.marketCounts[a] ?? 0)))
  const withEu = snap.results.filter((r) => r.markets.some((m) => m.sold90 > 0) && r.fr.soldPrice).slice(0, 25)
  const spread = (r: NicheResult) => {
    const best = r.markets.filter((m) => m.activePrice && m.activePrice.n >= 5).sort((a, b) => a.activePrice!.q1 - b.activePrice!.q1)[0]
    return best && r.profit.resalePrudent ? { m: best.market, buy: best.activePrice!.q1, gap: r.profit.resalePrudent - best.activePrice!.q1 } : null
  }
  return (
    <>
      <div className="card mb">
        <h2>Couverture par marché</h2>
        <p className="sub">Priorité au marché français ; les autres marchés servent de comparaison (prix vendus, vitesse, offre). Observations par marché :</p>
        <div className="nh-status-split">{markets.map((m) => <span key={m} className="nh-st"><b>{snap.marketCounts[m]}</b> {MARKET_LABELS[m] ?? m}</span>)}</div>
      </div>
      {withEu.length ? withEu.map((r) => {
        const sp = spread(r)
        return (
          <div className="card mb" key={r.key.id}>
            <button className="link-btn" onClick={() => onOpen(r.key.id)}><b>{r.key.label}</b> <span className="muted">· {r.key.category || 'Toutes catégories'} · indice {r.score}</span></button>
            {sp && sp.gap > 0 && <p className="nh-small">Annonces les moins chères en {MARKET_LABELS[sp.m]} : Q1 {eur(sp.buy)} vs revente prudente FR {eur(r.profit.resalePrudent)} (écart brut {eur(sp.gap)}, hors port international et frais).</p>}
            <MarketTable rows={[r.fr, ...r.markets]} />
          </div>
        )
      }) : <div className="card"><Empty icon={<Compass size={32} />}>Pas encore de ventes confirmées hors de France. Ajoute DE, IT, ES… aux marchés explorés (Réglages) ou importe des données d’autres pays.</Empty></div>}
    </>
  )
}

/** Radar : ce qui part avant les autres, les pépites, et les meilleures ventes. */
function Radar({ snap, onOpen }: { snap: NicheSnapshot; onOpen: (id: string) => void }) {
  const rs = snap.results.filter(solid)
  const ahead = rs.filter((r) => r.flags.includes('avance')).sort((a, b) => b.lead.score - a.lead.score).slice(0, 12)
  const watch = rs.filter((r) => !r.flags.includes('avance') && r.lead.score >= 40).sort((a, b) => b.lead.score - a.lead.score).slice(0, 8)
  const best = [...rs].sort((a, b) => b.fr.sold30 - a.fr.sold30).slice(0, 10)
  const pep = rs.filter((r) => r.flags.includes('pepite')).slice(0, 8)
  const lead = (r: NicheResult) => <span><small>Avance</small><b>{r.lead.score}</b></span>
  return (
    <div className="nh-board">
      <Section title="Longueur d’avance" icon={<Rocket size={18} />} desc="Accélération des ventes confirmées, prix en hausse, demande qui monte plus vite que l’offre, ou hausse déjà visible à l’étranger. Signaux précoces à confirmer." items={ahead} onOpen={onOpen} extra={lead}
        empty="Aucun signal d’avance net pour l’instant. Il faut au moins 30 à 60 jours de ventes confirmées récentes (et d’autres pays pour l’avance étrangère)." />
      {watch.length > 0 && <Section title="À surveiller" desc="Signaux d’avance naissants (indice 40-59)." items={watch} onOpen={onOpen} extra={lead} />}
      <Section title="Pépites à acheter" icon={<Gem size={18} />} desc="Prix d’achat bas, demande et vitesse observées, bénéfice prudent suffisant, concurrence raisonnable." items={pep} onOpen={onOpen} />
      <Section title="Ce qui se vend le mieux" icon={<TrendingUp size={18} />} desc="Ventes confirmées en France sur 30 jours." items={best} onOpen={onOpen} />
    </div>
  )
}

/** Acheter : pour chaque niche rentable, le prix max, le meilleur canal et la meilleure tactique. */
function BuyList({ snap, onOpen }: { snap: NicheSnapshot; onOpen: (id: string) => void }) {
  const rows = snap.results.filter((r) => solid(r) && r.maxBuy && r.maxBuy > 0 && !r.flags.includes('a_eviter')).sort((a, b) => b.score - a.score).slice(0, 40)
  return (
    <div className="card mb">
      <h2 className="nh-sec-title"><ShoppingCart size={18} /> Liste d’achat</h2>
      <p className="sub">Prix d’achat maximum (frais inclus, pour garder ta marge et ton bénéfice minimum), meilleur endroit où acheter et meilleure tactique mesurée.</p>
      {rows.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Niche</th><th className="num">Achat max</th><th className="num">Revente prudente</th><th className="num">Ventes 30 j</th><th>Où</th><th>Comment</th></tr></thead>
          <tbody>{rows.map((r) => {
            const ch = r.channels.find((c) => c.gap !== null)
            const t = r.tactics.find((x) => x.id !== 'offre') ?? r.tactics[0]
            return (
              <tr key={r.key.id} onClick={() => onOpen(r.key.id)} style={{ cursor: 'pointer' }}>
                <td><b>{r.key.label}</b><br /><small className="muted">{r.key.category || '—'} · n={r.fr.sold90}</small></td>
                <td className="num"><b className="pos">{eur(r.maxBuy)}</b></td>
                <td className="num">{eur(r.profit.resalePrudent)}</td>
                <td className="num">{r.fr.sold30}</td>
                <td>{ch ? `${ch.label} (Q1 ${eur(ch.activeQ1 ?? ch.soldQ1)})` : '—'}</td>
                <td className="nh-small">{t ? t.title : '—'}</td>
              </tr>
            )
          })}</tbody>
        </table></div>
      ) : <p className="muted">Pas encore de niche avec assez de ventes confirmées pour calculer un prix d’achat max.</p>}
    </div>
  )
}

/** Comparateur : jusqu'à 4 niches côte à côte. */
function Compare({ snap, onOpen }: { snap: NicheSnapshot; onOpen: (id: string) => void }) {
  const pool = snap.results.filter(solid)
  const [ids, setIds] = useState<string[]>(() => pool.slice(0, 3).map((r) => r.key.id))
  const sel = ids.map((id) => pool.find((r) => r.key.id === id)).filter((r): r is NicheResult => !!r)
  const toggle = (id: string) => setIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id].slice(-4)))
  const rows: [string, (r: NicheResult) => string, (r: NicheResult) => number | null][] = [
    ['Indice /100', (r) => `${r.score} (conf. ${Math.round(r.confidence * 100)} %)`, (r) => r.score],
    ['Ventes confirmées 7 / 30 / 90 j', (r) => `${r.fr.sold7} / ${r.fr.sold30} / ${r.fr.sold90}`, (r) => r.fr.sold30],
    ['Prix vendu médian', (r) => eur(r.fr.soldPrice?.median), (r) => r.fr.soldPrice?.median ?? null],
    ['Revente prudente (Q1)', (r) => eur(r.profit.resalePrudent), (r) => r.profit.resalePrudent],
    ['Prix d’achat max', (r) => eur(r.maxBuy), (r) => r.maxBuy],
    ['Bénéfice net prudent', (r) => eur(r.profit.net), (r) => r.profit.net],
    ['Délai médian de vente', (r) => (r.fr.medianDaysToSell === null ? '—' : `${r.fr.medianDaysToSell} j`), (r) => (r.fr.medianDaysToSell === null ? null : -r.fr.medianDaysToSell)],
    ['Mois d’offre', (r) => (r.supplyMonths === null ? 'n. m.' : String(r.supplyMonths)), (r) => (r.supplyMonths === null ? null : -r.supplyMonths)],
    ['Tendance 30 j', (r) => (r.fr.trend === null ? 'n. c.' : `${Math.round(r.fr.trend * 100)} %`), (r) => r.fr.trend],
    ['Longueur d’avance', (r) => `${r.lead.score}/100`, (r) => r.lead.score],
    ['Meilleur canal d’achat', (r) => r.channels.find((c) => c.gap !== null)?.label ?? '—', () => null],
  ]
  return (
    <>
      <div className="card mb">
        <h2>Comparer des niches</h2>
        <p className="sub">Choisis jusqu’à 4 niches. La meilleure valeur de chaque ligne est en vert.</p>
        <div className="chips">{pool.slice(0, 40).map((r) => <button key={r.key.id} className={`chip ${ids.includes(r.key.id) ? 'on' : ''}`} onClick={() => toggle(r.key.id)}>{r.key.label}</button>)}</div>
      </div>
      {sel.length ? (
        <div className="card table-wrap">
          <table>
            <thead><tr><th />{sel.map((r) => <th key={r.key.id}><button className="link-btn" onClick={() => onOpen(r.key.id)}><b>{r.key.label}</b></button></th>)}</tr></thead>
            <tbody>{rows.map(([label, fmt, val]) => {
              const vals = sel.map(val)
              const best = Math.max(...vals.filter((v): v is number => v !== null))
              return <tr key={label}><td className="muted">{label}</td>{sel.map((r, i) => <td key={r.key.id} className={vals[i] !== null && vals[i] === best && sel.length > 1 ? 'pos' : ''}>{fmt(r)}</td>)}</tr>
            })}</tbody>
          </table>
          <p className="muted nh-small" style={{ marginTop: 8 }}>{sel.map((r) => `${r.key.label} : n=${r.fr.sold90}, ${fmtD(r.fr.coverage.from)} → ${fmtD(r.fr.coverage.to)}`).join(' · ')}</p>
        </div>
      ) : <div className="card"><Empty icon={<Search size={32} />}>Sélectionne des niches à comparer.</Empty></div>}
    </>
  )
}
