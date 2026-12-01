import { CheckCircle2, Download, FileUp, Plus, RefreshCw, Trash2, XCircle } from 'lucide-react'
import { useRef, useState } from 'react'
import { api, qs } from '../lib/api'
import { date, dateTime, money } from '../lib/format'
import { useApi } from '../lib/useApi'
import { Btn, Card, DemoBadge, Empty, ErrorBox, Field, inputCls, Modal, Seg, Table } from '../components/ui'

interface Src { id: string; name: string; kind: string; trusted_sales: boolean; terms_accepted: boolean; is_demo: boolean; api_url: string; api_auth_header: string; api_items_path: string; api_enabled: boolean; secret_env: string; notes: string; observations: number; mapping: Record<string, string> }
interface Batch { id: string; source: string; filename: string; created_at: string; rows: number; inserted: number; updated: number; duplicates: number; rejected: number; errors: { ligne: number; raison: string }[]; counts: Record<string, number>; period_from: string | null; period_to: string | null; is_demo: boolean }
interface Obs { id: string; product: string; brand: string; country: string; price: number; currency: string; status: string; verification: string; observed_at: string; source: string; evidence: string; is_demo: boolean }
const KIND: Record<string, string> = { file: 'Fichiers', api: 'API autorisée', personal: 'Mes ventes', community: 'Contributions', demo: 'Démo' }
const ST: Record<string, string> = { sold_confirmed: 'Vente confirmée', active: 'Annonce active', disappeared: 'Disparue (non prouvée)', deleted: 'Supprimée', estimated: 'Estimée / non vérifiée' }
const empty: Omit<Src, 'id' | 'is_demo' | 'secret_env' | 'observations'> = { name: '', kind: 'file', trusted_sales: false, terms_accepted: false, api_url: '', api_auth_header: '', api_items_path: '', api_enabled: false, notes: '', mapping: {} }

