import { money } from '../../lib/format'

export const fmtD = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '—')
export const eur = (n: number | null | undefined) => (n === null || n === undefined ? '—' : money(n))
export const scoreColor = (n: number) => (n >= 70 ? 'var(--good)' : n >= 50 ? 'var(--warn)' : 'var(--bad)')
