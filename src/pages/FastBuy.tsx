import { ask } from '../lib/dialogs'
import { useState } from 'react'
import { Bell, BellOff, FlaskConical, Pause, Play, Radar, ShieldAlert, Trash2, Volume2 } from 'lucide-react'
import type { AppData } from '../types'
import { Empty, Seg } from '../components/ui'
import { BuyDialog, OpportunityCard } from '../components/fastbuy/OpportunityViews'
import { useTick } from '../components/fastbuy/helpers'
import { AddListing, CriteriaPanel, PerfPanel, SettingsPanel, SourcesPanel } from '../components/fastbuy/FastBuyPanels'
import { getApiKey } from '../fastbuy/apikey'
import { isSite } from '../lib/site'
import { siteAiReady } from '../fastbuy/ai-site'
import { demoListings, demoReferences } from '../fastbuy/demo'
import { computeStats, fmtMs } from '../fastbuy/metrics'
import { audioReady, notificationPermission, unlockAudio } from '../fastbuy/notify'
import { priorityRank, type FastBuySettings, type Opportunity } from '../fastbuy/types'
import { engine, useFastBuy, useWakeLock } from '../fastbuy/useFastBuy'

type Tab = 'annonces' | 'criteres' | 'sources' | 'perf' | 'reglages'
type Filter = 'actives' | 'top' | 'verifier' | 'risque' | 'hors' | 'historique'

const FILTERS: Record<Filter, (o: Opportunity) => boolean> = {
  actives: (o) => o.state === 'actif' && o.final.verdict !== 'hors_criteres',
  top: (o) => o.state === 'actif' && o.final.verdict === 'opportunite',
  verifier: (o) => o.state === 'actif' && o.final.verdict === 'a_verifier',
  risque: (o) => o.state === 'actif' && o.final.verdict === 'risque',
  hors: (o) => o.state === 'actif' && o.final.verdict === 'hors_criteres',
  historique: (o) => o.state !== 'actif',
}

