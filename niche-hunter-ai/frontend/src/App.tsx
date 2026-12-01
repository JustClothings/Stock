import { useCallback, useEffect, useState } from 'react'
import { BarChart3, Crosshair, Database, GitCompare, History as HistoryIcon, LayoutDashboard, Radar as RadarIcon, Settings as Cog, ShoppingCart, Trophy } from 'lucide-react'
import { Dashboard } from './pages/Dashboard'
import { Radar } from './pages/Radar'
import { Compare } from './pages/Compare'
import { Buy } from './pages/Buy'
import { Ranking } from './pages/Ranking'
import { Data } from './pages/Data'
import { History } from './pages/History'
import { Settings } from './pages/Settings'
import { NicheSheet } from './components/NicheSheet'

const NAV = [
  ['dashboard', 'Dashboard', LayoutDashboard, 'Vue d’ensemble de tes données et des meilleures niches'],
  ['radar', 'Radar', RadarIcon, 'Niches découvertes automatiquement'],
  ['comparer', 'Comparer', GitCompare, 'Produits, marques, catégories, pays, périodes'],
  ['acheter', 'Acheter', ShoppingCart, 'Annonces sous leur prix d’achat maximum'],
  ['classement', 'Classement', Trophy, 'Meilleures niches européennes'],
  ['donnees', 'Données', Database, 'Sources, imports, doublons, vérification'],
  ['historique', 'Historique', HistoryIcon, 'Évolution des ventes, prix et analyses'],
  ['reglages', 'Réglages', Cog, 'Coûts, marge, pondération du score'],
] as const
type Page = (typeof NAV)[number][0]

const fromHash = (): Page => {
  const h = location.hash.slice(1)
  return (NAV.find((n) => n[0] === h)?.[0] ?? 'dashboard') as Page
}

export default function App() {
  const [page, setPage] = useState<Page>(fromHash)
  const [version, setVersion] = useState(0)
  const [niche, setNiche] = useState<string | null>(null)
  const bump = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => {
    const f = () => setPage(fromHash())
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  const go = (p: string) => { location.hash = p; window.scrollTo(0, 0) }
  const cur = NAV.find((n) => n[0] === page)!
  const open = (id: string) => setNiche(id)

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="hidden border-r border-line bg-panel/60 p-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="mb-6 flex items-center gap-2.5 px-2 font-semibold"><span className="grid size-9 place-items-center rounded-xl bg-good/15 text-good"><Crosshair size={20} /></span>Niche Hunter AI</div>
        <nav className="flex flex-col gap-1">
          {NAV.map(([id, label, Icon]) => (
            <a key={id} href={`#${id}`} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${page === id ? 'bg-panel-2 text-text' : 'text-muted hover:bg-panel-2 hover:text-text'}`}><Icon size={18} className={page === id ? 'text-good' : ''} />{label}</a>
          ))}
        </nav>
        <div className="mt-auto px-2 text-xs text-muted"><BarChart3 size={14} className="mb-1" />Analyses fondées uniquement sur des ventes confirmées importées. Aucun achat automatique.</div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2 px-4 pt-3 font-semibold"><Crosshair size={18} className="text-good" />Niche Hunter AI</div>
          <nav className="flex gap-1 overflow-x-auto px-3 py-2">
            {NAV.map(([id, label]) => <a key={id} href={`#${id}`} className={`flex-none whitespace-nowrap rounded-lg px-3 py-1.5 text-sm ${page === id ? 'bg-panel-2 text-text' : 'text-muted'}`}>{label}</a>)}
          </nav>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="mb-5">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{cur[1]}</h1>
            <p className="mt-1 text-sm text-muted">{cur[3]}</p>
          </div>
          {page === 'dashboard' && <Dashboard version={version} bump={bump} open={open} go={go} />}
          {page === 'radar' && <Radar version={version} open={open} />}
          {page === 'comparer' && <Compare version={version} />}
          {page === 'acheter' && <Buy version={version} open={open} />}
          {page === 'classement' && <Ranking version={version} open={open} />}
          {page === 'donnees' && <Data version={version} bump={bump} />}
          {page === 'historique' && <History version={version} />}
          {page === 'reglages' && <Settings version={version} bump={bump} />}
        </main>
      </div>
      {niche && <NicheSheet id={niche} onClose={() => setNiche(null)} />}
    </div>
  )
}
