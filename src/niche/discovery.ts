// Découverte automatique de niches, sans liste de marques imposée.
// Principe : on part des titres des annonces RÉELLEMENT observées (surtout les ventes confirmées), on extrait les
// types de produits récurrents (mots et paires de mots) par catégorie, puis on garde ceux qui ont assez de ventes.
// Ainsi le moteur peut faire émerger « mousqueton inox », « nappe brodée » ou « gourde vintage » sans qu'on les lui ait cités.
import { norm } from '../fastbuy/criteria'
import type { NicheKey, Observation } from './types'

const STOP = new Set(
  `le la les un une des de du d l et ou en au aux a pour par sur sous avec sans tres bon bonne etat neuf neuve tbe be ne
  taille t tu xs s m l xl xxl xxxl ans an mois homme femme enfant enfants fille garcon bebe unisexe mixte kids men women
  the and of for with new used size good very in on lot de2 de3 pieces piece pcs
  noir noire blanc blanche bleu bleue rouge vert verte gris grise rose beige marron jaune violet orange kaki marine bordeaux dore argent multicolore
  black white blue red green grey gray pink brown yellow
  der die das und mit fur neu gross klein il lo gli con per nuovo nuova el los las y con para nuevo nueva
  porte portee peu jamais ete original originale authentique vintage90 article vend vends vente prix`
    .split(/\s+/)
    .filter(Boolean),
)
/** mots conservés même s'ils ressemblent à des mots vides : ils définissent souvent une niche */
const KEEP = new Set(['vintage', 'retro', 'y2k', 'inox', 'cuir', 'laine', 'lin', 'soie', 'cachemire', 'gore', 'tex', 'merinos', 'velours'])

export function tokenize(s: string, extraStop: Set<string> = new Set()): string[] {
  return norm(s)
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((t) => t.replace(/^(\d+)(cm|mm|ml|l|g|kg)$/, '$2'))
    .filter((t) => (KEEP.has(t) || (t.length >= 3 && !/^\d+$/.test(t) && !STOP.has(t) && !STOP.has(stem(t)))) && !extraStop.has(t) && !extraStop.has(stem(t)))
}

/** Pluriel simple → singulier (sacs → sac, chapeaux → chapeau) pour regrouper. */
export const stem = (t: string) =>
  t.length <= 3 ? t
  : /eaux$/.test(t) ? t.slice(0, -1)
  : /aux$/.test(t) && t.length > 4 ? t.slice(0, -3) + 'al'
  : /[eo]ux$/.test(t) ? t.slice(0, -1)
  : /[^s]s$/.test(t) ? t.slice(0, -1)
  : t

export const nicheCategory = (o: Pick<Observation, 'category' | 'subcategory'>) => (o.subcategory || o.category || '').trim()

export function obsTerms(o: Observation, extraStop: Set<string>): Set<string> {
  return new Set(tokenize(`${o.title}`, extraStop).map(stem))
}

export const nicheId = (category: string, terms: string[], brand: string) => `${norm(category)}|${[...terms].map(norm).sort().join('+')}|${norm(brand)}`

export function makeKey(category: string, terms: string[], brand: string, origin: NicheKey['origin']): NicheKey {
  const label = (terms.length ? [terms.join(' '), brand && `· ${brand}`].filter(Boolean).join(' ') : brand) || category || 'Toutes catégories'
  return { id: nicheId(category, terms, brand), label: label[0].toUpperCase() + label.slice(1), category, terms: terms.map((t) => stem(norm(t))), brand, origin }
}

export function matchesNiche(o: Observation, k: NicheKey, terms: Set<string>): boolean {
  if (k.category && norm(nicheCategory(o)) !== norm(k.category) && norm(o.category) !== norm(k.category)) return false
  if (k.brand && norm(o.brand) !== norm(k.brand)) return false
  return k.terms.every((t) => terms.has(t))
}

export interface DiscoverOptions {
  /** nombre minimal de ventes confirmées (tous marchés) pour retenir une niche */
  minSold: number
  maxNiches: number
  ignoreTerms: string[]
}

/**
 * Propose des niches à partir des observations. Retourne des clés ; les statistiques sont calculées ensuite.
 * Trois familles : type de produit (mot / paire de mots) par catégorie, marque par catégorie, catégorie entière.
 */
