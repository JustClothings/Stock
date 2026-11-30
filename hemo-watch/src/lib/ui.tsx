import { createContext, useContext } from 'react'
import type { CartridgeId, TabId } from '../types'

export interface UI {
  openParam: (id: string) => void
  openCartridge: (c?: CartridgeId) => void
  openScenarios: () => void
  goTab: (t: TabId) => void
  toast: (msg: string) => void
}
export const UICtx = createContext<UI | null>(null)
export const useUI = () => { const c = useContext(UICtx); if (!c) throw new Error('UI manquante'); return c }
