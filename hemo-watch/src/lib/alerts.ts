import { PARAM, PARAMS } from '../data/params'
import { SCENARIO, valuesFor } from '../data/scenarios'
import type { AlertItem, ScenarioId, Status } from '../types'
import { DAY, fmt, fmtRef, statusOf } from './data'

const URG = 'En cas de douleur thoracique, d\'essoufflement soudain, de malaise grave ou de perte de connaissance : appelez le 15 (SAMU) ou le 112.'

interface Ctx { v: number; s: Status; sc: ScenarioId; vals: Record<string, number> }

const TEXTS: Record<string, (c: Ctx) => { title: string; explanation: string; action: string }> = {
  hb: ({ v, vals }) => ({
    title: "Baisse d'hémoglobine",
    explanation: `Hémoglobine à ${fmt(v, 1)} g/dL contre ${fmt(valuesFor('stable').hb, 1)} g/dL il y a six semaines. Les globules rouges sont plus petits (VGM ${fmt(vals.vgm, 0)} fL) : un manque de fer est une cause fréquente, mais pas la seule (saignement digestif ou gynécologique, alimentation, maladie chronique).`,
    action: "Prenez rendez-vous avec votre médecin dans les prochains jours pour un bilan (ferritine, recherche d'un saignement). Consultez sans attendre en cas d'essoufflement au repos, de palpitations, de malaise ou de sang dans les selles.",
  }),
  ht: ({ v }) => ({ title: 'Hématocrite bas', explanation: `Hématocrite à ${fmt(v, 0)} %, cohérent avec la baisse d'hémoglobine.`, action: "À interpréter avec l'hémoglobine lors de la consultation." }),
  spo2: ({ v, s }) => ({
    title: 'Désaturation',
    explanation: `SpO₂ moyenne à ${fmt(v, 0)} % sur les trois dernières nuits (valeur habituelle : 97 – 98 %). Une mesure au poignet peut sous-estimer la saturation : elle doit être vérifiée.`,
    action: s === 'alert'
      ? "Vérifiez dès maintenant avec un oxymètre de doigt, au repos et au chaud. Si vous êtes essoufflé, si vos lèvres bleuissent, si vous êtes confus ou si la valeur reste sous 90 % : appelez le 15 ou le 112. Sinon, contactez un médecin aujourd'hui."
      : "Vérifiez avec un oxymètre de doigt au repos et parlez-en à votre médecin si la baisse se répète.",
  }),
  plq: ({ v }) => ({
    title: v > 400 ? 'Plaquettes élevées' : 'Plaquettes basses',
    explanation: v > 400
      ? `Plaquettes à ${fmt(v, 0)} G/L. Une hausse modérée est le plus souvent réactionnelle (carence en fer, inflammation, après un saignement).`
      : `Plaquettes à ${fmt(v, 0)} G/L. Une baisse peut être fausse (agrégation dans le tube) et doit être contrôlée.`,
    action: v > 400 ? 'À contrôler lors du prochain bilan, avec votre médecin.' : 'Faites contrôler la numération au laboratoire. Consultez rapidement en cas de bleus spontanés, de saignement des gencives ou de taches rouges sur la peau.',
  }),
  inr: ({ v, sc }) => {
    const t = SCENARIO[sc].inrTarget
    return {
      title: t ? 'INR hors objectif thérapeutique' : 'INR allongé',
      explanation: t
        ? `INR à ${fmt(v, 1)} pour une cible de ${fmt(t[0], 0)} à ${fmt(t[1], 0)}. Les antibiotiques en cours peuvent renforcer l'effet de l'antivitamine K. Le risque de saignement augmente au-dessus de la cible.`
        : `INR à ${fmt(v, 1)} sans traitement anticoagulant déclaré.`,
      action: "Contactez aujourd'hui le médecin qui suit votre traitement et ne modifiez pas la dose vous-même. Appelez le 15 en cas de saignement abondant ou qui ne s'arrête pas, de sang dans les urines ou les selles, de maux de tête violents ou de chute avec choc à la tête.",
    }
  },
  crp: ({ v, vals }) => ({
    title: 'CRP élevée',
    explanation: `CRP à ${fmt(v, 0)} mg/L (référence < 5), avec leucocytes à ${fmt(vals.leuco, 1)} G/L et neutrophiles à ${fmt(vals.pnn, 1)} G/L. Ce profil indique une inflammation ; une infection est possible, mais la CRP seule ne permet ni de la confirmer ni d'en trouver l'origine.`,
    action: "Consultez un médecin dans les 24 à 48 heures, plus tôt si la fièvre dépasse 39 °C ou dure plus de trois jours. Appelez le 15 en cas de confusion, de respiration difficile ou de taches sur la peau qui ne s'effacent pas à la pression.",
  }),
  leuco: ({ v }) => ({ title: v > 10 ? 'Leucocytes élevés' : 'Leucocytes bas', explanation: `Leucocytes à ${fmt(v, 1)} G/L.`, action: 'À interpréter avec la formule et le contexte (fièvre, médicaments) lors de la consultation.' }),
  pnn: ({ v }) => ({ title: v > 7 ? 'Neutrophiles élevés' : 'Neutrophiles bas', explanation: `Neutrophiles à ${fmt(v, 1)} G/L. Une hausse accompagne souvent une infection bactérienne ou une inflammation.`, action: 'À discuter avec votre médecin, avec la CRP.' }),
  dd: ({ v }) => ({
    title: 'D-dimères au-dessus du seuil',
    explanation: `D-dimères à ${fmt(v, 0)} ng/mL (seuil 500). Dans un contexte inflammatoire, cette hausse est fréquente et non spécifique : elle ne signifie pas qu'il existe une thrombose.`,
    action: "Signalez ce résultat à votre médecin. Appelez le 15 en cas de douleur ou de gonflement d'un mollet, d'essoufflement brutal ou de douleur thoracique.",
  }),
  gly: ({ v }) => ({
    title: 'Glycémie anormale',
    explanation: `Glycémie à jeun à ${fmt(v, 2)} g/L (référence 0,70 – 1,10). Au-delà de 1,26 g/L sur deux dosages, on parle de diabète ; une valeur unique ne suffit pas.`,
    action: "Refaites une glycémie à jeun au laboratoire et parlez-en à votre médecin. Consultez rapidement en cas de soif intense, d'urines abondantes ou d'amaigrissement inexpliqué.",
  }),
  hba1c: ({ v }) => ({ title: 'HbA1c élevée', explanation: `HbA1c à ${fmt(v, 1)} % : la glycémie moyenne des trois derniers mois est au-dessus de la normale (< 5,7 %).`, action: 'À confirmer et à interpréter par votre médecin, avec la glycémie à jeun.' }),
  vfc: ({ v }) => ({ title: 'Variabilité cardiaque basse', explanation: `VFC nocturne à ${fmt(v, 0)} ms, nettement sous votre moyenne : signe de fatigue, de stress ou de maladie en cours.`, action: 'Privilégiez le repos et observez l\'évolution sur les prochaines nuits.' }),
  fc: ({ v }) => ({ title: 'Fréquence cardiaque au repos inhabituelle', explanation: `Fréquence au repos à ${fmt(v, 0)} bpm.`, action: 'Si elle persiste ou s\'accompagne de palpitations, de malaise ou d\'essoufflement, consultez.' }),
}

