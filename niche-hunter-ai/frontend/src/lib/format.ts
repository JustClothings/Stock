const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
export const money = (n: number | null | undefined) => (n === null || n === undefined ? '—' : eur.format(n))
export const pct = (n: number | null | undefined, digits = 0) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(digits)} %`)
export const ratioPct = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n >= 0 ? '+' : ''}${Math.round(n * 100)} %`)
export const date = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '—')
export const dateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—')
export const COUNTRY: Record<string, string> = { FR: 'France', DE: 'Allemagne', IT: 'Italie', ES: 'Espagne', BE: 'Belgique', NL: 'Pays-Bas', PL: 'Pologne', PT: 'Portugal', AT: 'Autriche', LU: 'Luxembourg', UK: 'Royaume-Uni', IE: 'Irlande', CZ: 'Tchéquie', LT: 'Lituanie', SK: 'Slovaquie', HU: 'Hongrie', RO: 'Roumanie', SE: 'Suède', FI: 'Finlande', DK: 'Danemark', GR: 'Grèce', HR: 'Croatie' }
export const country = (c: string) => COUNTRY[c] ?? c
