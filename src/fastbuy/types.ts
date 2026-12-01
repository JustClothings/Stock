// Module VINTED AI FAST BUY — types partagés.
// Aucun type ici ne contient (ni ne contiendra) de donnée bancaire : le paiement se fait uniquement sur Vinted.

export type Priority = 'urgente' | 'haute' | 'normale' | 'basse'
export const PRIORITY_ORDER: Priority[] = ['urgente', 'haute', 'normale', 'basse']
export const PRIORITY_LABELS: Record<Priority, string> = { urgente: 'Urgente', haute: 'Haute', normale: 'Normale', basse: 'Basse' }
export const priorityRank = (p: Priority) => PRIORITY_ORDER.length - PRIORITY_ORDER.indexOf(p) // urgente = 4

/** opportunite : rentable et pas de signal de contrefaçon · a_verifier : critères OK mais données incomplètes
 *  risque : signaux de contrefaçon · hors_criteres : ne correspond à aucune recherche */
export type Verdict = 'opportunite' | 'a_verifier' | 'risque' | 'hors_criteres'
export const VERDICT_LABELS: Record<Verdict, string> = {
  opportunite: 'Opportunité',
  a_verifier: 'À vérifier',
  risque: 'Risque contrefaçon',
  hors_criteres: 'Hors critères',
}

export type OppState = 'actif' | 'ecarte' | 'redirige' | 'achete' | 'non_achete' | 'indisponible' | 'expire'
export const STATE_LABELS: Record<OppState, string> = {
  actif: 'Active',
  ecarte: 'Écartée',
  redirige: 'Redirigé vers Vinted',
  achete: 'Achetée',
  non_achete: 'Pas achetée',
  indisponible: 'Vendue / indisponible',
  expire: 'Expirée',
}

export interface Listing {
  /** clé de déduplication, ex. « vinted:4821337 » */
  key: string
  itemId: string
  url: string
  title: string
  description: string
  brand: string
  model: string
  size: string
  category: string
  condition: string
  /** prix de l'article affiché par le vendeur */
  price: number
  /** frais de port connus (sinon valeur par défaut des réglages) */
  shipping?: number
  photos: string[]
  seller?: string
  sellerRating?: number
  sellerReviews?: number
  /** date de publication donnée par la source (sert à mesurer le délai détection → notification) */
  postedAt?: string
  source: string
  available: boolean
  demo?: boolean
}

export interface CostBreakdown {
  price: number
  buyerProtection: number
  shipping: number
  total: number
}

export interface Prelim {
  matchedProfileId: string | null
  matchedProfileName: string
  failed: string[]
  cost: CostBreakdown
  refPrice: number | null
  refSource: string
  resaleEstimate: number | null
  resaleNet: number | null
  profit: number | null
  margin: number | null
  authScore: number
  risks: string[]
  positives: string[]
  score: number
  priority: Priority
  verdict: Verdict
  highRiskBrand: boolean
  durationMs: number
}

export type PriceCoherence = 'coherent' | 'bonne_affaire' | 'trop_bas_suspect' | 'trop_haut' | 'inconnu'
export const COHERENCE_LABELS: Record<PriceCoherence, string> = {
  coherent: 'Prix cohérent',
  bonne_affaire: 'Bonne affaire',
  trop_bas_suspect: 'Prix anormalement bas (suspect)',
  trop_haut: 'Prix trop élevé',
  inconnu: 'Cohérence inconnue',
}

export interface AiAnalysis {
  depth: 'rapide' | 'approfondie'
  productName: string
  brand: string
  model: string
  category: string
  authenticityScore: number
  risks: string[]
  positives: string[]
  priceCoherence: PriceCoherence
  resaleLow: number
  resaleHigh: number
  resaleEstimate: number
  confidence: number
  attentionNow: boolean
  summary: string
  checks: string[]
  sellerQuestions: string[]
  model_id: string
  durationMs: number
  at: string
}

export interface Timings {
  /** moment où l'annonce a été reçue par l'application */
  receivedAt: number
  prelimMs: number
  aiStartAt?: number
  aiDoneAt?: number
  notifiedAt?: number
  /** notification envoyée avant la fin de l'IA car le délai maximal était atteint */
  notifiedOnDeadline?: boolean
}

export interface Opportunity {
  key: string
  listing: Listing
  state: OppState
  prelim: Prelim
  ai?: AiAnalysis
  deepAi?: AiAnalysis
  aiPending?: 'rapide' | 'approfondie'
  aiError?: string
  timings: Timings
  /** valeurs finales (préliminaire fusionné avec l'IA) */
  final: { authScore: number; resaleEstimate: number | null; profit: number | null; margin: number | null; priority: Priority; verdict: Verdict; risks: string[] }
  validatedAt?: string
  productId?: string
  updatedAt: number
}

export interface SearchProfile {
  id: string
  name: string
  enabled: boolean
  brands: string[]
  models: string[]
  sizes: string[]
  categories: string[]
  conditions: string[]
  maxPrice: number
  keywords: string[]
  excludeKeywords: string[]
  /** bénéfice minimum en € */
  minProfit: number
  /** marge minimum (bénéfice / coût total), en % */
  minMarginPct: number
}

export interface ReferencePrice {
  id: string
  brand: string
  model: string
  resalePrice: number
}

export interface FeedSource {
  id: string
  name: string
  url: string
  enabled: boolean
  intervalSec: number
  lastPollAt?: string
  lastStatus?: string
}

export type SoundKind = 'carillon' | 'bip' | 'alarme' | 'grave' | 'aucun'
export const SOUND_LABELS: Record<SoundKind, string> = { carillon: 'Carillon', bip: 'Bip', alarme: 'Alarme (urgent)', grave: 'Grave (alerte)', aucun: 'Aucun' }

export interface NotifySettings {
  enabled: boolean
  minPriority: Priority
  notifyRisks: boolean
  sound: boolean
  volume: number
  soundOpportunity: SoundKind
  soundUrgent: SoundKind
  soundRisk: SoundKind
  vibrate: boolean
}

export interface FastBuySettings {
  running: boolean
  profiles: SearchProfile[]
  references: ReferencePrice[]
  feeds: FeedSource[]
  /** délai maximal de traitement (réception → notification), en ms */
  maxProcessingMs: number
  autoAi: boolean
  aiModel: string
  concurrency: number
  /** protection acheteur Vinted (vérifie le barème en vigueur) */
  buyerProtectionPct: number
  buyerProtectionFixed: number
  defaultShipping: number
  /** plateforme de revente utilisée pour déduire la commission */
  resalePlatform: string
  listingTtlHours: number
  counterfeitKeywords: string[]
  notify: NotifySettings
  keepAwake: boolean
}

export interface PerfSample {
  key: string
  at: number
  prelimMs: number
  aiMs?: number
  toNotifyMs?: number
  /** publication (source) → notification, si la source fournit la date */
  detectToNotifyMs?: number
  withinDeadline?: boolean
  aiError?: boolean
}
