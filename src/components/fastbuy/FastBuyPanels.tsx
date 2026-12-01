import { ask } from '../../lib/dialogs'
import { useRef, useState } from 'react'
import { Bell, Camera, Copy, KeyRound, Play, Plus, RefreshCw, Trash2, Volume2, Zap } from 'lucide-react'
import { CONDITIONS, type Platform } from '../../types'
import { uid } from '../../lib/format'
import { getApiKey, setApiKey } from '../../fastbuy/apikey'
import { splitList } from '../../fastbuy/criteria'
import { DEFAULT_AI_MODEL, DEFAULT_COUNTERFEIT_KEYWORDS, newProfile } from '../../fastbuy/defaults'
import type { Snapshot } from '../../fastbuy/engine'
import { computeStats, fmtMs } from '../../fastbuy/metrics'
import { notificationPermission, playSound, requestNotificationPermission, unlockAudio } from '../../fastbuy/notify'
import { MIN_FEED_INTERVAL_SEC, listingFromShare, validateFeedUrl } from '../../fastbuy/sources'
import { PRIORITY_LABELS, PRIORITY_ORDER, SOUND_LABELS, type FastBuySettings, type Listing, type NotifySettings, type Priority, type SearchProfile, type SoundKind } from '../../fastbuy/types'
import { downscaleImage, engine } from '../../fastbuy/useFastBuy'
import { Field } from '../ui'
import { isSite } from '../../lib/site'

const num = (v: string) => (v === '' ? 0 : Number(v.replace(',', '.')) || 0)

/** Champ « liste séparée par des virgules » qui n'enregistre qu'à la sortie du champ. */
function ListInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState(value.join(', '))
  return <input className="input" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={() => onChange(splitList(text))} />
}

