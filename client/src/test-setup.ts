// Vitest setup.
//
// Node >= 22 defines its own `localStorage` global, which is unusable unless
// node runs with --localstorage-file, and it shadows the one jsdom provides.
// Store modules read localStorage when they initialise, so give tests a
// working in-memory Storage whenever the global one is missing or broken.

class MemoryStorage implements Storage {
  private store = new Map<string, string>()

  get length() {
    return this.store.size
  }

  clear() {
    this.store.clear()
  }

  getItem(key: string) {
    return this.store.has(key) ? (this.store.get(key) as string) : null
  }

  key(index: number) {
    return Array.from(this.store.keys())[index] ?? null
  }

  removeItem(key: string) {
    this.store.delete(key)
  }

  setItem(key: string, value: string) {
    this.store.set(key, String(value))
  }
}

function usable(storage: unknown): boolean {
  try {
    return !!storage && typeof (storage as Storage).getItem === 'function'
  } catch {
    return false
  }
}

let current: unknown
try {
  current = globalThis.localStorage
} catch {
  current = undefined
}

if (!usable(current)) {
  const storage = new MemoryStorage()
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true })
  if (typeof window !== 'undefined' && window !== globalThis) {
    Object.defineProperty(window, 'localStorage', { value: storage, configurable: true, writable: true })
  }
}
