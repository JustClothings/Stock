import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { Lock } from 'lucide-react'
import { getLock, isUnlocked, lockNow, markUnlocked, verify } from '../lib/lock'
import { isSite } from '../lib/site'

// L'application (et ses moteurs Fast Buy / Niche Hunter) n'est chargée qu'APRÈS déverrouillage.
const App = lazy(() => import('../App'))

export function LockGate() {
  // site privé Claude : l'accès est déjà réservé à ton compte Claude, pas de second code
  const [open, setOpen] = useState(() => isSite || !getLock() || isUnlocked())

  // verrouillage automatique : inactivité ou app restée en arrière-plan
  useEffect(() => {
    const cfg = getLock()
    if (isSite || !open || !cfg || !cfg.autoLockMin) return
    const limit = cfg.autoLockMin * 60_000
    let last = Date.now()
    let hiddenAt = 0
    const lock = () => { lockNow(); location.reload() }
    const bump = () => { last = Date.now() }
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (hiddenAt && Date.now() - hiddenAt >= limit) lock()
    }
    const t = setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - last >= limit) lock() }, 15_000)
    const evs = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(t); evs.forEach((e) => window.removeEventListener(e, bump)); document.removeEventListener('visibilitychange', onVis) }
  }, [open])

  if (!open) return <LockScreen onUnlock={() => { markUnlocked(); setOpen(true) }} />
  return <Suspense fallback={null}><App /></Suspense>
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const r = await verify(code)
    setBusy(false)
    if (r.ok) return onUnlock()
    setCode('')
    setErr(r.waitMs ? `${r.message} : réessaie dans ${Math.ceil(r.waitMs / 1000)} s` : r.message)
  }
  return (
    <div className="lock-screen">
      <form className="card lock-card" onSubmit={submit}>
        <img src="favicon.svg" alt="" width={48} height={48} />
        <h1><Lock size={18} /> Accès privé</h1>
        <p className="sub">Saisis ton code d’accès pour ouvrir l’application.</p>
        <input className="input" type="password" autoComplete="current-password" autoFocus aria-label="Code d’accès" value={code} onChange={(e) => { setCode(e.target.value); setErr('') }} />
        {err && <p className="neg" role="alert">{err}</p>}
        <button className="btn primary" disabled={busy || !code}>{busy ? 'Vérification…' : 'Déverrouiller'}</button>
      </form>
    </div>
  )
}