export function Data({ version, bump }: { version: number; bump: () => void }) {
  const sources = useApi<Src[]>('/api/sources', version)
  const batches = useApi<Batch[]>('/api/imports', version)
  const [edit, setEdit] = useState<(typeof empty & { id?: string }) | null>(null)
  const [srcId, setSrcId] = useState('')
  const [ctry, setCtry] = useState('FR')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const real = (sources.data ?? []).filter((s) => !s.is_demo)
  const current = srcId || real[0]?.id || ''

  const act = async (f: () => Promise<string>) => {
    setBusy(true); setMsg(null)
    try { setMsg({ ok: true, text: await f() }); bump() } catch (e) { setMsg({ ok: false, text: (e as Error).message }) } finally { setBusy(false) }
  }
  const upload = (f: File) => act(async () => {
    const fd = new FormData()
    fd.append('source_id', current); fd.append('default_country', ctry); fd.append('file', f)
    const r = await api<{ batch: Batch; analysis: { status: string; niches: number; opportunities: number } }>('/api/import', { method: 'POST', body: fd })
    const b = r.batch
    return `${b.filename} : ${b.inserted} ajoutées, ${b.updated} mises à jour, ${b.duplicates} doublons, ${b.rejected} rejetées · ventes confirmées ${b.counts.sold_confirmed}, non vérifiées ${b.counts.estimated}, annonces ${b.counts.active}, disparues ${b.counts.disappeared}. Analyse en temps réel : ${r.analysis.niches} niches, ${r.analysis.opportunities} opportunités.`
  })

  return (
    <div className="flex flex-col gap-4">
      {msg && <div role="status" className={`rounded-xl border p-3 text-sm ${msg.ok ? 'border-good/40 bg-good/10 text-good' : 'border-bad/40 bg-bad/10 text-bad'}`}>{msg.text}</div>}
      <ErrorBox error={sources.error ?? batches.error} />

      <Card title="Importer" sub="CSV (séparateur détecté) ou JSON. Colonnes reconnues automatiquement (français / anglais). Chaque import déclenche l’analyse en temps réel : validation, doublons, statistiques, scores, opportunités." right={
        <div className="flex gap-2"><a className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-3 text-sm hover:bg-panel-2" href="/api/templates/ventes.csv"><Download size={15} /> Modèle ventes</a><a className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-3 text-sm hover:bg-panel-2" href="/api/templates/annonces.csv"><Download size={15} /> Modèle annonces</a></div>
      }>
        {real.length ? (
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
            <Field label="Source"><select className={inputCls} value={current} onChange={(e) => setSrcId(e.target.value)}>{real.map((s) => <option key={s.id} value={s.id}>{s.name}{s.terms_accepted ? '' : ' (conditions non acceptées)'}</option>)}</select></Field>
            <Field label="Pays par défaut"><input className={inputCls} value={ctry} maxLength={2} onChange={(e) => setCtry(e.target.value.toUpperCase())} /></Field>
            <Btn kind="primary" disabled={busy || !current} onClick={() => file.current?.click()}><FileUp size={16} /> {busy ? 'Import…' : 'Choisir un fichier'}</Btn>
            <input ref={file} type="file" accept=".csv,.json,.tsv,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f) }} />
          </div>
        ) : <Empty>Crée d’abord une source (ci-dessous) : c’est elle qui dit si ses ventes sont prouvées.</Empty>}
        <p className="mt-3 text-xs text-muted">Une ligne vendue n’est une <b>vente confirmée</b> que si sa colonne <code>verified</code> vaut vrai, ou — sans cette colonne — si la source est déclarée « prouve les ventes ». Sinon elle est rangée en « estimée / non vérifiée » et ne compte pas. Les annonces disparues ne sont jamais des ventes.</p>
      </Card>

      <Card title="Sources" sub="Fichiers, ventes personnelles, contributions autorisées ou API d’un fournisseur dont tu as les droits." right={<Btn onClick={() => setEdit({ ...empty })}><Plus size={15} /> Nouvelle source</Btn>}>
        {sources.data?.length ? (
          <Table head={['Source', 'Type', 'Ventes prouvées', 'Conditions', 'Observations', '']}>
            {sources.data.map((s) => (
              <tr key={s.id}>
                <td className="font-medium">{s.name} {s.is_demo && <DemoBadge share={1} />}{s.api_url && <div className="text-xs text-muted">{s.api_enabled ? 'API activée' : 'API désactivée'} · clé : variable {s.secret_env}</div>}</td>
                <td>{KIND[s.kind] ?? s.kind}</td><td>{s.trusted_sales ? 'oui' : 'non'}</td><td>{s.terms_accepted ? 'acceptées' : <span className="text-warn">à accepter</span>}</td><td className="num">{s.observations}</td>
                <td><div className="flex justify-end gap-1">
                  {s.api_enabled && <Btn title="Synchroniser maintenant" disabled={busy} onClick={() => act(async () => { const r = await api<{ batch: Batch }>(`/api/sources/${s.id}/sync`, { method: 'POST' }); return `${s.name} : ${r.batch.inserted} nouvelles observations` })}><RefreshCw size={15} /></Btn>}
                  {!s.is_demo && <Btn onClick={() => setEdit({ ...s })}>Modifier</Btn>}
                  <Btn kind="danger" title="Supprimer la source et ses observations" onClick={() => confirm(`Supprimer « ${s.name} » et ses ${s.observations} observations ?`) && act(async () => { await api(s.is_demo ? '/api/demo' : `/api/sources/${s.id}`, { method: 'DELETE' }); return 'Source supprimée' })}><Trash2 size={15} /></Btn>
                </div></td>
              </tr>
            ))}
          </Table>
        ) : <Empty>Aucune source.</Empty>}
      </Card>

      <Card title="Historique des imports">
        {batches.data?.length ? (
          <Table head={['Date', 'Source', 'Fichier', 'Lignes', 'Ajoutées', 'Mises à jour', 'Doublons', 'Rejetées', 'Période', '']}>
            {batches.data.map((b) => (
              <tr key={b.id}>
                <td className="num whitespace-nowrap">{dateTime(b.created_at)}</td><td>{b.source} {b.is_demo && <DemoBadge share={1} />}</td><td className="max-w-48 truncate">{b.filename}</td>
                <td className="num">{b.rows}</td><td className="num">{b.inserted}</td><td className="num">{b.updated}</td><td className="num">{b.duplicates}</td>
                <td className="num">{b.rejected ? <details><summary className="cursor-pointer text-warn">{b.rejected}</summary><ul className="mt-1 text-xs text-muted">{b.errors.slice(0, 15).map((e) => <li key={e.ligne}>ligne {e.ligne} : {e.raison}</li>)}</ul></details> : 0}</td>
                <td className="num whitespace-nowrap text-muted">{date(b.period_from)} → {date(b.period_to)}</td>
                <td><Btn kind="danger" title="Annuler cet import" onClick={() => confirm('Supprimer les observations de cet import ?') && act(async () => { const r = await api<{ deleted_observations: number }>(`/api/imports/${b.id}`, { method: 'DELETE' }); return `${r.deleted_observations} observations supprimées` })}><Trash2 size={15} /></Btn></td>
              </tr>
            ))}
          </Table>
        ) : <Empty>Aucun import.</Empty>}
      </Card>

      <Observations version={version} bump={bump} />
      {edit && <SourceForm init={edit} onClose={() => setEdit(null)} onSaved={(t) => { setEdit(null); setMsg({ ok: true, text: t }); bump() }} />}
    </div>
  )
}

