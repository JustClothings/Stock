// Moteur NICHE HUNTER : stockage des observations, imports, exploration des fournisseurs, découverte, scores, cycle mensuel.
import type { Platform, Product } from '../types'
import { norm } from '../fastbuy/criteria'
import { DEFAULT_AI_MODEL } from '../fastbuy/defaults'
import { getApiKey } from '../fastbuy/apikey'
import { uid } from '../lib/format'
import { autoMapping, fetchSource, getSourceKey, importRecords, observationsFromProducts, parseFile, SOURCE_PRESETS } from './connectors'
import { DISCOVERY_SEEDS, discoverNiches, isMainstream, makeKey, nicheCategory, stem, TAXONOMY, tokenize } from './discovery'
import { idbAll, idbAvailable, idbClear, idbDelete, idbPut } from './idb'
import { evaluatePredictions, snapshotPredictions, suggestWeights } from './learning'
import { analyzeListingPhotos } from './photos'
import { buildIndex, DEFAULT_WEIGHTS, evaluateAll, nicheObservations, type Index } from './scoring'
import { ACTIVE_FRESH_DAYS, DAY, detectDisappearances, marketStats, mergeObs, r2 } from './stats'
import type { DataSource, Evaluation, HumanReview, ImportBatch, MarketStats, NicheKey, NicheResult, NicheSettings, Observation, ObsStatus, PhotoScore, Prediction } from './types'

const STORAGE = 'niche:v1'

export const DEFAULT_NICHE: NicheSettings = {
  sources: [],
  weights: DEFAULT_WEIGHTS,
  prepCost: 1,
  sellerShipping: 0,
  buyerProtectionPct: 5,
  buyerProtectionFixed: 0.7,
  buyShipping: 3.5,
  resalePlatform: 'Vinted',
  minSample: 8,
  maxBuyPrice: 25,
  minNet: 8,
  minMarginPct: 60,
  ignoreTerms: [],
  exploreQueries: Object.values(DISCOVERY_SEEDS).flat(),
  exploreMarkets: ['FR', 'DE', 'IT', 'ES'],
  followed: [],
}

export interface Deal {
  obs: Observation
  niche: NicheResult
  net: number
  photo?: PhotoScore
  poorPresentation: boolean
}

export interface CategoryTrend {
  category: string
  stats: MarketStats
}

export interface ExploreProgress {
  running: boolean
  done: number
  total: number
  current: string
  errors: string[]
  added: number
}

export interface HypothesisEntry {
  id: string
  at: string
  label: string
  category: string
  queries: string[]
  rationale: string
  whyOverlooked: string
}

export interface NicheSnapshot {
  loaded: boolean
  settings: NicheSettings
  batches: ImportBatch[]
  obsCount: number
  statusCounts: Record<ObsStatus, number>
  marketCounts: Record<string, number>
  results: NicheResult[]
  deals: Deal[]
  categoryTrends: CategoryTrend[]
  uncovered: string[]
  photos: Map<string, PhotoScore>
  predictions: Prediction[]
  evaluations: Evaluation[]
  reviews: HumanReview[]
  hypotheses: HypothesisEntry[]
  explore: ExploreProgress
  photoJob: { running: boolean; done: number; total: number }
  computedAt: string | null
  computeMs: number
  monthlyDue: boolean
  aiReady: boolean
  canFetch: boolean
}

export interface Persisted {
  settings?: Partial<NicheSettings>
  batches?: ImportBatch[]
  predictions?: Prediction[]
  evaluations?: Evaluation[]
  reviews?: HumanReview[]
  hypotheses?: HypothesisEntry[]
}

export interface NicheDeps {
  storage: Pick<Storage, 'getItem' | 'setItem'> | null
  idb: boolean
  /** IA : pistes et vision (API Claude par défaut, compte Claude en mode site) */
  suggest: (top: NicheResult[], uncovered: string[]) => Promise<import('./ai').Hypothesis[]>
  vision: ((o: Observation) => Promise<import('./photos').VisionResult>) | null
  aiReady: () => boolean
  /** l'exploration HTTP des fournisseurs est-elle possible ici ? (non dans le site privé : réseau externe bloqué) */
  canFetch: boolean
  /** sauvegarde externe (mode site) : appelée après chaque changement */
  onMeta?: () => void
  onObs?: (batchIds: Set<string>) => void
  fetcher: typeof fetch
  now: () => number
  sleep: (ms: number) => Promise<void>
}

