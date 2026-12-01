import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../lib/defaults'
import { autoMapping, importRecords, mapRecord, parseCsv, SOURCE_PRESETS, toIso, toNumber, validateApiUrl } from './connectors'
import { discoverNiches, isMainstream, makeKey, stem, tokenize } from './discovery'
import { DEFAULT_NICHE, NicheEngine } from './engine'
import { maxBuyPrice } from './buying'
import { evaluatePredictions, snapshotPredictions, spearman, suggestWeights } from './learning'
import { countScore, declaredConditionScore, pixelMetrics, presentationScore } from './photos'
import { buildIndex, DEFAULT_WEIGHTS, evaluateNiche, nicheObservations, profitability } from './scoring'
import { DAY, detectDisappearances, marketStats, mergeObs, priceStats, quantile } from './stats'
import type { DataSource, Observation } from './types'

// Jeu de test SYNTHÉTIQUE (fixtures de tests unitaires uniquement — jamais affiché dans l'app).
const NOW = Date.parse('2026-12-01T12:00:00Z')
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString()
let n = 0
const ob = (over: Partial<Observation> = {}): Observation => ({
  id: `t:FR:${++n}`, provider: 'test', batchId: 'b', market: 'FR', itemId: String(n), url: '', title: 'Gourde inox isotherme 750ml',
  brand: '', category: 'Gourdes & thermos', subcategory: '', condition: 'Très bon état', size: '', price: 12, status: 'vendu_confirme',
  listedAt: iso(10), statusAt: iso(5), photos: [], ...over,
})
const confirmedSrc = (over: Partial<DataSource> = {}): DataSource => ({ ...SOURCE_PRESETS.json_api(), termsAccepted: true, mapping: autoMapping(['id', 'title', 'price', 'status', 'sold_at', 'created_at', 'market', 'category']), ...over })

describe('statistiques', () => {
  it('quartiles R-7 et résumé de prix', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5)
    expect(priceStats([10, 20, 30, 40, 50])).toEqual({ n: 5, min: 10, q1: 20, median: 30, q3: 40, max: 50 })
    expect(priceStats([])).toBeNull()
  })

  it('ne compte jamais une disparition comme une vente', () => {
    const obs = [
      ob({ statusAt: iso(2) }), ob({ statusAt: iso(20) }), ob({ statusAt: iso(80) }),
      ob({ status: 'disparu', statusAt: iso(3) }), ob({ status: 'supprime', statusAt: iso(4) }),
      ob({ status: 'actif', statusAt: iso(1), price: 6 }), ob({ status: 'actif', statusAt: iso(40) }),
    ]
    const s = marketStats(obs, 'FR', NOW)
    expect([s.sold7, s.sold30, s.sold90]).toEqual([1, 2, 3])
    expect(s.disappeared30).toBe(1)
    expect(s.deleted30).toBe(1)
    expect(s.active).toBe(1) // l'annonce vue il y a 40 j n'est plus « disponible »
    expect(s.soldPrice?.n).toBe(3)
    expect(s.medianDaysToSell).toBe(8) // seule la vente avec mise en ligne antérieure est mesurable
  })

  it('tendance seulement si 60 jours couverts', () => {
    const short = [ob({ statusAt: iso(1) }), ob({ statusAt: iso(2) }), ob({ statusAt: iso(3) }), ob({ statusAt: iso(4) })]
    expect(marketStats(short, 'FR', NOW).trend).toBeNull()
    const long = [...short, ob({ statusAt: iso(45), listedAt: iso(70) }), ob({ statusAt: iso(50) })]
    expect(marketStats(long, 'FR', NOW).trend).toBe(1) // 4 ventes vs 2
  })

  it('fusion : une vente confirmée n’est jamais rétrogradée ; disparitions entre deux instantanés', () => {
    const sold = ob({ id: 'x', statusAt: iso(5) })
    expect(mergeObs(sold, { ...sold, status: 'actif', statusAt: iso(1) }).status).toBe('vendu_confirme')
    const a = ob({ id: 'a', status: 'actif', statusAt: iso(20) })
    const b = ob({ id: 'b', status: 'actif', statusAt: iso(20) })
    const gone = detectDisappearances([a, b], [{ ...a, statusAt: iso(1) }], iso(1), 'b2')
    expect(gone.map((g) => [g.id, g.status])).toEqual([['b', 'disparu']])
  })
})