function SourceForm({ init, onClose, onSaved }: { init: typeof empty & { id?: string }; onClose: () => void; onSaved: (t: string) => void }) {
  const [f, setF] = useState(init)
  const [err, setErr] = useState<string | null>(null)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const save = async () => {
    try {
      const { id, ...body } = f
      const clean = Object.fromEntries(Object.entries(body).filter(([k]) => k in empty))
      await api(id ? `/api/sources/${id}` : '/api/sources', { method: id ? 'PUT' : 'POST', body: JSON.stringify(clean) })
      onSaved(id ? 'Source mise à jour' : 'Source créée')
    } catch (e) { setErr((e as Error).message) }
  }
  return (
    <Modal title={init.id ? 'Modifier la source' : 'Nouvelle source'} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <ErrorBox error={err} />
        <Field label="Nom"><input className={inputCls} value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Type"><select className={inputCls} value={f.kind} onChange={(e) => set({ kind: e.target.value })}><option value="file">Fichiers (exports, fournisseurs)</option><option value="personal">Mes ventes</option><option value="community">Contributions autorisées</option><option value="api">API autorisée</option></select></Field>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.trusted_sales} onChange={(e) => set({ trusted_sales: e.target.checked })} /> Cette source prouve les ventes (transaction réellement observée, pas une annonce disparue). Une colonne <code>verified</code> dans le fichier prime sur ce réglage.</label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.terms_accepted} onChange={(e) => set({ terms_accepted: e.target.checked })} /> J’ai le droit d’utiliser ces données (conditions d’utilisation, licence, limites de requêtes).</label>
        {f.kind === 'api' && (
          <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
            <p className="text-xs text-muted">Aucune API n’est préconfigurée : aucune API gratuite de ventes Vinted n’existe à notre connaissance, et Vinted est refusé comme source. Renseigne l’API d’un fournisseur dont tu as les droits. La clé n’est jamais stockée en base : mets-la dans la variable d’environnement indiquée après création.</p>
            <Field label="URL HTTPS (renvoie du JSON)"><input className={inputCls} value={f.api_url} onChange={(e) => set({ api_url: e.target.value.trim() })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="En-tête d’authentification"><input className={inputCls} placeholder="ex. Authorization" value={f.api_auth_header} onChange={(e) => set({ api_auth_header: e.target.value })} /></Field>
              <Field label="Chemin des résultats"><input className={inputCls} placeholder="ex. data.items" value={f.api_items_path} onChange={(e) => set({ api_items_path: e.target.value })} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.api_enabled} onChange={(e) => set({ api_enabled: e.target.checked })} /> Activer (synchronisation quotidienne + bouton manuel)</label>
          </div>
        )}
        <Field label="Notes"><textarea className={`${inputCls} py-2`} rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" disabled={!f.name.trim()} onClick={save}>Enregistrer</Btn></div>
      </div>
    </Modal>
  )
}

