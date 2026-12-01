export type Klass = 'prioritaire' | 'interessante' | 'a_surveiller' | 'peu_interessante'

export interface NicheRow {
  id: string; label: string; level: string; level_label: string; brand: string; category: string; model: string; size: string; condition: string
  score: number; confidence: number; klass: Klass; class_label: string
  sold7: number; sold30: number; sold90: number; median_price: number | null; trend: number | null; price_evolution_pct: number | null
  active: number; active_measured: boolean; sales_to_active: number | null; median_days_to_sell: number | null; regularity: number | null
  resale_prudent: number | null; max_buy: number | null; net_margin: number | null; net_margin_pct: number | null; unsold_risk: string
  coverage_from: string | null; coverage_to: string | null; demo_share: number; markets: Record<string, number>; reasons: string[]
  ranking_market?: string
}

export interface Demand {
  sold7: number; sold30: number; sold90: number; sold_total: number
  median_price: number | null; mean_price: number | null; q1_price: number | null; q3_price: number | null; min_price: number | null; max_price: number | null
  price_evolution_pct: number | null; regularity: number | null; weekly_sales: number[]
  median_days_to_sell: number | null; days_to_sell_n: number; active: number; active_measured: boolean; active_q1: number | null; active_median: number | null
  sales_to_active: number | null; trend: number | null; disappeared30: number; deleted30: number; estimated90: number
  verified_share: number | null; coverage_from: string | null; coverage_to: string | null; coverage_days: number; sources: string[]; demo_share: number
}

export interface Pricing {
  resale_prudent: number | null; resale_median: number | null; max_buy: number | null; typical_buy: number | null
  gross_margin: number | null; net_margin: number | null; net_margin_pct: number | null; fees_estimate: number | null
  unsold_risk: string; unsold_risk_why: string[]; profitability: string
}

export interface Deal {
  observation_id: string; product: string; brand: string; size: string; condition: string; country: string; platform: string; url: string
  listed_price: number; observed_at: string; niche_id: string; niche_label: string; niche_score: number
  resale_prudent: number; max_buy: number; estimated_profit: number; risk: 'faible' | 'modéré' | 'élevé'; risks: string[]; evidence: string; source: string; is_demo: boolean
}

export interface NicheDetail extends Omit<NicheRow, 'markets' | 'reasons'> {
  demand: Demand; pricing: Pricing; parts: Record<string, number>; part_labels: Record<string, string>; missing: string[]; reasons: string[]; class_capped: boolean
  markets: Record<string, { sold30: number; sold90: number; median_price: number | null; q1_price: number | null; active: number; active_q1: number | null; trend: number | null; median_days_to_sell: number | null; coverage_from: string | null; coverage_to: string | null }>
  country_gaps: { country: string; sold90: number; sold_median: number | null; active: number; active_q1: number | null; gap_vs_home: number | null }[]
  history: { at: string; score: number; confidence: number; sold30: number; median_price: number | null; max_buy: number | null }[]
  deals: Deal[]
}

export interface Dashboard {
  status_counts: Record<string, number>; status_labels: Record<string, string>; observations: number; demo_observations: number; sources: number
  niches: number; opportunities: number; last_analysis: string | null
  last_attempt: { status: string; error: string; at: string; trigger: string } | null
  data_quality: { score: number; details: string[] } | null
  summary: { countries?: string[]; excluded_currency?: number; settings?: { home_market: string; currency: string; min_sales: number } }
  class_counts: Record<Klass, number>; class_labels: Record<Klass, string>; top: NicheRow[]
}