export function FastBuy({ data, openKey, onOpenKey, onBought, notify }: {
  data: AppData
  openKey: string | null
  onOpenKey: (key: string | null) => void
  onBought: (o: Opportunity) => void
  notify: (msg: string) => void
}) {
  const snap = useFastBuy(data.products, data.settings.platforms)
  const s = snap.settings
  const [tab, setTab] = useState<Tab>('annonces')
  const [filter, setFilter] = useState<Filter>('actives')
  const [deepError, setDeepError] = useState<string | null>(null)
  const [, force] = useState(0)
  useTick(5000)
  useWakeLock(s.running && s.keepAwake)

  const save = (next: FastBuySettings) => engine.updateSettings(next)
  const count = (f: Filter) => snap.opps.filter(FILTERS[f]).length
  const list = snap.opps
    .filter(FILTERS[filter])
    .sort((a, b) => (filter === 'historique' ? b.updatedAt - a.updatedAt : priorityRank(b.final.priority) - priorityRank(a.final.priority) || b.timings.receivedAt - a.timings.receivedAt))
  const open = openKey ? snap.opps.find((o) => o.key === openKey) ?? null : null
  const stats = computeStats(snap.samples.slice(-100))
  const perm = notificationPermission()
  const activeFeeds = s.feeds.filter((f) => f.enabled).length

  return (
    <>
      <div className={`card mb fb-status ${s.running ? 'on' : ''}`}>
        <div className="fb-status-main">
          {!isSite && <button className={`btn ${s.running ? '' : 'primary'} fb-run`} onClick={() => { unlockAudio(); save({ ...s, running: !s.running }) }}>
            {s.running ? <Pause size={18} /> : <Play size={18} />} {s.running ? 'Arrêter la surveillance' : 'Démarrer la surveillance'}
          </button>}
          <div className="fb-status-txt">
            <b>{isSite ? <><Radar size={15} className="fb-pulse" /> Site privé · analyse instantanée</> : s.running ? <><Radar size={15} className="fb-pulse" /> Surveillance active</> : 'Surveillance arrêtée'}</b>
            <span className="muted">
              {isSite
                ? `${s.profiles.filter((p) => p.enabled).length} recherche(s) · IA via ton compte Claude${siteAiReady() ? '' : ' (indisponible)'} · file ${snap.queue.pending + snap.queue.running}`
                : `${activeFeeds} flux · ${s.profiles.filter((p) => p.enabled).length} recherche(s) · IA ${getApiKey() ? (s.autoAi ? 'auto' : 'à la demande') : 'non configurée'} · file ${snap.queue.pending + snap.queue.running}`}
            </span>
          </div>
        </div>
        <div className="fb-status-kpis">
          <div><span className="muted">Réception → alerte</span><b>{fmtMs(stats.toNotify.p50)}</b></div>
          <div><span className="muted">p95</span><b>{fmtMs(stats.toNotify.p95)}</b></div>
          <div><span className="muted">Délai max</span><b>{fmtMs(s.maxProcessingMs)}</b></div>
        </div>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          {!isSite && <button className="btn" onClick={() => setTab('reglages')} title="Notifications">
            {perm === 'granted' ? <Bell size={16} /> : <BellOff size={16} />} {perm === 'granted' ? 'Notifs OK' : 'Notifs à autoriser'}
          </button>}
          <button className="btn" onClick={() => { unlockAudio(); force((x) => x + 1) }}><Volume2 size={16} /> {audioReady() ? 'Son actif' : 'Activer le son'}</button>
          <button className="btn" onClick={() => {
            unlockAudio()
            const refs = demoReferences().filter((r) => !s.references.some((x) => x.brand.toLowerCase() === r.brand.toLowerCase()))
            if (refs.length) save({ ...s, references: [...s.references, ...refs] })
            const r = engine.ingest(demoListings())
            notify(`${r.added.length} annonces de démo${refs.length ? ' + prix de référence de démo (modifiables dans Critères)' : ''}`)
            setTab('annonces')
            setFilter('actives')
          }}><FlaskConical size={16} /> Tester (démo)</button>
        </div>
      </div>

      <div className="mb"><Seg<Tab> value={tab} onChange={setTab} options={[['annonces', 'Annonces'], ['criteres', 'Critères'], ['sources', 'Sources'], ['perf', 'Performances'], ['reglages', 'Réglages']]} /></div>

      {tab === 'annonces' && (
        <>
          <AddListing categories={data.settings.categories} onAdded={(key, msg) => { notify(msg); if (key) onOpenKey(key) }} />
          <div className="toolbar">
            <Seg<Filter> value={filter} onChange={setFilter} options={[
              ['actives', `Actives ${count('actives')}`],
              ['top', `Opportunités ${count('top')}`],
              ['verifier', `À vérifier ${count('verifier')}`],
              ['risque', `Risques ${count('risque')}`],
              ['hors', `Hors critères ${count('hors')}`],
              ['historique', `Historique ${count('historique')}`],
            ]} />
            {filter === 'historique' && count('historique') > 0 && <button className="btn" onClick={() => void ask('Effacer l’historique ?').then((ok) => ok && engine.clearHistory())}><Trash2 size={16} /> Effacer</button>}
          </div>
          {list.length ? (
            <div className="fb-grid">{list.map((o) => <OpportunityCard key={o.key} o={o} onOpen={() => onOpenKey(o.key)} />)}</div>
          ) : (
            <div className="card"><Empty icon={filter === 'risque' ? <ShieldAlert size={36} /> : <Radar size={36} />}>
              {filter === 'actives' || filter === 'top' ? 'Aucune opportunité pour l’instant. Démarre la surveillance, colle une annonce ou lance la démo.' : 'Rien ici.'}
            </Empty></div>
          )}
        </>
      )}
      {tab === 'criteres' && <CriteriaPanel s={s} onChange={save} categories={data.settings.categories} refCount={snap.refCount} />}
      {tab === 'sources' && <SourcesPanel s={s} snap={snap} onChange={save} />}
      {tab === 'perf' && <PerfPanel s={s} snap={snap} onChange={save} />}
      {tab === 'reglages' && <SettingsPanel s={s} onChange={save} platforms={data.settings.platforms} />}

      {open && (
        <BuyDialog
          key={open.key}
          o={open}
          deepError={deepError}
          onClose={() => { setDeepError(null); onOpenKey(null) }}
          onValidate={() => engine.validatePurchase(open.key)}
          onDeep={() => setDeepError(engine.deepAnalyze(open.key))}
          onQuick={() => setDeepError(engine.quickAnalyze(open.key))}
          onState={(st) => { engine.setState(open.key, st); if (st !== 'actif') onOpenKey(null) }}
          onBought={() => { onBought(open); onOpenKey(null) }}
        />
      )}
    </>
  )
}
