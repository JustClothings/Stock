import type { Settings } from '../types'

export const DEFAULT_SETTINGS: Settings = {
  shopName: 'Mon business achat-revente',
  platforms: [
    { name: 'Vinted', feePercent: 0, feeFixed: 0 },
    { name: 'Leboncoin', feePercent: 0, feeFixed: 0 },
    { name: 'eBay', feePercent: 12.9, feeFixed: 0.35 },
    { name: 'Vestiaire Collective', feePercent: 15, feeFixed: 0 },
    { name: 'Depop', feePercent: 3.3, feeFixed: 0.45 },
    { name: 'Main propre', feePercent: 0, feeFixed: 0 },
  ],
  categories: ['Vêtements', 'Chaussures', 'Sneakers', 'Accessoires', 'Sacs', 'Électronique', 'Maison', 'Autre'],
  expenseCategories: ['Emballage', 'Transport', 'Abonnement', 'Boost / Pub', 'Matériel', 'Autre'],
  dormantDays: 45,
  monthlyProfitGoal: 500,
  sheetUrl: '',
  lastSync: '',
  lastSyncSummary: '',
}
