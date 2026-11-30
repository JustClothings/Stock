import type { ScenarioId, Treatment } from '../types'

/** Valeurs du profil de démonstration (Nathan, 22 ans), état stable. */
export const BASE: Record<string, number> = {
  fc: 62, spo2: 98, temp: 33.8, vfc: 58,
  hb: 14.8, ht: 44, gr: 4.9, vgm: 90, tcmh: 30.2, ccmh: 33.6,
  plq: 245, vpm: 9.8, tp: 95, inr: 1.0, tca: 1.05, fib: 3.0, dd: 280,
  leuco: 6.2, pnn: 3.6, lympho: 1.9, mono: 0.5, eos: 0.15, baso: 0.03, crp: 2, vs: 6,
  gly: 0.95, hba1c: 5.3, chol: 1.75, hdl: 0.55, ldl: 1.02, tg: 0.9, creat: 82, na: 140, k: 4.2,
  tropo: 4, bnp: 35, asat: 22, alat: 25, ggt: 18, dfg: 118, ace: 1.2,
}

export interface Scenario {
  id: ScenarioId
  label: string
  summary: string
  /** Valeurs actuelles qui diffèrent de BASE. */
  values: Record<string, number>
  /** Nombre de jours sur lesquels la dérive s'installe. */
  onset: number
  treatments?: Treatment[]
  inrTarget?: [number, number]
  activity: { steps: number; sleep: number; still: number; active: number }
  symptoms?: string
}

export const SCENARIOS: Scenario[] = [
  { id: 'stable', label: 'Santé stable', summary: 'Toutes les valeurs dans les intervalles de référence.', values: {}, onset: 0,
    activity: { steps: 9420, sleep: 7.6, still: 210, active: 48 } },
  { id: 'hb', label: 'Hémoglobine basse', summary: "Baisse progressive de l'hémoglobine sur six semaines, globules plus petits : profil évocateur d'une carence en fer, à confirmer.",
    values: { hb: 10.6, ht: 34, gr: 4.3, vgm: 76, tcmh: 24.6, ccmh: 31.2, fc: 74, vfc: 44, plq: 410 }, onset: 42,
    activity: { steps: 6100, sleep: 8.4, still: 290, active: 22 }, symptoms: 'Fatigue à l\'effort déclarée' },
  { id: 'crp', label: 'CRP élevée', summary: "Syndrome inflammatoire depuis quatre jours : CRP, leucocytes et neutrophiles en hausse, température cutanée et fréquence cardiaque augmentées.",
    values: { crp: 48, leuco: 13.4, pnn: 10.6, lympho: 1.6, vs: 34, fib: 5.6, temp: 35.0, fc: 84, vfc: 31, dd: 640 }, onset: 4,
    activity: { steps: 2300, sleep: 9.1, still: 520, active: 6 }, symptoms: 'Fièvre à 38,6 °C déclarée' },
  { id: 'inr', label: 'INR hors plage', summary: "Traitement antivitamine K (fictif) avec une cible d'INR entre 2 et 3 : INR mesuré à 4,6 après une cure d'antibiotiques.",
    values: { inr: 4.6, tp: 14 }, onset: 10, inrTarget: [2, 3],
    treatments: [
      { id: 'avk', name: 'Warfarine (fictif)', dose: 'Dose fixée par le médecin', times: ['18:00'], note: 'Cible INR 2 – 3' },
      { id: 'atb', name: 'Amoxicilline (fictif)', dose: '1 g', times: ['08:00', '14:00', '20:00'], note: 'Jusqu\'au 7e jour' },
    ],
    activity: { steps: 8300, sleep: 7.2, still: 240, active: 35 } },
  { id: 'spo2', label: 'Saturation basse', summary: "SpO₂ nocturne autour de 88 % sur trois nuits, fréquence cardiaque au repos augmentée.",
    values: { spo2: 88, fc: 96, vfc: 26, temp: 34.4 }, onset: 3,
    activity: { steps: 3100, sleep: 5.8, still: 430, active: 4 }, symptoms: 'Essoufflement déclaré' },
  { id: 'gly', label: 'Glycémie anormale', summary: "Glycémie à jeun à 1,34 g/L et HbA1c à 6,4 % : hyperglycémie à confirmer par un second dosage.",
    values: { gly: 1.34, hba1c: 6.4, tg: 2.1, hdl: 0.36, ldl: 1.48, chol: 2.26 }, onset: 90,
    activity: { steps: 4200, sleep: 6.4, still: 380, active: 12 } },
]

export const SCENARIO = Object.fromEntries(SCENARIOS.map(s => [s.id, s])) as Record<ScenarioId, Scenario>

export const DEFAULT_TREATMENTS: Treatment[] = [
  { id: 'vitd', name: 'Vitamine D3 (fictif)', dose: '50 000 UI', times: ['09:00'], note: '1 fois par mois' },
]

export const valuesFor = (id: ScenarioId): Record<string, number> => ({ ...BASE, ...SCENARIO[id].values })
