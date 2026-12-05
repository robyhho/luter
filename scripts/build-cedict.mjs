// Downloads CC-CEDICT and writes public/cedict.txt: one simplified entry per line,
// "word<TAB>pinyin<TAB>meaning/meaning". Run again to pick up a newer dictionary.
// Run from the project folder: node scripts/build-cedict.mjs
import { writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const url = 'https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz'
const res = await fetch(url)
if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
const source = gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8')

// Traditional Simplified [pin1 yin1] /meaning/meaning/
const entry = /^\S+ (\S+) \[([^\]]+)\] \/(.+)\/$/
const out = [
  `# CC-CEDICT, licensed CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/), from https://www.mdbg.net/chinese/dictionary?page=cedict, ${new Date().toISOString().slice(0, 10)}. Traditional characters removed.`,
]
let skipped = 0
for (const line of source.split('\n')) {
  if (!line || line.startsWith('#')) continue
  const m = line.trim().match(entry)
  if (!m) {
    skipped++
    continue
  }
  const [, simplified, pinyin, meanings] = m
  out.push(`${simplified}\t${pinyin.replaceAll('u:', 'ü')}\t${meanings}`)
}

writeFileSync('public/cedict.txt', out.join('\n') + '\n')
console.log(`public/cedict.txt: ${out.length - 1} entries, ${skipped} lines skipped`)