export class NicheEngine {
  private settings: NicheSettings = DEFAULT_NICHE
  private batches: ImportBatch[] = []
  private obs = new Map<string, Observation>()
  private photos = new Map<string, PhotoScore>()
  private predictions: Prediction[] = []
  private evaluations: Evaluation[] = []
  private reviews: HumanReview[] = []
  private hypotheses: HypothesisEntry[] = []
  private products: Product[] = []
  private platforms: Platform[] = []
  private ownSig = ''
  private loaded = false
  private explore: ExploreProgress = { running: false, done: 0, total: 0, current: '', errors: [], added: 0 }
  private exploreAbort: AbortController | null = null
  private photoJob = { running: false, done: 0, total: 0 }
  private cache: { results: NicheResult[]; deals: Deal[]; trends: CategoryTrend[]; ix: Index; at: string; ms: number } | null = null
  private snap: NicheSnapshot | null = null
  private listeners = new Set<() => void>()
  private deps: NicheDeps

  constructor(deps: Partial<NicheDeps> = {}) {
    this.deps = {
      storage: typeof localStorage !== 'undefined' ? localStorage : null,
      idb: idbAvailable(),
      fetcher: (...a) => fetch(...a),
      suggest: async (top, unc) => (await import('./ai')).suggestHypotheses(top, unc, DEFAULT_AI_MODEL),
      vision: async (o) => (await import('./ai')).visionCondition(o, DEFAULT_AI_MODEL),
      aiReady: () => !!getApiKey(),
      canFetch: true,
      now: () => Date.now(),
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      ...deps,
    }
    this.loadMeta()
    if (this.deps.idb) void this.loadIdb()
    else this.loaded = true
  }

  // ───────── observable ─────────
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getSnapshot = (): NicheSnapshot => {
    if (!this.snap) {
      const c = this.compute()
      const statusCounts: Record<ObsStatus, number> = { vendu_confirme: 0, disparu: 0, supprime: 0, actif: 0 }
      const marketCounts: Record<string, number> = {}
      for (const o of this.obs.values()) {
        statusCounts[o.status]++
        marketCounts[o.market] = (marketCounts[o.market] ?? 0) + 1
      }
      const covered = new Set([...this.obs.values()].flatMap((o) => [norm(o.category), norm(o.subcategory)]))
      const uncovered = Object.entries(TAXONOMY).flatMap(([cat, subs]) => subs.filter((s) => !covered.has(norm(s))).map((s) => `${cat} › ${s}`))
      const last = this.settings.lastMonthlyAt ? Date.parse(this.settings.lastMonthlyAt) : 0
      this.snap = {
        loaded: this.loaded,
        settings: this.settings,
        batches: this.batches,
        obsCount: this.obs.size,
        statusCounts,
        marketCounts,
        results: c.results,
        deals: c.deals,
        categoryTrends: c.trends,
        uncovered,
        photos: this.photos,
        predictions: this.predictions,
        evaluations: this.evaluations,
        reviews: this.reviews,
        hypotheses: this.hypotheses,
        explore: this.explore,
        photoJob: this.photoJob,
        computedAt: c.at,
        computeMs: c.ms,
        monthlyDue: statusCounts.vendu_confirme > 0 && this.deps.now() - last >= 30 * DAY,
        aiReady: this.deps.aiReady(),
        canFetch: this.deps.canFetch,
      }
    }
    return this.snap
  }
  private emit(dataChanged = false) {
    if (dataChanged) this.cache = null
    this.snap = null
    for (const fn of this.listeners) fn()
  }

