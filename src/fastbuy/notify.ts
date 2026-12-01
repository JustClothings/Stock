// Notifications système + sons + vibration.
// Limite honnête : sans serveur de push, les notifications arrivent tant que l'app est ouverte
// (premier plan ou arrière-plan récent). Sur iPhone, l'app doit être installée sur l'écran d'accueil (iOS 16.4+).
import { money } from '../lib/format'
import { VERDICT_LABELS, type NotifySettings, type Opportunity, type SoundKind } from './types'

let ctx: AudioContext | null = null

/** À appeler depuis un geste utilisateur (clic) : les navigateurs bloquent le son sinon. */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx.state !== 'closed'
  } catch {
    return false
  }
}
export const audioReady = () => !!ctx && ctx.state === 'running'

const PATTERNS: Record<Exclude<SoundKind, 'aucun'>, { f: number; d: number; t: OscillatorType; gap?: number }[]> = {
  carillon: [{ f: 880, d: 0.12, t: 'sine' }, { f: 1175, d: 0.12, t: 'sine' }, { f: 1568, d: 0.22, t: 'sine' }],
  bip: [{ f: 1000, d: 0.09, t: 'square' }, { f: 1000, d: 0.09, t: 'square', gap: 0.06 }],
  alarme: [0, 1, 2, 3].flatMap(() => [{ f: 1400, d: 0.08, t: 'square' as OscillatorType }, { f: 1050, d: 0.08, t: 'square' as OscillatorType }]),
  grave: [{ f: 330, d: 0.25, t: 'triangle' }, { f: 220, d: 0.4, t: 'triangle', gap: 0.05 }],
}

export function playSound(kind: SoundKind, volume: number) {
  if (kind === 'aucun' || !ctx || ctx.state !== 'running') return
  let t = ctx.currentTime + 0.01
  for (const n of PATTERNS[kind]) {
    t += n.gap ?? 0.02
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = n.t
    osc.frequency.value = n.f
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, volume * 0.35), t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + n.d)
    osc.connect(g).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + n.d + 0.02)
    t += n.d
  }
}

export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window
export const notificationPermission = () => (notificationsSupported() ? Notification.permission : 'denied')
export async function requestNotificationPermission() {
  if (!notificationsSupported()) return 'denied' as NotificationPermission
  return Notification.requestPermission()
}

export function notificationText(o: Opportunity, update = false) {
  const f = o.final
  const l = o.listing
  const risky = f.verdict === 'risque'
  const head = risky ? '⚠️ RISQUE CONTREFAÇON' : f.priority === 'urgente' ? '🔥 OPPORTUNITÉ URGENTE' : f.verdict === 'opportunite' ? '✅ Opportunité' : '🔎 À vérifier'
  const title = `${head}${update ? ' (mise à jour IA)' : ''} · ${money(l.price)}`
  const name = o.ai?.productName || l.title || `${l.brand} ${l.model}`.trim()
  const parts = [
    name,
    f.profit !== null ? `Marge ${money(f.profit)}${f.margin !== null ? ` (${Math.round(f.margin * 100)} %)` : ''}` : 'Marge inconnue',
    `Authenticité ${f.authScore}/100`,
    risky && f.risks[0] ? f.risks[0] : '',
    !o.ai && o.aiPending ? 'Analyse IA en cours…' : '',
  ].filter(Boolean)
  return { title, body: parts.join(' · '), label: VERDICT_LABELS[f.verdict] }
}

export async function showNotification(o: Opportunity, s: NotifySettings, update = false) {
  const { title, body } = notificationText(o, update)
  const risky = o.final.verdict === 'risque'
  if (s.sound && !update) playSound(risky ? s.soundRisk : o.final.priority === 'urgente' ? s.soundUrgent : s.soundOpportunity, s.volume)
  if (s.vibrate && !update && 'vibrate' in navigator) navigator.vibrate(risky ? [400, 150, 400] : o.final.priority === 'urgente' ? [120, 60, 120, 60, 120] : [150])
  if (notificationPermission() !== 'granted') return false
  const photo = o.listing.photos.find((p) => p.startsWith('https://'))
  const options: NotificationOptions & { renotify?: boolean; image?: string } = {
    body,
    tag: `fastbuy-${o.key}`,
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    image: photo,
    requireInteraction: o.final.priority === 'urgente' && !risky,
    renotify: !update,
    silent: update,
    data: { url: `./#/fastbuy/${encodeURIComponent(o.key)}` },
  }
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
    if (reg) await reg.showNotification(title, options)
    else {
      const n = new Notification(title, options)
      n.onclick = () => {
        window.focus()
        location.hash = `/fastbuy/${encodeURIComponent(o.key)}`
        n.close()
      }
    }
    return true
  } catch {
    return false
  }
}
