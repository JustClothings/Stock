import { useEffect, useState } from 'react'
import { LayoutDashboard, Moon, Package, Plus, Receipt, Settings as Cog, Sun, Wallet } from 'lucide-react'
import { useStore } from './lib/store'
import type { Product } from './types'
import { Dashboard } from './pages/Dashboard'
import { Inventory } from './pages/Inventory'
import { Sales } from './pages/Sales'
import { Expenses } from './pages/Expenses'
import { SettingsPage } from './pages/SettingsPage'
import { newProduct, ProductForm, SellDialog } from './components/ProductForm'

type Page = 'dashboard' | 'stock' | 'ventes' | 'depenses' | 'reglages'
const NAV: { id: Page; label: string; icon: typeof Package; title: string; desc: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, title: 'Tableau de bord', desc: 'Vue d’ensemble de ton activité achat-revente' },
  { id: 'stock', label: 'Stock', icon: Package, title: 'Suivi des articles', desc: 'Chaque article, de l’achat à la vente' },
  { id: 'ventes', label: 'Ventes', icon: Receipt, title: 'Ventes', desc: 'Historique et rentabilité de chaque vente' },
  { id: 'depenses', label: 'Dépenses', icon: Wallet, title: 'Dépenses', desc: 'Frais généraux de l’activité' },
  { id: 'reglages', label: 'Réglages', icon: Cog, title: 'Réglages', desc: 'Plateformes, catégories, sauvegardes' },
]

const readHash = (): Page => {
  const h = location.hash.replace('#/', '') as Page
  return NAV.some((n) => n.id === h) ? h : 'dashboard'
}

export default function App() {
  const store = useStore()
  const { data } = store
  const [page, setPage] = useState<Page>(readHash)
  const [editing, setEditing] = useState<Product | null>(null)
  const [selling, setSelling] = useState<Product | null>(null)
  const [theme, setTheme] = useState<string>(() => localStorage.getItem('theme') ?? '')

  useEffect(() => {
    const onHash = () => setPage(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme
    else delete document.documentElement.dataset.theme
    localStorage.setItem('theme', theme)
  }, [theme])

  const go = (p: Page) => { location.hash = `/${p}`; setPage(p); window.scrollTo(0, 0) }
  const isDark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  const nextSku = `JC-${String(data.products.reduce((m, p) => Math.max(m, Number(p.sku.match(/^JC-(\d+)$/)?.[1] ?? 0)), 0) + 1).padStart(4, '0')}`
  const current = NAV.find((n) => n.id === page)!

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand"><img src="favicon.svg" alt="" />{data.settings.shopName.length > 22 ? 'Achat-Revente' : data.settings.shopName}</div>
        {NAV.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`nav-btn ${page === id ? 'active' : ''}`} onClick={() => go(id)}><Icon size={18} />{label}</button>
        ))}
        <div className="spacer" />
        <button className="nav-btn" onClick={() => setTheme(isDark ? 'light' : 'dark')}>{isDark ? <Sun size={18} /> : <Moon size={18} />}{isDark ? 'Mode clair' : 'Mode sombre'}</button>
      </aside>

      <main className="main">
        <div className="page-head">
          <div>
            <h1>{current.title}</h1>
            <p>{current.desc}</p>
          </div>
          {page !== 'stock' && (
            <button className="btn primary" onClick={() => setEditing(newProduct(nextSku))}><Plus size={16} /> Nouvel achat</button>
          )}
        </div>

        {page === 'dashboard' && <Dashboard data={data} onOpen={setEditing} />}
        {page === 'stock' && (
          <Inventory
            data={data}
            onNew={() => setEditing(newProduct(nextSku))}
            onEdit={setEditing}
            onSell={setSelling}
            onSave={store.upsertProduct}
            onDelete={store.deleteProduct}
          />
        )}
        {page === 'ventes' && <Sales data={data} onEdit={setEditing} />}
        {page === 'depenses' && <Expenses data={data} onSave={store.upsertExpense} onDelete={store.deleteExpense} />}
        {page === 'reglages' && <SettingsPage data={data} onSettings={store.updateSettings} onReplace={store.replaceAll} />}
      </main>

      <nav className="mobile-nav">
        {NAV.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`nav-btn ${page === id ? 'active' : ''}`} onClick={() => go(id)}><Icon size={20} />{label}</button>
        ))}
      </nav>

      {editing && (
        <ProductForm
          key={editing.id}
          initial={editing}
          settings={data.settings}
          onClose={() => setEditing(null)}
          onSave={(p) => { store.upsertProduct(p); setEditing(null) }}
        />
      )}
      {selling && (
        <SellDialog
          product={selling}
          settings={data.settings}
          onClose={() => setSelling(null)}
          onSave={(p) => { store.upsertProduct(p); setSelling(null) }}
        />
      )}
    </div>
  )
}
