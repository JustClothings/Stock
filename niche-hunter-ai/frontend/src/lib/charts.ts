import { BarElement, CategoryScale, Chart, Filler, Legend, LinearScale, LineElement, PointElement, Tooltip } from 'chart.js'

Chart.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, Tooltip, Legend, Filler)
Chart.defaults.color = '#8b93a1'
Chart.defaults.borderColor = '#262b33'
Chart.defaults.font.family = 'Inter, ui-sans-serif, system-ui, sans-serif'
Chart.defaults.plugins.legend.labels.boxWidth = 10
Chart.defaults.plugins.tooltip.backgroundColor = '#1a1e25'
Chart.defaults.plugins.tooltip.borderColor = '#262b33'
Chart.defaults.plugins.tooltip.borderWidth = 1
Chart.defaults.maintainAspectRatio = false

export const GREEN = '#22c55e'
export const BLUE = '#5aa9f7'
export const AMBER = '#f5b83d'
export const GREY = '#4b5260'
