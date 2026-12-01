// Module NICHE HUNTER AI — types partagés.
// Règle d'or : chaque chiffre affiché provient d'une observation importée d'une source identifiée.
// Rien n'est inventé : sans donnée, l'interface affiche « non mesuré ».

/** Statut d'une observation. Seul `vendu_confirme` compte comme une vente. */
export type ObsStatus = 'vendu_confirme' | 'disparu' | 'supprime' | 'actif'
export const OBS_STATUS_LABELS: Record<ObsStatus, string> = {
  vendu_confirme: 'Vente confirmée',
  disparu: 'Annonce disparue (vente non prouvée)',
  supprime: 'Annonce supprimée',
  actif: 'Annonce active',
}

export const MARKETS = ['FR', 'DE', 'IT', 'ES', 'NL', 'BE', 'PL', 'PT', 'AT', 'LU', 'CZ', 'LT', 'SK', 'HU', 'RO', 'SE', 'FI', 'DK', 'IE', 'GR', 'HR', 'UK'] as const
export type Market = (typeof MARKETS)[number]
export const MARKET_LABELS: Record<string, string> = {
  FR: 'France', DE: 'Allemagne', IT: 'Italie', ES: 'Espagne', NL: 'Pays-Bas', BE: 'Belgique', PL: 'Pologne', PT: 'Portugal',
  AT: 'Autriche', LU: 'Luxembourg', CZ: 'Tchéquie', LT: 'Lituanie', SK: 'Slovaquie', HU: 'Hongrie', RO: 'Roumanie',
  SE: 'Suède', FI: 'Finlande', DK: 'Danemark', IE: 'Irlande', GR: 'Grèce', HR: 'Croatie', UK: 'Royaume-Uni',
}

/** Une observation = une annonce vue par une source, avec son statut et ses dates. */
export interface Observation {
  /** identifiant stable : `${provider}:${market}:${itemId}` */
  id: string
  provider: string
  /** lot d'import (traçabilité, suppression d'un import) */
  batchId: string
  market: string
  itemId: string
  url: string
  title: string
  brand: string
  category: string
  subcategory: string
  condition: string
  size: string
  /** prix en euros (affiché si actif, prix de vente si vendu_confirme) */
  price: number
  status: ObsStatus
  /** date de mise en ligne (ISO), si connue */
  listedAt?: string
  /** date du statut : date de vente, de disparition, ou dernière observation pour une annonce active */
  statusAt: string
  photos: string[]
  /** nombre de favoris : jamais utilisé comme signal de vente, seulement affiché à part */
  favourites?: number
  /** prix d'achat réel quand la source est ton propre historique */
  purchasePrice?: number
  /** plateforme où l'annonce a été observée (Vinted, Leboncoin, eBay…) si la source la fournit */
  platform?: string
}

export type ProviderKind = 'comps' | 'plott' | 'json_api' | 'fichier' | 'mes_ventes'

export interface DataSource {
  id: string
  name: string
  kind: ProviderKind
  enabled: boolean
  /** API : modèle d'URL. Variables : {query} {market} {category} {days} */
  urlTemplate: string
  /** en-tête d'authentification (ex. « Authorization » ou « X-API-Key ») ; la valeur est stockée à part, hors sauvegardes */
  authHeader: string
  authPrefix: string
  /** chemin du tableau de résultats dans la réponse JSON (ex. « data.items »), vide = racine */
  itemsPath: string
  /** correspondance champ interne → champ du fournisseur (chemin pointé) */
  mapping: Partial<Record<MappableField, string>>
  /** valeur du fournisseur → statut interne. Une valeur absente de cette table n'est JAMAIS une vente. */
  statusMap: Record<string, ObsStatus>
  /** statut quand le fournisseur ne donne aucun champ statut (ex. jeu d'annonces actives) */
  defaultStatus: ObsStatus | 'ignorer'
  /** l'utilisateur a vérifié que le fournisseur observe réellement la vente (badge « Vendu », transaction)
   *  et ne la déduit pas d'une disparition. Sinon, toute « vente » du fournisseur est rangée en `disparu`. */
  soldConfirmed: boolean
  defaultMarket: string
  /** délai minimum entre deux requêtes (respect des limites du fournisseur) */
  minDelayMs: number
  maxRequestsPerRun: number
  /** conditions d'utilisation acceptées par l'utilisateur pour ce fournisseur */
  termsAccepted: boolean
  notes: string
  lastRunAt?: string
  lastRunSummary?: string
}

