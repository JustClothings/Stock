import { Bell, Copy, Download, FileHeart, Lock, Pencil, Pill as PillIcon, Plus, RotateCcw, Trash2, User, Watch } from 'lucide-react'
import { useState } from 'react'
import { Btn, Card, Disclaimer, Fictive, SectionTitle, Toggle, cx } from '../components/ui'
import { PARAM } from '../data/params'
import { SCENARIO } from '../data/scenarios'
import { fmt, fmtDateTime } from '../lib/data'
import { useStore } from '../lib/store'
import { useUI } from '../lib/ui'
import type { Model, Profile as P, Treatment } from '../types'

export const MODELS: { id: Model; name: string; price: string; features: string[] }[] = [
  { id: 'ONE', name: 'HEMO WATCH ONE', price: '349 €', features: ['Constantes en continu', 'Analyses par cartouche', 'Alertes et conseils', 'Historique illimité'] },
  { id: 'PRO', name: 'HEMO WATCH PRO', price: '549 €', features: ['Tout ONE', 'Onglet Intervention', 'HEMO-COMPRESS, HEMO-DOSE', 'THERMO-CARE, GLUCO-ACTIVE'] },
]

export function Profile() {
  const s = useStore()
  const { openScenarios, toast } = useUI()
  const [edit, setEdit] = useState(false)
  const [draft, setDraft] = useState<P>(s.profile)
  const [newT, setNewT] = useState({ name: '', dose: '', time: '08:00' })
  const scT = SCENARIO[s.scenario].treatments ?? []
  const custom = s.treatments.filter(t => !scT.some(x => x.id === t.id))

  const dossier = () => ({
    avertissement: 'Données fictives générées par la démonstration HEMO WATCH.',
    exporteLe: new Date().toISOString(), profil: s.profile, modele: s.settings.model, scenario: SCENARIO[s.scenario].label,
    traitements: s.treatments, valeursActuelles: Object.fromEntries(Object.entries(s.values).map(([k, v]) => [PARAM[k].label, `${fmt(v, PARAM[k].decimals)} ${PARAM[k].unit}`.trim()])),
    analyses: s.records, alertes: s.alerts.map(a => ({ titre: a.title, niveau: a.level, valeur: a.value, date: new Date(a.date).toISOString(), resolue: !!a.resolved })),
  })
  const download = () => {
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(dossier(), null, 2)], { type: 'application/json' }))
      const a = document.createElement('a'); a.href = url; a.download = `hemo-watch-dossier-${new Date().toISOString().slice(0, 10)}.json`; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 2000); toast('Dossier exporté')
    } catch { toast('Téléchargement indisponible ici : utilisez « Copier »') }
  }
  const copy = async () => { try { await navigator.clipboard.writeText(JSON.stringify(dossier(), null, 2)); toast('Dossier copié dans le presse-papiers') } catch { toast('Copie refusée par le navigateur') } }
  const addT = () => {
    if (!newT.name.trim()) return
    const t: Treatment = { id: 't' + Date.now(), name: newT.name.trim(), dose: newT.dose.trim() || '—', times: [newT.time] }
    s.setTreatments([...custom, t]); setNewT({ name: '', dose: '', time: '08:00' }); toast('Traitement ajouté')
  }
  const field = (k: keyof P, label: string, type = 'text') => <label className="text-xs text-mute">{label}
    <input type={type} value={draft[k] as string | number} onChange={e => setDraft({ ...draft, [k]: type === 'number' ? Number(e.target.value) : e.target.value })}
      className="mt-1 block w-full rounded-xl border border-line bg-ink px-3 py-2.5 text-snow" /></label>

  return <div className="fade-up">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-center gap-4"><span className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-blood to-[#5c0f1a] font-display text-2xl font-semibold">{s.profile.firstName[0]}</span>
        <div><h1 className="font-display text-3xl font-semibold tracking-tight">{s.profile.firstName}</h1><p className="text-sm text-mute">{s.profile.age} ans · {s.profile.height} cm · {s.profile.weight} kg · IMC {fmt(s.profile.weight / (s.profile.height / 100) ** 2, 1)}</p></div></div>
      <Fictive />
    </div>

    <SectionTitle action={!edit && <Btn variant="soft" onClick={() => { setDraft(s.profile); setEdit(true) }}><Pencil size={15} /> Modifier</Btn>}><span className="flex items-center gap-2"><User size={18} /> Informations</span></SectionTitle>
    <Card>
      {edit ? <form onSubmit={e => { e.preventDefault(); s.setProfile(draft); setEdit(false); toast('Profil enregistré') }}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{field('firstName', 'Prénom')}{field('age', 'Âge', 'number')}{field('height', 'Taille (cm)', 'number')}{field('weight', 'Poids (kg)', 'number')}</div>
        <label className="mt-3 block text-xs text-mute">Groupe sanguin
          <select value={draft.bloodGroup} onChange={e => setDraft({ ...draft, bloodGroup: e.target.value })} className="mt-1 block w-full rounded-xl border border-line bg-ink px-3 py-2.5 text-snow">
            {['Inconnu', 'A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−'].map(g => <option key={g}>{g}</option>)}</select></label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">{field('history', 'Antécédents déclarés')}{field('allergies', 'Allergies déclarées')}</div>
        <div className="mt-4 flex gap-2"><Btn type="submit">Enregistrer</Btn><Btn variant="ghost" onClick={() => setEdit(false)}>Annuler</Btn></div>
      </form> : <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3">
        {[['Prénom', s.profile.firstName], ['Âge', `${s.profile.age} ans`], ['Taille', `${s.profile.height} cm`], ['Poids', `${s.profile.weight} kg`], ['Groupe sanguin', s.profile.bloodGroup], ['Antécédents', s.profile.history], ['Allergies', s.profile.allergies]]
          .map(([k, v]) => <div key={k}><dt className="text-xs text-mute">{k}</dt><dd className="mt-0.5 font-medium">{v}</dd></div>)}
      </dl>}
    </Card>

    <SectionTitle><span className="flex items-center gap-2"><PillIcon size={18} /> Traitements</span></SectionTitle>
    <Card className="p-0">
      <ul className="divide-y divide-line/60">
        {s.treatments.map(t => <li key={t.id} className="flex items-center gap-3 px-5 py-3.5">
          <div className="flex-1"><div className="font-medium">{t.name}</div><div className="text-xs text-mute">{t.dose} · {t.times.join(', ')}{t.note ? ` · ${t.note}` : ''}</div></div>
          {scT.some(x => x.id === t.id) ? <span className="text-[11px] text-mute">Scénario</span>
            : <button aria-label={`Supprimer ${t.name}`} onClick={() => s.setTreatments(custom.filter(x => x.id !== t.id))} className="grid size-10 place-items-center rounded-full text-mute hover:bg-white/8 hover:text-blood"><Trash2 size={16} /></button>}
        </li>)}
        {s.treatments.length === 0 && <li className="px-5 py-4 text-sm text-mute">Aucun traitement déclaré.</li>}
      </ul>
      <form onSubmit={e => { e.preventDefault(); addT() }} className="grid grid-cols-2 gap-2 border-t border-line/60 p-4 sm:grid-cols-[2fr_1fr_auto_auto]">
        <input aria-label="Nom du traitement" placeholder="Nom du traitement" value={newT.name} onChange={e => setNewT({ ...newT, name: e.target.value })} className="col-span-2 rounded-xl border border-line bg-ink px-3 py-2.5 sm:col-span-1" />
        <input aria-label="Dose" placeholder="Dose" value={newT.dose} onChange={e => setNewT({ ...newT, dose: e.target.value })} className="rounded-xl border border-line bg-ink px-3 py-2.5" />
        <input aria-label="Heure" type="time" value={newT.time} onChange={e => setNewT({ ...newT, time: e.target.value })} className="rounded-xl border border-line bg-ink px-3 py-2.5" />
        <Btn type="submit" variant="soft" className="col-span-2 sm:col-span-1"><Plus size={16} /> Ajouter</Btn>
      </form>
    </Card>

    <SectionTitle><span className="flex items-center gap-2"><Watch size={18} /> Modèle de montre</span></SectionTitle>
    <div className="grid gap-3 sm:grid-cols-2">
      {MODELS.map(m => <button key={m.id} onClick={() => { s.setSettings(x => ({ ...x, model: m.id })); toast(`Modèle ${m.name} activé`) }} aria-pressed={s.settings.model === m.id}
        className={cx('rounded-3xl border p-5 text-left transition', s.settings.model === m.id ? 'border-blood bg-blood/10' : 'border-line bg-card hover:border-mute/50')}>
        <div className="flex items-center justify-between"><span className="font-display text-lg font-semibold">{m.name}</span><span className="text-sm text-mute">{m.price}</span></div>
        <ul className="mt-3 space-y-1 text-sm text-snow/80">{m.features.map(f => <li key={f}>· {f}</li>)}</ul>
        {s.settings.model === m.id && <span className="mt-3 inline-block rounded-full bg-blood px-3 py-1 text-xs font-bold text-white">Modèle actif</span>}
      </button>)}
    </div>
    <Card className="mt-3 flex flex-wrap items-center justify-between gap-3 p-4">
      <span className="text-sm">Bracelet : <strong>{s.watch.state === 'on' ? 'connecté' : s.watch.state === 'connecting' ? 'connexion…' : 'déconnecté'}</strong> · micrologiciel 2.4.1 (simulé)</span>
      <Btn variant="soft" onClick={s.watch.toggle} disabled={s.watch.state === 'connecting'}>{s.watch.state === 'on' ? 'Déconnecter' : 'Connecter'}</Btn>
    </Card>

    <div className="grid gap-x-6 lg:grid-cols-2">
      <div>
        <SectionTitle><span className="flex items-center gap-2"><Bell size={18} /> Notifications</span></SectionTitle>
        <Card className="divide-y divide-line/60 py-1">
          <Toggle checked label="Alertes rouges" desc="Toujours actives, pour votre sécurité" onChange={() => toast('Les alertes rouges ne peuvent pas être désactivées')} disabled />
          <Toggle checked={s.settings.notif.orange} label="Alertes orange" onChange={v => s.setSettings(x => ({ ...x, notif: { ...x.notif, orange: v } }))} />
          <Toggle checked={s.settings.notif.rappels} label="Rappels de traitement" onChange={v => s.setSettings(x => ({ ...x, notif: { ...x.notif, rappels: v } }))} />
          <Toggle checked={s.settings.notif.conseils} label="Conseil du jour" onChange={v => s.setSettings(x => ({ ...x, notif: { ...x.notif, conseils: v } }))} />
          <Toggle checked={s.settings.notif.resume} label="Résumé hebdomadaire" onChange={v => s.setSettings(x => ({ ...x, notif: { ...x.notif, resume: v } }))} />
        </Card>
      </div>
      <div>
        <SectionTitle><span className="flex items-center gap-2"><Lock size={18} /> Confidentialité</span></SectionTitle>
        <Card className="divide-y divide-line/60 py-1">
          <Toggle checked={s.settings.privacy.localOnly} label="Stockage sur cet appareil uniquement" desc="Aucune donnée n'est envoyée sur un serveur" onChange={v => s.setSettings(x => ({ ...x, privacy: { ...x.privacy, localOnly: v } }))} />
          <Toggle checked={s.settings.privacy.shareDoctor} label="Partage avec mon médecin" desc="Lien sécurisé, révocable à tout moment (simulé)" onChange={v => s.setSettings(x => ({ ...x, privacy: { ...x.privacy, shareDoctor: v } }))} />
          <Toggle checked={s.settings.privacy.anonymousStats} label="Statistiques anonymes" desc="Aide à améliorer les algorithmes" onChange={v => s.setSettings(x => ({ ...x, privacy: { ...x.privacy, anonymousStats: v } }))} />
        </Card>
      </div>
    </div>

    <SectionTitle><span className="flex items-center gap-2"><FileHeart size={18} /> Dossier médical</span></SectionTitle>
    <Card>
      <p className="text-sm text-snow/80">{s.records.length} analyse{s.records.length > 1 ? 's' : ''} par cartouche enregistrée{s.records.length > 1 ? 's' : ''}, {s.alerts.length} alertes dans l'historique{s.records.length ? `, dernière analyse le ${fmtDateTime(s.records[s.records.length - 1].date)}` : ''}.</p>
      <div className="mt-4 flex flex-wrap gap-2"><Btn onClick={download}><Download size={16} /> Exporter le dossier (JSON)</Btn><Btn variant="soft" onClick={copy}><Copy size={16} /> Copier</Btn></div>
    </Card>

    <SectionTitle>Démonstration</SectionTitle>
    <Card className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm">Scénario actif : <strong>{SCENARIO[s.scenario].label}</strong></span>
      <div className="flex flex-wrap gap-2"><Btn variant="soft" onClick={openScenarios}>Changer de scénario</Btn><Btn variant="ghost" onClick={() => { s.resetDemo(); toast('Démonstration réinitialisée') }}><RotateCcw size={16} /> Réinitialiser</Btn></div>
    </Card>
    <Disclaimer className="mt-6" />
  </div>
}
