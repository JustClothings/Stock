import { KeyRound, Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, getToken, setToken } from '../lib/api'
import { useApi } from '../lib/useApi'
import { Btn, Card, ErrorBox, Field, inputCls } from '../components/ui'

type S = Record<string, number | string | Record<string, number>>
interface Resp { values: S; defaults: S; part_labels: Record<string, string>; class_labels: Record<string, string> }

const NUM: [string, string, string?][] = [
  ['buyer_protection_pct', 'Protection acheteur (%)', 'Vérifie le barème en vigueur de la plateforme'],
  ['buyer_protection_fixed', 'Protection acheteur fixe (€)'],
  ['buy_shipping', 'Port à l’achat (€)'],
  ['resale_fee_pct', 'Commission de revente (%)'],
  ['resale_fee_fixed', 'Commission de revente fixe (€)'],
  ['seller_shipping', 'Port à ta charge à la revente (€)'],
  ['prep_cost', 'Préparation par article (€)'],
  ['min_margin_eur', 'Marge minimale souhaitée (€)'],
  ['min_margin_pct', 'Marge minimale (% du coût d’achat)'],
  ['min_sales', 'Ventes confirmées minimum par niche (90 j)', 'Élimine les niches peu documentées'],
  ['risk_low_ratio', 'Seuil de prix suspect (× médiane)'],
]

export function Settings({ version, bump }: { version: number; bump: () => void }) {
  const { data, error } = useApi<Resp>('/api/settings', version)
  const [v, setV] = useState<S | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [token, setTok] = useState(getToken())
  useEffect(() => { if (data) setV(data.values) }, [data])
  if (!v || !data) return <ErrorBox error={error} />
  const w = v.weights as Record<string, number>
  const c = v.classes as Record<string, number>
  const save = async () => {
    setErr(null); setMsg(null)
    try { await api('/api/settings', { method: 'PUT', body: JSON.stringify(v) }); setMsg('Réglages enregistrés, analyse relancée'); bump() } catch (e) { setErr((e as Error).message) }
  }
  const total = Object.values(w).reduce((a, b) => a + b, 0)
  return (
    <div className="flex flex-col gap-4">
      <ErrorBox error={err} />
      {msg && <div className="rounded-xl border border-good/40 bg-good/10 p-3 text-sm text-good">{msg}</div>}
      <Card title="Marché et devise">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Marché de référence (code pays)"><input className={inputCls} maxLength={2} value={v.home_market as string} onChange={(e) => setV({ ...v, home_market: e.target.value.toUpperCase() })} /></Field>
          <Field label="Devise analysée" hint="Aucune conversion n’est inventée : les autres devises sont exclues des calculs."><input className={inputCls} maxLength={3} value={v.currency as string} onChange={(e) => setV({ ...v, currency: e.target.value.toUpperCase() })} /></Field>
        </div>
      </Card>
      <Card title="Coûts et prix d’achat maximum" sub="Prix d’achat max = revente prudente − frais − coûts supplémentaires − marge minimale.">
        <div className="grid gap-3 sm:grid-cols-3">
          {NUM.map(([k, l, h]) => <Field key={k} label={l} hint={h}><input className={inputCls} inputMode="decimal" value={String(v[k])} onChange={(e) => setV({ ...v, [k]: Number(e.target.value.replace(',', '.')) || 0 })} /></Field>)}
        </div>
      </Card>
      <Card title="Score de rentabilité" sub={`Pondération (total ${total} ; le score est ramené sur 100) et seuils de classement — paramètres initiaux à calibrer.`}>
        <div className="grid gap-3 sm:grid-cols-4">
          {Object.entries(data.part_labels).map(([k, l]) => <Field key={k} label={l}><input className={inputCls} inputMode="numeric" value={w[k]} onChange={(e) => setV({ ...v, weights: { ...w, [k]: Number(e.target.value) || 0 } })} /></Field>)}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {(['prioritaire', 'interessante', 'a_surveiller'] as const).map((k) => <Field key={k} label={`${data.class_labels[k]} à partir de`}><input className={inputCls} inputMode="numeric" value={c[k]} onChange={(e) => setV({ ...v, classes: { ...c, [k]: Number(e.target.value) || 0 } })} /></Field>)}
        </div>
        <div className="mt-3 flex gap-2"><Btn kind="primary" onClick={save}><Save size={15} /> Enregistrer</Btn><Btn onClick={() => setV(data.defaults)}>Valeurs par défaut</Btn></div>
      </Card>
      <Card title="Accès" sub="Si le serveur est protégé (variable NH_API_TOKEN), saisis le jeton ici. Il reste dans ce navigateur.">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Jeton d’accès"><input className={`${inputCls} w-72`} type="password" value={token} onChange={(e) => setTok(e.target.value)} /></Field>
          <Btn onClick={() => { setToken(token.trim()); setMsg('Jeton enregistré'); bump() }}><KeyRound size={15} /> Enregistrer</Btn>
        </div>
      </Card>
    </div>
  )
}