export const MAPPABLE_FIELDS = ['itemId', 'url', 'title', 'brand', 'category', 'subcategory', 'condition', 'size', 'price', 'currency', 'status', 'listedAt', 'soldAt', 'lastSeenAt', 'market', 'photos', 'photoCount', 'favourites', 'platform', 'model', 'verified'] as const
export type MappableField = (typeof MAPPABLE_FIELDS)[number]

export interface ImportBatch {
  id: string
  sourceId: string
  sourceName: string
  at: string
  /** période couverte par les observations du lot */
  from: string | null
  to: string | null
  counts: Record<ObsStatus, number>
  rejected: number
  query?: string
}

/** Clé d'une niche : catégorie + type de produit (+ marque optionnelle). */
export interface NicheKey {
  id: string
  label: string
  category: string
  /** mots-clés qui définissent le type de produit (ex. ['gourde', 'inox']) */
  terms: string[]
  brand: string
  /** comment la niche a été trouvée */
  origin: 'decouverte' | 'marque' | 'categorie' | 'suivie' | 'hypothese_ia'
}

export interface PriceStats {
  n: number
  min: number
  q1: number
  median: number
  q3: number
  max: number
}

export interface Coverage {
  from: string | null
  to: string | null
  days: number
}

export interface MarketStats {
  market: string
  sold7: number
  sold30: number
  sold90: number
  soldTotal: number
  disappeared30: number
  deleted30: number
  active: number
  soldPrice: PriceStats | null
  activePrice: PriceStats | null
  medianDaysToSell: number | null
  daysToSellN: number
  /** ventes 30 j vs 30 j précédents : (a - b) / max(b, 1) ; null si couverture insuffisante */
  trend: number | null
  coverage: Coverage
  sellers?: number
  favouritesMedian: number | null
  lastUpdate: string | null
}

export interface ScoreParts {
  demand: number
  speed: number
  margin: number
  competition: number
  reliability: number
  quality: number
}
export type Weights = ScoreParts

export interface Profitability {
  /** prix de revente prudent = 1er quartile des ventes confirmées */
  resalePrudent: number | null
  /** prix d'achat visé = 1er quartile des annonces actives (sinon P10 des ventes) */
  buyPrice: number | null
  buySource: string
  fees: number
  prep: number
  shipping: number
  net: number | null
  marginPct: number | null
}

export interface NicheResult {
  key: NicheKey
  fr: MarketStats
  markets: MarketStats[]
  profit: Profitability
  parts: ScoreParts
  score: number
  /** confiance statistique 0-1 — distincte du score */
  confidence: number
  /** mois d'offre = annonces actives / ventes 30 j */
  supplyMonths: number | null
  photo: { product: number | null; presentation: number | null; n: number }
  /** prix d'achat maximum (protection acheteur incluse) pour garder ta marge et ton bénéfice minimum */
  maxBuy: number | null
  channels: BuyChannel[]
  tactics: Tactic[]
  lead: LeadSignals
  flags: NicheFlag[]
  reasons: string[]
  warnings: string[]
  firstSeen: string | null
  computedAt: string
}

/** Où acheter : un canal (marché ou plateforme) comparé au prix de revente prudent en France. */
export interface BuyChannel {
  label: string
  kind: 'marche' | 'plateforme'
  /** 1er quartile des annonces actives observées sur ce canal */
  activeQ1: number | null
  activeN: number
  /** 1er quartile des ventes confirmées sur ce canal */
  soldQ1: number | null
  soldN: number
  /** marge brute vs revente prudente FR (hors port international / frais) */
  gap: number | null
}

