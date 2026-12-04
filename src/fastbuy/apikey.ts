// Clé API Claude : stockée uniquement dans ce navigateur, jamais dans les sauvegardes JSON.
const KEY_STORAGE = 'fastbuy:anthropic-key'
export const getApiKey = () => (typeof localStorage !== 'undefined' ? localStorage.getItem(KEY_STORAGE) ?? '' : '')
export const setApiKey = (k: string) => (k.trim() ? localStorage.setItem(KEY_STORAGE, k.trim()) : localStorage.removeItem(KEY_STORAGE))