describe('connecteurs', () => {
  it('CSV avec ; guillemets et nombres français', () => {
    const rows = parseCsv('﻿id;titre;prix\n1;"Sac ""cuir"";\nbandoulière";12,50\n2;Gourde;1.234,5\n')
    expect(rows).toEqual([{ id: '1', titre: 'Sac "cuir";\nbandoulière', prix: '12,50' }, { id: '2', titre: 'Gourde', prix: '1.234,5' }])
    expect(toNumber('1.234,5')).toBe(1234.5)
    expect(toNumber({ amount: '9,9' })).toBe(9.9)
    expect(toIso('03/11/2026')).toBe('2026-11-03T12:00:00.000Z')
    expect(autoMapping(['Titre', 'Marque', 'Prix', 'date_vente'])).toMatchObject({ title: 'Titre', brand: 'Marque', price: 'Prix', soldAt: 'date_vente' })
  })

  it('une « vente » d’une source non vérifiée devient une disparition', () => {
    const raw = { id: '7', title: 'Mousqueton', price: '8', status: 'sold', sold_at: iso(3) }
    const r1 = mapRecord(raw, confirmedSrc({ soldConfirmed: false }), 'b', iso(0))
    const r2 = mapRecord(raw, confirmedSrc({ soldConfirmed: true }), 'b', iso(0))
    expect(r1.ok && r1.obs.status).toBe('disparu')
    expect(r2.ok && r2.obs.status).toBe('vendu_confirme')
  })

  it('rejette sans inventer : statut inconnu, devise étrangère, prix ou date manquants', () => {
    const src = confirmedSrc({ soldConfirmed: true, mapping: { ...autoMapping(['id', 'title', 'price', 'status', 'sold_at']), currency: 'currency' } })
    const out = importRecords([
      { id: '1', price: '5', status: 'favori' },
      { id: '2', price: '5', status: 'sold', sold_at: iso(2), currency: 'GBP' },
      { id: '3', status: 'sold', sold_at: iso(2) },
      { id: '4', price: '5', status: 'sold' },
      { id: '5', price: '5', status: 'sold', sold_at: iso(2) },
    ], src)
    expect(out.observations).toHaveLength(1)
    expect(out.batch.rejected).toBe(4)
    expect(Object.keys(out.rejectReasons).length).toBe(4)
  })

  it('refuse Vinted comme source API', () => {
    expect(validateApiUrl('https://www.vinted.fr/api/v2/catalog/items?search_text={query}')).toMatch(/pas une source autorisée/)
    expect(validateApiUrl('https://api.fournisseur.example/sold?q={query}&m={market}')).toBeNull()
  })
})

describe('découverte de niches', () => {
  it('fait émerger un type de produit sans liste de marques', () => {
    const obs = [
      ...Array.from({ length: 6 }, (_, i) => ob({ title: `Gourde inox ${['Klean', 'Sigg', 'Laken', 'Thermos', '', 'Qwetch'][i]} 500ml` })),
      ...Array.from({ length: 5 }, () => ob({ title: 'Thermos café voyage', category: 'Gourdes & thermos' })),
      ob({ title: 'Sweat Nike', category: 'Pulls & sweats' }),
    ]
    const keys = discoverNiches(obs, { minSold: 4, maxNiches: 50, ignoreTerms: [] })
    const labels = keys.map((k) => k.label.toLowerCase())
    // « gourde » et « inox » recouvrent les mêmes ventes : une seule niche fusionnée
    expect(labels).toContain('gourde inox')
    expect(labels.filter((l) => l.includes('inox'))).toHaveLength(1)
    expect(labels.some((l) => l.startsWith('thermo'))).toBe(true)
    expect(labels).not.toContain('sweat')
    expect(tokenize('Lot de 2 T-shirts NOIRS taille M')).toEqual(['shirts'])
    expect(['inox', 'bijoux', 'chapeaux', 'bocaux', 'sacs', 'dress'].map(stem)).toEqual(['inox', 'bijou', 'chapeau', 'bocal', 'sac', 'dress'])
  })
  it('marques connues vs émergentes', () => {
    expect(isMainstream('The North Face')).toBe(true)
    expect(isMainstream('Klean Kanteen')).toBe(false)
  })
})

