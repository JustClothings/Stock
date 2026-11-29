export type Status = 'stock' | 'en_vente' | 'reserve' | 'vendu' | 'retourne'

export const STATUS_LABELS: Record<Status, string> = {
  stock: 'En stock',
  en_vente: 'En vente',
  reserve: 'Réservé',
  vendu: 'Vendu',
  retourne: 'Retourné',
}

export const CONDITIONS = ['Neuf avec étiquette', 'Neuf sans étiquette', 'Très bon état', 'Bon état', 'Satisfaisant']

export interface Product {
  id: string
  sku: string
  name: string
  brand: string
  category: string
  size: string
  condition: string
  photo: string
  purchasePrice: number
  purchaseFees: number
  purchaseDate: string
  purchaseSource: string
  listPrice: number
  listedPlatforms: string[]
  listedDate: string
  status: Status
  salePrice: number
  saleDate: string
  salePlatform: string
  shippingCost: number
  platformFees: number
  notes: string
  createdAt: string
}

export interface Expense {
  id: string
  date: string
  label: string
  category: string
  amount: number
}

export interface Platform {
  name: string
  feePercent: number
  feeFixed: number
}

export interface Settings {
  platforms: Platform[]
  categories: string[]
  expenseCategories: string[]
  dormantDays: number
  monthlyProfitGoal: number
  shopName: string
}

export interface AppData {
  version: 1
  products: Product[]
  expenses: Expense[]
  settings: Settings
}
