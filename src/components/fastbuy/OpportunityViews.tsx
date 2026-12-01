import { useState, type MouseEvent } from 'react'
import { AlertTriangle, BadgeCheck, ExternalLink, Image as ImageIcon, Loader2, PackagePlus, ShieldAlert, ShoppingCart, Sparkles, X } from 'lucide-react'
import { money, percent } from '../../lib/format'
import { fmtMs } from '../../fastbuy/metrics'
import { COHERENCE_LABELS, PRIORITY_LABELS, STATE_LABELS, VERDICT_LABELS, type Opportunity, type Verdict } from '../../fastbuy/types'
import { Modal } from '../ui'
import { age, authColor } from './helpers'

const VERDICT_COLORS: Record<Verdict, string> = { opportunite: 'var(--good)', a_verifier: 'var(--warn)', risque: 'var(--bad)', hors_criteres: 'var(--text-2)' }

export function VerdictBadge({ o }: { o: Opportunity }) {
  const v = o.final.verdict
  return (
    <span className={`badge fb-verdict ${v}`} style={{ color: VERDICT_COLORS[v] }}>
      {v === 'risque' ? <ShieldAlert size={13} /> : v === 'opportunite' ? <BadgeCheck size={13} /> : <i style={{ background: VERDICT_COLORS[v] }} />}
      {VERDICT_LABELS[v]}
      {v !== 'hors_criteres' && v !== 'risque' && <> · {PRIORITY_LABELS[o.final.priority]}</>}
    </span>
  )
}

export function AuthGauge({ score, label = 'Authenticité' }: { score: number; label?: string }) {
  return (
    <div className="fb-gauge" title={`${label} ${score}/100`}>
      <div className="fb-gauge-bar"><i style={{ width: `${score}%`, background: authColor(score) }} /></div>
      <span style={{ color: authColor(score) }}>{score}/100</span>
    </div>
  )
}

export function Photo({ o, big }: { o: Opportunity; big?: boolean }) {
  const src = o.listing.photos[0]
  return src ? <img className={big ? 'fb-photo-big' : 'fb-photo'} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <div className={`${big ? 'fb-photo-big' : 'fb-photo'} fb-nophoto`}><ImageIcon size={big ? 32 : 22} /></div>
}

export function OpportunityCard({ o, onOpen }: { o: Opportunity; onOpen: () => void }) {
  const f = o.final
  const l = o.listing
  const name = o.ai?.productName || l.title || `${l.brand} ${l.model}`
  const active = o.state === 'actif'
  return (
    <div className={`card fb-card ${f.verdict} ${active ? '' : 'inactive'}`}>
      <button className="fb-card-main" onClick={onOpen}>
        <Photo o={o} />
        <div className="fb-card-txt">
          <div className="fb-card-top">
            <VerdictBadge o={o} />
            <span className="muted fb-age">{active ? `il y a ${age(o.timings.receivedAt)}` : STATE_LABELS[o.state]}</span>
          </div>
          <div className="fb-name">{name}</div>
          <div className="muted fb-sub">{[o.ai?.brand || l.brand, o.ai?.model || l.model, l.size].filter(Boolean).join(' · ')}{l.demo && ' · démo'}</div>
          <div className="fb-nums">
            <b>{money(l.price)}</b>
            <span className={f.profit !== null ? (f.profit >= 0 ? 'pos' : 'neg') : 'muted'}>
              {f.profit !== null ? `${f.profit >= 0 ? '+' : ''}${money(f.profit)} (${percent(f.margin ?? 0)})` : 'marge ?'}
            </span>
            <AuthGauge score={f.authScore} />
          </div>
          {f.verdict === 'risque' && f.risks[0] && <div className="fb-risk"><AlertTriangle size={13} /> {f.risks[0]}</div>}
          {o.aiPending && <div className="muted fb-pending"><Loader2 size={13} className="spin" /> Analyse IA {o.aiPending}…</div>}
        </div>
      </button>
      {active && (
        <button className={`btn fb-buy ${f.verdict === 'risque' ? 'risky' : ''}`} onClick={onOpen}>
          <ShoppingCart size={18} /> ACHETER MAINTENANT
        </button>
      )}
    </div>
  )
}

