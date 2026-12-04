import { Camera, ImageOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Product } from '../types'
import { cachedPhotoUrl, compressImage, photoUrl, releasePending, savePhoto } from '../lib/photos'

export function usePhotoSrc(photo: string) {
  const [src, setSrc] = useState(() => cachedPhotoUrl(photo))
  useEffect(() => {
    let alive = true
    if (!photo) { setSrc(''); return }
    photoUrl(photo).then((u) => alive && setSrc(u)).catch(() => alive && setSrc(''))
    return () => { alive = false }
  }, [photo])
  return src
}

/** Vignette d'un article (photo ou pictogramme). */
export function Thumb({ photo, size, className = '' }: { photo: string; size?: number; className?: string }) {
  const src = usePhotoSrc(photo)
  const style = size ? { width: size, height: size } : undefined
  return src ? (
    <img className={`thumb ${className}`} src={src} alt="" loading="lazy" decoding="async" style={style} />
  ) : (
    <div className={`thumb ${className}`} style={style}><ImageOff size={16} /></div>
  )
}

/**
 * Vignette touchable : sans photo, ouvre directement l'appareil photo / la photothèque
 * de l'iPhone et enregistre la photo sur l'article ; avec photo, ouvre la fiche.
 */
export function QuickPhoto({ product, onSave, onOpen }: { product: Product; onSave: (p: Product) => void; onOpen: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const has = !!product.photo
  const pick = async (f?: File) => {
    if (!f) return
    setBusy(true)
    try {
      onSave({ ...product, photo: await savePhoto(await compressImage(f)) })
    } catch {
      alert('Impossible de lire cette photo. Essaie avec une autre.')
    } finally {
      releasePending()
      setBusy(false)
    }
  }
  return (
    <>
      <button
        type="button"
        className={`quick-photo ${has ? '' : 'empty'}`}
        onClick={() => (has ? onOpen() : ref.current?.click())}
        aria-label={has ? `Ouvrir ${product.name}` : `Ajouter une photo à ${product.name}`}
        title={has ? undefined : 'Ajouter une photo'}
      >
        {has ? <Thumb photo={product.photo} /> : <div className="thumb">{busy ? <span className="mini-spin" /> : <Camera size={18} />}</div>}
      </button>
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
    </>
  )
}