describe('rentabilité et score', () => {
  const platforms = DEFAULT_SETTINGS.platforms
  it('bénéfice net prudent = Q1 vendu − achat − frais − préparation', () => {
    const sold = Array.from({ length: 12 }, (_, i) => ob({ price: 20 + i, statusAt: iso(1 + i * 2) }))
    const active = Array.from({ length: 6 }, (_, i) => ob({ status: 'actif', price: 5 + i, statusAt: iso(1) }))
    const fr = marketStats([...sold, ...active], 'FR', NOW)
    const p = profitability(fr, DEFAULT_NICHE, platforms)
    expect(p.resalePrudent).toBe(22.75)
    expect(p.buyPrice).toBe(6.25)
    // 22.75 − (6.25 + 5 % × 6.25 + 0.70 + 3.50) − 0 (Vinted) − 1 (préparation)
    expect(p.net).toBe(r(22.75 - (6.25 + 0.3125 + 0.7 + 3.5) - 1))
  })

  it('pépite vs saturée, score distinct de la confiance', () => {
    const good = [
      ...Array.from({ length: 30 }, (_, i) => ob({ price: 25 + (i % 5), statusAt: iso(1 + (i % 28)), listedAt: iso(4 + (i % 28)) })),
      ...Array.from({ length: 8 }, (_, i) => ob({ price: 25, statusAt: iso(31 + i * 3), listedAt: iso(35 + i * 3) })),
      ...Array.from({ length: 10 }, (_, i) => ob({ status: 'actif', price: 6 + i, statusAt: iso(1) })),
    ]
    const r1 = evaluateNiche(makeKey('Gourdes & thermos', ['gourde'], '', 'decouverte'), good, DEFAULT_NICHE, platforms, new Map(), NOW)
    expect(r1.flags).toContain('pepite')
    expect(r1.score).toBeGreaterThan(65)
    expect(r1.confidence).toBeLessThanOrEqual(1)

    const sat = [...good.slice(0, 10), ...Array.from({ length: 80 }, () => ob({ status: 'actif', price: 24, statusAt: iso(1) }))]
    const r2 = evaluateNiche(makeKey('Gourdes & thermos', ['gourde'], '', 'decouverte'), sat, DEFAULT_NICHE, platforms, new Map(), NOW)
    expect(r2.flags).toContain('saturee')
    expect(r2.flags).not.toContain('pepite')
  })

  it('échantillon faible signalé et jamais classé pépite', () => {
    const r1 = evaluateNiche(makeKey('', ['gourde'], '', 'decouverte'), [ob(), ob(), ob()], DEFAULT_NICHE, DEFAULT_SETTINGS.platforms, new Map(), NOW)
    expect(r1.flags).toEqual(['echantillon_faible'])
    expect(r1.profit.resalePrudent).not.toBeNull()
  })
})

describe('apprentissage', () => {
  it('corrélation de rang et poids bornés', () => {
    expect(spearman([1, 2, 3, 4, 5], [10, 20, 30, 40, 50])).toBe(1)
    expect(spearman([1, 2, 3, 4, 5], [5, 4, 3, 2, 1])).toBe(-1)
    expect(spearman([1, 2], [1, 2])).toBeNull()
    const w = suggestWeights(DEFAULT_WEIGHTS, { demand: 0.8, margin: -0.9 }, 12)!
    expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(99)
    expect(w.demand).toBeGreaterThan(DEFAULT_WEIGHTS.demand)
    expect(suggestWeights(DEFAULT_WEIGHTS, {}, 3)).toBeNull()
  })

  it('compare la prédiction aux ventes confirmées des 30 jours suivants', () => {
    const past = NOW - 40 * DAY
    const key = makeKey('Gourdes & thermos', ['gourde'], '', 'decouverte')
    const obs = [ob({ statusAt: iso(50) }), ...Array.from({ length: 4 }, (_, i) => ob({ statusAt: iso(30 - i), price: 20 }))]
    const res = evaluateNiche(key, obs.slice(0, 1), DEFAULT_NICHE, DEFAULT_SETTINGS.platforms, new Map(), past)
    const preds = snapshotPredictions([res], new Date(past).toISOString())
    const ev = evaluatePredictions(preds, () => obs, NOW - 3 * DAY, new Map(), NOW)!
    expect(ev.n).toBe(1)
    expect(ev.maeSales).toBe(3) // prévu 1, observé 4
    // pas évaluable si les données ne couvrent pas les 30 jours suivants
    expect(evaluatePredictions(preds, () => obs, past + 5 * DAY, new Map(), NOW)).toBeNull()
  })
})

describe('photos', () => {
  it('mesures de pixels : image uniforme floue, damier net', () => {
    const w = 16, h = 16
    const flat = new Array(w * h * 4).fill(128)
    const check = Array.from({ length: w * h * 4 }, (_, i) => { const p = i >> 2; return ((p % w) + Math.floor(p / w)) % 2 ? 255 : 0 })
    expect(pixelMetrics(flat, w, h).sharpness).toBe(0)
    expect(pixelMetrics(check, w, h).sharpness).toBeGreaterThan(1)
    expect(pixelMetrics(flat, w, h).brightness).toBeCloseTo(0.5, 1)
    expect(countScore(1)).toBe(25)
    expect(presentationScore(null, 5)).toBe(100)
    expect(declaredConditionScore('Neuf avec étiquette')).toBe(95)
    expect(declaredConditionScore('')).toBeNull()
  })
})

