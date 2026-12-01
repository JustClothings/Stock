import type { FastBuySettings, SearchProfile } from './types'

export const DEFAULT_AI_MODEL = 'claude-opus-5-5'

export const DEFAULT_COUNTERFEIT_KEYWORDS = [
  'replica', 'réplique', 'copie', 'fake', 'contrefaçon', 'imitation', '1:1', 'aaa', 'reps', 'dupe', 'inspiré', 'inspired',
  'non authentique', 'pas authentique', 'not authentic', 'non original', 'unauthorized authentic', 'top qualité copie',
]

/** marques très contrefaites : la vérification approfondie est recommandée */
export const HIGH_RISK_BRANDS = [
  'louis vuitton', 'chanel', 'hermes', 'gucci', 'dior', 'prada', 'balenciaga', 'saint laurent', 'ysl', 'celine', 'fendi',
  'bottega veneta', 'goyard', 'moncler', 'canada goose', 'stone island', 'off-white', 'off white', 'supreme', 'yeezy',
  'jordan', 'nike dunk', 'travis scott', 'rolex', 'cartier', 'loewe', 'miu miu', 'burberry', 'versace', 'chrome hearts',
]

export const newProfile = (id: string): SearchProfile => ({
  id,
  name: 'Nouvelle recherche',
  enabled: true,
  brands: [],
  models: [],
  sizes: [],
  categories: [],
  conditions: [],
  maxPrice: 0,
  keywords: [],
  excludeKeywords: [],
  minProfit: 15,
  minMarginPct: 30,
})

export const DEFAULT_FASTBUY: FastBuySettings = {
  running: false,
  profiles: [
    {
      ...newProfile('p-default'),
      name: 'Exemple · Sacs de marque',
      brands: ['Longchamp', 'Michael Kors', 'Lancel'],
      categories: ['Sacs'],
      maxPrice: 120,
      excludeKeywords: ['abîmé', 'cassé', 'déchiré'],
      minProfit: 20,
      minMarginPct: 35,
    },
  ],
  references: [],
  feeds: [],
  maxProcessingMs: 4000,
  autoAi: true,
  aiModel: DEFAULT_AI_MODEL,
  concurrency: 3,
  buyerProtectionPct: 5,
  buyerProtectionFixed: 0.7,
  defaultShipping: 3.5,
  resalePlatform: 'Vinted',
  listingTtlHours: 24,
  counterfeitKeywords: DEFAULT_COUNTERFEIT_KEYWORDS,
  notify: {
    enabled: true,
    minPriority: 'normale',
    notifyRisks: true,
    sound: true,
    volume: 0.6,
    soundOpportunity: 'carillon',
    soundUrgent: 'alarme',
    soundRisk: 'grave',
    vibrate: true,
  },
  keepAwake: false,
}
