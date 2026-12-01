// Orchestrateur Fast Buy : déduplication → analyse préliminaire (synchrone, < 1 ms) → file prioritaire IA (asynchrone,
// concurrence bornée) → notification au plus tard au délai maximal configuré → suivi des performances.
// Le moteur ne passe JAMAIS commande : il prépare un récapitulatif et ouvre l'annonce officielle après validation humaine.
import type { Platform, Product } from '../types'
import type { AiOptions } from './ai'
import { getApiKey } from './apikey'
import { finalize, prelimAnalysis } from './analysis'
import { DEFAULT_FASTBUY } from './defaults'
import { showNotification } from './notify'
import { PriorityQueue } from './queue'
import { ReferenceCache } from './references'
import { MIN_FEED_INTERVAL_SEC, pollFeed, validateFeedUrl } from './sources'
import { priorityRank, type AiAnalysis, type FastBuySettings, type FeedSource, type Listing, type OppState, type Opportunity, type PerfSample } from './types'

const STORAGE = 'fastbuy:v1'
const MAX_OPPS = 300
const MAX_SAMPLES = 500

export interface EngineDeps {
  analyze: (l: Listing, p: Opportunity['prelim'], o: AiOptions) => Promise<AiAnalysis>
  notify: (o: Opportunity, s: FastBuySettings, update: boolean) => Promise<boolean> | boolean
  hasAiKey: () => boolean
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  poll: typeof pollFeed
}

export interface FeedRuntime {
  status: string
  lastPollAt?: number
  nextPollAt?: number
  errors: number
  etag?: string
  timer?: ReturnType<typeof setTimeout>
  abort?: AbortController
}

export interface Snapshot {
  settings: FastBuySettings
  opps: Opportunity[]
  samples: PerfSample[]
  queue: { pending: number; running: number }
  feeds: Record<string, { status: string; lastPollAt?: number; nextPollAt?: number; errors: number }>
  banner: { key: string; at: number } | null
  refCount: number
}

const isManual = (l: Listing) => l.source === 'partage' || l.source === 'manuel'

export class FastBuyEngine {
  private settings: FastBuySettings
  private opps = new Map<string, Opportunity>()
  private samples: PerfSample[] = []
  private refs = new ReferenceCache()
  private platforms: Platform[] = []
  private products: Product[] = []
  /** tant que le contexte (ventes, plateformes) n'est pas chargé, les annonces attendent : sinon le cache de prix serait vide */
  private ready = false
  private pendingListings: Listing[] = []
  private queue: PriorityQueue
  private deadlines = new Map<string, ReturnType<typeof setTimeout>>()
  private feedRt = new Map<string, FeedRuntime>()
  private listeners = new Set<() => void>()
  private snap: Snapshot | null = null
  private banner: Snapshot['banner'] = null
  private saveTimer: ReturnType<typeof setTimeout> | undefined
  private sweepTimer: ReturnType<typeof setInterval> | undefined
  private deps: EngineDeps

  constructor(deps: Partial<EngineDeps> = {}) {
    this.deps = {
      // le SDK Claude n'est chargé qu'à la première analyse : démarrage de l'app plus rapide
      analyze: async (l, p, o) => (await import('./ai')).analyzeWithAi(l, p, o),
      notify: (o, s, u) => showNotification(o, s.notify, u),
      hasAiKey: () => !!getApiKey(),
      storage: typeof localStorage !== 'undefined' ? localStorage : null,
      poll: pollFeed,
      ...deps,
    }
    this.settings = DEFAULT_FASTBUY
    this.load()
    this.queue = new PriorityQueue(this.settings.concurrency, () => this.emit())
    if (this.settings.running) this.start()
  }

  // ───────── état observable (useSyncExternalStore) ─────────
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getSnapshot = (): Snapshot => {
    if (!this.snap) {
      const feeds: Snapshot['feeds'] = {}
      for (const [id, r] of this.feedRt) feeds[id] = { status: r.status, lastPollAt: r.lastPollAt, nextPollAt: r.nextPollAt, errors: r.errors }
      this.snap = {
        settings: this.settings,
        opps: [...this.opps.values()].sort((a, b) => b.timings.receivedAt - a.timings.receivedAt),
        samples: this.samples,
        queue: { pending: this.queue?.pending ?? 0, running: this.queue?.running ?? 0 },
        feeds,
        banner: this.banner,
        refCount: this.refs.size,
      }
    }
    return this.snap
  }
  private emit() {
    this.snap = null
    for (const fn of this.listeners) fn()
    this.scheduleSave()
  }

