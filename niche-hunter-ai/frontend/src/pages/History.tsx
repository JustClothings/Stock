import { Bar, Line } from 'react-chartjs-2'
import { date, dateTime } from '../lib/format'
import { useApi } from '../lib/useApi'
import { AMBER, BLUE, GREEN } from '../lib/charts'
import { Card, Empty, ErrorBox, Table } from '../components/ui'

interface H {
  weekly: { week: string; sales: number; median_price: number }[]
  runs: { id: string; trigger: string; status: string; error: string; started_at: string; niches: number | null; opportunities: number | null; observations: number | null }[]
}
const TRIG: Record<string, string> = { manual: 'manuelle', import: 'import (temps réel)', daily: 'quotidienne', cli: 'planifiée (CLI)' }

export function History({ version }: { version: number }) {
  const { data, error } = useApi<H>('/api/history', version)
  if (!data) return <ErrorBox error={error} />
  const ok = data.runs.filter((r) => r.status === 'ok')
  return (
    <div className="flex flex-col gap-4">
      <Card title="Ventes confirmées et prix médian par semaine" sub="Toutes niches, tous marchés (52 dernières semaines).">
        {data.weekly.length ? (
          <div className="h-72"><Bar data={{ labels: data.weekly.map((w) => date(w.week)), datasets: [
            { type: 'bar' as const, label: 'Ventes confirmées', data: data.weekly.map((w) => w.sales), backgroundColor: GREEN, borderRadius: 3, yAxisID: 'y' },
            { type: 'line' as const, label: 'Prix médian (€)', data: data.weekly.map((w) => w.median_price), borderColor: AMBER, backgroundColor: AMBER, yAxisID: 'y1' } as never,
          ] }} options={{ scales: { y: { beginAtZero: true }, y1: { position: 'right', beginAtZero: true, grid: { display: false } }, x: { grid: { display: false } } } }} /></div>
        ) : <Empty>Pas encore de ventes confirmées.</Empty>}
      </Card>
      <Card title="Évolution des analyses" sub="Nombre de niches retenues et d’opportunités à chaque analyse.">
        {ok.length > 1 ? (
          <div className="h-56"><Line data={{ labels: ok.map((r) => dateTime(r.started_at)), datasets: [
            { label: 'Niches', data: ok.map((r) => r.niches), borderColor: BLUE, backgroundColor: BLUE },
            { label: 'Opportunités', data: ok.map((r) => r.opportunities), borderColor: GREEN, backgroundColor: GREEN },
          ] }} options={{ scales: { y: { beginAtZero: true } } }} /></div>
        ) : <Empty>L’historique se construit au fil des analyses (quotidiennes et à chaque import).</Empty>}
      </Card>
      <Card title="Journal des analyses">
        <Table head={['Date', 'Déclencheur', 'Statut', 'Observations', 'Niches', 'Opportunités']}>
          {[...data.runs].reverse().map((r) => (
            <tr key={r.id}><td className="num">{dateTime(r.started_at)}</td><td>{TRIG[r.trigger] ?? r.trigger}</td><td className={r.status === 'ok' ? 'text-good' : 'text-bad'}>{r.status === 'ok' ? 'OK' : `Échec : ${r.error}`}</td><td className="num">{r.observations ?? '—'}</td><td className="num">{r.niches ?? '—'}</td><td className="num">{r.opportunities ?? '—'}</td></tr>
          ))}
        </Table>
      </Card>
    </div>
  )
}
