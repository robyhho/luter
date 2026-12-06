import type { LookedUp } from '../live/record'
import { cachedDictionary } from './store'

/** One headword in the trimmed ECDICT, with Chinese meanings. */
export interface EnglishEntry {
  /** The lemma: "run" for "ran". */
  word: string
  phonetic: string
  meanings: string[]
}

export interface EnglishLookup {
  /** The tapped word as looked up: lower case, without punctuation. */
  text: string
  entries: EnglishEntry[]
}

/**
 * Reads public/ecdict.txt (written by scripts/build-ecdict.mjs) into word → readings. The file is most common
 * first, and each word form is filed under its lemma too, so readings stay in order of how common they are.
 */
export function parse(text: string): Map<string, EnglishEntry[]> {
  const words = new Map<string, EnglishEntry[]>()
  const add = (key: string, entry: EnglishEntry) => {
    const known = words.get(key)
    if (!known) words.set(key, [entry])
    else if (!known.some((e) => e.word === entry.word)) known.push(entry)
  }
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue
    const [word, phonetic, meanings, forms] = line.split('\t')
    const entry = { word, phonetic, meanings: meanings.split('|') }
    add(word, entry)
    for (const form of forms ? forms.split(',') : []) add(form, entry)
  }
  return words
}

/** "Don’t," → "don't". */
export function englishKey(word: string): string {
  return word
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/^[^a-z]+|[^a-z]+$/g, '')
}

export async function lookupEnglish(word: string, get: (w: string) => Promise<EnglishEntry[]>): Promise<EnglishLookup> {
  const text = englishKey(word)
  const entries = await get(text)
  if (entries.length || !text.endsWith("'s")) return { text, entries }
  const bare = text.slice(0, -2)
  return { text: bare, entries: await get(bare) }
}

const GLOSS_LINES = 2

/** What the session record keeps: the lemma, so "ran" and "running" count as one word, with its first meanings. */
export function lookedUpEnglish({ text, entries }: EnglishLookup): LookedUp[] {
  const entry = entries[0]
  if (!entry) return [{ word: text }]
  return [{ word: entry.word, gloss: entry.meanings.slice(0, GLOSS_LINES).join('; ') }]
}

// About 2.7 MB, downloaded into IndexedDB on the first tap.
const dictionary = cachedDictionary('luter-english', '/ecdict.txt', parse)

export async function lookup(word: string): Promise<EnglishLookup> {
  return lookupEnglish(word, async (w) => (await dictionary.get(w)) ?? [])
}
