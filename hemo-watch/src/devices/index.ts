/**
 * Couche d'accès aux dispositifs. L'application ne parle qu'à ces interfaces :
 * pour brancher un vrai bracelet (Web Bluetooth, HealthKit, Health Connect),
 * il suffit d'écrire un adaptateur qui implémente WatchAdapter et de l'enregistrer.
 */
export interface LiveVitals { fc: number; spo2: number; temp: number; vfc: number; at: number }

export interface WatchAdapter {
  readonly id: string
  readonly name: string
  connect(): Promise<void>
  disconnect(): void
  /** Retourne une fonction de désabonnement. */
  subscribe(cb: (v: LiveVitals) => void): () => void
}

export interface ActuatorAdapter<S> {
  readonly id: string
  readonly kind: 'compression' | 'thermique' | 'glucose' | 'dose'
  connect(): Promise<void>
  /** En simulation, ne déclenche jamais d'action réelle. */
  apply(settings: S): Promise<{ simulated: true }>
}

/** Bracelet simulé : bruit réaliste autour des valeurs de base du scénario. */
export class SimulatedWatch implements WatchAdapter {
  readonly id = 'sim-watch'
  readonly name = 'HEMO WATCH (simulé)'
  private base: Omit<LiveVitals, 'at'>
  private timer: number | undefined
  private subs = new Set<(v: LiveVitals) => void>()
  constructor(base: Omit<LiveVitals, 'at'>) { this.base = base }
  setBase(b: Omit<LiveVitals, 'at'>) { this.base = b }
  connect() {
    return new Promise<void>(res => setTimeout(() => {
      this.timer = window.setInterval(() => this.emit(), 2500)
      this.emit()
      res()
    }, 1400))
  }
  disconnect() { window.clearInterval(this.timer); this.timer = undefined }
  subscribe(cb: (v: LiveVitals) => void) { this.subs.add(cb); return () => { this.subs.delete(cb) } }
  private emit() {
    const j = (s: number) => (Math.random() - 0.5) * 2 * s
    const v: LiveVitals = {
      fc: Math.round(this.base.fc + j(3)),
      spo2: Math.min(100, Math.round(this.base.spo2 + j(0.8))),
      temp: Math.round((this.base.temp + j(0.1)) * 10) / 10,
      vfc: Math.round(this.base.vfc + j(4)),
      at: Date.now(),
    }
    this.subs.forEach(cb => cb(v))
  }
}

export class SimulatedActuator<S> implements ActuatorAdapter<S> {
  readonly id: string
  readonly kind: ActuatorAdapter<S>['kind']
  constructor(id: string, kind: ActuatorAdapter<S>['kind']) { this.id = id; this.kind = kind }
  connect() { return new Promise<void>(r => setTimeout(r, 1200)) }
  apply(_settings: S) { void _settings; return Promise.resolve({ simulated: true as const }) }
}
