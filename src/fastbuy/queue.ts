/** File d'attente prioritaire avec pool de travailleurs asynchrones (concurrence bornée). */
export interface Job {
  key: string
  priority: number
  enqueuedAt: number
  run: () => Promise<void>
}

export class PriorityQueue {
  private jobs: Job[] = []
  private active = new Set<string>()
  private onChange: () => void
  concurrency: number

  constructor(concurrency: number, onChange: () => void = () => {}) {
    this.concurrency = Math.max(1, concurrency)
    this.onChange = onChange
  }

  get pending() {
    return this.jobs.length
  }
  get running() {
    return this.active.size
  }
  has(key: string) {
    return this.active.has(key) || this.jobs.some((j) => j.key === key)
  }

  /** Ajoute (ou remonte en priorité) un travail ; les doublons sont fusionnés. */
  push(job: Job) {
    if (this.active.has(job.key)) return
    const existing = this.jobs.find((j) => j.key === job.key)
    if (existing) {
      existing.priority = Math.max(existing.priority, job.priority)
      existing.run = job.run
    } else this.jobs.push(job)
    // priorité décroissante, puis premier arrivé
    this.jobs.sort((a, b) => b.priority - a.priority || a.enqueuedAt - b.enqueuedAt)
    this.pump()
  }

  remove(key: string) {
    this.jobs = this.jobs.filter((j) => j.key !== key)
    this.onChange()
  }

  clear() {
    this.jobs = []
    this.onChange()
  }

  private pump() {
    while (this.active.size < this.concurrency && this.jobs.length) {
      const job = this.jobs.shift()!
      this.active.add(job.key)
      job
        .run()
        .catch(() => {})
        .finally(() => {
          this.active.delete(job.key)
          this.pump()
        })
    }
    this.onChange()
  }
}
