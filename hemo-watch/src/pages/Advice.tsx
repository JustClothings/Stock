import { Activity, Apple, Bookmark, BookmarkCheck, Droplets, HeartHandshake, Lightbulb, Moon, Stethoscope } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Card, Fictive, Pill, cx } from '../components/ui'
import { ADVICE_CATS, adviceFor, type AdviceCat } from '../lib/insights'
import { useStore } from '../lib/store'

const ICONS: Record<AdviceCat, typeof Droplets> = { hydratation: Droplets, activite: Activity, alimentation: Apple, sommeil: Moon, cardio: HeartHandshake, suivi: Stethoscope }

export function Advice() {
  const { scenario } = useStore()
  const all = useMemo(() => adviceFor(scenario), [scenario])
  const [cat, setCat] = useState<AdviceCat | 'tous'>('tous')
  const [saved, setSaved] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('hw:saved-advice') || '[]') } catch { return [] } })
  const toggle = (id: string) => { const n = saved.includes(id) ? saved.filter(x => x !== id) : [...saved, id]; setSaved(n); try { localStorage.setItem('hw:saved-advice', JSON.stringify(n)) } catch { /* indisponible */ } }
  const today = all[0]
  const list = all.filter(a => a.id !== today.id && (cat === 'tous' || a.cat === cat))
  const TI = ICONS[today.cat]

  return <div className="fade-up">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="font-display text-3xl font-semibold tracking-tight">Conseils</h1><p className="mt-1 text-sm text-mute">Adaptés à vos dernières mesures. Ils ne remplacent pas l'avis de votre médecin.</p></div>
      <Fictive />
    </div>

    <Card className="relative mt-5 overflow-hidden bg-gradient-to-br from-blood/30 via-card to-card p-6">
      <div className="pointer-events-none absolute -bottom-20 -right-16 size-64 rounded-full bg-blood/25 blur-3xl" />
      <div className="relative">
        <span className="flex items-center gap-2 text-xs font-semibold text-snow/80"><Lightbulb size={15} /> Conseil du jour · {ADVICE_CATS.find(c => c.id === today.cat)!.label}</span>
        <div className="mt-4 flex items-start gap-4"><span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/10"><TI size={22} /></span>
          <div><h2 className="font-display text-2xl font-semibold leading-tight">{today.title}</h2><p className="mt-2 max-w-2xl leading-relaxed text-snow/85">{today.text}</p>{today.why && <Pill className="mt-3">{today.why}</Pill>}</div></div>
      </div>
    </Card>

    <div className="no-scrollbar -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
      {[{ id: 'tous' as const, label: 'Tous' }, ...ADVICE_CATS].map(c => <button key={c.id} onClick={() => setCat(c.id)} aria-pressed={cat === c.id}
        className={cx('min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold', cat === c.id ? 'bg-snow text-ink' : 'bg-card text-mute hover:text-snow')}>{c.label}</button>)}
    </div>

    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {list.map(a => { const I = ICONS[a.cat]; const on = saved.includes(a.id)
        return <Card key={a.id} className="flex gap-4">
          <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl', a.priority >= 4 ? 'bg-blood/20 text-blood' : 'bg-white/6 text-snow/80')}><I size={18} /></span>
          <div className="flex-1">
            <div className="flex items-start justify-between gap-2"><h3 className="font-semibold leading-snug">{a.title}</h3>
              <button onClick={() => toggle(a.id)} aria-label={on ? 'Retirer des favoris' : 'Garder ce conseil'} className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-white/8">{on ? <BookmarkCheck size={18} className="text-blood" /> : <Bookmark size={18} className="text-mute" />}</button></div>
            <p className="mt-1 text-sm leading-relaxed text-snow/80">{a.text}</p>
            <div className="mt-2 flex flex-wrap gap-2"><Pill>{ADVICE_CATS.find(c => c.id === a.cat)!.label}</Pill>{a.why && <Pill>{a.why}</Pill>}</div>
          </div>
        </Card> })}
      {list.length === 0 && <Card className="text-sm text-mute">Le conseil de cette catégorie est déjà affiché en conseil du jour.</Card>}
    </div>
  </div>
}
