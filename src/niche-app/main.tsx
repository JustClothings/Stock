import '../lib/storage-shim'
import { StrictMode, useCallback, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Crosshair } from 'lucide-react'
import '../index.css'
import { DialogHost } from '../lib/dialogs'
import { DEFAULT_SETTINGS } from '../lib/defaults'
import { NicheHunterApp } from './NicheHunterApp'

function Root() {
  const [toast, setToast] = useState<{ msg: string; key: number } | null>(null)
  const t = useRef<number>(0)
  const notify = useCallback((msg: string) => {
    window.clearTimeout(t.current)
    setToast({ msg, key: Date.now() })
    t.current = window.setTimeout(() => setToast(null), 3000)
  }, [])
  return (
    <div className="nh-app">
      <header className="nh-app-head">
        <div className="nh-logo"><Crosshair size={22} /></div>
        <div>
          <h1>Niche Hunter AI</h1>
          <p>Ce qui se vend le mieux, à quel prix acheter au maximum, où et comment acheter moins cher — à partir de ventes réellement observées.</p>
        </div>
      </header>
      <main className="nh-app-main">
        <NicheHunterApp platforms={DEFAULT_SETTINGS.platforms} notify={notify} />
      </main>
      {toast && <div className="toast" key={toast.key} role="status">{toast.msg}</div>}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
    <DialogHost />
  </StrictMode>,
)