function List({ title, items, tone }: { title: string; items: string[]; tone?: 'neg' | 'pos' }) {
  if (!items.length) return null
  return (
    <div className="fb-list">
      <h3>{title}</h3>
      <ul className={tone}>{items.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  )
}

/**
 * Récapitulatif + validation humaine obligatoire.
 * « VALIDER L'ACHAT » ouvre uniquement la page officielle de l'annonce sur Vinted : l'utilisateur y clique
 * lui-même sur « Acheter », vérifie le montant et confirme le paiement (moyen de paiement + authentification bancaire).
 */
export function BuyDialog({ o, onClose, onValidate, onDeep, onQuick, onState, onBought, deepError }: {
  o: Opportunity
  onClose: () => void
  onValidate: () => string | null
  onDeep: () => void
  onQuick: () => void
  onState: (s: Opportunity['state']) => void
  onBought: () => void
  deepError: string | null
}) {
  const [checked, setChecked] = useState(false)
  const [riskAck, setRiskAck] = useState(false)
  const [blocked, setBlocked] = useState<string | null>(null)
  const f = o.final
  const l = o.listing
  const ai = o.deepAi ?? o.ai
  const risky = f.verdict === 'risque' || f.authScore < 70
  const canValidate = o.state === 'actif' && checked && (!risky || riskAck) && !l.demo
  const after = o.state === 'redirige'

  // Un vrai lien (et non window.open) : fonctionne partout, y compris dans le site privé,
  // et ouvre l'app Vinted sur mobile si elle est installée. La validation est enregistrée au clic.
  const safeUrl = /^https:\/\//.test(l.url) ? l.url : ''
  const validate = (e: MouseEvent) => {
    if (!onValidate()) {
      e.preventDefault()
      setBlocked(l.demo ? 'Annonce de démonstration : aucun achat possible.' : 'Lien d’annonce invalide.')
    }
  }

  return (
    <Modal
      title={after ? 'Finalise l’achat sur Vinted' : 'Récapitulatif avant achat'}
      onClose={onClose}
      footer={after ? (
        <>
          <button className="btn" onClick={() => onState('non_achete')}><X size={16} /> Pas acheté</button>
          <a className="btn" href={l.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> Rouvrir l’annonce</a>
          <button className="btn primary" onClick={onBought}><PackagePlus size={16} /> J’ai acheté → ajouter au stock</button>
        </>
      ) : o.state === 'actif' ? (
        <>
          <button className="btn" onClick={() => onState('ecarte')}>Écarter</button>
          {canValidate && safeUrl ? (
            <a className="btn fb-validate" href={safeUrl} target="_blank" rel="noopener noreferrer" onClick={validate}><ShoppingCart size={18} /> VALIDER L’ACHAT</a>
          ) : (
            <button className="btn fb-validate" disabled><ShoppingCart size={18} /> VALIDER L’ACHAT</button>
          )}
        </>
      ) : (
        <>
          <button className="btn" onClick={() => onState('actif')}>Réactiver</button>
          <button className="btn" onClick={onClose}>Fermer</button>
        </>
      )}
    >
      {after && (
        <div className="notice fb-after">
          L’annonce officielle s’est ouverte. Sur Vinted : clique sur <b>Acheter</b>, <b>vérifie le montant total</b> (≈ {money(o.prelim.cost.total)} selon l’estimation) puis
          confirme toi-même le paiement avec ton moyen de paiement et l’éventuelle authentification bancaire.
          Cette application n’a accès à aucune donnée bancaire et ne peut rien payer à ta place.
        </div>
      )}
      <div className="fb-recap">
        <Photo o={o} big />
        <div className="fb-recap-txt">
          <VerdictBadge o={o} />
          <h2 style={{ margin: '8px 0 2px' }}>{ai?.productName || l.title}</h2>
          <div className="muted">{[ai?.brand || l.brand, ai?.model || l.model, l.size, l.condition].filter(Boolean).join(' · ')}</div>
          <a className="fb-link" href={l.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Voir l’annonce sur Vinted</a>
          {l.seller && <div className="muted" style={{ fontSize: '0.85rem' }}>Vendeur : {l.seller}{l.sellerRating !== undefined && ` · ${l.sellerRating}/5`}{l.sellerReviews !== undefined && ` · ${l.sellerReviews} avis`}</div>}
        </div>
      </div>
      {l.photos.length > 1 && (
        <div className="fb-thumbs">{l.photos.slice(1, 8).map((p, i) => <img key={i} src={p} alt="" loading="lazy" referrerPolicy="no-referrer" />)}</div>
      )}

      <div className="calc-box" style={{ margin: '14px 0' }}>
        <div><div className="muted">Prix</div><b>{money(l.price)}</b></div>
        <div><div className="muted">Protection + port</div><b>{money(o.prelim.cost.buyerProtection + o.prelim.cost.shipping)}</b></div>
        <div><div className="muted">Coût total estimé</div><b>{money(o.prelim.cost.total)}</b></div>
        <div><div className="muted">Revente estimée</div><b>{f.resaleEstimate !== null ? money(f.resaleEstimate) : '—'}</b>{ai && <div className="muted" style={{ fontSize: '0.78rem' }}>{money(ai.resaleLow)} – {money(ai.resaleHigh)}</div>}</div>
        <div><div className="muted">Marge potentielle</div><b className={f.profit !== null ? (f.profit >= 0 ? 'pos' : 'neg') : ''}>{f.profit !== null ? `${money(f.profit)} · ${percent(f.margin ?? 0)}` : '—'}</b></div>
      </div>

      <div className="fb-auth">
        <div><b>Score d’authenticité</b><AuthGauge score={f.authScore} /></div>
        {ai && <div className="muted" style={{ fontSize: '0.85rem' }}>{COHERENCE_LABELS[ai.priceCoherence]} · confiance IA {Math.round(ai.confidence * 100)} %</div>}
      </div>
      {ai?.summary && <p style={{ margin: '8px 0' }}>{ai.summary}</p>}

      <div className="fb-lists">
        <List title="Risques identifiés" items={f.risks} tone="neg" />
        <List title="Points rassurants" items={[...new Set([...(ai?.positives ?? []), ...o.prelim.positives])]} tone="pos" />
        <List title="À vérifier avant d’acheter" items={o.deepAi?.checks ?? ai?.checks ?? []} />
        <List title="Questions au vendeur" items={o.deepAi?.sellerQuestions ?? []} />
      </div>

      <div className="toolbar" style={{ marginTop: 10 }}>
        <button className="btn" onClick={onDeep} disabled={!!o.aiPending}>
          {o.aiPending === 'approfondie' ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
          {o.deepAi ? 'Relancer l’analyse approfondie' : 'Analyse approfondie (IA)'}
        </button>
        {!o.ai && !o.aiPending && <button className="btn" onClick={onQuick}><Sparkles size={16} /> Analyse IA rapide</button>}
        {o.state === 'actif' && <button className="btn" onClick={() => onState('indisponible')}>Déjà vendue / indisponible</button>}
      </div>
      {(o.aiError || deepError) && <p className="neg" style={{ fontSize: '0.88rem' }}>{deepError || o.aiError}</p>}

      <div className="muted fb-timings">
        Source : {l.source} · reçue il y a {age(o.timings.receivedAt)} · pré-analyse {fmtMs(o.timings.prelimMs)}
        {o.timings.aiStartAt && o.timings.aiDoneAt && ` · IA ${fmtMs(o.timings.aiDoneAt - o.timings.aiStartAt)}`}
        {o.timings.notifiedAt && ` · notifiée en ${fmtMs(o.timings.notifiedAt - o.timings.receivedAt)}${o.timings.notifiedOnDeadline ? ' (délai max atteint, avant la fin de l’IA)' : ''}`}
        {ai && ` · ${ai.model_id}`} · {o.prelim.refSource}
      </div>

      {o.state === 'actif' && (
        <div className="fb-confirm">
          <label><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> J’ai vérifié ce récapitulatif (prix, coût total, marge estimée).</label>
          {risky && (
            <label className="neg"><input type="checkbox" checked={riskAck} onChange={(e) => setRiskAck(e.target.checked)} /> Je comprends le risque de contrefaçon signalé et décide quand même de poursuivre.</label>
          )}
          <p className="muted" style={{ fontSize: '0.82rem', margin: '6px 0 0' }}>
            « VALIDER L’ACHAT » ouvre la page officielle de l’annonce sur Vinted. Rien n’est acheté automatiquement :
            tu vérifies le montant et confirmes toi-même le paiement sur Vinted.
          </p>
          {blocked && <p className="neg">{blocked}</p>}
          {l.demo && <p className="muted">Annonce de démonstration : la validation est désactivée.</p>}
        </div>
      )}
    </Modal>
  )
}
