const WORDS = 'words'
const META = 'meta'

/**
 * A dictionary file from public/, downloaded into IndexedDB the first time it's needed and read from there
 * after that. Safe to call load() often; a failed load is retried on the next call.
 */
export function cachedDictionary<T>(dbName: string, url: string, parse: (text: string) => Map<string, T>) {
  let loading: Promise<IDBDatabase> | undefined

  function load(): Promise<IDBDatabase> {
    loading ??= openAndFill(dbName, url, parse).catch((err) => {
      loading = undefined
      throw err
    })
    return loading
  }

  async function get(word: string): Promise<T | undefined> {
    const db = await load()
    return request<T | undefined>(db.transaction(WORDS).objectStore(WORDS).get(word))
  }

  return { load, get }
}

async function openAndFill<T>(dbName: string, url: string, parse: (text: string) => Map<string, T>): Promise<IDBDatabase> {
  const open = indexedDB.open(dbName, 1)
  open.onupgradeneeded = () => {
    open.result.createObjectStore(WORDS)
    open.result.createObjectStore(META)
  }
  const db = await request(open)
  if (await request(db.transaction(META).objectStore(META).get('loadedAt'))) return db

  const res = await fetch(url)
  if (!res.ok) throw new Error(`Dictionary download failed (HTTP ${res.status})`)
  const words = parse(await res.text())
  const tx = db.transaction([WORDS, META], 'readwrite')
  const store = tx.objectStore(WORDS)
  for (const [word, entries] of words) store.put(entries, word)
  // Written last, in the same transaction, so a half-filled dictionary never counts as loaded.
  tx.objectStore(META).put(new Date().toISOString(), 'loadedAt')
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
  return db
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