describe('moteur', () => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }

  it('import de fichier, tes ventes comptées comme confirmées, suppression d’un lot', () => {
    const e = new NicheEngine({ storage: mem(), idb: false, now: () => NOW })
    const src = e.addSource('plott')
    e.updateSource({ ...src, termsAccepted: true, mapping: autoMapping(['id', 'title', 'price', 'category']) })
    const csv = 'id,title,price,category\n1,Gourde inox,8,Gourdes & thermos\n2,Gourde inox bleue,9,Gourdes & thermos\n3,Sans prix,,Gourdes & thermos'
    const { batch } = e.importFile(src.id, 'plott.csv', csv, { snapshotAt: iso(1) })
    expect(batch.counts).toMatchObject({ actif: 2, vendu_confirme: 0 })
    expect(batch.rejected).toBe(1)
    e.setContext([{ id: 'p1', sku: '', listPrice: 0, purchaseSource: '', salePlatform: 'Vinted', shippingCost: 0, platformFees: 0, notes: '', createdAt: '', name: 'Gourde inox', brand: '', category: 'Gourdes & thermos', size: '', condition: '', photo: '', purchasePrice: 3, purchaseFees: 0, purchaseDate: '2026-11-01', listedDate: '', status: 'vendu', salePrice: 18, saleDate: '2026-11-20', listedPlatforms: [] }], DEFAULT_SETTINGS.platforms)
    const s = e.getSnapshot()
    expect(s.statusCounts).toMatchObject({ actif: 2, vendu_confirme: 1 })
    e.deleteBatch(batch.id)
    expect(e.getSnapshot().statusCounts.actif).toBe(0)
  })

  it('exploration API : respecte les conditions, refuse Vinted, compte les erreurs', async () => {
    const calls: string[] = []
    const fetcher = (async (url: string) => {
      calls.push(url)
      return new Response(JSON.stringify({ data: { items: [{ id: calls.length, title: 'Mousqueton inox', price: 4, status: 'sold', sold_at: iso(2) }] } }), { status: 200 })
    }) as typeof fetch
    const e = new NicheEngine({ storage: mem(), idb: false, now: () => NOW, fetcher, sleep: async () => {} })
    const src = e.addSource('comps')
    e.updateSettings({ ...e.getSnapshot().settings, exploreQueries: ['mousqueton', 'boussole'], exploreMarkets: ['FR', 'DE'] })
    await expect(e.runExploration()).rejects.toThrow(/Aucune source/)
    e.updateSource({ ...e.getSnapshot().settings.sources.find((x) => x.id === src.id)!, termsAccepted: true, soldConfirmed: true, itemsPath: 'data.items', urlTemplate: 'https://api.fournisseur.example/sold?q={query}&country={market}' })
    await e.runExploration()
    const s = e.getSnapshot()
    expect(calls).toHaveLength(4)
    expect(calls[0]).toBe('https://api.fournisseur.example/sold?q=mousqueton&country=FR')
    expect(s.statusCounts.vendu_confirme).toBe(4)
    expect(s.marketCounts).toMatchObject({ FR: 2, DE: 2 })
    expect(s.explore).toMatchObject({ running: false, done: 4, added: 4 })

    e.updateSource({ ...s.settings.sources[0], urlTemplate: 'https://www.vinted.fr/api/v2/catalog/items?q={query}' })
    await e.runExploration()
    expect(calls).toHaveLength(4)
    expect(e.getSnapshot().explore.errors[0]).toMatch(/pas une source autorisée/)
  })

  it('niches suivies et indexées par catégorie', () => {
    const obs = [ob({ title: 'Lampe frontale Petzl', category: 'Lampes frontales' }), ob({ title: 'Lampe de bureau', category: 'Luminaires' })]
    const ix = buildIndex(obs, [])
    expect(nicheObservations(ix, makeKey('Lampes frontales', ['lampe'], '', 'suivie'))).toHaveLength(1)
    expect(nicheObservations(ix, makeKey('', ['lampe'], '', 'suivie'))).toHaveLength(2)
  })
})

const r = (x: number) => Math.round(x * 100) / 100

