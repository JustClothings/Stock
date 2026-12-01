import { useState } from 'react'
import { Lock, LockOpen } from 'lucide-react'
import { Field } from './ui'
import { getLock, lockNow, MIN_CODE, removeLock, setLock, updateAutoLock, verify } from '../lib/lock'

/** Réglages → Accès privé : définir, changer ou retirer le code d'accès. */
export function PrivateAccess({ notify }: { notify: (m: string) => void }) {
  const [cfg, setCfg] = useState(getLock)
  const [current, setCurrent] = useState('')
  const [code, setCode] = useState('')
  const [confirm2, setConfirm2] = useState('')
  const [auto, setAuto] = useState(cfg?.autoLockMin ?? 15)

  const checkCurrent = async () => {
    if (!cfg) return true
    const r = await verify(current)
    if (!r.ok) notify(r.waitMs ? `${r.message} : réessaie dans ${Math.ceil(r.waitMs / 1000)} s` : 'Code actuel incorrect')
    return r.ok
  }
  const save = async () => {
    if (code !== confirm2) return notify('Les deux codes ne correspondent pas')
    if (code.length < MIN_CODE) return notify(`Au moins ${MIN_CODE} caractères`)
    if (!(await checkCurrent())) return
    await setLock(code, auto)
    setCfg(getLock()); setCurrent(''); setCode(''); setConfirm2('')
    notify(cfg ? 'Code d’accès modifié' : 'Accès privé activé')
  }
  const remove = async () => {
    if (!(await checkCurrent())) return
    removeLock(); setCfg(null); setCurrent('')
    notify('Accès privé désactivé')
  }

  return (
    <div className="card mb">
      <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{cfg ? <Lock size={18} /> : <LockOpen size={18} />} Accès privé</h2>
      <p className="sub">
        {cfg ? 'Activé : un code est demandé à l’ouverture de l’app sur cet appareil.' : 'Désactivé : n’importe qui ayant cet appareil en main peut ouvrir l’app.'}{' '}
        Le code est vérifié localement (dérivation PBKDF2, jamais stocké en clair). À définir sur chaque appareil. Il protège l’accès à l’interface et à tes données sur cet appareil ;
        il ne rend pas l’adresse du site elle-même privée.
      </p>
      <div className="form-grid">
        {cfg && <Field label="Code actuel"><input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>}
        <Field label={cfg ? 'Nouveau code' : `Code d’accès (${MIN_CODE} caractères min.)`}><input className="input" type="password" autoComplete="new-password" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <Field label="Confirmer le code"><input className="input" type="password" autoComplete="new-password" value={confirm2} onChange={(e) => setConfirm2(e.target.value)} /></Field>
        <Field label="Verrouillage automatique">
          <select className="input" value={auto} onChange={(e) => { const v = Number(e.target.value); setAuto(v); if (cfg) { updateAutoLock(v); setCfg(getLock()) } }}>
            <option value={5}>Après 5 min</option><option value={15}>Après 15 min</option><option value={60}>Après 1 h</option><option value={0}>Jamais (fermeture de l’onglet)</option>
          </select>
        </Field>
      </div>
      <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
        <button className="btn primary" disabled={!code} onClick={() => void save()}><Lock size={16} /> {cfg ? 'Changer le code' : 'Activer l’accès privé'}</button>
        {cfg && <button className="btn" onClick={() => { lockNow(); location.reload() }}>Verrouiller maintenant</button>}
        {cfg && <button className="btn danger" disabled={!current} onClick={() => void remove()}>Désactiver</button>}
      </div>
    </div>
  )
}