  // ───────── persistance ─────────
  private loadMeta() {
    try {
      const raw = this.deps.storage?.getItem(STORAGE)
      if (!raw) return
      const d = JSON.parse(raw) as Persisted
      this.settings = { ...DEFAULT_NICHE, ...d.settings, weights: { ...DEFAULT_WEIGHTS, ...d.settings?.weights } }
      this.batches = d.batches ?? []
      this.predictions = d.predictions ?? []
      this.evaluations = d.evaluations ?? []
      this.reviews = d.reviews ?? []
      this.hypotheses = d.hypotheses ?? []
    } catch {
      /* données corrompues : on repart des valeurs par défaut */
    }
  }
  private saveMeta() {
    const d: Persisted = { settings: this.settings, batches: this.batches, predictions: this.predictions.slice(-5000), evaluations: this.evaluations, reviews: this.reviews, hypotheses: this.hypotheses.slice(-100) }
    try {
      this.deps.storage?.setItem(STORAGE, JSON.stringify(d))
    } catch {
      /* quota */
    }
    this.deps.onMeta?.()
  }
  /** Métadonnées (réglages, lots, prévisions, avis, pistes) pour la sauvegarde externe. */
  exportMeta(): Persisted {
    return { settings: this.settings, batches: this.batches, predictions: this.predictions.slice(-3000), evaluations: this.evaluations, reviews: this.reviews, hypotheses: this.hypotheses.slice(-100) }
  }
  observationsOfBatch(batchId: string): Observation[] {
    return [...this.obs.values()].filter((o) => o.batchId === batchId)
  }
  /** Remplace l'état par celui de la sauvegarde externe (fait foi). */
  importAll(meta: Persisted | null, obs: Observation[] | null) {
    if (meta) {
      this.settings = { ...DEFAULT_NICHE, ...meta.settings, weights: { ...DEFAULT_WEIGHTS, ...meta.settings?.weights } }
      this.batches = meta.batches ?? []
      this.predictions = meta.predictions ?? []
      this.evaluations = meta.evaluations ?? []
      this.reviews = meta.reviews ?? []
      this.hypotheses = meta.hypotheses ?? []
    }
    if (obs) {
      const own = [...this.obs.values()].filter((o) => o.id.startsWith('mes_ventes:'))
      this.obs = new Map([...obs, ...own].map((o) => [o.id, o]))
    }
    this.emit(true)
  }
  private async loadIdb() {
    try {
      const [obs, ph] = await Promise.all([idbAll<Observation>('observations'), idbAll<PhotoScore>('photos')])
      for (const o of obs) this.obs.set(o.id, o)
      for (const p of ph) this.photos.set(p.obsId, p)
    } catch {
      /* IndexedDB indisponible (navigation privée) : données en mémoire uniquement */
      this.deps.idb = false
    }
    this.loaded = true
    this.syncOwnSales(true)
    this.emit(true)
  }
  private persistObs(changed: Observation[], removed: string[] = [], removedBatches: string[] = []) {
    if (this.deps.onObs) {
      const ids = new Set([...changed.map((o) => o.batchId), ...removedBatches].filter((b) => b !== 'mes_ventes'))
      if (ids.size) this.deps.onObs(ids)
    }
    if (!this.deps.idb) return
    void idbPut('observations', changed.map((o) => [o.id, o] as [string, Observation])).catch(() => {})
    void idbDelete('observations', removed).catch(() => {})
  }

  // ───────── contexte de l'app ─────────
  setContext(products: Product[], platforms: Platform[]) {
    const pChanged = platforms !== this.platforms
    this.platforms = platforms
    this.products = products
    const changed = this.syncOwnSales(false)
    if (pChanged || changed) this.emit(true)
  }

  /** Tes propres ventes alimentent automatiquement la base (ventes confirmées). */
  private syncOwnSales(force: boolean): boolean {
    if (!this.loaded) return false
    const own = observationsFromProducts(this.products, 'mes_ventes')
    const sig = own.map((o) => `${o.id}:${o.price}:${o.statusAt}`).join('|')
    if (!force && sig === this.ownSig) return false
    this.ownSig = sig
    const removed = [...this.obs.keys()].filter((k) => k.startsWith('mes_ventes:') && !own.some((o) => o.id === k))
    for (const k of removed) this.obs.delete(k)
    for (const o of own) this.obs.set(o.id, o)
    this.persistObs(own, removed)
    return true
  }

