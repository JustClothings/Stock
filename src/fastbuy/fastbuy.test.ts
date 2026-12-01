import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Product } from '../types'
import { DEFAULT_SETTINGS } from '../lib/defaults'
import { matchProfile, norm } from './criteria'
import { DEFAULT_FASTBUY, newProfile } from './defaults'
import { authHeuristics, costOf, prelimAnalysis } from './analysis'
import { FastBuyEngine } from './engine'
import { computeStats } from './metrics'
import { PriorityQueue } from './queue'
import { ReferenceCache } from './references'
import { listingFromShare, normalizeFeedItem, parseVintedUrl, validateFeedUrl } from './sources'
import type { AiAnalysis, FastBuySettings, Listing } from './types'

const listing = (over: Partial<Listing> = {}): Listing => ({
  key: 'vinted:1', itemId: '1', url: 'https://www.vinted.fr/items/1-sac-longchamp', title: 'Sac Longchamp Le Pliage cuir',
  description: 'Très peu porté, facture disponible', brand: 'Longchamp', model: 'Le Pliage', size: 'Unique', category: 'Sacs',
  condition: 'Très bon état', price: 40, photos: ['https://img/1.jpg', 'https://img/2.jpg', 'https://img/3.jpg'],
  source: 'flux:test', available: true, ...over,
})

const settings = (over: Partial<FastBuySettings> = {}): FastBuySettings => ({
  ...DEFAULT_FASTBUY,
  profiles: [{ ...newProfile('p1'), name: 'Longchamp', brands: ['longchamp'], maxPrice: 100, minProfit: 15, minMarginPct: 25 }],
  references: [{ id: 'r1', brand: 'Longchamp', model: 'Pliage', resalePrice: 110 }],
  ...over,
})

describe('critères', () => {
  it('ignore accents et casse, respecte prix max et mots exclus', () => {
    const p = { ...newProfile('x'), brands: ['LONGCHAMP'], categories: ['sacs'], maxPrice: 50, excludeKeywords: ['abîmé'] }
    expect(matchProfile(listing(), p).ok).toBe(true)
    expect(matchProfile(listing({ price: 60 }), p).failed).toContain('prix max')
    expect(matchProfile(listing({ description: 'un peu abime' }), p).failed).toContain('mot exclu')
    expect(norm('  Très   BON état ')).toBe('tres bon etat')
    expect(matchProfile(listing({ category: '', title: 'Sac Longchamp' }), p).ok).toBe(true)
  })
})

describe('sources', () => {
  it('extrait un lien Vinted partagé', () => {
    expect(parseVintedUrl('va voir https://www.vinted.fr/items/4821337-sac-longchamp-pliage?referrer=x')).toEqual({
      itemId: '4821337', url: 'https://www.vinted.fr/items/4821337-sac-longchamp-pliage', slugTitle: 'Sac longchamp pliage',
    })
    const l = listingFromShare({ text: 'Sac Longchamp 35 € https://www.vinted.fr/items/42-sac' })
    expect(l).toMatchObject({ key: 'vinted:42', price: 35, title: 'Sac Longchamp' })
  })
  it('refuse Vinted comme flux automatisé', () => {
    expect(validateFeedUrl('https://www.vinted.fr/api/v2/catalog/items')).toMatch(/pas une source/)
    expect(validateFeedUrl('https://mon-serveur.example/flux.json')).toBeNull()
    expect(validateFeedUrl('http://mon-serveur.example/flux.json')).toMatch(/HTTPS/)
  })
  it('normalise un élément de flux souple', () => {
    const l = normalizeFeedItem({ id: 9, url: 'https://www.vinted.fr/items/9-x', title: 'T', price: { amount: '12,5' }, photos: [{ url: 'https://p' }, 'http://insecure'], seller: { login: 'a', rating: 4.9, reviews: 10 }, is_sold: true }, 'f')!
    expect(l).toMatchObject({ key: 'vinted:9', price: 12.5, photos: ['https://p'], sellerRating: 4.9, available: false })
  })
})

describe('analyse préliminaire', () => {
  const refs = new ReferenceCache()
  beforeEach(() => refs.update([], settings().references))

  it('calcule coût total, marge et verdict opportunité', () => {
    const s = settings()
    expect(costOf(listing(), s)).toEqual({ price: 40, buyerProtection: 2.7, shipping: 3.5, total: 46.2 })
    const p = prelimAnalysis(listing(), s, refs, DEFAULT_SETTINGS.platforms)
    expect(p.refPrice).toBe(110)
    expect(p.profit).toBeCloseTo(63.8)
    expect(p.verdict).toBe('opportunite')
    expect(['urgente', 'haute']).toContain(p.priority)
  })
  it('signale les mots de contrefaçon (mot entier) et le prix anormalement bas', () => {
    const s = settings()
    expect(authHeuristics(listing({ title: 'Sac style Longchamp réplique' }), s, 110).score).toBeLessThan(50)
    expect(authHeuristics(listing({ title: 'Sac fakelove' }), s, null).risks.join()).not.toMatch(/Mots suspects/)
    const p = prelimAnalysis(listing({ title: 'Sac Longchamp copie 1:1', price: 15 }), s, refs, DEFAULT_SETTINGS.platforms)
    expect(p.verdict).toBe('risque')
  })
  it('utilise l’historique de ventes comme cache de références', () => {
    const sold = (name: string, price: number) => ({ name, brand: 'Lancel', status: 'vendu', salePrice: price }) as Product
    const c = new ReferenceCache()
    c.update([sold('Sac Lancel Premier Flirt noir', 90), sold('Lancel Premier Flirt rouge', 110), sold('Lancel ninon', 60)], [])
    expect(c.lookup(listing({ brand: 'Lancel', model: '', title: 'Lancel Premier Flirt bleu' }))?.price).toBe(100)
    expect(c.lookup(listing({ brand: 'Lancel', model: '', title: 'Lancel pochette' }))?.price).toBe(90)
  })
  it('hors critères quand la rentabilité est insuffisante', () => {
    const p = prelimAnalysis(listing({ price: 95 }), settings(), refs, DEFAULT_SETTINGS.platforms)
    expect(p.verdict).toBe('hors_criteres')
  })
})

