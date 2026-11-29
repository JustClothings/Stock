const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
const eur0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const pct = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 })

export const money = (n: number) => eur.format(Number.isFinite(n) ? n : 0)
export const money0 = (n: number) => eur0.format(Number.isFinite(n) ? n : 0)
export const percent = (n: number) => (Number.isFinite(n) ? pct.format(n) : '—')
export const shortMoney = (n: number) =>
  Math.abs(n) >= 1000 ? `${(n / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k€` : `${Math.round(n)} €`

export const today = () => new Date().toISOString().slice(0, 10)
export const fmtDate = (d: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('fr-FR') : '—')
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

export const daysBetween = (a: string, b: string) => {
  const d = Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000)
  return Number.isFinite(d) ? Math.max(0, d) : 0
}

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
export const monthLabel = (key: string) => {
  const [y, m] = key.split('-')
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`
}
