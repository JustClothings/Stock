import type { Product } from '../types'
import { norm } from './criteria'
import type { Listing, ReferencePrice } from './types'

const STOP = new Set(['avec', 'pour', 'sans', 'tres', 'bon', 'etat', 'neuf', 'taille', 'femme', 'homme', 'the', 'and', 'les', 'des', 'une'])
const tokens = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !STOP.has(t))

export const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export interface RefHit {
  price: number
  source: string
}

/**
 * Cache des prix de référence (revente) : références saisies à la main + historique de tes ventes.
 * L'index est reconstruit uniquement quand les ventes ou les références changent ; chaque recherche est mémorisée.
 */
export class ReferenceCache {
  private products: Product[] = []
  private refs: ReferencePrice[] = []
  private byBrand = new Map<string, { price: number; tokens: Set<string> }[]>()
  private memo = new Map<string, RefHit | null>()

  update(products: Product[], refs: ReferencePrice[]) {
    if (products === this.products && refs === this.refs) return
    this.products = products
    this.refs = refs
    this.memo.clear()
    this.byBrand.clear()
    for (const p of products) {
      if (p.status !== 'vendu' || !(p.salePrice > 0) || !p.brand) continue
      const b = norm(p.brand)
      const list = this.byBrand.get(b) ?? []
      list.push({ price: p.salePrice, tokens: new Set(tokens(p.name)) })
      this.byBrand.set(b, list)
    }
  }

  get size() {
    return this.refs.length + [...this.byBrand.values()].reduce((s, l) => s + l.length, 0)
  }

  lookup(l: Listing): RefHit | null {
    const k = `${norm(l.brand)}|${norm(l.model)}|${norm(l.title)}`
    if (this.memo.has(k)) return this.memo.get(k)!
    const hit = this.compute(l)
    if (this.memo.size > 2000) this.memo.clear()
    this.memo.set(k, hit)
    return hit
  }

  private compute(l: Listing): RefHit | null {
    const text = norm(`${l.brand} ${l.model} ${l.title}`)
    // 1. références manuelles : la plus précise (modèle le plus long) gagne
    let manual: ReferencePrice | null = null
    for (const r of this.refs) {
      if (!(r.resalePrice > 0) || !r.brand || !text.includes(norm(r.brand))) continue
      const mt = tokens(r.model)
      if (mt.length && !mt.every((t) => text.includes(t))) continue
      if (!manual || norm(r.model).length > norm(manual.model).length) manual = r
    }
    if (manual) return { price: manual.resalePrice, source: `Référence « ${manual.brand}${manual.model ? ' ' + manual.model : ''} »` }

    // 2. historique de ventes de la même marque
    const brandKey = [...this.byBrand.keys()].find((b) => text.includes(b))
    if (!brandKey) return null
    const sales = this.byBrand.get(brandKey)!
    const lt = new Set(tokens(`${l.model} ${l.title}`).filter((t) => !brandKey.includes(t)))
    const similar = sales.filter((s) => [...s.tokens].filter((t) => lt.has(t)).length >= 2)
    if (similar.length) return { price: median(similar.map((s) => s.price)), source: `Historique · ${similar.length} vente(s) similaire(s)` }
    if (sales.length >= 2) return { price: median(sales.map((s) => s.price)), source: `Historique marque · ${sales.length} ventes` }
    return null
  }
}