  // ───────── persistance ─────────
  /** État compact (sans photos importées) pour la sauvegarde en ligne du mode site. */
  exportState() {
    const opps = [...this.opps.values()]
      .sort((a, b) => b.timings.receivedAt - a.timings.receivedAt)
      .slice(0, 80)
      .map((o) => ({ ...o, aiPending: undefined, listing: { ...o.listing, photos: o.listing.photos.filter((p) => !p.startsWith('data:image/jpeg') && !p.startsWith('data:image/png') && !p.startsWith('data:image/webp')).slice(0, 4) } }))
    return { settings: this.settings, opps, samples: this.samples.slice(-200) }
  }
  importState(d: { settings?: Partial<FastBuySettings>; opps?: Opportunity[]; samples?: PerfSample[] }) {
    if (d.settings) this.settings = { ...DEFAULT_FASTBUY, ...d.settings, notify: { ...DEFAULT_FASTBUY.notify, ...d.settings.notify } }
    for (const o of d.opps ?? []) if (!this.opps.has(o.key)) this.opps.set(o.key, { ...o, aiPending: undefined })
    if (d.samples?.length) this.samples = d.samples
    this.queue.concurrency = Math.max(1, this.settings.concurrency)
    this.refs.update(this.products, this.settings.references)
    this.emit()
  }

