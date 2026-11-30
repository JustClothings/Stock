export type Status = 'ok' | 'warn' | 'alert' | 'none'
export type Model = 'ONE' | 'PRO'
export type CategoryId = 'oxygene' | 'coag' | 'immu' | 'meta' | 'avance'
export type Source = 'optique' | 'cartouche' | 'laboratoire'
export type CartridgeId = 'BASIC' | 'COAG' | 'INFLAM' | 'ADVANCED'
export type ScenarioId = 'stable' | 'hb' | 'crp' | 'inr' | 'spo2' | 'gly'
export type TabId = 'accueil' | 'sang' | 'alertes' | 'conseils' | 'profil' | 'intervention'
export type Range = '7j' | '30j' | '6m'

export interface Param {
  id: string
  label: string
  short?: string
  unit: string
  cat: CategoryId | 'vital'
  /** Intervalle de référence indicatif ; null = pas de borne. */
  ref: [number | null, number | null]
  /** Seuils au-delà desquels l'alerte devient rouge. */
  crit?: [number | null, number | null]
  decimals: number
  source: Source
  cartridges?: CartridgeId[]
  info: string
  interest: string
  limits: string
  /** Paramètre non dosé dans le profil de démonstration. */
  notMeasured?: boolean
}

export interface Point { t: number; v: number }

export interface Treatment { id: string; name: string; dose: string; times: string[]; note?: string }

export interface Profile {
  firstName: string
  age: number
  height: number
  weight: number
  bloodGroup: string
  history: string
  allergies: string
}

export interface AlertItem {
  id: string
  paramId?: string
  level: Exclude<Status, 'none'>
  title: string
  value?: string
  date: number
  explanation: string
  action: string
  read: boolean
  resolved?: boolean
}

export interface AnalysisRecord {
  id: string
  date: number
  cartridge: CartridgeId | 'LABO'
  results: { paramId: string; value: number }[]
}

export interface DoseLog { id: string; treatmentId: string; time: string; date: number; state: 'pris' | 'reporté' | 'oublié' }

export interface Settings {
  model: Model
  onboarded: boolean
  notif: { orange: boolean; conseils: boolean; rappels: boolean; resume: boolean }
  privacy: { localOnly: boolean; shareDoctor: boolean; anonymousStats: boolean }
}
