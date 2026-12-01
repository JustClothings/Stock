import { useRef, useState } from 'react'
import { Brain, Database, FileUp, KeyRound, Lightbulb, Play, Plus, Square, Trash2 } from 'lucide-react'
import type { Platform } from '../../types'
import { Field } from '../ui'
import { splitList } from '../../fastbuy/criteria'
import { ask } from '../../lib/dialogs'
import { getSourceKey, setSourceKey, validateApiUrl, type ProviderPreset } from '../../niche/connectors'
import type { NicheSnapshot } from '../../niche/engine'
import { DEFAULT_WEIGHTS, PART_LABELS } from '../../niche/scoring'
import { niche } from '../../niche/useNiche'
import { MAPPABLE_FIELDS, MARKET_LABELS, MARKETS, OBS_STATUS_LABELS, type DataSource, type MappableField, type NicheSettings, type ObsStatus, type ScoreParts } from '../../niche/types'
import { fmtD } from './format'

const num = (v: string) => (v === '' ? 0 : Number(v.replace(',', '.')) || 0)
const FIELD_LABELS: Record<MappableField, string> = {
  itemId: 'Identifiant', url: 'URL', title: 'Titre', brand: 'Marque', category: 'Catégorie', subcategory: 'Sous-catégorie', condition: 'État', size: 'Taille',
  price: 'Prix', currency: 'Devise', status: 'Statut', listedAt: 'Date de mise en ligne', soldAt: 'Date de vente', lastSeenAt: 'Date d’observation',
  market: 'Pays / marché', platform: 'Plateforme (Vinted, Leboncoin…)', model: 'Modèle (ajouté au titre)', verified: 'Vente vérifiée (true / false) — prime sur le réglage de la source', photos: 'Photos', photoCount: 'Nombre de photos', favourites: 'Favoris (affichés, jamais comptés comme ventes)',
}

function ListInput({ value, onChange, placeholder, rows }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; rows?: number }) {
  const [text, setText] = useState(value.join(', '))
  return rows
    ? <textarea className="input" rows={rows} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={() => onChange(splitList(text))} />
    : <input className="input" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={() => onChange(splitList(text))} />
}

