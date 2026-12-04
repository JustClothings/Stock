import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera, ImagePlus, Trash2, X } from 'lucide-react'
import { compressImage, savePhoto } from '../lib/photos'
import { usePhotoSrc } from './Photo'
import { CONDITIONS, STATUS_LABELS, type Product, type Settings, type Status } from '../types'
import { platformFee } from '../lib/calc'
import { money, percent, today, uid } from '../lib/format'
import { Field, Modal } from './ui'

export function newProduct(nextSku: string): Product {
  return {
    id: uid(), sku: nextSku, name: '', brand: '', category: '', size: '', condition: 'Très bon état', photo: '',
    purchasePrice: 0, purchaseFees: 0, purchaseDate: today(), purchaseSource: '', listPrice: 0, listedPlatforms: [],
    listedDate: '', status: 'stock', salePrice: 0, saleDate: '', salePlatform: '', shippingCost: 0, platformFees: 0,
    notes: '', createdAt: today(),
  }
}

const num = (v: string) => (v === '' ? 0 : Number(v.replace(',', '.')))

export function ProductForm({ initial, settings, onSave, onClose }: { initial: Product; settings: Settings; onSave: (p: Product) => void; onClose: () => void }) {
  const [p, setP] = useState<Product>(initial)
  const set = <K extends keyof Product>(k: K, v: Product[K]) => setP((x) => ({ ...x, [k]: v }))
  const isNew = !initial.name

  const totalCost = p.purchasePrice + p.purchaseFees
  const net = p.status === 'vendu' ? p.salePrice - p.shippingCost - p.platformFees : p.listPrice - platformFee(p.listPrice, settings.platforms.find((x) => x.name === p.listedPlatforms[0]))
  const prof = net - totalCost

  const togglePlatform = (name: string) =>
    set('listedPlatforms', p.listedPlatforms.includes(name) ? p.listedPlatforms.filter((x) => x !== name) : [...p.listedPlatforms, name])

  const setStatus = (s: Status) => {
    setP((x) => ({
      ...x,
      status: s,
      saleDate: s === 'vendu' && !x.saleDate ? today() : x.saleDate,
      salePrice: s === 'vendu' && !x.salePrice ? x.listPrice : x.salePrice,
      salePlatform: s === 'vendu' && !x.salePlatform ? x.listedPlatforms[0] ?? '' : x.salePlatform,
      listedDate: s === 'en_vente' && !x.listedDate ? today() : x.listedDate,
    }))
  }

  const save = () => {
    if (!p.name.trim()) return alert("Donne un nom à l'article.")
    onSave({ ...p, name: p.name.trim() })
  }

  return (
    <Modal
      title={isNew ? 'Nouvel article' : `Modifier · ${initial.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Annuler</button>
          <button className="btn primary" onClick={save}>Enregistrer</button>
        </>
      }
    >
      {p.origin === 'sheet' && (
        <p className="notice" style={{ marginTop: 0 }}>
          Importé de Google Sheets · nom, prix d'achat et dates se modifient dans la feuille. Photo, statut et vente se modifient ici.
        </p>
      )}
      <PhotoPicker photo={p.photo} onChange={(v) => set('photo', v)} />
      <div className="form-grid">
        <div className="section-title">Article</div>
        <Field label="Nom de l'article *" className="two">
          <input className="input" autoFocus value={p.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex : Doudoune 700 Nuptse" />
        </Field>
        <Field label="SKU / Réf.">
          <input className="input" value={p.sku} onChange={(e) => set('sku', e.target.value)} />
        </Field>
        <Field label="Marque">
          <input className="input" value={p.brand} onChange={(e) => set('brand', e.target.value)} />
        </Field>
        <Field label="Catégorie">
          <select className="input" value={p.category} onChange={(e) => set('category', e.target.value)}>
            <option value="">—</option>
            {settings.categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Taille">
          <input className="input" value={p.size} onChange={(e) => set('size', e.target.value)} />
        </Field>
        <Field label="État">
          <select className="input" value={p.condition} onChange={(e) => set('condition', e.target.value)}>
            {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>

        <div className="section-title">Achat</div>
        <Field label="Prix d'achat (€)">
          <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={p.purchasePrice || ''} onChange={(e) => set('purchasePrice', num(e.target.value))} />
        </Field>
        <Field label="Frais d'achat (€)">
          <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={p.purchaseFees || ''} onChange={(e) => set('purchaseFees', num(e.target.value))} />
        </Field>
        <Field label="Date d'achat">
          <input className="input" type="date" value={p.purchaseDate} onChange={(e) => set('purchaseDate', e.target.value)} />
        </Field>
        <Field label="Source (où acheté)" className="full">
          <input className="input" list="sources" value={p.purchaseSource} onChange={(e) => set('purchaseSource', e.target.value)} placeholder="Vide-grenier, Vinted, Emmaüs…" />
          <datalist id="sources">
            {['Vide-grenier', 'Emmaüs', 'Friperie', 'Vinted', 'Leboncoin', 'Destockage', 'Brocante'].map((s) => <option key={s} value={s} />)}
          </datalist>
        </Field>

        <div className="section-title">Mise en vente</div>
        <Field label="Statut">
          <select className="input" value={p.status} onChange={(e) => setStatus(e.target.value as Status)}>
            {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Prix affiché (€)">
          <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={p.listPrice || ''} onChange={(e) => set('listPrice', num(e.target.value))} />
        </Field>
        <Field label="Date de mise en ligne">
          <input className="input" type="date" value={p.listedDate} onChange={(e) => set('listedDate', e.target.value)} />
        </Field>
        <div className="field full">
          <span>Plateformes</span>
          <div className="chips">
            {settings.platforms.map((pf) => (
              <button type="button" key={pf.name} className={`chip ${p.listedPlatforms.includes(pf.name) ? 'on' : ''}`} onClick={() => togglePlatform(pf.name)}>
                {pf.name}
              </button>
            ))}
          </div>
        </div>

        {p.status === 'vendu' && (
          <>
            <div className="section-title">Vente</div>
            <Field label="Prix de vente (€)">
              <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={p.salePrice || ''} onChange={(e) => set('salePrice', num(e.target.value))} />
            </Field>
            <Field label="Date de vente">
              <input className="input" type="date" value={p.saleDate} onChange={(e) => set('saleDate', e.target.value)} />
            </Field>
            <Field label="Vendu sur">
              <select
                className="input"
                value={p.salePlatform}
                onChange={(e) => {
                  const pf = settings.platforms.find((x) => x.name === e.target.value)
                  setP((x) => ({ ...x, salePlatform: e.target.value, platformFees: platformFee(x.salePrice, pf) }))
                }}
              >
                <option value="">—</option>
                {settings.platforms.map((pf) => <option key={pf.name}>{pf.name}</option>)}
              </select>
            </Field>
            <Field label="Frais de port à ta charge (€)">
              <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={p.shippingCost || ''} onChange={(e) => set('shippingCost', num(e.target.value))} />
            </Field>
            <Field label="Commission plateforme (€)">
              <input className="input" type="number" inputMode="decimal" step="0.01" min="0" value={p.platformFees || ''} onChange={(e) => set('platformFees', num(e.target.value))} />
            </Field>
          </>
        )}

        <Field label="Notes" className="full">
          <textarea className="input" rows={2} value={p.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>

        <div className="calc-box full">
          <div>Coût total<b>{money(totalCost)}</b></div>
          <div>{p.status === 'vendu' ? 'Net encaissé' : 'Net estimé'}<b>{money(net)}</b></div>
          <div>{p.status === 'vendu' ? 'Bénéfice' : 'Bénéfice estimé'}<b className={prof >= 0 ? 'pos' : 'neg'}>{money(prof)}</b></div>
          <div>ROI<b>{totalCost ? percent(prof / totalCost) : '—'}</b></div>
        </div>
      </div>
    </Modal>
  )
}

export function SellDialog({ product, settings, onSave, onClose }: { product: Product; settings: Settings; onSave: (p: Product) => void; onClose: () => void }) {
  const firstPf = product.listedPlatforms[0] ?? settings.platforms[0]?.name ?? ''
  const [platform, setPlatform] = useState(firstPf)
  const [price, setPrice] = useState(product.listPrice)
  const [date, setDate] = useState(today())
  const [ship, setShip] = useState(0)
  const [fees, setFees] = useState(platformFee(product.listPrice, settings.platforms.find((x) => x.name === firstPf)))
  const recompute = (pr: number, pfName: string) => setFees(platformFee(pr, settings.platforms.find((x) => x.name === pfName)))
  const c = product.purchasePrice + product.purchaseFees
  const prof = price - ship - fees - c

  return (
    <Modal
      title={`Vendu · ${product.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Annuler</button>
          <button
            className="btn primary"
            onClick={() => onSave({ ...product, status: 'vendu', salePrice: price, saleDate: date, salePlatform: platform, shippingCost: ship, platformFees: fees })}
          >
            Valider la vente
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Prix de vente (€)">
          <input className="input" type="number" inputMode="decimal" step="0.01" autoFocus value={price || ''} onChange={(e) => { const v = num(e.target.value); setPrice(v); recompute(v, platform) }} />
        </Field>
        <Field label="Date">
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Plateforme">
          <select className="input" value={platform} onChange={(e) => { setPlatform(e.target.value); recompute(price, e.target.value) }}>
            {settings.platforms.map((pf) => <option key={pf.name}>{pf.name}</option>)}
          </select>
        </Field>
        <Field label="Frais de port (€)">
          <input className="input" type="number" inputMode="decimal" step="0.01" value={ship || ''} onChange={(e) => setShip(num(e.target.value))} />
        </Field>
        <Field label="Commission (€)">
          <input className="input" type="number" inputMode="decimal" step="0.01" value={fees || ''} onChange={(e) => setFees(num(e.target.value))} />
        </Field>
        <div className="calc-box full">
          <div>Coût<b>{money(c)}</b></div>
          <div>Bénéfice<b className={prof >= 0 ? 'pos' : 'neg'}>{money(prof)}</b></div>
          <div>ROI<b>{c ? percent(prof / c) : '—'}</b></div>
        </div>
      </div>
    </Modal>
  )
}

function PhotoPicker({ photo, onChange }: { photo: string; onChange: (photo: string) => void }) {
  const src = usePhotoSrc(photo)
  const camRef = useRef<HTMLInputElement>(null)
  const libRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [zoom, setZoom] = useState(false)
  const [showUrl, setShowUrl] = useState(false)

  const onFile = async (f?: File) => {
    if (!f) return
    setBusy(true)
    try {
      onChange(await savePhoto(await compressImage(f)))
    } catch {
      alert("Impossible de lire cette photo. Essaie avec une autre.")
    } finally {
      setBusy(false)
    }
  }
  const input = (ref: React.RefObject<HTMLInputElement | null>, camera: boolean) => (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      {...(camera ? { capture: 'environment' as const } : {})}
      hidden
      onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = '' }}
    />
  )

  return (
    <div className="photo-picker">
      <button type="button" className="photo-frame" onClick={() => (src ? setZoom(true) : libRef.current?.click())} aria-label={src ? 'Agrandir la photo' : 'Ajouter une photo'}>
        {src ? <img src={src} alt="Photo de l'article" /> : <span><ImagePlus size={30} /><small>{busy ? 'Chargement…' : 'Ajouter une photo'}</small></span>}
        {busy && src && <span className="photo-busy">Chargement…</span>}
      </button>
      <div className="photo-actions">
        <button type="button" className="btn" onClick={() => camRef.current?.click()} disabled={busy}><Camera size={16} /> Prendre une photo</button>
        <button type="button" className="btn" onClick={() => libRef.current?.click()} disabled={busy}><ImagePlus size={16} /> Photothèque</button>
        {photo && <button type="button" className="btn danger" onClick={() => onChange('')}><Trash2 size={16} /> Retirer</button>}
        {!showUrl && !/^https?:/.test(photo) && <button type="button" className="link-btn" onClick={() => setShowUrl(true)}>ou coller un lien</button>}
        {(showUrl || /^https?:/.test(photo)) && (
          <input className="input" placeholder="https://… (lien d'une image)" value={/^https?:/.test(photo) ? photo : ''} onChange={(e) => onChange(e.target.value)} />
        )}
        {input(camRef, true)}
        {input(libRef, false)}
      </div>
      {zoom && src && createPortal(
        <div className="lightbox" onClick={() => setZoom(false)} role="dialog" aria-label="Photo en grand">
          <img src={src} alt="Photo de l'article" />
          <button type="button" className="lightbox-close" aria-label="Fermer"><X size={22} /></button>
        </div>,
        document.body,
      )}
    </div>
  )
}
