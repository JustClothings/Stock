// Dans certaines vues isolées, le simple accès à localStorage lève une erreur : on le remplace alors
// par un stockage en mémoire (la sauvegarde en ligne du mode site prend le relais pour la persistance).
try {
  void window.localStorage.length
} catch {
  const mem = new Map<string, string>()
  const shim: Storage = {
    get length() { return mem.size },
    clear: () => mem.clear(),
    getItem: (k) => mem.get(k) ?? null,
    key: (i) => [...mem.keys()][i] ?? null,
    removeItem: (k) => void mem.delete(k),
    setItem: (k, v) => void mem.set(k, String(v)),
  }
  try {
    Object.defineProperty(window, 'localStorage', { value: shim, configurable: true })
  } catch {
    /* rien à faire */
  }
}
export {}
