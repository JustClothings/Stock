import type { AppData, Product } from '../types'
import { STATUS_LABELS } from '../types'
import { cost, profit } from './calc'

export function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const esc = (v: unknown) => {
  const s = String(v ?? '')
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function productsToCsv(products: Product[]) {
  const head = [
    'SKU', 'Article', 'Marque', 'Catégorie', 'Taille', 'État', 'Statut', 'Source', 'Date achat', 'Prix achat',
    'Frais achat', 'Coût total', 'Prix affiché', 'Plateformes', 'Date vente', 'Plateforme vente', 'Prix vente',
    'Frais port', 'Frais plateforme', 'Bénéfice', 'Notes',
  ]
  const rows = products.map((p) => [
    p.sku, p.name, p.brand, p.category, p.size, p.condition, STATUS_LABELS[p.status], p.purchaseSource,
    p.purchaseDate, p.purchasePrice, p.purchaseFees, cost(p), p.listPrice, p.listedPlatforms.join(', '),
    p.saleDate, p.salePlatform, p.salePrice, p.shippingCost, p.platformFees, profit(p).toFixed(2), p.notes,
  ])
  // BOM pour qu'Excel lise correctement les accents ; « ; » comme séparateur (Excel FR)
  return '﻿' + [head, ...rows].map((r) => r.map(esc).join(';')).join('\n')
}

export function isAppData(x: unknown): x is AppData {
  const d = x as AppData
  return !!d && typeof d === 'object' && Array.isArray(d.products) && Array.isArray(d.expenses) && typeof d.settings === 'object'
}