// ───────────────────────── Ajout rapide (partage / lien / saisie) ─────────────────────────
export function AddListing({ categories, onAdded }: { categories: string[]; onAdded: (key: string | null, msg: string) => void }) {
  const [text, setText] = useState('')
  const [more, setMore] = useState(false)
  const [f, setF] = useState({ title: '', brand: '', model: '', size: '', category: '', condition: '', price: '', shipping: '', description: '' })
  const [photos, setPhotos] = useState<string[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }))

  const submit = () => {
    const shared = listingFromShare({ text })
    if (!shared) return onAdded(null, 'Colle un lien d’annonce Vinted (bouton « Partager » de l’app Vinted).')
    const l: Listing = {
      key: shared.key!, itemId: shared.itemId!, url: shared.url!, source: 'manuel', available: true,
      title: f.title || shared.title || '', description: f.description, brand: f.brand, model: f.model, size: f.size,
      category: f.category, condition: f.condition, price: f.price ? num(f.price) : shared.price ?? 0,
      shipping: f.shipping ? num(f.shipping) : undefined, photos,
    }
    const r = engine.ingest([l])
    onAdded(l.key, r.added.length ? 'Annonce ajoutée et analysée' : 'Annonce déjà suivie : mise à jour')
    setText('')
    setPhotos([])
    setF({ title: '', brand: '', model: '', size: '', category: '', condition: '', price: '', shipping: '', description: '' })
  }

  return (
    <div className="card mb">
      <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Zap size={18} /> Analyser une annonce</h2>
      <p className="sub">{isSite
        ? <>Dans l’app Vinted : <b>Partager → Copier le lien</b>, colle-le ici avec le prix, et ajoute des captures d’écran des photos pour que l’IA vérifie l’authenticité.</>
        : <>Depuis l’app Vinted : <b>Partager → Achat-Revente</b> (Android) ou copie le lien et colle-le ici. Plus tu donnes d’infos (prix, photos), plus l’analyse est fiable.</>}</p>
      <div className="toolbar">
        <input className="input" style={{ flex: 1, minWidth: 220 }} placeholder="https://www.vinted.fr/items/…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
        <input className="input" style={{ width: 110 }} inputMode="decimal" placeholder="Prix €" value={f.price} onChange={(e) => set('price', e.target.value)} />
        <button className="btn" onClick={() => fileRef.current?.click()}><Camera size={16} /> Photos{photos.length ? ` (${photos.length})` : ''}</button>
        <button className="btn primary" onClick={submit}><Zap size={16} /> Analyser</button>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={async (e) => {
          const files = [...(e.target.files ?? [])].slice(0, 8)
          e.target.value = ''
          const imgs = await Promise.all(files.map((x) => downscaleImage(x).catch(() => '')))
          setPhotos((p) => [...p, ...imgs.filter(Boolean)].slice(0, 8))
        }} />
      </div>
      <button className="link-btn" onClick={() => setMore(!more)}>{more ? 'Moins de champs' : 'Plus de détails (marque, modèle, taille…)'}</button>
      {more && (
        <div className="form-grid" style={{ marginTop: 10 }}>
          <Field label="Titre" className="two"><input className="input" value={f.title} onChange={(e) => set('title', e.target.value)} /></Field>
          <Field label="Marque"><input className="input" value={f.brand} onChange={(e) => set('brand', e.target.value)} /></Field>
          <Field label="Modèle"><input className="input" value={f.model} onChange={(e) => set('model', e.target.value)} /></Field>
          <Field label="Taille"><input className="input" value={f.size} onChange={(e) => set('size', e.target.value)} /></Field>
          <Field label="Catégorie">
            <select className="input" value={f.category} onChange={(e) => set('category', e.target.value)}><option value="" />{categories.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="État">
            <select className="input" value={f.condition} onChange={(e) => set('condition', e.target.value)}><option value="" />{CONDITIONS.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Port (€)"><input className="input" inputMode="decimal" value={f.shipping} onChange={(e) => set('shipping', e.target.value)} /></Field>
          <Field label="Description" className="full"><textarea className="input" rows={3} value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
        </div>
      )}
    </div>
  )
}

// ───────────────────────── Critères de recherche + références de prix ─────────────────────────
export function CriteriaPanel({ s, onChange, categories, refCount }: { s: FastBuySettings; onChange: (s: FastBuySettings) => void; categories: string[]; refCount: number }) {
  const setProfile = (id: string, patch: Partial<SearchProfile>) => onChange({ ...s, profiles: s.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)) })
  return (
    <>
      {s.profiles.map((p) => (
        <div className="card mb" key={p.id}>
          <div className="toolbar" style={{ marginBottom: 8 }}>
            <input className="input" style={{ flex: 1, fontWeight: 600 }} value={p.name} onChange={(e) => setProfile(p.id, { name: e.target.value })} />
            <label className="fb-switch"><input type="checkbox" checked={p.enabled} onChange={(e) => setProfile(p.id, { enabled: e.target.checked })} /> Active</label>
            <button className="icon-btn" aria-label="Dupliquer" onClick={() => onChange({ ...s, profiles: [...s.profiles, { ...p, id: uid(), name: `${p.name} (copie)` }] })}><Copy size={16} /></button>
            <button className="icon-btn" aria-label="Supprimer" onClick={() => void ask(`Supprimer « ${p.name} » ?`).then((ok) => ok && onChange({ ...s, profiles: s.profiles.filter((x) => x.id !== p.id) }))}><Trash2 size={16} /></button>
          </div>
          <div className="form-grid">
            <Field label="Marques (séparées par des virgules)" className="two"><ListInput value={p.brands} onChange={(v) => setProfile(p.id, { brands: v })} placeholder="Toutes" /></Field>
            <Field label="Prix maximum (€)"><input className="input" inputMode="decimal" value={p.maxPrice || ''} placeholder="Illimité" onChange={(e) => setProfile(p.id, { maxPrice: num(e.target.value) })} /></Field>
            <Field label="Modèles"><ListInput value={p.models} onChange={(v) => setProfile(p.id, { models: v })} placeholder="Tous" /></Field>
            <Field label="Tailles"><ListInput value={p.sizes} onChange={(v) => setProfile(p.id, { sizes: v })} placeholder="Toutes" /></Field>
            <Field label="Catégories"><ListInput value={p.categories} onChange={(v) => setProfile(p.id, { categories: v })} placeholder={categories.slice(0, 3).join(', ')} /></Field>
            <Field label="États acceptés" className="full">
              <div className="chips">
                {CONDITIONS.map((c) => (
                  <button key={c} className={`chip ${p.conditions.includes(c) ? 'on' : ''}`} onClick={() => setProfile(p.id, { conditions: p.conditions.includes(c) ? p.conditions.filter((x) => x !== c) : [...p.conditions, c] })}>{c}</button>
                ))}
              </div>
            </Field>
            <Field label="Mots-clés (au moins un)"><ListInput value={p.keywords} onChange={(v) => setProfile(p.id, { keywords: v })} placeholder="Aucun" /></Field>
            <Field label="Mots exclus"><ListInput value={p.excludeKeywords} onChange={(v) => setProfile(p.id, { excludeKeywords: v })} placeholder="Aucun" /></Field>
            <Field label="Bénéfice min (€) · Marge min (%)">
              <div style={{ display: 'flex', gap: 6 }}>
                <input className="input" style={{ width: '50%' }} inputMode="decimal" value={p.minProfit} onChange={(e) => setProfile(p.id, { minProfit: num(e.target.value) })} />
                <input className="input" style={{ width: '50%' }} inputMode="decimal" value={p.minMarginPct} onChange={(e) => setProfile(p.id, { minMarginPct: num(e.target.value) })} />
              </div>
            </Field>
          </div>
        </div>
      ))}
      <button className="btn mb" onClick={() => onChange({ ...s, profiles: [...s.profiles, newProfile(uid())] })}><Plus size={16} /> Nouvelle recherche</button>

      <div className="card mb">
        <h2>Prix de revente de référence</h2>
        <p className="sub">
          Cache utilisé par l’analyse préliminaire (instantanée). Il combine ces références et l’historique de tes ventes
          ({refCount} entrée(s) en cache). L’IA affine ensuite l’estimation.
        </p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Marque</th><th>Modèle (mots-clés)</th><th className="num">Revente €</th><th /></tr></thead>
            <tbody>
              {s.references.map((r) => (
                <tr key={r.id}>
                  <td><input className="input" style={{ width: '100%' }} value={r.brand} onChange={(e) => onChange({ ...s, references: s.references.map((x) => (x.id === r.id ? { ...x, brand: e.target.value } : x)) })} /></td>
                  <td><input className="input" style={{ width: '100%' }} value={r.model} onChange={(e) => onChange({ ...s, references: s.references.map((x) => (x.id === r.id ? { ...x, model: e.target.value } : x)) })} /></td>
                  <td className="num"><input className="input" style={{ width: 90 }} inputMode="decimal" value={r.resalePrice || ''} onChange={(e) => onChange({ ...s, references: s.references.map((x) => (x.id === r.id ? { ...x, resalePrice: num(e.target.value) } : x)) })} /></td>
                  <td><button className="icon-btn" aria-label="Supprimer" onClick={() => onChange({ ...s, references: s.references.filter((x) => x.id !== r.id) })}><Trash2 size={16} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="btn" style={{ marginTop: 10 }} onClick={() => onChange({ ...s, references: [...s.references, { id: uid(), brand: '', model: '', resalePrice: 0 }] })}><Plus size={16} /> Ajouter une référence</button>
      </div>
    </>
  )
}

// ───────────────────────── Sources ─────────────────────────
export function SourcesPanel(props: { s: FastBuySettings; snap: Snapshot; onChange: (s: FastBuySettings) => void }) {
  return isSite ? <SiteSources /> : <FeedSources {...props} />
}

function SiteSources() {
  return (
    <div className="card mb">
      <h2>Sources autorisées</h2>
      <p className="sub">
        Vinted ne propose pas d’API publique de recherche et ses conditions interdisent la collecte automatisée : l’application
        n’interroge jamais Vinted et ne contourne aucune protection.
      </p>
      <ol className="fb-steps">
        <li>Enregistre tes recherches dans l’app Vinted et active ses notifications : ce sont les alertes officielles, les plus rapides.</li>
        <li>Quand une annonce t’intéresse : <b>Partager → Copier le lien</b>, puis colle-le dans « Analyser une annonce » (onglet Annonces), avec le prix et des captures des photos.</li>
        <li>Le site privé ne peut pas recevoir de flux automatique (les connexions externes y sont bloquées). Pour un flux JSON autorisé, utilise la version application.</li>
      </ol>
    </div>
  )
}

function FeedSources({ s, snap, onChange }: { s: FastBuySettings; snap: Snapshot; onChange: (s: FastBuySettings) => void }) {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const add = () => {
    const e = validateFeedUrl(url.trim())
    if (e) return setErr(e)
    setErr(null)
    onChange({ ...s, feeds: [...s.feeds, { id: uid(), name: name.trim() || new URL(url).hostname, url: url.trim(), enabled: true, intervalSec: 30 }] })
    setName('')
    setUrl('')
  }
  const appUrl = `${location.origin}${location.pathname}`
  return (
    <>
      <div className="card mb">
        <h2>Sources autorisées</h2>
        <p className="sub">
          Vinted ne propose pas d’API publique de recherche et ses conditions interdisent la collecte automatisée : l’application
          n’interroge donc jamais Vinted directement et ne contourne aucune protection. Les annonces arrivent par :
        </p>
        <ol className="fb-steps">
          <li><b>Alertes officielles Vinted</b> : enregistre tes recherches dans l’app Vinted et active ses notifications. Quand une annonce t’intéresse, <b>Partager → Achat-Revente</b> (Android, app installée) ou copie le lien dans « Analyser une annonce ».</li>
          <li><b>iPhone</b> : crée un Raccourci « Partager vers Fast Buy » qui ouvre <code>{appUrl}?share_url=[URL partagée]</code> — l’annonce est analysée à l’ouverture.</li>
          <li><b>Flux JSON autorisé</b> (ton serveur, un partenaire, un export…) interrogé à intervalle régulier, avec respect des en-têtes ETag et Retry-After.</li>
        </ol>
      </div>
      <div className="card mb">
        <h2>Flux JSON</h2>
        <p className="sub">Format : tableau ou {'{ "items": [...] }'} avec id, url, title, price, brand, size, condition, photos, seller {'{ login, rating, reviews }'}, created_at, is_sold. Le serveur doit autoriser l’accès CORS depuis cette app.</p>
        {s.feeds.map((f) => {
          const rt = snap.feeds[f.id]
          return (
            <div className="list-row" key={f.id} style={{ flexWrap: 'wrap' }}>
              <label className="fb-switch"><input type="checkbox" checked={f.enabled} onChange={(e) => onChange({ ...s, feeds: s.feeds.map((x) => (x.id === f.id ? { ...x, enabled: e.target.checked } : x)) })} /></label>
              <div style={{ flex: 1, minWidth: 180 }}>
                <b>{f.name}</b>
                <div className="muted" style={{ fontSize: '0.8rem', wordBreak: 'break-all' }}>{f.url}</div>
                <div className="muted" style={{ fontSize: '0.8rem' }}>{s.running ? rt?.status ?? 'en attente' : 'surveillance arrêtée'}{rt?.lastPollAt ? ` · dernier passage ${new Date(rt.lastPollAt).toLocaleTimeString('fr-FR')}` : ''}</div>
              </div>
              <label className="muted" style={{ fontSize: '0.85rem' }}>toutes les{' '}
                <input className="input" style={{ width: 70 }} type="number" min={MIN_FEED_INTERVAL_SEC} value={f.intervalSec} onChange={(e) => onChange({ ...s, feeds: s.feeds.map((x) => (x.id === f.id ? { ...x, intervalSec: Math.max(MIN_FEED_INTERVAL_SEC, Number(e.target.value) || MIN_FEED_INTERVAL_SEC) } : x)) })} /> s
              </label>
              <button className="icon-btn" aria-label="Interroger maintenant" disabled={!s.running} onClick={() => engine.pollNow(f.id)}><RefreshCw size={16} /></button>
              <button className="icon-btn" aria-label="Supprimer" onClick={() => onChange({ ...s, feeds: s.feeds.filter((x) => x.id !== f.id) })}><Trash2 size={16} /></button>
            </div>
          )
        })}
        <div className="toolbar" style={{ marginTop: 12 }}>
          <input className="input" style={{ width: 160 }} placeholder="Nom" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input" style={{ flex: 1, minWidth: 220 }} placeholder="https://…/annonces.json" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn" onClick={add}><Plus size={16} /> Ajouter</button>
        </div>
        {err && <p className="neg" style={{ fontSize: '0.88rem' }}>{err}</p>}
      </div>
    </>
  )
}

// ───────────────────────── Performances ─────────────────────────
export function PerfPanel({ s, snap, onChange }: { s: FastBuySettings; snap: Snapshot; onChange: (s: FastBuySettings) => void }) {
  const st = computeStats(snap.samples)
  const rows: [string, string, string, string][] = [
    ['Analyse préliminaire (locale)', fmtMs(st.prelim.p50), fmtMs(st.prelim.p95), `${st.count}`],
    ['Analyse IA rapide', fmtMs(st.ai.p50), fmtMs(st.ai.p95), `${st.ai.count}${st.ai.errors ? ` (${st.ai.errors} erreurs)` : ''}`],
    ['Réception → notification', fmtMs(st.toNotify.p50), fmtMs(st.toNotify.p95), `${st.toNotify.count}`],
    ['Publication → notification', fmtMs(st.detectToNotify.p50), fmtMs(st.detectToNotify.p95), `${st.detectToNotify.count}`],
  ]
  return (
    <>
      <div className="card mb">
        <h2>Délai maximal de traitement</h2>
        <p className="sub">Au-delà de ce délai après réception, la notification part avec l’analyse préliminaire, et l’IA la met à jour dès qu’elle a fini (aucune attente inutile).</p>
        <div className="toolbar">
          <input type="range" min={500} max={20000} step={250} value={s.maxProcessingMs} onChange={(e) => onChange({ ...s, maxProcessingMs: Number(e.target.value) })} style={{ flex: 1 }} />
          <b style={{ minWidth: 70 }}>{fmtMs(s.maxProcessingMs)}</b>
        </div>
        <div className="kpis grid" style={{ marginBottom: 0 }}>
          <div className="card kpi"><div className="label">Respect du délai</div><div className="value">{st.withinDeadlinePct === null ? '—' : `${Math.round(st.withinDeadlinePct * 100)} %`}</div></div>
          <div className="card kpi"><div className="label">File IA</div><div className="value">{snap.queue.pending} en attente · {snap.queue.running} en cours</div></div>
        </div>
      </div>
      <div className="card mb">
        <h2>Performances réelles mesurées</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Étape</th><th className="num">Médiane</th><th className="num">95e centile</th><th className="num">Mesures</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r[0]}><td>{r[0]}</td><td className="num">{r[1]}</td><td className="num">{r[2]}</td><td className="num">{r[3]}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="sub" style={{ marginTop: 10 }}>« Publication → notification » n’est mesuré que si la source fournit la date de publication. Mesures conservées : 500 dernières.</p>
        <button className="btn" onClick={() => void ask('Effacer les mesures ?').then((ok) => ok && engine.clearSamples())}><Trash2 size={16} /> Effacer les mesures</button>
      </div>
    </>
  )
}

// ───────────────────────── Réglages ─────────────────────────
function SoundSelect({ value, onChange, volume }: { value: SoundKind; onChange: (v: SoundKind) => void; volume: number }) {
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      <select className="input" style={{ flex: 1 }} value={value} onChange={(e) => onChange(e.target.value as SoundKind)}>
        {(Object.keys(SOUND_LABELS) as SoundKind[]).map((k) => <option key={k} value={k}>{SOUND_LABELS[k]}</option>)}
      </select>
      <button className="btn" aria-label="Écouter" onClick={() => { unlockAudio(); playSound(value, volume) }}><Play size={14} /></button>
    </div>
  )
}