/** Alertes générées à partir des valeurs actuelles. */
export function liveAlerts(sc: ScenarioId, vals: Record<string, number>, now = Date.now()): AlertItem[] {
  const out: AlertItem[] = []
  const onAvk = !!SCENARIO[sc].inrTarget
  for (const p of PARAMS) {
    const v = vals[p.id]
    if (v == null) continue
    if (onAvk && p.id === 'tp') continue
    const s = statusOf(p, v, sc)
    if (s !== 'warn' && s !== 'alert') continue
    const t = TEXTS[p.id]?.({ v, s, sc, vals }) ?? {
      title: `${p.short ?? p.label} hors référence`,
      explanation: `${p.label} à ${fmt(v, p.decimals)}${p.unit ? ' ' + p.unit : ''}, en dehors de l'intervalle de référence indicatif (${fmtRef(p, sc)}). Un écart isolé est souvent sans conséquence.`,
      action: 'À contrôler et à discuter avec votre médecin lors du prochain bilan.',
    }
    out.push({ id: `live-${sc}-${p.id}`, paramId: p.id, level: s, value: `${fmt(v, p.decimals)}${p.unit ? ' ' + p.unit : ''}`, date: now - (p.source === 'optique' ? 2 : 26) * 3_600_000, read: false, ...t,
      action: t.action + (s === 'alert' ? ' ' + URG : '') })
  }
  return out.sort((a, b) => (a.level === 'alert' ? 0 : 1) - (b.level === 'alert' ? 0 : 1))
}

/** Historique fictif d'alertes passées, résolues. */
export function pastAlerts(now = Date.now()): AlertItem[] {
  return [
    { id: 'past-1', paramId: 'spo2', level: 'warn', title: 'Désaturation brève', value: '93 %', date: now - 38 * DAY, read: true, resolved: true,
      explanation: 'SpO₂ à 93 % pendant 12 minutes, une nuit, avec un bracelet desserré.', action: 'Vérification les nuits suivantes : valeurs normales. Aucune suite.' },
    { id: 'past-2', paramId: 'crp', level: 'warn', title: 'CRP élevée', value: '12 mg/L', date: now - 76 * DAY, read: true, resolved: true,
      explanation: 'CRP à 12 mg/L le lendemain d\'un semi-marathon.', action: 'Contrôle à 7 jours : 2 mg/L. Hausse liée à l\'effort.' },
    { id: 'past-3', paramId: 'fc', level: 'ok', title: 'Fréquence cardiaque revenue à la normale', value: '61 bpm', date: now - 120 * DAY, read: true, resolved: true,
      explanation: 'Après une semaine de fréquence au repos plus élevée (73 bpm) pendant un rhume.', action: 'Aucune action nécessaire.' },
  ]
}

export const URGENCE = URG

export const LEVEL = {
  ok: { label: 'Stable', color: 'text-ok', bg: 'bg-ok', soft: 'bg-ok/12' },
  warn: { label: 'À surveiller', color: 'text-warn', bg: 'bg-warn', soft: 'bg-warn/12' },
  alert: { label: 'Évaluation urgente', color: 'text-blood', bg: 'bg-blood', soft: 'bg-blood/15' },
  none: { label: 'Non mesuré', color: 'text-mute', bg: 'bg-mute', soft: 'bg-white/5' },
} as const

export { PARAM }