  // ───────── calcul ─────────
  private compute() {
    if (this.cache) return this.cache
    const t0 = performance.now()
    const now = this.deps.now()
    const all = [...this.obs.values()]
    const s = this.settings
    const ix = buildIndex(all, s.ignoreTerms)
    const discovered = discoverNiches(all, { minSold: Math.max(3, Math.round(s.minSample / 2)), maxNiches: 400, ignoreTerms: s.ignoreTerms })
    // hypothèses IA : suivies comme niches, leurs chiffres ne viennent que des données importées ensuite
    const hypoKeys = this.hypotheses
      .map((h) => ({ h, terms: tokenize(h.queries[0] || h.label, new Set(s.ignoreTerms.map(norm))).map(stem).slice(0, 2) }))
      .filter((x) => x.terms.length)
      .map(({ h, terms }) => ({ ...makeKey('', terms, '', 'hypothese_ia'), label: h.label }))
    const keys = [...s.followed.map((k) => ({ ...k, origin: 'suivie' as const })), ...discovered, ...hypoKeys]
    const results = evaluateAll(keys, ix, s, this.platforms, this.photos, now)
      .filter((r) => r.fr.sold90 + r.fr.active + r.markets.reduce((x, m) => x + m.sold90, 0) > 0 || r.key.origin === 'suivie' || r.key.origin === 'hypothese_ia')
      .sort((a, b) => b.score - a.score || b.fr.sold30 - a.fr.sold30)

    // annonces actives FR sous-évaluées dans des niches solides
    const deals: Deal[] = []
    const seen = new Set<string>()
    for (const r of results) {
      if (r.flags.includes('echantillon_faible') || r.profit.resalePrudent === null || r.score < 45) continue
      const fees = r.profit.fees - (r.profit.buyPrice ? (r.profit.buyPrice * s.buyerProtectionPct) / 100 + s.buyerProtectionFixed : 0)
      for (const o of nicheObservations(ix, r.key)) {
        if (o.market !== 'FR' || o.status !== 'actif' || seen.has(o.id) || now - Date.parse(o.statusAt) > ACTIVE_FRESH_DAYS * DAY) continue
        const cost = o.price + (o.price * s.buyerProtectionPct) / 100 + s.buyerProtectionFixed + s.buyShipping
        const net = r2(r.profit.resalePrudent - cost - fees - s.prepCost - s.sellerShipping)
        if (net < s.minNet || o.price > 0.75 * r.profit.resalePrudent) continue
        seen.add(o.id)
        const ph = this.photos.get(o.id)
        deals.push({ obs: o, niche: r, net, photo: ph, poorPresentation: !!ph && ph.presentation !== null && ph.presentation < 50 && (ph.product ?? 0) >= 65 })
      }
    }
    deals.sort((a, b) => b.net - a.net)

    // catégories en progression (FR)
    const trends: CategoryTrend[] = []
    const cats = new Map<string, Observation[]>()
    for (const o of all) if (o.market === 'FR') { const c = nicheCategory(o) || 'Sans catégorie'; const l = cats.get(c); if (l) l.push(o); else cats.set(c, [o]) }
    for (const [category, list] of cats) trends.push({ category, stats: marketStats(list, 'FR', now) })
    trends.sort((a, b) => (b.stats.trend ?? -9) - (a.stats.trend ?? -9) || b.stats.sold30 - a.stats.sold30)

    this.cache = { results, deals: deals.slice(0, 200), trends, ix, at: new Date(now).toISOString(), ms: Math.round(performance.now() - t0) }
    return this.cache
  }

  observationsOf(k: NicheKey): Observation[] {
    return nicheObservations(this.compute().ix, k)
  }

