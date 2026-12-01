import { describe, expect, it } from 'vitest'
import { getLock, isUnlocked, lockNow, markUnlocked, removeLock, setLock, verify, type LockStorage } from './lock'

const mem = (): LockStorage => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) } }

describe('accès privé', () => {
  it('ne stocke jamais le code en clair et le vérifie', async () => {
    const st = mem()
    await setLock('secret-42', 15, st)
    const cfg = getLock(st)!
    expect(JSON.stringify(cfg)).not.toContain('secret-42')
    expect(await verify('secret-42', Date.now(), st)).toEqual({ ok: true })
    expect((await verify('mauvais', Date.now(), st)).ok).toBe(false)
    await expect(setLock('123', 15, st)).rejects.toThrow(/au moins/)
  })

  it('bloque temporairement après 5 échecs, puis se débloque', async () => {
    const st = mem()
    await setLock('secret-42', 15, st)
    const t = 1_000_000
    for (let i = 0; i < 4; i++) expect(await verify('x', t, st)).toMatchObject({ ok: false, waitMs: 0 })
    expect(await verify('x', t, st)).toMatchObject({ ok: false, waitMs: 30_000 })
    expect(await verify('secret-42', t + 10_000, st)).toMatchObject({ ok: false, message: 'Trop de tentatives' })
    expect(await verify('secret-42', t + 31_000, st)).toEqual({ ok: true })
    expect(getLock(st)!.failures).toBe(0)
  })

  it('session : déverrouiller, verrouiller, retirer', () => {
    const st = mem(), se = mem()
    markUnlocked(se)
    expect(isUnlocked(se)).toBe(true)
    lockNow(se)
    expect(isUnlocked(se)).toBe(false)
    removeLock(st, se)
    expect(getLock(st)).toBeNull()
  })
})
