import { useCallback, useEffect, useRef, useState } from 'react'
import { LayoutDashboard, Moon, Package, Plus, Receipt, RefreshCw, Settings as Cog, ShieldAlert, Sun, Wallet, X, Zap } from 'lucide-react'
import { useStore } from './lib/store'
import { useSheetSync } from './lib/useSheetSync'
import { cleanupPhotos, releasePending } from './lib/photos'
import type { Product } from './types'
import { Dashboard } from './pages/Dashboard'
import { Inventory } from './pages/Inventory'
import { Sales } from './pages/Sales'
import { Expenses } from './pages/Expenses'
import { SettingsPage } from './pages/SettingsPage'
import { newProduct, ProductForm, SellDialog } from './components/ProductForm'
import { FastBuy } from './pages/FastBuy'
import { engine, useFastBuy } from './fastbuy/useFastBuy'
import { listingFromShare } from './fastbuy/sources'
import { notificationText } from './fastbuy/notify'
import type { Listing, Opportunity } from './fastbuy/types'
import { today } from './lib/format'

type Page = 'dashboard' | 'fastbuy' | 'stock' | 'ventes' | 'depenses' | 'reglages'
const NAV: { id: Page; label: string; icon: typeof Package; title: string; desc: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, title: 'Tableau de bord', desc: 'Vue d’ensemble de ton activité achat-revente' },
  { id: 'fastbuy', label: 'Fast Buy', icon: Zap, title: 'Vinted AI Fast Buy', desc: 'Détection, analyse IA et accès immédiat au parcours d’achat officiel' },
  { id: 'stock', label: 'Stock', icon: Package, title: 'Suivi des articles', desc: 'Chaque article, de l’achat à la vente' },
  { id: 'ventes', label: 'Ventes', icon: Receipt, title: 'Ventes', desc: 'Historique et rentabilité de chaque vente' },
  { id: 'depenses', label: 'Dépenses', icon: Wallet, title: 'Dépenses', desc: 'Frais généraux de l’activité' },
  { id: 'reglages', label: 'Réglages', icon: Cog, title: 'Réglages', desc: 'Plateformes, catégories, sauvegardes' },
]