export function discoverNiches(obs: Observation[], opt: DiscoverOptions): NicheKey[] {
  const extra = new Set(opt.ignoreTerms.map((t) => norm(t)))
  type Cand = { cat: string; terms: string[]; brand: string; sold: Set<string>; all: number }
  const cands = new Map<string, Cand>()
  const add = (cat: string, terms: string[], brand: string, o: Observation) => {
    const id = nicheId(cat, terms, brand)
    let c = cands.get(id)
    if (!c) cands.set(id, (c = { cat, terms, brand, sold: new Set(), all: 0 }))
    c.all++
    if (o.status === 'vendu_confirme') c.sold.add(o.id)
  }
  for (const o of obs) {
    const cat = nicheCategory(o)
    const toks = [...obsTerms(o, extra)]
    add(cat, [], '', o)
    if (o.brand.trim()) add(cat, [], o.brand.trim(), o)
    const uniq = [...new Set(toks)].filter((t) => !norm(o.brand).split(' ').includes(t)).slice(0, 12)
    for (let i = 0; i < uniq.length; i++) {
      add(cat, [uniq[i]], '', o)
      for (let j = i + 1; j < uniq.length; j++) add(cat, [uniq[i], uniq[j]].sort(), '', o)
    }
  }
  const kept = [...cands.values()].filter((c) => c.sold.size >= opt.minSold)
  // une paire n'est gardée que si elle est nettement plus spécifique que ses mots pris seuls
  const byId = new Map(kept.map((c) => [nicheId(c.cat, c.terms, c.brand), c]))
  const out: Cand[] = []
  for (const c of kept) {
    if (c.terms.length === 2) {
      const parents = c.terms.map((t) => byId.get(nicheId(c.cat, [t], '')))
      // paire quasi identique à un de ses mots (≥ 90 % des ventes) → redondante
      if (parents.some((p) => p && c.sold.size >= 0.9 * p.sold.size)) continue
      // paire trop rare par rapport à ses deux mots → bruit
      if (parents.every((p) => p && c.sold.size < 0.15 * p.sold.size)) continue
    }
    out.push(c)
  }
  // fusion des niches qui recouvrent les mêmes ventes (« gourde », « inox », « isotherme » → une seule niche)
  const rank = (c: Cand) => (c.terms.length === 1 ? 0 : c.terms.length === 2 ? 1 : c.brand ? 2 : 3)
  out.sort((a, b) => b.sold.size - a.sold.size || rank(a) - rank(b))
  const keptByCat = new Map<string, { c: Cand; alias: string[] }[]>()
  const result: { c: Cand; alias: string[] }[] = []
  const jaccard = (a: Set<string>, b: Set<string>) => {
    let inter = 0
    for (const x of a) if (b.has(x)) inter++
    return inter / (a.size + b.size - inter || 1)
  }
  for (const c of out) {
    const list = keptByCat.get(c.cat) ?? []
    const twin = list.find((k) => jaccard(k.c.sold, c.sold) >= 0.85)
    if (twin) {
      for (const t of c.terms) if (!twin.c.terms.includes(t) && !twin.alias.includes(t)) twin.alias.push(t)
      continue
    }
    const entry = { c, alias: [] as string[] }
    list.push(entry)
    keptByCat.set(c.cat, list)
    result.push(entry)
    if (result.length >= opt.maxNiches) break
  }
  return result.map(({ c, alias }) => {
    const k = makeKey(c.cat, c.terms, c.brand, c.terms.length ? 'decouverte' : c.brand ? 'marque' : 'categorie')
    if (!alias.length || !c.terms.length) return k
    const label = [...c.terms, ...alias.slice(0, 3)].join(' ') + (c.brand ? ` · ${c.brand}` : '')
    return { ...k, label: label[0].toUpperCase() + label.slice(1) }
  })
}