/** Comment acheter moins cher : tactique mesurée sur les données (jamais une promesse). */
export interface Tactic {
  id: 'offre' | 'anciennes' | 'sans_marque' | 'peu_photos' | 'lots' | 'saison' | 'marche' | 'plateforme'
  title: string
  detail: string
  /** économie médiane observée vs le prix médian des annonces actives, en % (null si non mesurable) */
  savingPct: number | null
  n: number
}

/** Signaux d'avance (France) : indices précoces, à confirmer — pas des prévisions certaines. */
export interface LeadSignals {
  /** ventes 7 j vs rythme hebdomadaire des 23 jours précédents (1 = stable) */
  acceleration: number | null
  /** prix vendu médian 30 j vs 31-90 j, en % */
  priceMomentum: number | null
  /** nouvelles annonces 30 j vs 30 j précédents, en % */
  supplyGrowth: number | null
  /** marché étranger en forte hausse alors que la France ne l'est pas encore */
  foreignLead: string | null
  score: number
  notes: string[]
}

export type NicheFlag = 'avance' | 'pepite' | 'emergente' | 'forte_demande' | 'faible_concurrence' | 'sous_evaluee' | 'a_eviter' | 'saturee' | 'echantillon_faible'
export const FLAG_LABELS: Record<NicheFlag, string> = {
  avance: 'Longueur d’avance',
  pepite: 'Pépite',
  emergente: 'Émergente',
  forte_demande: 'Forte demande',
  faible_concurrence: 'Faible concurrence',
  sous_evaluee: 'Sous-évaluée',
  a_eviter: 'À éviter',
  saturee: 'Saturée',
  echantillon_faible: 'Échantillon faible',
}

export interface PhotoScore {
  obsId: string
  at: string
  count: number
  measured: number
  brightness: number | null
  sharpness: number | null
  contrast: number | null
  resolution: number | null
  presentation: number | null
  /** score produit (état visuel) — IA, sinon dérivé de l'état déclaré */
  product: number | null
  productSource: 'ia' | 'etat_declare' | 'aucun'
  visibleDefects: string[]
  missingDetails: string[]
  error?: string
}

export interface Prediction {
  key: NicheKey
  at: string
  supplyMonths: number | null
  flags: NicheFlag[]
  score: number
  sold30: number
  medianPrice: number | null
  net: number | null
  parts: ScoreParts
}

export interface Evaluation {
  id: string
  at: string
  /** date des prédictions évaluées */
  predictedAt: string
  /** prédictions évaluées (faites il y a ≥ 30 jours) */
  n: number
  maeSales: number | null
  mapePrice: number | null
  /** part des niches à score ≥ 60 qui ont réellement eu ≥ N ventes confirmées */
  hitRate: number | null
  /** corrélation (Spearman) score prédit ↔ ventes observées */
  rankCorr: number | null
  componentCorr: Partial<Record<keyof ScoreParts, number | null>>
  suggestedWeights: Weights | null
  saturated: string[]
  rising: string[]
  notes: string
}

export interface HumanReview {
  nicheId: string
  label: string
  verdict: 'validee' | 'rejetee' | 'a_surveiller'
  /** résultat réel de tes propres achats dans cette niche, si connu */
  note: string
  at: string
}

export interface NicheSettings {
  sources: DataSource[]
  weights: Weights
  /** frais de préparation par article (nettoyage, emballage…) */
  prepCost: number
  /** port payé par le vendeur, si applicable */
  sellerShipping: number
  /** protection acheteur payée à l'achat (Vinted) */
  buyerProtectionPct: number
  buyerProtectionFixed: number
  buyShipping: number
  resalePlatform: string
  /** taille minimale d'échantillon (ventes confirmées 90 j) pour classer une niche */
  minSample: number
  maxBuyPrice: number
  minNet: number
  minMarginPct: number
  /** mots à ignorer dans la découverte (stop words supplémentaires) */
  ignoreTerms: string[]
  /** recherches lancées sur les fournisseurs API lors de l'exploration */
  exploreQueries: string[]
  exploreMarkets: string[]
  followed: NicheKey[]
  lastExploreAt?: string
  lastMonthlyAt?: string
}
