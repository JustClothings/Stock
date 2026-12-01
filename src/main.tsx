import './lib/storage-shim'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { LockGate } from './components/LockGate'
import { DialogHost } from './lib/dialogs'
import { isSite } from './lib/site'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LockGate />
    <DialogHost />
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD && !isSite) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}))
}
