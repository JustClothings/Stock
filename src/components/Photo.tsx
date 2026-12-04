import { ImageOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cachedPhotoUrl, photoUrl } from '../lib/photos'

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