/** Marques très connues : servent uniquement à repérer les marques « émergentes » (hors de cette liste). */
export const MAINSTREAM_BRANDS = new Set(
  [
    'nike', 'adidas', 'zara', 'h&m', 'shein', 'primark', 'mango', 'kiabi', 'jules', 'celio', 'bershka', 'pull&bear', 'stradivarius',
    'uniqlo', "levi's", 'levis', 'ralph lauren', 'polo ralph lauren', 'lacoste', 'tommy hilfiger', 'calvin klein', 'the north face',
    'puma', 'new balance', 'converse', 'vans', 'reebok', 'jordan', 'gap', 'asos', 'only', 'vero moda', 'promod', 'decathlon',
    'quechua', 'kalenji', 'domyos', 'naf naf', 'sergent major', 'okaidi', 'vertbaudet', 'guess', 'michael kors', 'longchamp',
    'gucci', 'louis vuitton', 'chanel', 'dior', 'prada', 'balenciaga', 'sandro', 'maje', 'ba&sh', 'zadig & voltaire', 'apple',
    'samsung', 'lego', 'disney',
  ].map(norm),
)
export const isMainstream = (brand: string) => {
  const b = norm(brand)
  return !!b && [...MAINSTREAM_BRANDS].some((m) => b === m || b.startsWith(m + ' '))
}

/**
 * Taxonomie d'exploration (catégories et sous-catégories du catalogue de seconde main).
 * Elle sert à générer des recherches auprès des fournisseurs de données et à montrer les zones encore sans données.
 * Ce ne sont PAS des données de vente.
 */
export const TAXONOMY: Record<string, string[]> = {
  'Vêtements femme': ['Manteaux & vestes', 'Pulls & gilets', 'Robes', 'Jeans', 'Pantalons', 'Jupes', 'Tops & t-shirts', 'Vêtements de sport', 'Maillots de bain', 'Lingerie'],
  'Vêtements homme': ['Manteaux & vestes', 'Pulls & sweats', 'Chemises', 'T-shirts', 'Jeans', 'Pantalons', 'Costumes', 'Vêtements de sport', 'Vêtements de travail'],
  Chaussures: ['Baskets', 'Bottes', 'Chaussures de randonnée', 'Chaussures de sport', 'Sandales', 'Chaussures de ville', 'Chaussons'],
  Accessoires: ['Sacs', 'Ceintures', 'Bijoux', 'Montres', 'Lunettes', 'Chapeaux & casquettes', 'Écharpes & foulards', 'Gants', 'Portefeuilles', 'Porte-clés'],
  'Sport & plein air': ['Randonnée & camping', 'Vélo', 'Ski & snowboard', 'Running', 'Fitness', 'Sports de raquette', 'Pêche', 'Équitation', 'Sports nautiques', 'Escalade'],
  'Enfants': ['Vêtements bébé', 'Vêtements enfant', 'Jouets', 'Puériculture', 'Livres enfant', 'Déguisements'],
  Maison: ['Vaisselle', 'Décoration', 'Linge de maison', 'Cuisine', 'Luminaires', 'Rangement', 'Textiles anciens'],
  Divertissement: ['Jeux vidéo', 'Consoles', 'Livres', 'Bandes dessinées', 'Vinyles', 'CD & DVD', 'Jeux de société', 'Puzzles', 'Instruments de musique'],
  Collection: ['Cartes à collectionner', 'Figurines', 'Pin’s & badges', 'Monnaies & timbres', 'Objets publicitaires', 'Miniatures', 'Militaria'],
  'Petits équipements': ['Appareils photo', 'Audio', 'Accessoires téléphone', 'Petits outils', 'Accessoires vélo', 'Lampes frontales', 'Gourdes & thermos', 'Couteaux & multi-outils'],
  Beauté: ['Parfums', 'Soins', 'Accessoires beauté'],
}

/** Axes de recherche transverses (pistes à explorer auprès des fournisseurs, pas des preuves). */
export const DISCOVERY_SEEDS: Record<string, string[]> = {
  Vintage: ['vintage', 'années 80', 'années 90', 'y2k', 'rétro', 'made in france', 'made in italy', 'ancien'],
  Technique: ['gore-tex', 'mérinos', 'softshell', 'polaire technique', 'doudoune duvet', 'coupe-vent', 'thermique', 'imperméable'],
  Sport: ['maillot', 'raquette', 'chaussures crampons', 'cuissard', 'gants de ski', 'masque de ski', 'sac de frappe'],
  Accessoires: ['ceinture cuir', 'foulard soie', 'broche', 'boutons de manchette', 'porte-cartes', 'étui lunettes'],
  Collection: ['carte', 'figurine', 'pin', 'plaque émaillée', 'objet publicitaire', 'miniature', 'édition limitée'],
  'Petits équipements': ['gourde', 'thermos', 'lampe frontale', 'mousqueton', 'boussole', 'jumelles', 'couteau suisse', 'trépied'],
}
