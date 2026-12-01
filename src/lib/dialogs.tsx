// Fenêtres de confirmation intégrées à la page (confirm() et alert() sont bloqués dans le site privé).
import { useEffect, useState } from 'react'
import { Modal } from '../components/ui'

type Req = { id: number; msg: string; confirm: boolean; resolve: (ok: boolean) => void }
let push: ((r: Req) => void) | null = null
let seq = 0

function open(msg: string, confirm: boolean) {
  return new Promise<boolean>((resolve) => {
    if (!push) return resolve(confirm ? window.confirm(msg) : (window.alert(msg), true))
    push({ id: ++seq, msg, confirm, resolve })
  })
}
/** Demande une confirmation ; résout true si l'utilisateur valide. */
export const ask = (msg: string) => open(msg, true)
/** Affiche un message. */
export const say = (msg: string) => open(msg, false).then(() => undefined)

export function DialogHost() {
  const [queue, setQueue] = useState<Req[]>([])
  useEffect(() => {
    push = (r) => setQueue((q) => [...q, r])
    return () => { push = null }
  }, [])
  const cur = queue[0]
  if (!cur) return null
  const done = (ok: boolean) => {
    cur.resolve(ok)
    setQueue((q) => q.slice(1))
  }
  return (
    <Modal
      title={cur.confirm ? 'Confirmer' : 'Information'}
      onClose={() => done(false)}
      footer={cur.confirm ? (
        <>
          <button className="btn" onClick={() => done(false)}>Annuler</button>
          <button className="btn primary" autoFocus onClick={() => done(true)}>Confirmer</button>
        </>
      ) : <button className="btn primary" autoFocus onClick={() => done(true)}>OK</button>}
    >
      <p style={{ margin: 0 }}>{cur.msg}</p>
    </Modal>
  )
}
