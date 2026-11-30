import { PARAMS } from '../data/params'
import { SCENARIO } from '../data/scenarios'
import type { AnalysisRecord, ScenarioId } from '../types'
import { DAY, history, statusOf } from './data'

export interface HemoIndex { score: number; stability: number; availability: number; label: string; level: 'ok' | 'warn' | 'alert'; summary: string }

/** Indice HEMO : stabilité des valeurs et disponibilité des données. Jamais un diagnostic. */
export function hemoIndex(sc: ScenarioId, vals: Record<string, number>, records: AnalysisRecord[], connected: boolean): HemoIndex {
  let penalty = 0, warn = 0, alert = 0
  for (const p of PARAMS) {
    const s = statusOf(p, vals[p.id], sc)
    if (s === 'warn') { warn++; penalty += p.source === 'optique' ? 4 : 6 }
    if (s === 'alert') { alert++; penalty += 22 }
  }
  const stability = Math.max(10, 100 - penalty)
  const measurable = PARAMS.filter(p => !p.notMeasured)
  const recent = measurable.filter(p => {
    if (p.source === 'optique') return connected
    const h = history(p.id, sc, records)
    return h.length && h[h.length - 1].t > Date.now() - 30 * DAY
  }).length
  const availability = recent / measurable.length
  const score = Math.round(stability * 0.8 + availability * 20)
  const level = alert ? 'alert' : warn ? 'warn' : 'ok'
  const label = level === 'ok' ? 'Stable' : level === 'warn' ? 'À surveiller' : 'Évaluation conseillée'
  const summary = level === 'ok'
    ? `Toutes vos valeurs suivies sont dans leurs intervalles de référence. ${Math.round(availability * 100)} % des paramètres ont une mesure de moins de 30 jours.`
    : `${alert ? `${alert} valeur${alert > 1 ? 's' : ''} en alerte` : ''}${alert && warn ? ' et ' : ''}${warn ? `${warn} valeur${warn > 1 ? 's' : ''} à surveiller` : ''}. ${SCENARIO[sc].summary}`
  return { score, stability, availability, label, level, summary }
}

export type AdviceCat = 'hydratation' | 'activite' | 'alimentation' | 'sommeil' | 'cardio' | 'suivi'
export interface Advice { id: string; cat: AdviceCat; title: string; text: string; priority: number; why?: string }

export const ADVICE_CATS: { id: AdviceCat; label: string }[] = [
  { id: 'hydratation', label: 'Hydratation' },
  { id: 'activite', label: 'Activité physique' },
  { id: 'alimentation', label: 'Alimentation' },
  { id: 'sommeil', label: 'Sommeil' },
  { id: 'cardio', label: 'Prévention cardiovasculaire' },
  { id: 'suivi', label: 'Suivi médical' },
]

