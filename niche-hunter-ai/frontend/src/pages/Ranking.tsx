import { useState } from 'react'
import { qs } from '../lib/api'
import { country } from '../lib/format'
import type { NicheRow } from '../lib/types'
import { useApi } from '../lib/useApi'
import { NicheCard } from '../components/NicheCard'
import { Card, Empty, ErrorBox, inputCls, Seg } from '../components/ui'

export function Ranking({ version, open }: { version: number; open: (id: string) => void }) {
  const [by, setBy] = useState('score')
  const [c, setC] = useState('')
  const opts = useApi<{ country: string[] }>('/api/compare/options', version)
  const { data, error } = useApi<NicheRow[]>(`/api/ranking${qs({ by, country: c, limit: 100 })}`, version)
  return (
    <div className="flex flex-col gap-4">
      <Card title="Classement européen" sub="Classement dynamique, recalculé à chaque analyse. Par pays, les ventes affichées sont celles du pays choisi ; score et prix restent ceux du marché de référence.">
        <div className="flex flex-wrap items-center gap-2">
          <Seg value={by} onChange={setBy} options={[['score', 'Score'], ['sold30', 'Ventes 30 j'], ['margin', 'Marge nette'], ['trend', 'Progression'], ['confidence', 'Confiance']]} />
          <select className={`${inputCls} w-auto`} value={c} onChange={(e) => setC(e.target.value)} aria-label="Pays">
            <option value="">Marché de référence</option>
            {opts.data?.country.map((x) => <option key={x} value={x}>{country(x)}</option>)}
          </select>
        </div>
      </Card>
      <ErrorBox error={error} />
      {data?.length ? <div className="flex flex-col gap-2">{data.map((n, i) => <NicheCard key={n.id} n={n} rank={i + 1} onOpen={() => open(n.id)} />)}</div> : data && <Card><Empty>Aucune niche pour ce marché.</Empty></Card>}
    </div>
  )
}
