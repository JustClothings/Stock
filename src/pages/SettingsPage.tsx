import { useRef, useState } from 'react'
import { Database, Download, Plus, Trash2, Upload } from 'lucide-react'
import type { AppData, Settings } from '../types'
import { demoData } from '../lib/demo'
import { DEFAULT_SETTINGS } from '../lib/defaults'
import { download, isAppData, productsToCsv } from '../lib/io'
import { Field } from '../components/ui'

export function SettingsPage({ data, onSettings, onReplace }: { data: AppData; onSettings: (s: Settings) => void; onReplace: (d: AppData) => void }) {
  const s = data.settings
  const [newCat, setNewCat] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onSettings({ ...s, [k]: v })
  const stamp = new Date().toISOString().slice(0, 10)

  const importJson = async (f: File) => {
    try {
      const parsed = JSON.parse(await f.text())
      if (!isAppData(parsed)) throw new Error()
      if (confirm(`Remplacer les données actuelles par ${parsed.products.length} articles et ${parsed.expenses.length} dépenses ?`))
        onReplace({ ...parsed, settings: { ...DEFAULT_SETTINGS, ...parsed.settings } })
    } catch {
      alert('Fichier invalide : utilise une sauvegarde exportée depuis cette application.')
    }
  }

  return (
    <div className="grid cols-2e">
      <div className="card">
        <h2>Général</h2>
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 12 }}>
          <Field label="Nom de la boutique" className="full"><input className="input" value={s.shopName} onChange={(e) => set('shopName', e.target.value)} /></Field>
          <Field label="Objectif bénéfice mensuel (€)"><input className="input" type="number" min="0" value={s.monthlyProfitGoal} onChange={(e) => set('monthlyProfitGoal', Number(e.target.value))} /></Field>
          <Field label="Stock dormant après (jours)"><input className="input" type="number" min="1" value={s.dormantDays} onChange={(e) => set('dormantDays', Number(e.target.value) || 1)} /></Field>
        </div>

        <h2 style={{ marginTop: 24 }}>Catégories</h2>
        <div className="chips" style={{ margin: '10px 0' }}>
          {s.categories.map((c) => (
            <span key={c} className="chip" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
              {c}
              <button className="icon-btn" style={{ padding: 0 }} aria-label={`Retirer ${c}`} onClick={() => set('categories', s.categories.filter((x) => x !== c))}>×</button>
            </span>
          ))}
        </div>
        <div className="toolbar">
          <input className="input" placeholder="Nouvelle catégorie" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
          <button className="btn" onClick={() => { if (newCat.trim() && !s.categories.includes(newCat.trim())) set('categories', [...s.categories, newCat.trim()]); setNewCat('') }}>
            <Plus size={16} /> Ajouter
          </button>
        </div>

        <h2 style={{ marginTop: 24 }}>Données</h2>
        <p className="sub">Tout est enregistré dans ce navigateur. Exporte régulièrement une sauvegarde.</p>
        <div className="toolbar">
          <button className="btn" onClick={() => download(`sauvegarde-achat-revente-${stamp}.json`, JSON.stringify(data, null, 2), 'application/json')}><Download size={16} /> Sauvegarde JSON</button>
          <button className="btn" onClick={() => fileRef.current?.click()}><Upload size={16} /> Restaurer</button>
          <button className="btn" onClick={() => download(`articles-${stamp}.csv`, productsToCsv(data.products), 'text/csv;charset=utf-8')}><Download size={16} /> Export CSV (Excel)</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = '' }} />
        </div>
        <div className="toolbar">
          <button className="btn" onClick={() => confirm('Charger les données de démo ? Les données actuelles seront remplacées.') && onReplace({ ...data, ...demoData() })}><Database size={16} /> Données de démo</button>
          <button className="btn danger" onClick={() => confirm('Tout effacer définitivement ?') && onReplace({ version: 1, products: [], expenses: [], settings: s })}><Trash2 size={16} /> Tout effacer</button>
        </div>
      </div>

      <div className="card">
        <h2>Plateformes & commissions</h2>
        <p className="sub">Utilisées pour estimer les bénéfices et pré-remplir la commission lors d'une vente.</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Plateforme</th><th className="num">Commission %</th><th className="num">Fixe €</th><th /></tr></thead>
            <tbody>
              {s.platforms.map((p, i) => (
                <tr key={i}>
                  <td><input className="input" style={{ width: '100%' }} value={p.name} onChange={(e) => set('platforms', s.platforms.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></td>
                  <td className="num"><input className="input" style={{ width: 80 }} type="number" step="0.1" value={p.feePercent} onChange={(e) => set('platforms', s.platforms.map((x, j) => (j === i ? { ...x, feePercent: Number(e.target.value) } : x)))} /></td>
                  <td className="num"><input className="input" style={{ width: 80 }} type="number" step="0.01" value={p.feeFixed} onChange={(e) => set('platforms', s.platforms.map((x, j) => (j === i ? { ...x, feeFixed: Number(e.target.value) } : x)))} /></td>
                  <td><button className="icon-btn" aria-label="Supprimer" onClick={() => set('platforms', s.platforms.filter((_, j) => j !== i))}><Trash2 size={16} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="btn" style={{ marginTop: 12 }} onClick={() => set('platforms', [...s.platforms, { name: 'Nouvelle plateforme', feePercent: 0, feeFixed: 0 }])}><Plus size={16} /> Ajouter une plateforme</button>
        <p className="sub" style={{ marginTop: 12 }}>Vérifie les taux auprès de chaque plateforme : ils changent régulièrement. Côté vendeur, Vinted et Leboncoin sont généralement sans commission (frais payés par l'acheteur).</p>
      </div>
    </div>
  )
}