// ───────────────────────── Sources de données ─────────────────────────
export function SourcesPanel({ snap, notify }: { snap: NicheSnapshot; notify: (m: string) => void }) {
  const s = snap.settings
  const [open, setOpen] = useState<string | null>(null)
  const ex = snap.explore
  const apiReady = s.sources.filter((x) => x.enabled && x.urlTemplate && x.termsAccepted)
  const add = (p: ProviderPreset) => { const src = niche.addSource(p); setOpen(src.id) }

  return (
    <>
      <div className="card mb">
        <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Database size={18} /> Données de ventes réelles</h2>
        <p className="sub">
          Seules des sources autorisées alimentent le moteur : fournisseurs de données (dans le respect de leurs conditions), fichiers exportés et tes propres ventes
          (ajoutées automatiquement depuis l’onglet Ventes). L’app n’interroge jamais Vinted elle-même.
        </p>
        <div className="nh-status-split">
          {(Object.keys(OBS_STATUS_LABELS) as ObsStatus[]).map((st) => <span key={st} className={`nh-st ${st}`}><b>{snap.statusCounts[st]}</b> {OBS_STATUS_LABELS[st]}</span>)}
        </div>
        <p className="muted" style={{ fontSize: '0.85rem' }}>
          {snap.obsCount} observation(s) · marchés : {Object.entries(snap.marketCounts).map(([m, c]) => `${m} ${c}`).join(' · ') || '—'} · calcul {snap.computeMs} ms
        </p>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <button className="btn" onClick={() => add('comps')}><Plus size={16} /> Comps</button>
          <button className="btn" onClick={() => add('plott')}><Plus size={16} /> PLOTT Data</button>
          <button className="btn" onClick={() => add('json_api')}><Plus size={16} /> Autre API</button>
          <button className="btn" onClick={() => add('fichier')}><Plus size={16} /> Fichier CSV / JSON</button>
        </div>
      </div>

      <div className="card mb">
        <h2>Exploration automatique</h2>
        {!snap.canFetch && <p className="notice">Dans le site privé Claude, la page ne peut contacter aucun serveur extérieur : l’exploration automatique des API (Comps…) n’y fonctionne pas. Importe les fichiers CSV / JSON exportés par tes fournisseurs — tout le reste (découverte, scores, tableau de bord, apprentissage) fonctionne et tes données sont sauvegardées dans ton espace privé.</p>}
        <p className="sub">
          Lance les recherches d’exploration ({s.exploreQueries.length} recherche(s) + pistes IA) sur les marchés {s.exploreMarkets.join(', ')} auprès des API configurées,
          en respectant le délai minimum et le nombre maximal de requêtes de chaque source.
          {s.lastExploreAt && <> Dernière exploration : {fmtD(s.lastExploreAt)}.</>}
        </p>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          {ex.running
            ? <button className="btn" onClick={() => niche.stopExploration()}><Square size={16} /> Arrêter ({ex.done}/{ex.total})</button>
            : <button className="btn primary" disabled={!apiReady.length || !snap.canFetch} onClick={() => niche.runExploration().then(() => notify('Exploration terminée'), (e) => notify(e.message))}><Play size={16} /> Explorer maintenant</button>}
          {snap.canFetch && !apiReady.length && <span className="muted" style={{ fontSize: '0.85rem' }}>Ajoute une source API (URL + conditions acceptées) pour explorer automatiquement.</span>}
        </div>
        {(ex.running || ex.done > 0) && (
          <div style={{ marginTop: 10 }}>
            <div className="progress"><div style={{ width: `${ex.total ? (ex.done / ex.total) * 100 : 0}%` }} /></div>
            <p className="muted" style={{ fontSize: '0.85rem' }}>{ex.running ? ex.current : 'Terminé'} · {ex.added} observation(s) ajoutée(s)</p>
            {ex.errors.length > 0 && <ul className="warn-list">{ex.errors.slice(-6).map((e) => <li key={e}>{e}</li>)}</ul>}
          </div>
        )}
      </div>

      {s.sources.map((src) => <SourceCard key={src.id} src={src} open={open === src.id} onToggle={() => setOpen(open === src.id ? null : src.id)} snap={snap} notify={notify} />)}

      <div className="card mb">
        <h2>Imports</h2>
        {snap.batches.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Source</th><th>Recherche / fichier</th><th className="num">Confirmées</th><th className="num">Disparues</th><th className="num">Supprimées</th><th className="num">Actives</th><th className="num">Rejetées</th><th>Période couverte</th><th /></tr></thead>
              <tbody>
                {snap.batches.slice(0, 60).map((b) => (
                  <tr key={b.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtD(b.at)}</td>
                    <td>{b.sourceName}</td>
                    <td className="muted">{b.query ?? '—'}</td>
                    <td className="num">{b.counts.vendu_confirme}</td>
                    <td className="num">{b.counts.disparu}</td>
                    <td className="num">{b.counts.supprime}</td>
                    <td className="num">{b.counts.actif}</td>
                    <td className="num">{b.rejected}</td>
                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtD(b.from)} → {fmtD(b.to)}</td>
                    <td><button className="icon-btn" aria-label="Supprimer cet import" onClick={async () => (await ask('Supprimer les observations de cet import ?')) && niche.deleteBatch(b.id)}><Trash2 size={16} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">Aucun import pour l’instant.</p>}
        {snap.obsCount > 0 && <button className="btn" style={{ marginTop: 10 }} onClick={async () => (await ask('Effacer toutes les observations importées (tes ventes restent) ?')) && void niche.clearAll()}><Trash2 size={16} /> Tout effacer</button>}
      </div>
    </>
  )
}

function SourceCard({ src, open, onToggle, snap, notify }: { src: DataSource; open: boolean; onToggle: () => void; snap: NicheSnapshot; notify: (m: string) => void }) {
  const [key, setKey] = useState(() => (getSourceKey(src.id) ? '••••••••' : ''))
  const [snapshotOf, setSnapshotOf] = useState('')
  const [snapshotAt, setSnapshotAt] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const up = (p: Partial<DataSource>) => niche.updateSource({ ...src, ...p })
  const urlErr = src.urlTemplate ? validateApiUrl(src.urlTemplate) : null
  const prevBatches = snap.batches.filter((b) => b.sourceId === src.id)
  const isApi = src.kind === 'comps' || src.kind === 'json_api'

  const onFile = async (f: File) => {
    try {
      const { batch, rejectReasons } = niche.importFile(src.id, f.name, await f.text(), { snapshotOf: snapshotOf || undefined, snapshotAt: snapshotAt ? new Date(snapshotAt + 'T12:00:00').toISOString() : undefined })
      const rej = Object.entries(rejectReasons).map(([k, v]) => `${v} ${k}`).join(', ')
      notify(`${batch.counts.vendu_confirme} ventes confirmées, ${batch.counts.disparu} disparues, ${batch.counts.actif} actives${batch.rejected ? ` · ${batch.rejected} lignes rejetées (${rej})` : ''}`)
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="card mb">
      <div className="nh-src-head">
        <label className="fb-switch"><input type="checkbox" checked={src.enabled} onChange={(e) => up({ enabled: e.target.checked })} /> <b>{src.name}</b></label>
        <span className="muted" style={{ fontSize: '0.85rem' }}>{src.lastRunAt ? `${fmtD(src.lastRunAt)} · ${src.lastRunSummary}` : 'Jamais utilisée'}</span>
        <div className="toolbar" style={{ margin: 0 }}>
          <button className="btn" disabled={!src.termsAccepted} onClick={() => fileRef.current?.click()}><FileUp size={16} /> Importer un fichier</button>
          <button className="btn" onClick={onToggle}>{open ? 'Fermer' : 'Configurer'}</button>
          <button className="icon-btn" aria-label="Supprimer la source" onClick={async () => (await ask(`Supprimer la source « ${src.name} » ? (ses imports restent)`)) && niche.removeSource(src.id)}><Trash2 size={16} /></button>
        </div>
        <input ref={fileRef} type="file" accept=".csv,.json,.tsv,.txt,.xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onFile(f) }} />
      </div>
      {!src.termsAccepted && <p className="notice notice-bad" style={{ marginTop: 10 }}>Avant tout import, confirme que ton usage respecte les conditions d’utilisation de ce fournisseur (dans « Configurer »).</p>}
      {open && (
        <div className="form-grid" style={{ marginTop: 12 }}>
          {src.notes && <p className="notice full">{src.notes}</p>}
          <Field label="Nom"><input className="input" value={src.name} onChange={(e) => up({ name: e.target.value })} /></Field>
          <Field label="Marché par défaut">
            <select className="input" value={src.defaultMarket} onChange={(e) => up({ defaultMarket: e.target.value })}>{MARKETS.map((m) => <option key={m} value={m}>{MARKET_LABELS[m]}</option>)}</select>
          </Field>
          {isApi && (
            <>
              <Field label="URL de l’API ({query} {market} {market_lower} {category} {days})" className="full">
                <input className="input" placeholder="https://api.fournisseur…/sold?q={query}&country={market}" value={src.urlTemplate} onChange={(e) => up({ urlTemplate: e.target.value.trim() })} />
              </Field>
              {urlErr && <p className="notice notice-bad full">{urlErr}</p>}
              <Field label="En-tête d’authentification"><input className="input" value={src.authHeader} onChange={(e) => up({ authHeader: e.target.value })} /></Field>
              <Field label="Préfixe"><input className="input" value={src.authPrefix} onChange={(e) => up({ authPrefix: e.target.value })} /></Field>
              <Field label="Clé API (stockée sur cet appareil, hors sauvegardes)">
                <span style={{ display: 'flex', gap: 6 }}>
                  <input className="input" type="password" value={key} onChange={(e) => setKey(e.target.value)} />
                  <button className="btn" onClick={() => { if (!key.startsWith('•')) setSourceKey(src.id, key); notify('Clé enregistrée') }}><KeyRound size={16} /></button>
                </span>
              </Field>
              <Field label="Délai entre requêtes (ms)"><input className="input" inputMode="numeric" value={src.minDelayMs} onChange={(e) => up({ minDelayMs: Math.max(500, num(e.target.value)) })} /></Field>
              <Field label="Requêtes max par exploration"><input className="input" inputMode="numeric" value={src.maxRequestsPerRun} onChange={(e) => up({ maxRequestsPerRun: Math.max(1, num(e.target.value)) })} /></Field>
            </>
          )}
          <Field label="Chemin du tableau de résultats (JSON)"><input className="input" placeholder="ex. data.items (vide = auto)" value={src.itemsPath} onChange={(e) => up({ itemsPath: e.target.value.trim() })} /></Field>
          <Field label="Statut si absent">
            <select className="input" value={src.defaultStatus} onChange={(e) => up({ defaultStatus: e.target.value as DataSource['defaultStatus'] })}>
              <option value="ignorer">Ignorer la ligne</option>
              <option value="actif">Annonce active (jeu d’annonces en ligne)</option>
            </select>
          </Field>
          <details className="full">
            <summary>Correspondance des champs ({Object.values(src.mapping).filter(Boolean).length} renseignés — détection automatique à l’import CSV si vide)</summary>
            <div className="form-grid" style={{ marginTop: 8 }}>
              {MAPPABLE_FIELDS.map((f) => (
                <Field key={f} label={FIELD_LABELS[f]}><input className="input" value={src.mapping[f] ?? ''} placeholder="chemin, ex. price.amount" onChange={(e) => up({ mapping: { ...src.mapping, [f]: e.target.value.trim() || undefined } })} /></Field>
              ))}
            </div>
          </details>
          <label className="fb-switch full"><input type="checkbox" checked={src.soldConfirmed} onChange={(e) => up({ soldConfirmed: e.target.checked })} />
            J’ai vérifié que ce fournisseur observe réellement les ventes (et ne les déduit pas d’une disparition). Sinon, ses « ventes » sont classées « annonces disparues » et ne comptent pas.</label>
          <label className="fb-switch full"><input type="checkbox" checked={src.termsAccepted} onChange={(e) => up({ termsAccepted: e.target.checked })} />
            J’utilise cette source conformément à ses conditions d’utilisation (licence des données, limites de requêtes).</label>
          <div className="full nh-import-opts">
            <b>Options d’import de fichier</b>
            <Field label="Date de capture du fichier (sinon : aujourd’hui)"><input className="input" type="date" value={snapshotAt} onChange={(e) => setSnapshotAt(e.target.value)} /></Field>
            <Field label="Nouvel instantané du même périmètre que…">
              <select className="input" value={snapshotOf} onChange={(e) => setSnapshotOf(e.target.value)}>
                <option value="">— (pas de détection de disparitions)</option>
                {prevBatches.map((b) => <option key={b.id} value={b.id}>{fmtD(b.at)} · {b.query} · {b.counts.actif} actives</option>)}
              </select>
            </Field>
            <small className="muted">Les annonces actives de l’instantané choisi absentes du nouveau fichier seront marquées « disparues » — jamais « vendues ».</small>
          </div>
        </div>
      )}
    </div>
  )
}

// ───────────────────────── Apprentissage ─────────────────────────
export function LearningPanel({ snap, notify }: { snap: NicheSnapshot; notify: (m: string) => void }) {
  const s = snap.settings
  const byDate = new Map<string, number>()
  for (const p of snap.predictions) byDate.set(p.at, (byDate.get(p.at) ?? 0) + 1)
  const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)} %`)
  return (
    <>
      <div className="card mb">
        <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Brain size={18} /> Réévaluation mensuelle</h2>
        <p className="sub">
          Chaque mois, le moteur fige ses prévisions (indice, ventes/30 j, prix médian) puis, 30 jours plus tard, les compare aux ventes confirmées réellement observées.
          Une prévision n’est évaluée que si les données importées couvrent la période qui la suit. Les nouveaux poids proposés ne s’appliquent qu’après ta validation.
        </p>
        <p>Dernière réévaluation : <b>{fmtD(s.lastMonthlyAt)}</b>{snap.monthlyDue && <span className="neg"> · à faire</span>}</p>
        <button className="btn primary" disabled={snap.statusCounts.vendu_confirme === 0} onClick={() => { const r = niche.runMonthly(); notify(`${r.predicted} prévision(s) figée(s) · ${r.evaluated.length} évaluation(s)`) }}>Réévaluer maintenant</button>
        {byDate.size > 0 && <p className="muted" style={{ fontSize: '0.85rem', marginTop: 10 }}>Prévisions enregistrées : {[...byDate.entries()].map(([d, c]) => `${fmtD(d)} (${c})`).join(' · ')}</p>}
      </div>

      {snap.evaluations.map((e) => (
        <div className="card mb" key={e.id}>
          <h2>Évaluation du {fmtD(e.at)} <small className="muted">— prévisions du {fmtD(e.predictedAt)}, {e.n} niche(s)</small></h2>
          <div className="nh-kpis">
            <div><small>Erreur moyenne (ventes/30 j)</small><b>{e.maeSales ?? '—'}</b></div>
            <div><small>Erreur de prix médian</small><b>{e.mapePrice === null ? '—' : `${e.mapePrice} %`}</b></div>
            <div><small>Taux de réussite (indice ≥ 60)</small><b>{pct(e.hitRate)}</b></div>
            <div><small>Corrélation indice ↔ ventes</small><b>{e.rankCorr ?? '—'}</b></div>
          </div>
          <div className="nh-parts" style={{ marginTop: 10 }}>
            {(Object.keys(PART_LABELS) as (keyof ScoreParts)[]).map((k) => <div key={k}><span>{PART_LABELS[k]}</span><span /><b>{e.componentCorr[k] ?? '—'}</b></div>)}
          </div>
          {e.saturated.length > 0 && <p><b>Devenues saturées :</b> {e.saturated.join(', ')}</p>}
          {e.rising.length > 0 && <p><b>Nouvelles tendances :</b> {e.rising.join(', ')}</p>}
          {e.suggestedWeights ? (
            <div className="notice">
              Poids suggérés : {(Object.keys(PART_LABELS) as (keyof ScoreParts)[]).map((k) => `${PART_LABELS[k]} ${s.weights[k]} → ${e.suggestedWeights![k]}`).join(' · ')}
              <div><button className="btn" style={{ marginTop: 8 }} onClick={() => { niche.updateSettings({ ...s, weights: e.suggestedWeights! }); notify('Nouveaux poids appliqués') }}>Valider et appliquer</button></div>
            </div>
          ) : <p className="muted">Pas assez de niches évaluées (≥ 10) pour proposer un ajustement fiable des poids.</p>}
          <Field label="Validation humaine / commentaire"><textarea className="input" rows={2} defaultValue={e.notes} onBlur={(ev) => niche.annotateEvaluation(e.id, ev.target.value)} /></Field>
        </div>
      ))}

      <div className="card mb">
        <h2>Avis humains sur les niches</h2>
        {snap.reviews.length ? (
          <ul className="nh-reviews">{snap.reviews.map((r) => <li key={r.nicheId}><b>{r.label}</b> — {r.verdict === 'validee' ? 'validée' : r.verdict === 'rejetee' ? 'rejetée' : 'à surveiller'} ({fmtD(r.at)}){r.note && <span className="muted"> · {r.note}</span>}</li>)}</ul>
        ) : <p className="muted">Ouvre une niche pour la valider, la rejeter ou la mettre sous surveillance.</p>}
      </div>
    </>
  )
}

// ───────────────────────── Pistes IA ─────────────────────────
export function HypothesesPanel({ snap, notify }: { snap: NicheSnapshot; notify: (m: string) => void }) {
  const [busy, setBusy] = useState(false)
  const hasKey = snap.aiReady
  return (
    <div className="card mb">
      <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Lightbulb size={18} /> Pistes à explorer (IA)</h2>
      <p className="sub">
        Claude analyse les statistiques réelles déjà collectées et propose des niches adjacentes auxquelles on ne pense pas. Ce sont des <b>hypothèses</b> :
        aucune n’a de chiffre tant que des ventes confirmées n’ont pas été importées. Leurs recherches sont ajoutées à l’exploration automatique.
      </p>
      <button className="btn primary" disabled={busy || !hasKey} onClick={async () => {
        setBusy(true)
        try { notify(`${await niche.suggest()} nouvelle(s) piste(s)`) } catch (e) { notify(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
      }}><Lightbulb size={16} /> {busy ? 'Analyse…' : 'Proposer des pistes'}</button>
      {!hasKey && <span className="muted" style={{ marginLeft: 8, fontSize: '0.85rem' }}>{snap.canFetch ? 'Clé API Claude à saisir dans Fast Buy → Réglages.' : 'IA du compte Claude indisponible pour l’instant (accepte la demande d’autorisation de Claude).'}</span>}
      {snap.hypotheses.length > 0 && (
        <div className="nh-hypos">
          {snap.hypotheses.map((h) => {
            const r = snap.results.find((x) => x.key.origin === 'hypothese_ia' && x.key.label === h.label)
            return (
              <div key={h.id} className="nh-hypo">
                <div className="nh-row-top"><b>{h.label}</b><span className="muted">{h.category}</span>
                  <span className="nh-flag">{r && r.fr.sold90 > 0 ? `${r.fr.sold90} vente(s) confirmée(s) observée(s)` : 'Non vérifiée'}</span></div>
                <span className="nh-small">{h.rationale}</span>
                <span className="nh-small muted">{h.whyOverlooked}</span>
                <span className="nh-small">Recherches : {h.queries.join(' · ')}</span>
                <button className="link-btn" onClick={() => niche.removeHypothesis(h.id)}>Retirer</button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ───────────────────────── Réglages ─────────────────────────
function NumField({ label, value, onSave }: { label: string; value: number; onSave: (v: number) => void }) {
  return <Field label={label}><input className="input" inputMode="decimal" defaultValue={String(value)} onBlur={(e) => onSave(num(e.target.value))} /></Field>
}

export function NicheSettingsPanel({ s, platforms }: { s: NicheSettings; platforms: Platform[] }) {
  const save = (p: Partial<NicheSettings>) => niche.updateSettings({ ...s, ...p })
  const N = (label: string, k: keyof NicheSettings) => <NumField key={k} label={label} value={s[k] as number} onSave={(v) => save({ [k]: v } as Partial<NicheSettings>)} />
  return (
    <>
      <div className="card mb">
        <h2>Coûts et seuils</h2>
        <div className="form-grid">
          {N('Protection acheteur (%)', 'buyerProtectionPct')}
          {N('Protection acheteur fixe (€)', 'buyerProtectionFixed')}
          {N('Port à l’achat (€)', 'buyShipping')}
          {N('Port à ta charge à la revente (€)', 'sellerShipping')}
          {N('Préparation par article (€)', 'prepCost')}
          <Field label="Plateforme de revente (commission)">
            <select className="input" value={s.resalePlatform} onChange={(e) => save({ resalePlatform: e.target.value })}>{platforms.map((p) => <option key={p.name}>{p.name}</option>)}</select>
          </Field>
          {N('Échantillon minimum (ventes confirmées 90 j)', 'minSample')}
          {N('Prix d’achat max d’une pépite (€)', 'maxBuyPrice')}
          {N('Bénéfice net min d’une pépite (€)', 'minNet')}
          {N('Marge min d’une pépite (%)', 'minMarginPct')}
        </div>
        <p className="muted" style={{ fontSize: '0.85rem' }}>Vérifie le barème en vigueur de la protection acheteur Vinted et les commissions dans Réglages → Plateformes.</p>
      </div>
      <div className="card mb">
        <h2>Poids de l’indice /100</h2>
        <div className="form-grid">
          {(Object.keys(PART_LABELS) as (keyof ScoreParts)[]).map((k) => (
            <Field key={k} label={PART_LABELS[k]}><input className="input" inputMode="numeric" defaultValue={s.weights[k]} onBlur={(e) => save({ weights: { ...s.weights, [k]: Math.max(0, num(e.target.value)) } })} /></Field>
          ))}
        </div>
        <button className="btn" style={{ marginTop: 10 }} onClick={() => save({ weights: DEFAULT_WEIGHTS })}>Poids par défaut</button>
      </div>
      <div className="card mb">
        <h2>Exploration</h2>
        <div className="form-grid">
          <Field label="Recherches d’exploration (séparées par des virgules)" className="full"><ListInput rows={4} value={s.exploreQueries} onChange={(v) => save({ exploreQueries: v })} /></Field>
          <Field label="Marchés explorés (codes)" className="full"><ListInput value={s.exploreMarkets} onChange={(v) => save({ exploreMarkets: v.map((x) => x.toUpperCase()).filter((x) => (MARKETS as readonly string[]).includes(x)) })} /></Field>
          <Field label="Mots ignorés par la découverte" className="full"><ListInput value={s.ignoreTerms} onChange={(v) => save({ ignoreTerms: v })} placeholder="ex. lot, collection" /></Field>
        </div>
      </div>
    </>
  )
}