describe('achat', () => {
  it('prix d’achat max : garde la marge et le bénéfice minimum', () => {
    const s = { ...DEFAULT_NICHE, minMarginPct: 60, minNet: 8, buyerProtectionPct: 5, buyerProtectionFixed: 0.7, buyShipping: 3.5, prepCost: 1, sellerShipping: 0 }
    const b = maxBuyPrice(30, 0, s)!
    const cost = b * 1.05 + 0.7 + 3.5
    const net = 30 - cost - 1
    expect(net).toBeGreaterThanOrEqual(8)
    expect(net / cost).toBeGreaterThanOrEqual(0.6)
    expect(maxBuyPrice(30, 0, s)! + 0.5).toBeGreaterThan(b) // arrondi 0,50 €
    expect(maxBuyPrice(5, 0, s)).toBe(0)
    expect(maxBuyPrice(null, 0, s)).toBeNull()
  })

  it('où acheter : marché étranger moins cher, tactiques mesurées', () => {
    const obs = [
      ...Array.from({ length: 10 }, (_, i) => ob({ price: 30 + i, statusAt: iso(2 + i) })),
      ...Array.from({ length: 6 }, (_, i) => ob({ status: 'actif', price: 20 + i, statusAt: iso(1), listedAt: iso(45), photos: ['https://a'] })),
      ...Array.from({ length: 6 }, (_, i) => ob({ id: `de${i}`, market: 'DE', status: 'actif', price: 9 + i, statusAt: iso(1) })),
    ]
    const r = evaluateNiche(makeKey('Gourdes & thermos', ['gourde'], '', 'decouverte'), obs, DEFAULT_NICHE, DEFAULT_SETTINGS.platforms, new Map(), NOW)
    expect(r.channels[0].label).toBe('Allemagne')
    expect(r.tactics.map((t) => t.id)).toEqual(expect.arrayContaining(['offre', 'anciennes', 'peu_photos', 'marche']))
    expect(r.maxBuy).not.toBeNull()
  })

  it('signaux d’avance : hausse à l’étranger avant la France', () => {
    const de = [...Array.from({ length: 8 }, (_, i) => ob({ id: `d${i}`, market: 'DE', statusAt: iso(1 + i * 3), listedAt: iso(70) })), ...Array.from({ length: 2 }, (_, i) => ob({ id: `e${i}`, market: 'DE', statusAt: iso(40 + i) }))]
    const fr = Array.from({ length: 6 }, (_, i) => ob({ statusAt: iso(5 + i * 10), listedAt: iso(80) }))
    const r = evaluateNiche(makeKey('Gourdes & thermos', ['gourde'], '', 'decouverte'), [...de, ...fr], DEFAULT_NICHE, DEFAULT_SETTINGS.platforms, new Map(), NOW)
    expect(r.lead.foreignLead).toMatch(/Allemagne/)
    expect(r.lead.score).toBeGreaterThan(0)
  })
})

describe('modèles CSV du MVP Niche Hunter (ventes / annonces)', () => {
  const sales = `source,source_record_id,product_name,brand,model,category,country,currency,price,sale_date,condition,verified,evidence_note
user_export,example-001,Example sneaker,ExampleBrand,Model X,Sneakers,FR,EUR,35.00,2026-11-20,very_good,false,Replace with a genuine documented sale
user_export,example-002,Gourde inox,Klean,TKWide,Gourdes,FR,EUR,18.00,2026-11-21,very_good,true,Capture de la transaction`
  const listings = `source,source_record_id,product_name,brand,model,category,country,currency,asking_price,observed_date,status,condition
manual_observation,listing-001,Example sneaker,ExampleBrand,Model X,Sneakers,FR,EUR,29.00,2026-11-20,active,very_good`
  const imp = (csv: string) => { const rows = parseCsv(csv); const src = { ...SOURCE_PRESETS.fichier(), termsAccepted: true, mapping: autoMapping(Object.keys(rows[0])) }; return importRecords(rows, src, 'mvp', iso(0)) }
  it('seules les ventes verified=true sont confirmées', () => {
    const out = imp(sales)
    expect(out.batch.counts).toMatchObject({ vendu_confirme: 1, disparu: 1 })
    const ok = out.observations.find((o) => o.status === 'vendu_confirme')!
    expect(ok).toMatchObject({ itemId: 'example-002', title: 'Gourde inox TKWide', price: 18, market: 'FR' })
  })
  it('annonces : prix demandé, date d’observation, statut', () => {
    const out = imp(listings)
    expect(out.observations[0]).toMatchObject({ status: 'actif', price: 29, itemId: 'listing-001', statusAt: '2026-11-20T00:00:00.000Z', platform: undefined })
  })
})