export function SettingsPanel({ s, onChange, platforms }: { s: FastBuySettings; onChange: (s: FastBuySettings) => void; platforms: Platform[] }) {
  const [key, setKey] = useState(getApiKey() ? '••••••••' + getApiKey().slice(-4) : '')
  const [perm, setPerm] = useState(notificationPermission())
  const set = <K extends keyof FastBuySettings>(k: K, v: FastBuySettings[K]) => onChange({ ...s, [k]: v })
  const setN = <K extends keyof NotifySettings>(k: K, v: NotifySettings[K]) => onChange({ ...s, notify: { ...s.notify, [k]: v } })
  return (
    <div className="grid cols-2e">
      <div className="card">
        <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><KeyRound size={18} /> Analyse IA (Claude)</h2>
        <p className="sub">{isSite
          ? 'Dans le site privé, l’analyse utilise ton propre compte Claude : aucune clé API. Claude te demande ton accord à la première analyse. L’analyse rapide démarre quand tu ajoutes une annonce ; l’approfondie, à la demande.'
          : 'Ta clé API reste dans ce navigateur (jamais dans les sauvegardes) et n’est envoyée qu’à api.anthropic.com. Les annonces et leurs photos sont envoyées à Claude pour l’analyse.'}</p>
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          {!isSite && <><Field label="Clé API Anthropic" className="full">
            <input className="input" type="password" autoComplete="off" placeholder="sk-ant-…" value={key} onChange={(e) => setKey(e.target.value)} onBlur={() => { if (!key.startsWith('••')) { setApiKey(key); setKey(key ? '••••••••' + key.trim().slice(-4) : '') } }} />
          </Field>
          <Field label="Modèle"><input className="input" value={s.aiModel} onChange={(e) => set('aiModel', e.target.value.trim() || DEFAULT_AI_MODEL)} /></Field>
          </>}
          <Field label="Analyses IA en parallèle"><input className="input" type="number" min={1} max={8} value={s.concurrency} onChange={(e) => set('concurrency', Math.min(8, Math.max(1, Number(e.target.value) || 1)))} /></Field>
          <label className="fb-switch full"><input type="checkbox" checked={s.autoAi} onChange={(e) => set('autoAi', e.target.checked)} /> Analyse IA rapide automatique des annonces qui passent les critères</label>
        </div>

        <h2 style={{ marginTop: 22 }}>Calcul de rentabilité</h2>
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 10 }}>
          <Field label="Protection acheteur (%)"><input className="input" inputMode="decimal" value={s.buyerProtectionPct} onChange={(e) => set('buyerProtectionPct', num(e.target.value))} /></Field>
          <Field label="Protection acheteur fixe (€)"><input className="input" inputMode="decimal" value={s.buyerProtectionFixed} onChange={(e) => set('buyerProtectionFixed', num(e.target.value))} /></Field>
          <Field label="Port par défaut (€)"><input className="input" inputMode="decimal" value={s.defaultShipping} onChange={(e) => set('defaultShipping', num(e.target.value))} /></Field>
          <Field label="Plateforme de revente">
            <select className="input" value={s.resalePlatform} onChange={(e) => set('resalePlatform', e.target.value)}>{platforms.map((p) => <option key={p.name}>{p.name}</option>)}</select>
          </Field>
          <Field label="Annonce expirée après (heures)"><input className="input" type="number" min={1} value={s.listingTtlHours} onChange={(e) => set('listingTtlHours', Math.max(1, Number(e.target.value) || 24))} /></Field>
        </div>
        <p className="sub" style={{ marginTop: 8 }}>Vérifie le barème actuel de la protection acheteur sur Vinted : il évolue.</p>

        <h2 style={{ marginTop: 22 }}>Mots signalant une contrefaçon</h2>
        <Field label="Séparés par des virgules"><ListInput value={s.counterfeitKeywords} onChange={(v) => set('counterfeitKeywords', v)} /></Field>
        <button className="link-btn" onClick={() => set('counterfeitKeywords', DEFAULT_COUNTERFEIT_KEYWORDS)}>Rétablir la liste par défaut</button>
      </div>

      <div className="card">
        <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Bell size={18} /> Notifications</h2>
        <p className="sub">{isSite
          ? 'Dans le site privé, les alertes s’affichent dans la page avec un son (les notifications système n’y sont pas disponibles).'
          : 'Sans serveur de push, les alertes arrivent tant que l’app est ouverte (y compris en arrière-plan récent). Sur iPhone : installe l’app sur l’écran d’accueil (iOS 16.4+) puis autorise les notifications.'}</p>
        <div className="toolbar">
          {!isSite && <button className="btn" onClick={async () => setPerm(await requestNotificationPermission())} disabled={perm === 'granted'}>
            <Bell size={16} /> {perm === 'granted' ? 'Notifications autorisées' : perm === 'denied' ? 'Bloquées (réglages du navigateur)' : 'Autoriser les notifications'}
          </button>}
          <button className="btn" onClick={() => { unlockAudio(); playSound(s.notify.soundOpportunity, s.notify.volume) }}><Volume2 size={16} /> Activer / tester le son</button>
        </div>
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <label className="fb-switch full"><input type="checkbox" checked={s.notify.enabled} onChange={(e) => setN('enabled', e.target.checked)} /> Notifications activées</label>
          <Field label="Priorité minimale">
            <select className="input" value={s.notify.minPriority} onChange={(e) => setN('minPriority', e.target.value as Priority)}>
              {PRIORITY_ORDER.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
            </select>
          </Field>
          <label className="fb-switch"><input type="checkbox" checked={s.notify.notifyRisks} onChange={(e) => setN('notifyRisks', e.target.checked)} /> Alerter aussi sur les risques de contrefaçon</label>
          <label className="fb-switch"><input type="checkbox" checked={s.notify.sound} onChange={(e) => setN('sound', e.target.checked)} /> Son</label>
          <label className="fb-switch"><input type="checkbox" checked={s.notify.vibrate} onChange={(e) => setN('vibrate', e.target.checked)} /> Vibration</label>
          <Field label={`Volume ${Math.round(s.notify.volume * 100)} %`} className="full"><input type="range" min={0} max={1} step={0.05} value={s.notify.volume} onChange={(e) => setN('volume', Number(e.target.value))} /></Field>
          <Field label="Son · opportunité"><SoundSelect value={s.notify.soundOpportunity} volume={s.notify.volume} onChange={(v) => setN('soundOpportunity', v)} /></Field>
          <Field label="Son · urgente"><SoundSelect value={s.notify.soundUrgent} volume={s.notify.volume} onChange={(v) => setN('soundUrgent', v)} /></Field>
          <Field label="Son · risque contrefaçon"><SoundSelect value={s.notify.soundRisk} volume={s.notify.volume} onChange={(v) => setN('soundRisk', v)} /></Field>
          <label className="fb-switch full"><input type="checkbox" checked={s.keepAwake} onChange={(e) => set('keepAwake', e.target.checked)} /> Garder l’écran allumé pendant la surveillance</label>
        </div>
        <p className="sub" style={{ marginTop: 10 }}>Le navigateur n’autorise le son qu’après un premier clic dans l’app : touche « Activer / tester le son » à chaque ouverture.</p>
      </div>
    </div>
  )
}
