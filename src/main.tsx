import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { LockGate } from './components/LockGate'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LockGate />
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}))
}
