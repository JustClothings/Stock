import { money, ratioPct } from '../lib/format'
import type { NicheRow } from '../lib/types'
import { DemoBadge, KlassBadge, Score } from './ui'

export function NicheCard({ n, onOpen, rank }: { n: NicheRow; onOpen: () => void; rank?: number }) {
  return (
    <button onClick={onOpen} className="flex w-full items-start gap-3 rounded-2xl border border-line bg-panel p-3.5 text-left transition hover:border-good/40 hover:bg-panel-2">
      {rank !== undefined && <span className="num mt-1 w-6 flex-none text-right text-sm text-muted">{rank}</span>}
      <Score score={n.score} confidence={n.confidence} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">{n.label}</span>
          <KlassBadge klass={n.klass} label={n.class_label} />
          <DemoBadge share={n.demo_share} />
        </div>
        <div className="text-xs text-muted">{[n.level_label, n.brand, n.category].filter(Boolean).join(' · ')}</div>
        <div className="num grid grid-cols-3 gap-x-4 gap-y-1 text-sm sm:grid-cols-6">
          <span><span className="block text-[11px] text-muted">Ventes 30 j{n.ranking_market ? ` (${n.ranking_market})` : ''}</span>{n.sold30} <span className="text-xs text-muted">/ {n.sold90} (90 j)</span></span>
          <span><span className="block text-[11px] text-muted">Prix médian</span>{money(n.median_price)}</span>
          <span><span className="block text-[11px] text-muted">Achat max</span><b className="text-good">{money(n.max_buy)}</b></span>
          <span><span className="block text-[11px] text-muted">Marge nette</span>{n.net_margin === null ? '—' : money(n.net_margin)}</span>
          <span><span className="block text-[11px] text-muted">Tendance</span>{ratioPct(n.trend)}</span>
          <span><span className="block text-[11px] text-muted">Délai médian</span>{n.median_days_to_sell === null ? '—' : `${n.median_days_to_sell} j`}</span>
        </div>
        {n.reasons[0] && <div className="text-xs text-muted">{n.reasons[1] ?? n.reasons[0]}</div>}
      </div>
    </button>
  )
}
