import type { Expense, Platform, Product } from '../types'
import { daysBetween, today } from './format'

export const cost = (p: Product) => (p.purchasePrice || 0) + (p.purchaseFees || 0)
export const netSale = (p: Product) => (p.salePrice || 0) - (p.shippingCost || 0) - (p.platformFees || 0)
export const profit = (p: Product) => (p.status === 'vendu' ? netSale(p) - cost(p) : 0)
export const roi = (p: Product) => (cost(p) > 0 ? profit(p) / cost(p) : 0)
export const expectedProfit = (p: Product, platforms: Platform[]) => {
  const pf = platforms.find((x) => x.name === p.listedPlatforms[0])
  const fees = pf ? (p.listPrice * pf.feePercent) / 100 + pf.feeFixed : 0
  return (p.listPrice || 0) - fees - cost(p)
}
export const daysToSell = (p: Product) => (p.saleDate ? daysBetween(p.purchaseDate, p.saleDate) : 0)
export const ageDays = (p: Product) => daysBetween(p.purchaseDate, today())
export const isUnsold = (p: Product) => p.status !== 'vendu' && p.status !== 'retourne'

export const platformFee = (price: number, pf?: Platform) =>
  pf ? Math.round(((price * pf.feePercent) / 100 + pf.feeFixed) * 100) / 100 : 0

export type Period = '30' | '90' | '365' | 'ytd' | 'all'
export const PERIOD_LABELS: Record<Period, string> = {
  '30': '30 jours',
  '90': '90 jours',
  '365': '12 mois',
  ytd: 'Cette année',
  all: 'Tout',
}

export const periodStart = (period: Period): string => {
  if (period === 'all') return '0000-00-00'
  if (period === 'ytd') return `${new Date().getFullYear()}-01-01`
  const d = new Date()
  d.setDate(d.getDate() - Number(period))
  return d.toISOString().slice(0, 10)
}

export function summarize(products: Product[], expenses: Expense[], period: Period) {
  const start = periodStart(period)
  const sold = products.filter((p) => p.status === 'vendu' && p.saleDate >= start)
  const purchases = products.filter((p) => p.purchaseDate >= start)
  const exps = expenses.filter((e) => e.date >= start)
  const unsold = products.filter(isUnsold)

  const revenue = sold.reduce((s, p) => s + (p.salePrice || 0), 0)
  const grossProfit = sold.reduce((s, p) => s + profit(p), 0)
  const soldCost = sold.reduce((s, p) => s + cost(p), 0)
  const expenseTotal = exps.reduce((s, e) => s + e.amount, 0)
  const netProfit = grossProfit - expenseTotal
  const invested = purchases.reduce((s, p) => s + cost(p), 0)
  const stockValue = unsold.reduce((s, p) => s + cost(p), 0)
  const stockPotential = unsold.reduce((s, p) => s + (p.listPrice || 0), 0)
  const avgDays = sold.length ? sold.reduce((s, p) => s + daysToSell(p), 0) / sold.length : 0
  const sellThrough = purchases.length ? purchases.filter((p) => p.status === 'vendu').length / purchases.length : 0

  return {
    sold,
    revenue,
    grossProfit,
    netProfit,
    expenseTotal,
    margin: revenue ? netProfit / revenue : 0,
    roi: soldCost ? grossProfit / soldCost : 0,
    invested,
    stockValue,
    stockPotential,
    stockCount: unsold.length,
    soldCount: sold.length,
    avgDays,
    avgProfit: sold.length ? grossProfit / sold.length : 0,
    avgBasket: sold.length ? revenue / sold.length : 0,
    sellThrough,
  }
}

export function monthly(products: Product[], expenses: Expense[], months: number) {
  const keys: string[] = []
  const d = new Date()
  d.setDate(1)
  for (let i = months - 1; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1)
    keys.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`)
  }
  return keys.map((key) => {
    const sold = products.filter((p) => p.status === 'vendu' && p.saleDate.startsWith(key))
    const exp = expenses.filter((e) => e.date.startsWith(key)).reduce((s, e) => s + e.amount, 0)
    const bought = products.filter((p) => p.purchaseDate.startsWith(key))
    return {
      key,
      revenue: sold.reduce((s, p) => s + p.salePrice, 0),
      profit: sold.reduce((s, p) => s + profit(p), 0) - exp,
      purchases: bought.reduce((s, p) => s + cost(p), 0),
      count: sold.length,
    }
  })
}

export function groupBy(products: Product[], key: (p: Product) => string) {
  const map = new Map<string, { name: string; revenue: number; profit: number; count: number }>()
  for (const p of products) {
    const k = key(p) || 'Autre'
    const g = map.get(k) ?? { name: k, revenue: 0, profit: 0, count: 0 }
    g.revenue += p.salePrice || 0
    g.profit += profit(p)
    g.count += 1
    map.set(k, g)
  }
  return [...map.values()].sort((a, b) => b.profit - a.profit)
}
