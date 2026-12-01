import { Search } from 'lucide-react'
import { useState } from 'react'
import { qs } from '../lib/api'
import type { NicheRow } from '../lib/types'
import { useApi } from '../lib/useApi'
import { NicheCard } from '../components/NicheCard'
import { Card, Empty, ErrorBox, inputCls, Seg } from '../components/ui'

const LEVELS: [string, string][] = [['', 'Tous niveaux'], ['reference', 'Références'], ['reference_size', 'Réf. + taille'], ['reference_condition', 'Réf. + état'], ['type', 'Types de produit'], ['brand', 'Marques'], ['category', 'Catégories']]

export function Radar({ version, open }: { version: number; open: (id: string) => void }) {
  const [level, setLevel] = useState('')
  const [klass, setKlass] = useState('')
  const [q, setQ] = useState('')
  const [low, setLow] = useState(false)
  const { data, error, loading } = useApi<NicheRow[]>(`/api/radar${qs({ level, klass, q, include_low: low })}`, version)
  return (
    <div className="flex flex-col gap-4">
      <Card title="Radar des niches" sub="Niches découvertes automatiquement dans tes données : catégories, marques, références précises (avec taille ou état) et types de produit tirés des titres vendus.">
        <div className="flex flex-col gap-3">
          <Seg value={level} onChange={setLevel} options={LEVELS} />
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1"><Search size={15} className="absolute left-3 top-3 text-muted" /><input className={`${inputCls} w-full pl-9`} placeholder="Filtrer (marque, catégorie…)" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <select className={`${inputCls} w-auto`} value={klass} onChange={(e) => setKlass(e.target.value)} aria-label="Classe">
              <option value="">Toutes classes</option><option value="prioritaire">Prioritaires (85+)</option><option value="interessante">Intéressantes (70-84)</option><option value="a_surveiller">À surveiller (50-69)</option><option value="peu_interessante">Peu intéressantes</option>
            </select>
            <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> inclure les peu intéressantes</label>
          </div>
        </div>
      </Card>
      <ErrorBox error={error} />
      {data && data.length > 0 && <div className="flex flex-col gap-2">{data.map((n) => <NicheCard key={n.id} n={n} onOpen={() => open(n.id)} />)}</div>}
      {data && !data.length && !loading && <Card><Empty>Aucune niche pour ces filtres.</Empty></Card>}
    </div>
  )
}