export function adviceFor(sc: ScenarioId): Advice[] {
  const a = SCENARIO[sc].activity
  const list: Advice[] = [
    { id: 'h1', cat: 'hydratation', title: 'Environ 1,5 litre d\'eau par jour', text: "Buvez régulièrement, davantage par forte chaleur et autour de l'effort. Une urine claire est un bon repère.", priority: 1 },
    { id: 'h2', cat: 'hydratation', title: 'Avant chaque micro-prélèvement', text: "Un grand verre d'eau 30 minutes avant la cartouche facilite le prélèvement et évite une hémoconcentration.", priority: 1 },
    { id: 'a1', cat: 'activite', title: a.steps >= 8000 ? `${a.steps.toLocaleString('fr-FR')} pas hier, objectif atteint` : `${a.steps.toLocaleString('fr-FR')} pas hier`, text: a.steps >= 8000 ? 'Gardez ce rythme : 150 minutes d\'activité modérée par semaine sont recommandées.' : 'Visez 8 000 pas : une marche de 20 minutes après le déjeuner suffit souvent à combler l\'écart.', priority: a.steps >= 8000 ? 1 : 3, why: 'Basé sur votre activité d\'hier' },
    { id: 'a2', cat: 'activite', title: `${Math.floor(a.still / 60)} h ${a.still % 60} min d'immobilité`, text: 'Levez-vous quelques minutes toutes les heures : la station assise prolongée ralentit la circulation veineuse des jambes.', priority: a.still > 300 ? 3 : 1, why: 'Détecté par l\'accéléromètre' },
    { id: 'n1', cat: 'alimentation', title: 'Des légumes verts chaque jour', text: 'Ils apportent folates et vitamine K. Une assiette composée pour moitié de légumes est un bon repère.', priority: 1 },
    { id: 's1', cat: 'sommeil', title: `${a.sleep.toLocaleString('fr-FR')} h de sommeil cette nuit`, text: a.sleep >= 7 ? 'Durée satisfaisante. Gardez des horaires réguliers, y compris le week-end.' : 'Visez 7 à 9 heures : couchez-vous 30 minutes plus tôt ce soir et coupez les écrans une heure avant.', priority: a.sleep >= 7 ? 1 : 3, why: 'Mesuré par le bracelet' },
    { id: 'c1', cat: 'cardio', title: 'Les quatre piliers', text: 'Ne pas fumer, bouger chaque jour, limiter sel et alcool, connaître sa tension et son LDL-cholestérol.', priority: 1 },
    { id: 'm1', cat: 'suivi', title: 'Un bilan sanguin de référence', text: 'À 22 ans, un bilan de base aide à interpréter les suivants. Pensez aussi à connaître votre groupe sanguin, encore inconnu dans votre profil.', priority: 1 },
    { id: 'm2', cat: 'suivi', title: 'Vaccinations à jour', text: 'Vérifiez le rappel diphtérie-tétanos-polio de 25 ans avec votre médecin.', priority: 1 },
  ]
  const s: Record<ScenarioId, Advice[]> = {
    stable: [{ id: 'x0', cat: 'activite', title: 'Profitez de vos bonnes valeurs', text: 'Votre fréquence au repos et votre VFC sont dans votre meilleure zone : c\'est un bon jour pour une séance plus intense.', priority: 4, why: 'VFC 58 ms, FC repos 62 bpm' }],
    hb: [
      { id: 'x1', cat: 'alimentation', title: 'Des aliments riches en fer', text: 'Boudin noir, viande rouge deux fois par semaine, lentilles, pois chiches, tofu. Associez-les à une source de vitamine C (agrumes, poivron) et évitez le thé ou le café au même repas.', priority: 5, why: 'Hémoglobine et VGM en baisse' },
      { id: 'x2', cat: 'suivi', title: 'Faites doser votre ferritine', text: 'Elle mesure les réserves en fer. Ne prenez pas de fer sans avis médical : il faut d\'abord comprendre la cause de la baisse.', priority: 5 },
      { id: 'x3', cat: 'activite', title: 'Allégez l\'effort intense', text: 'Avec une hémoglobine plus basse, l\'essoufflement vient plus vite. Préférez l\'endurance douce en attendant l\'avis médical.', priority: 3 },
    ],
    crp: [
      { id: 'x4', cat: 'sommeil', title: 'Priorité au repos', text: 'Votre VFC a chuté et votre température cutanée a monté : laissez votre organisme récupérer, pas de sport tant que la fièvre persiste.', priority: 5, why: 'VFC 31 ms, température +1,2 °C' },
      { id: 'x5', cat: 'hydratation', title: 'Boire davantage avec la fièvre', text: 'La fièvre augmente les pertes en eau : ajoutez 0,5 litre par jour et par degré au-dessus de 37 °C.', priority: 4 },
      { id: 'x6', cat: 'suivi', title: 'Consultez sous 48 heures', text: 'Une CRP à 48 mg/L avec fièvre justifie un examen médical. Ne prenez pas d\'antibiotique sans prescription.', priority: 5 },
    ],
    inr: [
      { id: 'x7', cat: 'suivi', title: 'Appelez votre médecin aujourd\'hui', text: 'Votre INR est au-dessus de la cible. Seul le médecin qui suit votre traitement peut adapter la dose ; notez vos dernières prises dans HEMO-DOSE.', priority: 6 },
      { id: 'x8', cat: 'alimentation', title: 'Une vitamine K régulière', text: 'Ne supprimez pas les légumes verts : gardez des quantités stables d\'un jour à l\'autre pour un INR prévisible.', priority: 4 },
      { id: 'x9', cat: 'activite', title: 'Évitez les sports à risque de choc', text: 'Tant que l\'INR est élevé, le risque de saignement est accru : pas de sports de contact ni d\'escalade.', priority: 4 },
    ],
    spo2: [
      { id: 'x10', cat: 'suivi', title: 'Vérifiez votre saturation', text: 'Mesurez avec un oxymètre de doigt, au repos. En cas d\'essoufflement ou de valeur sous 90 % : appelez le 15.', priority: 6 },
      { id: 'x11', cat: 'sommeil', title: 'Parlez des apnées du sommeil', text: 'Des désaturations nocturnes répétées, un sommeil court et non réparateur peuvent évoquer des apnées : un enregistrement du sommeil peut être prescrit.', priority: 4 },
    ],
    gly: [
      { id: 'x12', cat: 'alimentation', title: 'Moins de sucres rapides', text: 'Remplacez sodas et jus par de l\'eau, privilégiez les féculents complets et les légumineuses, gardez les desserts sucrés pour les repas.', priority: 5, why: 'Glycémie 1,34 g/L, HbA1c 6,4 %' },
      { id: 'x13', cat: 'activite', title: '15 minutes de marche après les repas', text: 'Les muscles consomment le glucose : une marche après le dîner abaisse nettement le pic de glycémie.', priority: 5 },
      { id: 'x14', cat: 'cardio', title: 'Vos lipides sont aussi à surveiller', text: 'Triglycérides élevés et HDL bas accompagnent souvent l\'hyperglycémie. Votre médecin évaluera votre risque cardiovasculaire global.', priority: 4 },
      { id: 'x15', cat: 'suivi', title: 'Confirmez au laboratoire', text: 'Une deuxième glycémie à jeun est nécessaire avant toute conclusion.', priority: 5 },
    ],
  }
  return [...s[sc], ...list].sort((x, y) => y.priority - x.priority)
}
