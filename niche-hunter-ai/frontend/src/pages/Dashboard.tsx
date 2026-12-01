import { Activity, Database, FlaskConical, Play, Radar as RadarIcon } from 'lucide-react'
import { useState } from 'react'
import { api } from '../lib/api'
import { dateTime } from '../lib/format'
import type { Dashboard as D } from '../lib/types'
import { useApi } from '../lib/useApi'
import { NicheCard } from '../components/NicheCard'
import { Btn, Card, Empty, ErrorBox, Stat } from '../components/ui'

export function Dashboard({ version, bump, open, go }: { version: number; bump: () => void; open: (id: string) => void; go: (p: string) => void }) {
  const { data: d, error } = useApi<D>('/api/dashboard', version)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const act = async (label: string, f: () => Promise<unknown>) => {
    setBusy(label); setMsg(null)
    try { await f(); bump() } catch (e) { setMsg((e as Error).message) } finally { setBusy('') }
  }
  if (!d) return <><ErrorBox error={error} /><p className="text-sm text-muted">Chargement…</p></>
  const sc = d.status_counts
  const q = d.data_quality
  return (
    <div className="flex flex-col gap-5">
      <ErrorBox error={msg ?? error} />
      {d.demo_observations > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warn/40 bg-warn/10 p-3 text-sm text-warn">
          <span className="flex items-center gap-2"><FlaskConical size={16} /> {d.demo_observations} observations de DÉMONSTRATION (fictives) sont chargées. Ne les utilise pas pour acheter.</span>
          <Btn kind="danger" disabled={!!busy} onClick={() => act('demo', () => api('/api/demo', { method: 'DELETE' }))}>Supprimer la démo</Btn>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Ventes confirmées" value={sc.sold_confirmed} tone="good" hint={`${sc.estimated} non vérifiées, non comptées`} />
        <Stat label="Annonces actives" value={sc.active} hint={`${sc.disappeared} disparues · ${sc.deleted} supprimées`} />
        <Stat label="Niches analysées" value={d.niches} hint={`${d.class_counts.prioritaire} prioritaires · ${d.class_counts.interessante} intéressantes`} />
        <Stat label="Opportunités détectées" value={d.opportunities} hint="annonces sous le prix d’achat max" tone={d.opportunities ? 'good' : undefined} />
        <Stat label="Dernière analyse" value={<span className="text-base">{dateTime(d.last_analysis)}</span>} hint={d.last_attempt?.status === 'error' ? `dernier essai en échec : ${d.last_attempt.error}` : d.last_attempt ? `déclencheur : ${d.last_attempt.trigger}` : 'aucune'} />
        <Stat label="Qualité des données" value={q ? `${q.score}/100` : '—'} tone={q ? (q.score >= 70 ? 'good' : q.score >= 40 ? 'warn' : 'bad') : undefined} hint={q?.details[0]} />
      </div>

      {d.observations === 0 ? (
        <Card>
          <Empty icon={<Database size={34} />}>
            <p className="text-text">Aucune donnée importée.</p>
            <p className="max-w-lg">Importe tes ventes et des annonces (CSV / JSON) depuis <b>Données</b>, ou charge la démonstration (données fictives, clairement signalées) pour découvrir l’interface.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Btn kind="primary" onClick={() => go('donnees')}><Database size={16} /> Importer des données</Btn>
              <Btn disabled={!!busy} onClick={() => act('demo', () => api('/api/demo', { method: 'POST' }))}><FlaskConical size={16} /> {busy === 'demo' ? 'Chargement…' : 'Charger la démo (fictive)'}</Btn>
            </div>
          </Empty>
        </Card>
      ) : (
        <>
          <Card title="Meilleures niches découvertes" sub="Classées automatiquement par le moteur, sans liste de produits fournie." right={
            <div className="flex gap-2"><Btn disabled={!!busy} onClick={() => act('run', () => api('/api/analysis/run', { method: 'POST' }))}><Play size={15} /> {busy === 'run' ? 'Analyse…' : 'Relancer l’analyse'}</Btn><Btn onClick={() => go('radar')}><RadarIcon size={15} /> Radar</Btn></div>
          }>
            {d.top.length ? <div className="flex flex-col gap-2">{d.top.map((n) => <NicheCard key={n.id} n={n} onOpen={() => open(n.id)} />)}</div>
              : <Empty icon={<Activity size={30} />}>Aucune niche avec assez de ventes confirmées (minimum {d.summary.settings?.min_sales ?? 5} sur 90 jours). Importe plus de ventes ou baisse le seuil dans Réglages.</Empty>}
          </Card>
          {q && (
            <Card title="Qualité des données" sub="Ce qui limite la fiabilité des analyses.">
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted">{q.details.map((x) => <li key={x}>{x}</li>)}</ul>
              {!!d.summary.excluded_currency && <p className="mt-2 text-sm text-warn">{d.summary.excluded_currency} observation(s) dans une autre devise que {d.summary.settings?.currency} : exclues des calculs (pas de conversion inventée).</p>}
            </Card>
          )}
        </>
      )}
    </div>
  )
}