  // ───────── réglages & sources ─────────
  updateSettings(next: NicheSettings) {
    this.settings = next
    this.saveMeta()
    this.emit(true)
  }
  addSource(preset: keyof typeof SOURCE_PRESETS): DataSource {
    const src = SOURCE_PRESETS[preset]()
    this.updateSettings({ ...this.settings, sources: [...this.settings.sources, src] })
    return src
  }
  updateSource(src: DataSource) {
    this.updateSettings({ ...this.settings, sources: this.settings.sources.map((s) => (s.id === src.id ? src : s)) })
  }
  removeSource(id: string) {
    this.updateSettings({ ...this.settings, sources: this.settings.sources.filter((s) => s.id !== id) })
  }

  // ───────── imports ─────────
  private ingest(outcome: ReturnType<typeof importRecords>, opts: { snapshotOf?: string } = {}): ImportBatch {
    const changed: Observation[] = []
    // nouvel instantané du même périmètre : les annonces actives absentes deviennent « disparues » (jamais vendues)
    if (opts.snapshotOf) {
      const prev = [...this.obs.values()].filter((o) => o.batchId === opts.snapshotOf && o.status === 'actif')
      const gone = detectDisappearances(prev, outcome.observations, outcome.batch.to ?? outcome.batch.at, outcome.batch.id)
      for (const g of gone) { this.obs.set(g.id, g); changed.push(g) }
      outcome.batch.counts.disparu += gone.length
    }
    for (const o of outcome.observations) {
      const m = mergeObs(this.obs.get(o.id), o)
      this.obs.set(o.id, m)
      changed.push(m)
    }
    this.batches = [outcome.batch, ...this.batches].slice(0, 500)
    this.persistObs(changed)
    this.saveMeta()
    this.emit(true)
    return outcome.batch
  }

  importFile(sourceId: string, fileName: string, text: string, opts: { snapshotOf?: string; snapshotAt?: string } = {}) {
    const src = this.settings.sources.find((s) => s.id === sourceId)
    if (!src) throw new Error('Source introuvable')
    if (!src.termsAccepted) throw new Error(`Confirme d’abord que tu respectes les conditions d’utilisation de « ${src.name} »`)
    const records = parseFile(fileName, text, src.itemsPath)
    // colonnes non configurées : détection automatique sur les en-têtes du fichier
    let used = src
    if (!src.mapping.price && records[0] && typeof records[0] === 'object') {
      used = { ...src, mapping: { ...autoMapping(Object.keys(records[0] as object)), ...Object.fromEntries(Object.entries(src.mapping).filter(([, v]) => v)) } }
    }
    const outcome = importRecords(records, used, fileName, opts.snapshotAt)
    const batch = this.ingest(outcome, { snapshotOf: opts.snapshotOf })
    this.updateSource({ ...used, lastRunAt: batch.at, lastRunSummary: summary(batch, outcome.rejectReasons) })
    return { batch, rejectReasons: outcome.rejectReasons }
  }

  deleteBatch(id: string) {
    const removed = [...this.obs.values()].filter((o) => o.batchId === id).map((o) => o.id)
    for (const k of removed) this.obs.delete(k)
    this.batches = this.batches.filter((b) => b.id !== id)
    this.persistObs([], removed, [id])
    this.saveMeta()
    this.emit(true)
  }

  async clearAll() {
    const own = [...this.obs.values()].filter((o) => o.provider === 'Mes ventes')
    this.obs = new Map(own.map((o) => [o.id, o]))
    this.photos.clear()
    const gone = this.batches.map((b) => b.id)
    this.batches = []
    if (this.deps.onObs && gone.length) this.deps.onObs(new Set(gone))
    if (this.deps.idb) {
      await idbClear('observations').catch(() => {})
      await idbClear('photos').catch(() => {})
      this.persistObs(own)
    }
    this.saveMeta()
    this.emit(true)
  }

