import { convert } from 'pinyin-pro'
import type { LookedUp } from '../live/record'
import { cachedDictionary } from './store'

/** One reading of a word in CC-CEDICT. Pinyin keeps the dictionary's tone numbers; see readable(). */
export interface Entry {
  pinyin: string
  meanings: string[]
}

export interface Lookup {
  text: string
  entries: Entry[]
}

/** Reads public/cedict.txt (written by scripts/build-cedict.mjs) into word → readings. */
export function parse(text: string): Map<string, Entry[]> {
  const words = new Map<string, Entry[]>()
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue
    const [word, pinyin, meanings] = line.split('\t')
    const entry = { pinyin, meanings: meanings.split('/') }
    const known = words.get(word)
    if (known) known.push(entry)
    else words.set(word, [entry])
  }
  return words
}

/**
 * Looks up a tapped word. The segmenter sometimes joins characters into a
 * "word" the dictionary doesn't have (我去), so then each character is looked up instead.
 */
export async function lookupWord(word: string, get: (w: string) => Promise<Entry[]>): Promise<Lookup[]> {
  const entries = await get(word)
  const chars = Array.from(word)
  if (entries.length > 0 || chars.length === 1) return [{ text: word, entries }]
  return Promise.all(chars.map(async (text) => ({ text, entries: await get(text) })))
}

// Cross-references in meanings: 個|个[ge4] (traditional|simplified) or 个[ge4].
const CROSS_REFERENCE = /(?:[^\s|[\],:]+\|)?([^\s|[\],:]+)\[([^\]]+)\]/g

/** "CL:個|个[ge4]" → "measure word: 个 (gè)". */
export function tidyMeaning(meaning: string): string {
  return meaning
    .replace(/^CL:/, 'measure word: ')
    .replace(CROSS_REFERENCE, (_, word: string, pinyin: string) => `${word} (${readable(pinyin)})`)
    .replace(/,(?=\S)/g, ', ')
}

const GLOSS_MEANINGS = 3
// Measure words and surnames make a poor gloss.
const NOT_A_GLOSS = /^(CL:|surname )/

/** What the session record keeps of a looked-up word: its first reading, so it can come back in a later session. */
export function lookedUp(lookups: Lookup[]): LookedUp[] {
  return lookups.map(({ text, entries }) => {
    const entry = entries[0]
    if (!entry) return { word: text }
    const meanings = entry.meanings.filter((m) => m && !NOT_A_GLOSS.test(m))
    const gloss = (meanings.length ? meanings : entry.meanings).slice(0, GLOSS_MEANINGS).map(tidyMeaning).join('; ')
    return { word: text, pinyin: readable(entry.pinyin), gloss: gloss }
  })
}

/** "xian1 sheng5" → "xiān sheng". */
export function readable(pinyin: string): string {
  return convert(pinyin.replaceAll('5', ''), { format: 'numToSymbol' })
}

const dictionary = cachedDictionary('luter-dictionary', '/cedict.txt', parse)

/** Opens the on-device dictionary, downloading it into IndexedDB the first time (about 3.5 MB). */
export const loadDictionary = dictionary.load

export async function lookup(word: string): Promise<Lookup[]> {
  return lookupWord(word, async (w) => (await dictionary.get(w)) ?? [])
}