function Observations({ version, bump }: { version: number; bump: () => void }) {
  const [status, setStatus] = useState('estimated')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const [verify, setVerify] = useState<Obs | null>(null)
  const { data, error } = useApi<{ total: number; items: Obs[] }>(`/api/observations${qs({ status, q, offset: page * 50, limit: 50 })}`, version)
  return (
    <Card title="Observations et vérification des ventes" sub="Parcours les données importées. Une vente « non vérifiée » peut être confirmée en indiquant sa preuve ; une vente confirmée peut être rétrogradée.">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Seg value={status} onChange={(v) => { setStatus(v); setPage(0) }} options={[['estimated', 'Non vérifiées'], ['sold_confirmed', 'Ventes confirmées'], ['active', 'Annonces'], ['disappeared', 'Disparues'], ['deleted', 'Supprimées'], ['', 'Tout']]} />
        <input className={`${inputCls} w-56`} placeholder="Rechercher…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} />
      </div>
      <ErrorBox error={error} />
      {data && (data.items.length ? (
        <>
          <Table head={['Date', 'Produit', 'Pays', 'Prix', 'Statut', 'Vérification', 'Source', '']}>
            {data.items.map((o) => (
              <tr key={o.id}>
                <td className="num whitespace-nowrap">{date(o.observed_at)}</td><td>{o.product}<div className="text-xs text-muted">{o.brand}</div></td><td>{o.country}</td>
                <td className="num">{o.currency === 'EUR' ? money(o.price) : `${o.price} ${o.currency}`}</td><td>{ST[o.status]}</td><td className="text-muted">{o.verification}</td>
                <td className="text-muted">{o.source} {o.is_demo && <DemoBadge share={1} />}</td>
                <td>{(o.status === 'estimated' || o.status === 'sold_confirmed') && !o.is_demo && <Btn onClick={() => setVerify(o)}>{o.status === 'estimated' ? <><CheckCircle2 size={15} /> Vérifier</> : <><XCircle size={15} /> Rétrograder</>}</Btn>}</td>
              </tr>
            ))}
          </Table>
          <div className="mt-3 flex items-center justify-between text-sm text-muted">
            <span>{data.total} observation(s)</span>
            <div className="flex gap-2"><Btn disabled={!page} onClick={() => setPage(page - 1)}>Précédent</Btn><Btn disabled={(page + 1) * 50 >= data.total} onClick={() => setPage(page + 1)}>Suivant</Btn></div>
          </div>
        </>
      ) : <Empty>Rien ici.</Empty>)}
      {verify && <VerifyForm o={verify} onClose={() => setVerify(null)} onDone={() => { setVerify(null); bump() }} />}
    </Card>
  )
}

function VerifyForm({ o, onClose, onDone }: { o: Obs; onClose: () => void; onDone: () => void }) {
  const confirmIt = o.status === 'estimated'
  const [ev, setEv] = useState(o.evidence)
  const [err, setErr] = useState<string | null>(null)
  const go = async () => {
    try { await api(`/api/observations/${o.id}/verify`, { method: 'POST', body: JSON.stringify({ verified: confirmIt, evidence: ev }) }); onDone() } catch (e) { setErr((e as Error).message) }
  }
  return (
    <Modal title={confirmIt ? 'Confirmer une vente' : 'Rétrograder une vente'} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <ErrorBox error={err} />
        <p className="text-sm">{o.product} · {money(o.price)} · {date(o.observed_at)}</p>
        {confirmIt ? <Field label="Preuve de la transaction (obligatoire)" hint="Ex. : référence de commande, facture, export de la plateforme."><textarea className={`${inputCls} py-2`} rows={3} value={ev} onChange={(e) => setEv(e.target.value)} /></Field>
          : <p className="text-sm text-muted">Elle ne comptera plus comme vente confirmée.</p>}
        <div className="flex justify-end gap-2"><Btn onClick={onClose}>Annuler</Btn><Btn kind={confirmIt ? 'primary' : 'danger'} disabled={confirmIt && !ev.trim()} onClick={go}>{confirmIt ? 'Confirmer la vente' : 'Rétrograder'}</Btn></div>
      </div>
    </Modal>
  )
}