  // ───────── exploration automatique des fournisseurs ─────────
  async runExploration(sourceIds?: string[]) {
    if (this.explore.running) return
    if (!this.deps.canFetch) throw new Error('Exploration automatique indisponible dans le site privé : le réseau externe y est bloqué. Importe des fichiers exportés par tes fournisseurs.')
    const sources = this.settings.sources.filter((s) => s.enabled && s.urlTemplate && s.termsAccepted && (!sourceIds || sourceIds.includes(s.id)))
    if (!sources.length) throw new Error('Aucune source API active (URL renseignée et conditions acceptées)')
    const queries = [...new Set([...this.settings.exploreQueries, ...this.hypotheses.flatMap((h) => h.queries)].map((q) => q.trim()).filter(Boolean))]
    const jobs = sources.flatMap((src) => {
      const usesMarket = /\{market/.test(src.urlTemplate)
      const markets = usesMarket ? this.settings.exploreMarkets : [src.defaultMarket]
      const usesQuery = /\{query\}/.test(src.urlTemplate)
      return (usesQuery ? queries : ['']).flatMap((q) => markets.map((m) => ({ src, q, m }))).slice(0, src.maxRequestsPerRun)
    })
    this.exploreAbort = new AbortController()
    const signal = this.exploreAbort.signal
    this.explore = { running: true, done: 0, total: jobs.length, current: '', errors: [], added: 0 }
    this.emit()
    const perSource = new Map<string, { added: number; errors: number }>()
    const blocked = new Set<string>()
    for (const j of jobs) {
      if (signal.aborted) break
      if (blocked.has(j.src.id)) { this.explore = { ...this.explore, done: this.explore.done + 1 }; continue }
      this.explore = { ...this.explore, current: `${j.src.name} · ${j.q || 'flux'} · ${j.m}` }
      this.emit()
      const stat = perSource.get(j.src.id) ?? { added: 0, errors: 0 }
      try {
        const items = await fetchSource({ ...j.src, defaultMarket: j.m }, { query: j.q, market: j.m }, getSourceKey(j.src.id), signal, this.deps.fetcher)
        const outcome = importRecords(items, { ...j.src, defaultMarket: j.m }, `${j.q} · ${j.m}`)
        this.ingest(outcome)
        stat.added += outcome.observations.length
        this.explore = { ...this.explore, added: this.explore.added + outcome.observations.length }
      } catch (e) {
        if (signal.aborted) break
        stat.errors++
        const msg = e instanceof Error ? e.message : String(e)
        this.explore = { ...this.explore, errors: [...this.explore.errors, `${j.src.name} « ${j.q} » ${j.m} : ${msg}`].slice(-20) }
        // erreurs d'accès : inutile d'insister sur cette source
        if (/refusée|Limite|conditions|autorisée|HTTPS/i.test(msg)) blocked.add(j.src.id)
      }
      perSource.set(j.src.id, stat)
      this.explore = { ...this.explore, done: this.explore.done + 1 }
      this.emit()
      await this.deps.sleep(Math.max(500, j.src.minDelayMs))
    }
    const at = new Date(this.deps.now()).toISOString()
    this.settings = {
      ...this.settings,
      lastExploreAt: at,
      sources: this.settings.sources.map((s) => { const st = perSource.get(s.id); return st ? { ...s, lastRunAt: at, lastRunSummary: `${st.added} observation(s) · ${st.errors} erreur(s)` } : s }),
    }
    this.explore = { ...this.explore, running: false, current: '' }
    this.saveMeta()
    this.emit(true)
  }
  stopExploration() {
    this.exploreAbort?.abort()
  }

  // ───────── photos ─────────
  async analyzePhotos(ids: string[], useAi: boolean) {
    if (this.photoJob.running) return
    const targets = ids.map((id) => this.obs.get(id)).filter((o): o is Observation => !!o && o.photos.length > 0)
    this.photoJob = { running: true, done: 0, total: targets.length }
    this.emit()
    const vision = useAi && this.deps.vision && this.deps.aiReady() ? this.deps.vision : undefined
    const out: [string, PhotoScore][] = []
    for (const o of targets) {
      const ps = await analyzeListingPhotos(o, vision)
      this.photos.set(o.id, ps)
      out.push([o.id, ps])
      this.photoJob = { ...this.photoJob, done: this.photoJob.done + 1 }
      this.emit(true)
    }
    if (this.deps.idb) void idbPut('photos', out).catch(() => {})
    this.photoJob = { ...this.photoJob, running: false }
    this.emit(true)
  }

  // ───────── IA : pistes non évidentes (hypothèses) ─────────
  async suggest(): Promise<number> {
    const snap = this.getSnapshot()
    const hs = await this.deps.suggest(snap.results.filter((r) => r.fr.sold90 > 0), snap.uncovered)
    const at = new Date(this.deps.now()).toISOString()
    const known = new Set(this.hypotheses.map((h) => norm(h.label)))
    const fresh = hs.filter((h) => !known.has(norm(h.label))).map((h) => ({ id: uid(), at, label: h.label, category: h.category, queries: h.queries.slice(0, 4), rationale: h.rationale, whyOverlooked: h.why_overlooked }))
    this.hypotheses = [...fresh, ...this.hypotheses]
    this.saveMeta()
    this.emit(true)
    return fresh.length
  }
  removeHypothesis(id: string) {
    this.hypotheses = this.hypotheses.filter((h) => h.id !== id)
    this.saveMeta()
    this.emit(true)
  }

  // ───────── suivi & validation humaine ─────────
  follow(k: NicheKey, on: boolean) {
    const followed = this.settings.followed.filter((x) => x.id !== k.id)
    this.updateSettings({ ...this.settings, followed: on ? [...followed, { ...k, origin: 'suivie' }] : followed })
  }
  review(k: NicheKey, verdict: HumanReview['verdict'], note: string) {
    this.reviews = [{ nicheId: k.id, label: k.label, verdict, note, at: new Date(this.deps.now()).toISOString() }, ...this.reviews.filter((r) => r.nicheId !== k.id)]
    this.saveMeta()
    this.emit()
  }

  // ───────── cycle mensuel ─────────
  /** Fige les prédictions du mois et évalue celles d'il y a ≥ 30 jours. */
  runMonthly(): { predicted: number; evaluated: Evaluation[] } {
    const now = this.deps.now()
    const c = this.compute()
    const current = new Map(c.results.map((r) => [r.key.id, r]))
    const dataUntil = Math.max(0, ...[...this.obs.values()].filter((o) => o.status === 'vendu_confirme' && o.market === 'FR').map((o) => Date.parse(o.statusAt)))
    const evaluatedDates = new Set(this.evaluations.map((e) => e.predictedAt))
    const groups = new Map<string, Prediction[]>()
    for (const p of this.predictions) if (!evaluatedDates.has(p.at)) groups.set(p.at, [...(groups.get(p.at) ?? []), p])
    const evaluated: Evaluation[] = []
    for (const preds of groups.values()) {
      const e = evaluatePredictions(preds, (p) => nicheObservations(c.ix, p.key), dataUntil, current, now)
      if (e) evaluated.push({ ...e, suggestedWeights: suggestWeights(this.settings.weights, e.componentCorr, e.n) })
    }
    const at = new Date(now).toISOString()
    const fresh = snapshotPredictions(c.results, at)
    this.predictions = [...this.predictions, ...fresh]
    this.evaluations = [...evaluated, ...this.evaluations]
    this.settings = { ...this.settings, lastMonthlyAt: at }
    this.saveMeta()
    this.emit()
    return { predicted: fresh.length, evaluated }
  }
  annotateEvaluation(id: string, notes: string) {
    this.evaluations = this.evaluations.map((e) => (e.id === id ? { ...e, notes } : e))
    this.saveMeta()
    this.emit()
  }

  /** Données brutes pour la sauvegarde / l'export. */
  exportObservations(): Observation[] {
    return [...this.obs.values()]
  }
}

function summary(b: ImportBatch, rej: Record<string, number>) {
  const r = Object.entries(rej).map(([k, v]) => `${v} ${k}`).join(', ')
  return `${b.counts.vendu_confirme} ventes confirmées · ${b.counts.disparu} disparues · ${b.counts.supprime} supprimées · ${b.counts.actif} actives${b.rejected ? ` · ${b.rejected} rejetées (${r})` : ''}`
}

export const isEmergingBrand = (r: NicheResult) => !!r.key.brand && !isMainstream(r.key.brand) && (r.flags.includes('emergente') || (r.fr.trend ?? 0) >= 0.3)