describe('file prioritaire', () => {
  it('traite par priorité, déduplique et borne la concurrence', async () => {
    const order: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const q = new PriorityQueue(1)
    q.push({ key: 'bloque', priority: 0, enqueuedAt: 0, run: () => gate })
    for (const [k, p] of [['bas', 1], ['haut', 9], ['moyen', 5], ['haut', 2]] as const)
      q.push({ key: k, priority: p, enqueuedAt: 1, run: async () => void order.push(k) })
    expect(q.pending).toBe(3)
    expect(q.running).toBe(1)
    release()
    await new Promise((r) => setTimeout(r, 10))
    expect(order).toEqual(['haut', 'moyen', 'bas'])
  })
})

describe('moteur', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const ai = (over: Partial<AiAnalysis> = {}): AiAnalysis => ({
    depth: 'rapide', productName: 'Longchamp Le Pliage', brand: 'Longchamp', model: 'Le Pliage', category: 'Sacs', authenticityScore: 90,
    risks: [], positives: [], priceCoherence: 'bonne_affaire', resaleLow: 90, resaleHigh: 120, resaleEstimate: 110, confidence: 0.8,
    attentionNow: true, summary: '', checks: [], sellerQuestions: [], model_id: 'm', durationMs: 5, at: '', ...over,
  })

  const make = (analyze: () => Promise<AiAnalysis>, hasKey = true) => {
    const notify = vi.fn()
    const e = new FastBuyEngine({ analyze, notify, hasAiKey: () => hasKey, storage: null, poll: vi.fn() })
    e.updateSettings({ ...settings(), maxProcessingMs: 1000, notify: { ...DEFAULT_FASTBUY.notify, minPriority: 'basse' } })
    e.setContext([], DEFAULT_SETTINGS.platforms)
    return { e, notify }
  }

  it('met en attente les annonces reçues avant le chargement des ventes (cache de prix)', () => {
    const e = new FastBuyEngine({ analyze: () => new Promise(() => {}), notify: vi.fn(), hasAiKey: () => false, storage: null, poll: vi.fn() })
    e.updateSettings(settings())
    e.ingest([listing()])
    expect(e.getSnapshot().opps).toHaveLength(0)
    e.setContext([], DEFAULT_SETTINGS.platforms)
    expect(e.getSnapshot().opps[0].prelim.refPrice).toBe(110)
  })

  it('déduplique les annonces', () => {
    const { e } = make(() => new Promise(() => {}), false)
    expect(e.ingest([listing()]).added).toHaveLength(1)
    expect(e.ingest([listing()])).toMatchObject({ added: [], duplicates: 1 })
    expect(e.ingest([listing({ available: false })]).updated).toBe(1)
    expect(e.getSnapshot().opps[0].state).toBe('indisponible')
  })

  it('notifie au délai maximal si l’IA est lente, puis met à jour', async () => {
    let resolve!: (a: AiAnalysis) => void
    const { e, notify } = make(() => new Promise((r) => (resolve = r)))
    e.ingest([listing()])
    expect(notify).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(notify).toHaveBeenCalledTimes(1)
    const o = e.getSnapshot().opps[0]
    expect(o.timings.notifiedOnDeadline).toBe(true)
    resolve(ai({ authenticityScore: 10, risks: ['Logo incorrect'] }))
    await vi.advanceTimersByTimeAsync(0)
    expect(e.getSnapshot().opps[0].final.verdict).toBe('risque')
    expect(notify).toHaveBeenCalledTimes(2)
    expect(notify.mock.calls[1][2]).toBe(true) // mise à jour
    expect(e.getSnapshot().samples[0].withinDeadline).toBe(true)
  })

  it('notifie dès la fin de l’IA si elle est rapide', async () => {
    const { e, notify } = make(async () => ai())
    e.ingest([listing()])
    await vi.advanceTimersByTimeAsync(0)
    expect(notify).toHaveBeenCalledTimes(1)
    expect(e.getSnapshot().opps[0].timings.notifiedOnDeadline).toBe(false)
    expect(e.getSnapshot().opps[0].ai?.authenticityScore).toBe(90)
  })

  it('la validation renvoie uniquement l’URL officielle, jamais pour une démo', () => {
    const { e } = make(() => new Promise(() => {}), false)
    e.ingest([listing(), listing({ key: 'demo:1', url: 'https://www.vinted.fr/items/2', demo: true })])
    expect(e.validatePurchase('vinted:1')).toBe('https://www.vinted.fr/items/1-sac-longchamp')
    expect(e.getSnapshot().opps.find((o) => o.key === 'vinted:1')?.state).toBe('redirige')
    expect(e.validatePurchase('demo:1')).toBeNull()
  })
})

describe('métriques', () => {
  it('calcule p50/p95 et le respect du délai', () => {
    const s = computeStats([1, 2, 3, 4, 100].map((n, i) => ({ key: String(i), at: 0, prelimMs: 0.1, toNotifyMs: n * 10, withinDeadline: n < 100 })))
    expect(s.toNotify.p50).toBe(30)
    expect(s.toNotify.p95).toBe(1000)
    expect(s.withinDeadlinePct).toBe(0.8)
  })
})
