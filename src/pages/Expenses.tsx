import { ask, say } from '../lib/dialogs'
import { useMemo, useState } from 'react'
import { Plus, Trash2, Wallet } from 'lucide-react'
import type { AppData, Expense } from '../types'
import { fmtDate, money, today, uid } from '../lib/format'
import { Empty, Field } from '../components/ui'

export function Expenses({ data, onSave, onDelete }: { data: AppData; onSave: (e: Expense) => void; onDelete: (id: string) => void }) {
  const cats = data.settings.expenseCategories
  const [draft, setDraft] = useState<Expense>({ id: uid(), date: today(), label: '', category: cats[0] ?? 'Autre', amount: 0 })
  const sorted = useMemo(() => [...data.expenses].sort((a, b) => b.date.localeCompare(a.date)), [data.expenses])
  const byCat = useMemo(() => {
    const m = new Map<string, number>()
    data.expenses.forEach((e) => m.set(e.category, (m.get(e.category) ?? 0) + e.amount))
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [data.expenses])
  const total = data.expenses.reduce((s, e) => s + e.amount, 0)

  const add = () => {
    if (!draft.label.trim() || !draft.amount) return void say('Renseigne un libellé et un montant.')
    onSave({ ...draft, label: draft.label.trim() })
    setDraft({ ...draft, id: uid(), label: '', amount: 0 })
  }

  return (
    <>
      <div className="card mb">
        <h2>Ajouter une dépense</h2>
        <p className="sub">Frais généraux non liés à un article précis : emballages, essence, abonnements, boosts…</p>
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', alignItems: 'end' }}>
          <Field label="Date"><input className="input" type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></Field>
          <Field label="Libellé"><input className="input" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} /></Field>
          <Field label="Catégorie">
            <select className="input" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
              {cats.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Montant (€)"><input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={draft.amount || ''} onChange={(e) => setDraft({ ...draft, amount: Number(e.target.value) })} onKeyDown={(e) => e.key === 'Enter' && add()} /></Field>
          <button className="btn primary" onClick={add} style={{ justifyContent: 'center' }}><Plus size={16} /> Ajouter</button>
        </div>
      </div>

      <div className="grid cols-2">
        <div className="card">
          <h2>Historique</h2>
          <p className="sub">{sorted.length} dépenses · total {money(total)}</p>
          {sorted.length ? (
            <>
            <div className="m-list">
              {sorted.map((e) => (
                <div className="m-item" key={e.id}>
                  <div className="m-main">
                    <div className="m-txt">
                      <div className="n">{e.label}</div>
                      <div className="m"><span>{fmtDate(e.date)} · {e.category}</span></div>
                    </div>
                    <div className="m-num"><div>{money(e.amount)}</div></div>
                  </div>
                  <button className="m-sell muted" aria-label={`Supprimer ${e.label}`} onClick={() => void ask(`Supprimer « ${e.label} » ?`).then((ok) => ok && onDelete(e.id))}><Trash2 size={17} /></button>
                </div>
              ))}
            </div>
            <div className="table-wrap desk">
              <table>
                <thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th className="num">Montant</th><th /></tr></thead>
                <tbody>
                  {sorted.map((e) => (
                    <tr key={e.id}>
                      <td>{fmtDate(e.date)}</td>
                      <td>{e.label}</td>
                      <td className="muted">{e.category}</td>
                      <td className="num">{money(e.amount)}</td>
                      <td><div className="actions"><button className="icon-btn" aria-label="Supprimer" onClick={() => onDelete(e.id)}><Trash2 size={16} /></button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          ) : (
            <Empty icon={<Wallet size={32} />}>Aucune dépense enregistrée.</Empty>
          )}
        </div>
        <div className="card">
          <h2>Par catégorie</h2>
          <p className="sub">Depuis le début</p>
          <div className="list">
            {byCat.map(([c, v]) => (
              <div className="list-row" key={c}>
                <div className="grow">
                  <div>{c}</div>
                  <div className="progress" style={{ margin: '6px 0 0', height: 6 }}><div style={{ width: `${(v / (byCat[0]?.[1] || 1)) * 100}%`, background: 'var(--s1)' }} /></div>
                </div>
                <b style={{ fontVariantNumeric: 'tabular-nums' }}>{money(v)}</b>
              </div>
            ))}
            {!byCat.length && <p className="muted">—</p>}
          </div>
        </div>
      </div>
    </>
  )
}