const readHash = (): Page => {
  const h = location.hash.replace('#/', '').split('/')[0] as Page
  return NAV.some((n) => n.id === h) ? h : 'dashboard'
}
/** « #/fastbuy/<clé> » ouvre directement le récapitulatif d'une annonce (lien des notifications). */
const readOppKey = () => {
  const m = location.hash.match(/^#\/fastbuy\/(.+)$/)
  return m ? decodeURIComponent(m[1]) : null
}

/** Partage depuis l'app Vinted (share target Android) ou Raccourci iOS : ?share_url=…&share_text=… */
function consumeShare(): string | null {
  const q = new URLSearchParams(location.search)
  if (!q.has('share_url') && !q.has('share_text')) return null
  const shared = listingFromShare({ url: q.get('share_url') ?? '', text: q.get('share_text') ?? '', title: q.get('share_title') ?? '' })
  history.replaceState(null, '', location.pathname + location.hash)
  if (!shared) return null
  const l: Listing = { description: '', brand: '', model: '', size: '', category: '', condition: '', photos: [], available: true, ...shared } as Listing
  engine.ingest([l])
  return l.key
}

export default function App() {
  const store = useStore()
  const { data } = store
  const sheet = useSheetSync(store)
  const [toast, setToast] = useState<{ msg: string; key: number } | null>(null)
  const toastTimer = useRef<number>(0)
  const notify = useCallback((msg: string) => {
    window.clearTimeout(toastTimer.current)
    setToast({ msg, key: Date.now() })
    toastTimer.current = window.setTimeout(() => setToast(null), 2600)
  }, [])
  const [page, setPage] = useState<Page>(() => {
    const k = consumeShare()
    if (k) location.hash = `/fastbuy/${encodeURIComponent(k)}`
    return readHash()
  })
  const [oppKey, setOppKey] = useState<string | null>(readOppKey)
  const fb = useFastBuy(data.products, data.settings.platforms)
  const [editing, setEditing] = useState<Product | null>(null)
  const [selling, setSelling] = useState<Product | null>(null)
  const [theme, setTheme] = useState<string>(() => localStorage.getItem('theme') ?? '')

  useEffect(() => {
    const onHash = () => { setPage(readHash()); setOppKey(readOppKey()) }
    window.addEventListener('hashchange', onHash)
    // clic sur une notification : le service worker demande d'ouvrir l'annonce
    const onMsg = (e: MessageEvent) => { if (e.data?.type === 'fastbuy-open' && typeof e.data.hash === 'string') location.hash = e.data.hash }
    navigator.serviceWorker?.addEventListener('message', onMsg)
    return () => { window.removeEventListener('hashchange', onHash); navigator.serviceWorker?.removeEventListener('message', onMsg) }
  }, [])

  // retour dans l'app après être passé sur Vinted : on demande si l'achat a été fait
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const recent = fb.opps.find((o) => o.state === 'redirige' && o.validatedAt && Date.now() - Date.parse(o.validatedAt) < 30 * 60_000)
      if (recent && readOppKey() !== recent.key) location.hash = `/fastbuy/${encodeURIComponent(recent.key)}`
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [fb.opps])
  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme
    else delete document.documentElement.dataset.theme
    localStorage.setItem('theme', theme)
    const dark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#0b0b0b' : '#f6f7f9'))
  }, [theme])

  // resynchronise quand on revient dans l'app (iPhone : l'app reste en mémoire)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !data.settings.sheetUrl) return
      const last = data.settings.lastSync ? Date.parse(data.settings.lastSync) : 0
      if (Date.now() - last > 60_000) void sheet.sync()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [data.settings.sheetUrl, data.settings.lastSync, sheet])

  // supprime les photos qui ne servent plus (article supprimé, photo remplacée…)
  const photosUsed = data.products.map((p) => p.photo).join('|')
  useEffect(() => {
    const t = window.setTimeout(() => void cleanupPhotos(photosUsed.split('|')).catch(() => {}), 1500)
    return () => window.clearTimeout(t)
  }, [photosUsed])
  const closeEditor = () => {
    setEditing(null)
    releasePending()
    void cleanupPhotos(data.products.map((p) => p.photo)).catch(() => {})
  }

  const manualSync = async () => {
    if (await sheet.sync()) notify('Synchronisé avec Google Sheets')
  }

  const openOpp = (key: string | null) => {
    location.hash = key ? `/fastbuy/${encodeURIComponent(key)}` : '/fastbuy'
  }
  const bought = (o: Opportunity) => {
    const l = o.listing
    const photo = l.photos.find((x) => x.startsWith('https://')) ?? ''
    const p = {
      ...newProduct(nextSku),
      name: o.ai?.productName || l.title || `${l.brand} ${l.model}`.trim() || 'Achat Vinted',
      brand: o.ai?.brand || l.brand, size: l.size, condition: l.condition,
      category: data.settings.categories.find((c) => c.toLowerCase() === (o.ai?.category || l.category).toLowerCase()) ?? '',
      photo, purchasePrice: l.price, purchaseFees: Math.round((o.prelim.cost.buyerProtection + o.prelim.cost.shipping) * 100) / 100,
      purchaseDate: today(), purchaseSource: 'Vinted', status: 'achat' as const,
      listPrice: o.final.resaleEstimate ? Math.round(o.final.resaleEstimate) : 0,
      notes: `Fast Buy · ${l.url}${o.final.risks.length ? `\nRisques signalés : ${o.final.risks.join(' ; ')}` : ''}`,
    }
    store.upsertProduct(p)
    engine.setState(o.key, 'achete', { productId: p.id })
    notify('Ajouté au stock (en cours d’achat) — vérifie les frais réels')
  }

  const go = (p: Page) => {
    if (p === page && !oppKey) return window.scrollTo({ top: 0, behavior: 'smooth' })
    location.hash = `/${p}`
    setPage(p)
    window.scrollTo(0, 0)
  }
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
          <div className="head-actions">
            {data.settings.sheetUrl && (
              <button className="btn icon-sm" onClick={manualSync} disabled={sheet.syncing} aria-label="Synchroniser" title={sheet.error || data.settings.lastSyncSummary}>
                <RefreshCw size={18} className={sheet.syncing ? 'spin' : ''} />
                <span className="hide-sm">{sheet.syncing ? 'Synchro…' : 'Synchroniser'}</span>
              </button>
            )}
            <button className="btn icon-sm show-sm" onClick={() => setTheme(isDark ? 'light' : 'dark')} aria-label={isDark ? 'Mode clair' : 'Mode sombre'}>
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            {page !== 'stock' && (
              <button className="btn primary hide-sm" onClick={() => setEditing(newProduct(nextSku))}><Plus size={16} /> Nouvel achat</button>
            )}
          </div>
        </div>

        {sheet.error && (
          <div className="card mb notice-bad" role="alert">Synchronisation Google Sheets impossible : {sheet.error}</div>
        )}
        <div className="page" key={page}>
        {page === 'dashboard' && <Dashboard data={data} onOpen={setEditing} />}
        {page === 'fastbuy' && <FastBuy data={data} openKey={oppKey} onOpenKey={openOpp} onBought={bought} notify={notify} />}
        {page === 'stock' && (
          <Inventory
            data={data}
            onNew={() => setEditing(newProduct(nextSku))}
            onEdit={setEditing}
            onSell={setSelling}
            onSave={store.upsertProduct}
            onDelete={(id) => { store.deleteProduct(id); notify('Article supprimé') }}
          />
        )}
        {page === 'ventes' && <Sales data={data} onEdit={setEditing} />}
        {page === 'depenses' && <Expenses data={data} onSave={store.upsertExpense} onDelete={store.deleteExpense} />}
        {page === 'reglages' && <SettingsPage data={data} sheet={sheet} onSettings={store.updateSettings} onReplace={store.replaceAll} />}
        </div>
      </main>

      {(page === 'dashboard' || page === 'stock' || page === 'ventes') && (
        <button className="fab" aria-label="Nouvel achat" onClick={() => setEditing(newProduct(nextSku))}><Plus size={26} /></button>
      )}
      {toast && <div className="toast" key={toast.key} role="status">{toast.msg}</div>}
      <FastBuyBanner opps={fb.opps} banner={fb.banner} hidden={!!oppKey} onOpen={(k) => { engine.dismissBanner(); openOpp(k) }} />

      <nav className="mobile-nav">
        {NAV.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`tab ${page === id ? 'active' : ''}`} onClick={() => go(id)}><Icon size={22} strokeWidth={page === id ? 2.4 : 1.8} /><span>{label}</span></button>
        ))}
      </nav>

      {editing && (
        <ProductForm
          key={editing.id}
          initial={editing}
          settings={data.settings}
          onClose={closeEditor}
          onSave={(p) => { const isNew = !data.products.some((x) => x.id === p.id); store.upsertProduct(p); setEditing(null); releasePending(); notify(isNew ? 'Article ajouté' : 'Modifications enregistrées') }}
        />
      )}
      {selling && (
        <SellDialog
          product={selling}
          settings={data.settings}
          onClose={() => setSelling(null)}
          onSave={(p) => { store.upsertProduct(p); setSelling(null); notify(`Vendu · ${p.name}`) }}
        />
      )}
    </div>
  )
}

function FastBuyBanner({ opps, banner, hidden, onOpen }: { opps: Opportunity[]; banner: { key: string } | null; hidden: boolean; onOpen: (key: string) => void }) {
  const o = banner && !hidden ? opps.find((x) => x.key === banner.key && x.state === 'actif') : null
  if (!o) return null
  const { title, body } = notificationText(o)
  const risky = o.final.verdict === 'risque'
  return (
    <div className={`fb-banner ${risky ? 'risky' : o.final.priority}`} role="alert">
      {risky ? <ShieldAlert size={20} /> : <Zap size={20} />}
      <button className="fb-banner-txt" onClick={() => onOpen(o.key)}>
        <b>{title}</b>
        <span>{body}</span>
      </button>
      <button className="btn fb-banner-go" onClick={() => onOpen(o.key)}>{risky ? 'Voir' : 'ACHETER MAINTENANT'}</button>
      <button className="icon-btn" aria-label="Fermer" onClick={() => engine.dismissBanner()}><X size={18} /></button>
    </div>
  )
}
