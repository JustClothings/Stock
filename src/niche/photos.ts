// Analyse des photos d'annonces. Deux scores distincts :
//  1. présentation de l'annonce : mesurée sur les pixels (luminosité, netteté, contraste, résolution) + nombre de photos ;
//  2. qualité du produit : état visuel jugé par l'IA (vision) si une clé est configurée, sinon déduit de l'état DÉCLARÉ (signalé comme tel).
import { norm } from '../fastbuy/criteria'
import type { Observation, PhotoScore } from './types'

export interface PixelMetrics {
  /** luminance moyenne 0-1 */
  brightness: number
  /** écart-type de luminance 0-1 */
  contrast: number
  /** variance du laplacien (netteté), sur image ramenée à ~256 px */
  sharpness: number
}

/** Calcul pur sur un tampon RGBA (testable sans navigateur). */
export function pixelMetrics(data: Uint8ClampedArray | number[], w: number, h: number): PixelMetrics {
  const n = w * h
  const lum = new Float32Array(n)
  let sum = 0
  for (let i = 0; i < n; i++) {
    const y = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255
    lum[i] = y
    sum += y
  }
  const mean = sum / n
  let v = 0
  for (let i = 0; i < n; i++) v += (lum[i] - mean) ** 2
  let lsum = 0
  let lsq = 0
  let cnt = 0
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const l = lum[i - 1] + lum[i + 1] + lum[i - w] + lum[i + w] - 4 * lum[i]
      lsum += l
      lsq += l * l
      cnt++
    }
  }
  const lmean = cnt ? lsum / cnt : 0
  return { brightness: mean, contrast: Math.sqrt(v / n), sharpness: cnt ? lsq / cnt - lmean * lmean : 0 }
}

const clamp = (x: number) => Math.max(0, Math.min(100, x))

/** Sous-scores 0-100. Seuils choisis pour des photos produit (ramenées à 256 px). */
export function metricScores(m: PixelMetrics, resolution: number) {
  return {
    brightness: Math.round(clamp(100 - Math.abs(m.brightness - 0.58) * 260)),
    contrast: Math.round(clamp((m.contrast / 0.22) * 100)),
    sharpness: Math.round(clamp((Math.log10(Math.max(1e-6, m.sharpness)) + 3.3) * 55)),
    resolution: Math.round(clamp((resolution / 1000) * 100)),
  }
}

export const countScore = (n: number) => (n <= 0 ? 0 : n >= 5 ? 100 : [0, 25, 50, 70, 85][n])

export function presentationScore(parts: { brightness: number; contrast: number; sharpness: number; resolution: number } | null, count: number): number {
  if (!parts) return Math.round(countScore(count))
  return Math.round(0.3 * countScore(count) + 0.2 * parts.brightness + 0.3 * parts.sharpness + 0.1 * parts.contrast + 0.1 * parts.resolution)
}

/** Score produit déduit de l'état déclaré (repli, clairement étiqueté). */
export function declaredConditionScore(condition: string): number | null {
  const c = norm(condition)
  if (!c) return null
  if (/neuf avec etiquette|new with tags/.test(c)) return 95
  if (/neuf|new/.test(c)) return 88
  if (/tres bon|very good/.test(c)) return 78
  if (/bon|good/.test(c)) return 62
  if (/satisfaisant|satisfactory|fair|use/.test(c)) return 40
  return null
}

async function loadImage(url: string, timeoutMs = 8000): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const t = setTimeout(() => rej(new Error('délai')), timeoutMs)
    img.onload = () => { clearTimeout(t); res(img) }
    img.onerror = () => { clearTimeout(t); rej(new Error('image inaccessible')) }
    img.src = url
  })
}

/** Mesure une photo dans le navigateur. Échoue proprement si l'hébergeur n'autorise pas la lecture (CORS). */
export async function measurePhoto(url: string): Promise<{ metrics: PixelMetrics; resolution: number }> {
  const img = await loadImage(url)
  const k = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(8, Math.round(img.naturalWidth * k))
  const h = Math.max(8, Math.round(img.naturalHeight * k))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, w, h)
  let data: ImageData
  try {
    data = ctx.getImageData(0, 0, w, h)
  } catch {
    throw new Error('lecture des pixels refusée par l’hébergeur (CORS)')
  }
  return { metrics: pixelMetrics(data.data, w, h), resolution: Math.max(img.naturalWidth, img.naturalHeight) }
}

export interface VisionResult {
  productScore: number
  visibleDefects: string[]
  missingDetails: string[]
  productVisible: number
}

/** Analyse complète d'une annonce (pixels + éventuellement IA vision). */
export async function analyzeListingPhotos(o: Observation, vision?: (o: Observation) => Promise<VisionResult>, maxPhotos = 5): Promise<PhotoScore> {
  const urls = o.photos.slice(0, maxPhotos)
  const measured: ReturnType<typeof metricScores>[] = []
  const raw: PixelMetrics[] = []
  let res = 0
  let error: string | undefined
  for (const u of urls) {
    try {
      const m = await measurePhoto(u)
      raw.push(m.metrics)
      measured.push(metricScores(m.metrics, m.resolution))
      res = Math.max(res, m.resolution)
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
  }
  const avg = (k: keyof ReturnType<typeof metricScores>) => (measured.length ? Math.round(measured.reduce((s, x) => s + x[k], 0) / measured.length) : null)
  const parts = measured.length ? { brightness: avg('brightness')!, contrast: avg('contrast')!, sharpness: avg('sharpness')!, resolution: avg('resolution')! } : null
  let product: number | null = null
  let productSource: PhotoScore['productSource'] = 'aucun'
  let visibleDefects: string[] = []
  let missingDetails: string[] = []
  let presentation = urls.length || o.photos.length ? presentationScore(parts, o.photos.length) : 0
  if (vision && urls.length) {
    try {
      const v = await vision(o)
      product = v.productScore
      productSource = 'ia'
      visibleDefects = v.visibleDefects
      missingDetails = v.missingDetails
      // la visibilité du produit (cadrage, fond, détails) jugée par l'IA complète les mesures de pixels
      presentation = Math.round(0.75 * presentation + 0.25 * v.productVisible)
    } catch (e) {
      error = `IA : ${e instanceof Error ? e.message : String(e)}`
    }
  }
  if (product === null) {
    product = declaredConditionScore(o.condition)
    productSource = product === null ? 'aucun' : 'etat_declare'
  }
  return {
    obsId: o.id,
    at: new Date().toISOString(),
    count: o.photos.length,
    measured: measured.length,
    brightness: parts?.brightness ?? null,
    sharpness: parts?.sharpness ?? null,
    contrast: parts?.contrast ?? null,
    resolution: parts?.resolution ?? null,
    presentation,
    product,
    productSource,
    visibleDefects,
    missingDetails,
    error: measured.length === 0 && urls.length ? error : undefined,
  }
}
