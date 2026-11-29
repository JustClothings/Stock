import type { Expense, Product, Status } from '../types'
import { uid } from './format'
import { DEFAULT_SETTINGS } from './defaults'

const ITEMS: [string, string, string, number, number][] = [
  ['Doudoune 700', 'The North Face', 'Vêtements', 45, 120],
  ['Air Max 90', 'Nike', 'Sneakers', 35, 85],
  ['Jean 501', "Levi's", 'Vêtements', 8, 32],
  ['Sac Speedy 30', 'Louis Vuitton', 'Sacs', 280, 520],
  ['Sweat Box Logo', 'Supreme', 'Vêtements', 60, 140],
  ['Veste en cuir', 'Schott', 'Vêtements', 70, 180],
  ['Samba OG', 'Adidas', 'Sneakers', 40, 95],
  ['Pull col rond', 'Ralph Lauren', 'Vêtements', 12, 45],
  ['Montre Seiko 5', 'Seiko', 'Accessoires', 55, 130],
  ['Casquette 9Forty', 'New Era', 'Accessoires', 6, 22],
  ['AirPods Pro', 'Apple', 'Électronique', 90, 150],
  ['Polaire Retro-X', 'Patagonia', 'Vêtements', 50, 125],
  ['New Balance 550', 'New Balance', 'Sneakers', 45, 100],
  ['Sac Saddle', 'Dior', 'Sacs', 650, 1100],
  ['Ceinture GG', 'Gucci', 'Accessoires', 120, 260],
  ['Chemise Oxford', 'Ralph Lauren', 'Vêtements', 9, 35],
  ['Lampe Atollo', 'Oluce', 'Maison', 150, 320],
  ['Jordan 1 Mid', 'Nike', 'Sneakers', 60, 120],
  ['Trench', 'Burberry', 'Vêtements', 110, 290],
  ['Lunettes Wayfarer', 'Ray-Ban', 'Accessoires', 25, 75],
]
const SOURCES = ['Vide-grenier', 'Emmaüs', 'Vinted', 'Leboncoin', 'Destockage', 'Friperie']
const SIZES = ['S', 'M', 'L', 'XL', '42', '43', 'TU']

const iso = (daysAgo: number) => {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  return d.toISOString().slice(0, 10)
}

export function demoData(): { products: Product[]; expenses: Expense[] } {
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
  const platforms = DEFAULT_SETTINGS.platforms.slice(0, 5)
  const products: Product[] = []

  for (let i = 0; i < 90; i++) {
    const [name, brand, category, buy, sell] = pick(ITEMS)
    const purchaseAgo = Math.floor(rnd() * 360) + 3
    const buyPrice = Math.round(buy * (0.6 + rnd() * 0.8))
    const listPrice = Math.round(sell * (0.85 + rnd() * 0.4))
    const plat = pick(platforms)
    const r = rnd()
    let status: Status = purchaseAgo > 20 && r < 0.68 ? 'vendu' : r < 0.85 ? 'en_vente' : r < 0.93 ? 'stock' : r < 0.97 ? 'reserve' : 'retourne'
    const days = Math.min(purchaseAgo - 1, Math.floor(3 + rnd() * 60))
    const salePrice = status === 'vendu' ? Math.round(listPrice * (0.8 + rnd() * 0.2)) : 0
    if (status === 'vendu' && days < 1) status = 'en_vente'
    products.push({
      id: uid(),
      sku: `JC-${String(i + 1).padStart(4, '0')}`,
      name,
      brand,
      category,
      size: pick(SIZES),
      condition: pick(['Neuf avec étiquette', 'Très bon état', 'Bon état']),
      photo: '',
      purchasePrice: buyPrice,
      purchaseFees: rnd() < 0.3 ? Math.round(rnd() * 8) : 0,
      purchaseDate: iso(purchaseAgo),
      purchaseSource: pick(SOURCES),
      listPrice,
      listedPlatforms: status === 'stock' ? [] : [plat.name],
      listedDate: status === 'stock' ? '' : iso(purchaseAgo - 1),
      status,
      salePrice: status === 'vendu' ? salePrice : 0,
      saleDate: status === 'vendu' ? iso(purchaseAgo - days) : '',
      salePlatform: status === 'vendu' ? plat.name : '',
      shippingCost: status === 'vendu' && rnd() < 0.4 ? Math.round(rnd() * 6 * 100) / 100 : 0,
      platformFees:
        status === 'vendu' ? Math.round(((salePrice * plat.feePercent) / 100 + plat.feeFixed) * 100) / 100 : 0,
      notes: '',
      createdAt: iso(purchaseAgo),
    })
  }

  const expenses: Expense[] = []
  for (let m = 0; m < 12; m++) {
    expenses.push({ id: uid(), date: iso(m * 30 + 2), label: 'Cartons & papier bulle', category: 'Emballage', amount: Math.round(10 + rnd() * 20) })
    if (m % 2 === 0)
      expenses.push({ id: uid(), date: iso(m * 30 + 10), label: 'Boost annonces', category: 'Boost / Pub', amount: Math.round(5 + rnd() * 15) })
    expenses.push({ id: uid(), date: iso(m * 30 + 15), label: 'Essence chine', category: 'Transport', amount: Math.round(15 + rnd() * 25) })
  }
  return { products, expenses }
}
