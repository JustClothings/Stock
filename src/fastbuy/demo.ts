import type { Listing, ReferencePrice } from './types'

const svg = (color: string, label: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="${color}"/><text x="150" y="160" font-family="sans-serif" font-size="28" fill="#fff" text-anchor="middle">${label}</text></svg>`)}`
const photos = (color: string) => [svg(color, 'DÉMO · face'), svg(color, 'DÉMO · étiquette'), svg(color, 'DÉMO · intérieur')]

/** Annonces fictives pour tester la chaîne complète (aucun achat possible sur une démo). */
export function demoListings(): Listing[] {
  const id = () => Math.random().toString(36).slice(2, 8)
  const base = { description: '', model: '', size: 'Unique', category: 'Sacs', condition: 'Très bon état', photos: [], available: true, demo: true, source: 'démo', postedAt: new Date(Date.now() - 4000).toISOString() }
  const mk = (o: Partial<Listing>): Listing => {
    const k = id()
    return { ...base, key: `demo:${k}`, itemId: k, url: `https://www.vinted.fr/items/demo-${k}`, title: '', brand: '', price: 0, ...o }
  }
  return [
    mk({ title: 'Sac Longchamp Le Pliage cuir noir', brand: 'Longchamp', model: 'Le Pliage', price: 45, photos: photos('#1f2937'), description: 'Acheté en boutique, facture disponible.', seller: 'demo_marie', sellerRating: 4.9, sellerReviews: 87 }),
    mk({ title: 'Sac Michael Kors Jet Set', brand: 'Michael Kors', model: 'Jet Set', price: 38, photos: photos('#7c2d12'), seller: 'demo_lea', sellerRating: 4.6, sellerReviews: 12 }),
    mk({ title: 'Sac Longchamp copie 1:1 très bonne qualité', brand: 'Longchamp', price: 15, seller: 'demo_x', sellerReviews: 0 }),
    mk({ title: 'Sac Lancel Premier Flirt', brand: 'Lancel', model: 'Premier Flirt', price: 115, photos: photos('#9d174d') }),
  ]
}

/** Prix de revente fictifs pour la démo (à remplacer par tes vraies références). */
export const demoReferences = (): ReferencePrice[] => [
  { id: 'demo-ref-1', brand: 'Longchamp', model: 'Pliage', resalePrice: 110 },
  { id: 'demo-ref-2', brand: 'Michael Kors', model: 'Jet Set', resalePrice: 65 },
  { id: 'demo-ref-3', brand: 'Lancel', model: 'Premier Flirt', resalePrice: 150 },
]