  private load() {
    try {
      const raw = this.deps.storage?.getItem(STORAGE)
      if (!raw) return
      const d = JSON.parse(raw) as { settings?: Partial<FastBuySettings>; opps?: Opportunity[]; samples?: PerfSample[] }
      this.settings = { ...DEFAULT_FASTBUY, ...d.settings, notify: { ...DEFAULT_FASTBUY.notify, ...d.settings?.notify } }
      for (const o of d.opps ?? []) this.opps.set(o.key, { ...o, aiPending: undefined })
      this.samples = d.samples ?? []
    } catch {
      /* état corrompu : on repart des valeurs par défaut */
    }
  }
  private scheduleSave() {
    if (!this.deps.storage) return
    clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => this.save(), 400)
  }
  private save() {
    // les photos importées (data:) sont lourdes : on ne garde que la première pour l'historique
    const opps = [...this.opps.values()]
      .sort((a, b) => b.timings.receivedAt - a.timings.receivedAt)
      .slice(0, MAX_OPPS)
      .map((o) => (o.listing.photos.some((p) => p.startsWith('data:')) ? { ...o, listing: { ...o.listing, photos: o.listing.photos.slice(0, 1) } } : o))
    try {
      this.deps.storage?.setItem(STORAGE, JSON.stringify({ settings: this.settings, opps, samples: this.samples.slice(-MAX_SAMPLES) }))
    } catch {
      try {
        this.deps.storage?.setItem(STORAGE, JSON.stringify({ settings: this.settings, opps: opps.slice(0, 50), samples: this.samples.slice(-100) }))
      } catch {
        /* stockage plein */
      }
    }
  }

  // ───────── contexte (ventes = cache des prix de référence) ─────────
  setContext(products: Product[], platforms: Platform[]) {
    this.platforms = platforms
    this.products = products
    this.refs.update(products, this.settings.references)
    this.snap = null
    if (!this.ready) {
      this.ready = true
      const pending = this.pendingListings
      this.pendingListings = []
      if (pending.length) this.ingest(pending)
    }
  }

  updateSettings(next: FastBuySettings) {
    const prev = this.settings
    this.settings = next
    this.queue.concurrency = Math.max(1, next.concurrency)
    if (prev.references !== next.references) this.refs.update(this.products, next.references)
    if (prev.running !== next.running || prev.feeds !== next.feeds) {
      this.stopFeeds()
      if (next.running) this.start()
      else this.stop()
    }
    this.emit()
  }

  // ───────── ingestion ─────────
  /** Point d'entrée unique de toutes les sources. Retourne le nombre de nouvelles annonces. */
  ingest(listings: Listing[]): { added: string[]; updated: number; duplicates: number } {
    if (!this.ready) {
      this.pendingListings.push(...listings)
      return { added: listings.map((l) => l.key), updated: 0, duplicates: 0 }
    }
    const added: string[] = []
    let updated = 0
    let duplicates = 0
    for (const l of listings) {
      const existing = this.opps.get(l.key)
      if (existing) {
        if (this.refresh(existing, l)) updated++
        else duplicates++
        continue
      }
      this.process(l)
      added.push(l.key)
    }
    if (added.length || updated) this.emit()
    return { added, updated, duplicates }
  }

  private process(l: Listing) {
    const receivedAt = Date.now()
    const prelim = prelimAnalysis(l, this.settings, this.refs, this.platforms)
    const o: Opportunity = {
      key: l.key,
      listing: l,
      state: l.available ? 'actif' : 'indisponible',
      prelim,
      timings: { receivedAt, prelimMs: prelim.durationMs },
      final: { authScore: prelim.authScore, resaleEstimate: prelim.resaleEstimate, profit: prelim.profit, margin: prelim.margin, priority: prelim.priority, verdict: prelim.verdict, risks: prelim.risks },
      updatedAt: receivedAt,
    }
    this.opps.set(l.key, o)
    this.trim()
    const relevant = o.state === 'actif' && (prelim.verdict !== 'hors_criteres' || isManual(l))
    this.samples.push({ key: l.key, at: receivedAt, prelimMs: prelim.durationMs })
    if (this.samples.length > MAX_SAMPLES) this.samples = this.samples.slice(-MAX_SAMPLES)
    if (!relevant) return

    if (this.settings.autoAi && this.deps.hasAiKey()) {
      this.enqueueAi(o, 'rapide', prelim.score + (isManual(l) ? 100 : 0))
      // garantie de délai : si l'IA n'a pas fini à temps, on notifie avec l'analyse préliminaire
      const wait = Math.max(0, this.settings.maxProcessingMs - (Date.now() - receivedAt))
      this.deadlines.set(l.key, setTimeout(() => {
        this.deadlines.delete(l.key)
        const cur = this.opps.get(l.key)
        if (cur && !cur.timings.notifiedAt) void this.notify(cur, false, true)
      }, wait))
    } else {
      void this.notify(o, false)
    }
  }

  private refresh(o: Opportunity, l: Listing): boolean {
    const priceChanged = l.price > 0 && l.price !== o.listing.price
    const nowUnavailable = !l.available && o.listing.available
    if (!priceChanged && !nowUnavailable) return false
    const listing = { ...o.listing, price: l.price > 0 ? l.price : o.listing.price, available: l.available }
    let next: Opportunity = { ...o, listing, updatedAt: Date.now() }
    if (nowUnavailable && (o.state === 'actif' || o.state === 'redirige')) next.state = 'indisponible'
    if (priceChanged) {
      const prelim = prelimAnalysis(listing, this.settings, this.refs, this.platforms)
      next = { ...next, prelim }
      next.final = finalize(next, this.settings, this.platforms)
    }
    this.opps.set(o.key, next)
    if (priceChanged && next.state === 'actif' && !o.timings.notifiedAt) void this.notify(next, false)
    return true
  }

  private trim() {
    if (this.opps.size <= MAX_OPPS * 1.2) return
    const old = [...this.opps.values()].filter((o) => o.state !== 'actif').sort((a, b) => a.timings.receivedAt - b.timings.receivedAt)
    for (const o of old.slice(0, this.opps.size - MAX_OPPS)) this.opps.delete(o.key)
  }

  // ───────── IA ─────────
  private enqueueAi(o: Opportunity, depth: 'rapide' | 'approfondie', priority: number) {
    this.opps.set(o.key, { ...o, aiPending: depth, aiError: undefined })
    this.queue.push({
      key: `${o.key}#${depth}`,
      priority,
      enqueuedAt: Date.now(),
      run: () => this.runAi(o.key, depth),
    })
  }

  /** Analyse approfondie à la demande (passe en tête de file). */
  deepAnalyze(key: string) {
    const o = this.opps.get(key)
    if (!o) return 'Annonce introuvable'
    if (!this.deps.hasAiKey()) return 'Ajoute ta clé API Claude dans Fast Buy → Réglages'
    this.enqueueAi(o, 'approfondie', 1000)
    this.emit()
    return null
  }
  /** Relance l'analyse rapide (ex. après ajout de la clé API). */
  quickAnalyze(key: string) {
    const o = this.opps.get(key)
    if (!o) return 'Annonce introuvable'
    if (!this.deps.hasAiKey()) return 'Ajoute ta clé API Claude dans Fast Buy → Réglages'
    this.enqueueAi(o, 'rapide', 500)
    this.emit()
    return null
  }

  private async runAi(key: string, depth: 'rapide' | 'approfondie') {
    const start = this.opps.get(key)
    if (!start) return
    const aiStartAt = Date.now()
    this.opps.set(key, { ...start, timings: { ...start.timings, aiStartAt } })
    this.emit()
    let ai: AiAnalysis | undefined
    let err: string | undefined
    try {
      ai = await this.deps.analyze(start.listing, start.prelim, { depth, model: this.settings.aiModel })
    } catch (e) {
      err = e instanceof Error ? e.message : String(e)
    }
    const cur = this.opps.get(key)
    if (!cur) return
    const aiDoneAt = Date.now()
    const before = cur.final
    let next: Opportunity = { ...cur, aiPending: undefined, aiError: err, timings: { ...cur.timings, aiDoneAt }, updatedAt: aiDoneAt }
    if (ai) next = depth === 'approfondie' ? { ...next, deepAi: ai } : { ...next, ai }
    next.final = finalize(next, this.settings, this.platforms)
    this.opps.set(key, next)

    const sample = this.samples.findLast((s) => s.key === key)
    if (sample && depth === 'rapide') {
      sample.aiMs = aiDoneAt - aiStartAt
      sample.aiError = !!err
    }

    if (depth === 'rapide') {
      clearTimeout(this.deadlines.get(key))
      this.deadlines.delete(key)
      if (!next.timings.notifiedAt) await this.notify(next, false)
      else if (this.worthUpdate(before, next.final)) await this.notify(next, true)
    } else if (this.worthUpdate(before, next.final)) await this.notify(next, true)
    this.emit()
  }

  private worthUpdate(a: Opportunity['final'], b: Opportunity['final']) {
    return a.verdict !== b.verdict || priorityRank(b.priority) > priorityRank(a.priority)
  }

  // ───────── notifications ─────────
  private shouldNotify(o: Opportunity) {
    const n = this.settings.notify
    if (!n.enabled || o.state !== 'actif') return false
    if (o.final.verdict === 'hors_criteres') return false
    if (o.final.verdict === 'risque') return n.notifyRisks
    return priorityRank(o.final.priority) >= priorityRank(n.minPriority)
  }

  private async notify(o: Opportunity, update: boolean, onDeadline = false) {
    const notifiedAt = o.timings.notifiedAt ?? Date.now()
    const cur = this.opps.get(o.key) ?? o
    const next = { ...cur, timings: { ...cur.timings, notifiedAt, notifiedOnDeadline: cur.timings.notifiedOnDeadline ?? onDeadline } }
    this.opps.set(o.key, next)
    if (!update) {
      const sample = this.samples.findLast((s) => s.key === o.key)
      if (sample && sample.toNotifyMs === undefined) {
        sample.toNotifyMs = notifiedAt - o.timings.receivedAt
        sample.withinDeadline = sample.toNotifyMs <= this.settings.maxProcessingMs + 50
        const posted = o.listing.postedAt ? Date.parse(o.listing.postedAt) : NaN
        if (Number.isFinite(posted) && posted <= notifiedAt) sample.detectToNotifyMs = notifiedAt - posted
      }
    }
    if (this.shouldNotify(next)) {
      if (!isManual(next.listing) && this.bannerRank(next) >= this.currentBannerRank()) this.banner = { key: o.key, at: Date.now() }
      if (!isManual(next.listing) || update) await this.deps.notify(next, this.settings, update)
    }
    this.emit()
  }

  /** Une alerte moins importante ne masque pas une opportunité plus importante affichée depuis moins de 20 s. */
  private bannerRank(o: Opportunity) {
    return o.final.verdict === 'risque' ? 1 : o.final.verdict === 'a_verifier' ? 2 : 2 + priorityRank(o.final.priority)
  }
  private currentBannerRank() {
    const b = this.banner && this.opps.get(this.banner.key)
    return b && b.state === 'actif' && Date.now() - this.banner!.at < 20_000 ? this.bannerRank(b) : 0
  }

  dismissBanner() {
    this.banner = null
    this.emit()
  }

  // ───────── actions utilisateur ─────────
  setState(key: string, state: OppState, patch: Partial<Opportunity> = {}) {
    const o = this.opps.get(key)
    if (!o) return
    this.opps.set(key, { ...o, ...patch, state, updatedAt: Date.now() })
    if (state !== 'actif') this.queue.remove(`${key}#rapide`)
    if (this.banner?.key === key && state !== 'actif') this.banner = null
    this.emit()
  }

  /** Validation humaine explicite : on enregistre la décision et on renvoie l'URL OFFICIELLE de l'annonce. */
  validatePurchase(key: string): string | null {
    const o = this.opps.get(key)
    if (!o || o.listing.demo) return null
    let url: URL
    try {
      url = new URL(o.listing.url)
    } catch {
      return null
    }
    if (url.protocol !== 'https:') return null
    this.setState(key, 'redirige', { validatedAt: new Date().toISOString() })
    return url.toString()
  }

  remove(key: string) {
    this.opps.delete(key)
    this.queue.remove(`${key}#rapide`)
    this.emit()
  }

  clearHistory() {
    for (const [k, o] of this.opps) if (o.state !== 'actif') this.opps.delete(k)
    this.emit()
  }
  clearSamples() {
    this.samples = []
    this.emit()
  }

  // ───────── surveillance des flux ─────────
  start() {
    clearInterval(this.sweepTimer)
    this.sweepTimer = setInterval(() => this.sweep(), 60_000)
    for (const f of this.settings.feeds) if (f.enabled) this.scheduleFeed(f, 0)
    this.emit()
  }
  stop() {
    clearInterval(this.sweepTimer)
    this.stopFeeds()
    this.emit()
  }
  private stopFeeds() {
    for (const r of this.feedRt.values()) {
      clearTimeout(r.timer)
      r.abort?.abort()
    }
    this.feedRt.clear()
  }
  pollNow(feedId: string) {
    const f = this.settings.feeds.find((x) => x.id === feedId)
    if (f) this.scheduleFeed(f, 0)
  }

  private scheduleFeed(f: FeedSource, delayMs: number) {
    const rt = this.feedRt.get(f.id) ?? { status: 'en attente', errors: 0 }
    clearTimeout(rt.timer)
    rt.nextPollAt = Date.now() + delayMs
    rt.timer = setTimeout(() => void this.runFeed(f), delayMs)
    this.feedRt.set(f.id, rt)
  }

  private async runFeed(f: FeedSource) {
    const rt = this.feedRt.get(f.id)
    if (!rt || !this.settings.running) return
    const invalid = validateFeedUrl(f.url)
    if (invalid) {
      rt.status = invalid
      this.emit()
      return
    }
    const base = Math.max(MIN_FEED_INTERVAL_SEC, f.intervalSec) * 1000
    rt.abort = new AbortController()
    const t = setTimeout(() => rt.abort?.abort(), 20_000)
    try {
      const r = await this.deps.poll(f.url, f.name, rt.etag, rt.abort.signal)
      rt.lastPollAt = Date.now()
      if (r.retryAfterSec !== undefined || r.status === 429 || r.status === 503) {
        rt.errors++
        rt.status = `source saturée (HTTP ${r.status}), nouvelle tentative plus tard`
        this.scheduleFeed(f, Math.max((r.retryAfterSec ?? 0) * 1000, Math.min(600_000, base * 2 ** rt.errors)))
      } else {
        rt.errors = 0
        rt.etag = r.etag
        const res = r.notModified ? { added: [], updated: 0, duplicates: 0 } : this.ingest(r.listings)
        rt.status = r.notModified ? 'à jour (rien de nouveau)' : `OK · ${r.listings.length} annonces, ${res.added.length} nouvelles`
        this.scheduleFeed(f, base)
      }
    } catch (e) {
      rt.errors++
      rt.status = `erreur : ${e instanceof Error ? e.message : String(e)}`
      this.scheduleFeed(f, Math.min(600_000, base * 2 ** rt.errors))
    } finally {
      clearTimeout(t)
    }
    this.emit()
  }

  /** Expire les annonces trop anciennes (probablement vendues). */
  sweep() {
    const limit = Date.now() - this.settings.listingTtlHours * 3_600_000
    let changed = false
    for (const [k, o] of this.opps) {
      if (o.state === 'actif' && o.timings.receivedAt < limit) {
        this.opps.set(k, { ...o, state: 'expire' })
        changed = true
      }
    }
    if (changed) this.emit()
  }
}
