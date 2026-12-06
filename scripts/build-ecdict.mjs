// Trims ECDICT to common English words and writes public/ecdict.txt: one headword per line,
// "word<TAB>phonetic<TAB>meaning|meaning<TAB>form,form", lower case, most common first.
// The raw CSV is about 66 MB, so download it somewhere outside the project and pass its path:
//   curl -L -o /some/scratch/ecdict.csv https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv
//   node scripts/build-ecdict.mjs /some/scratch/ecdict.csv
import { readFileSync, writeFileSync } from 'node:fs'

const MAX_RANK = 40000
const MAX_LINES = 3
const MAX_SENSES = 4
const MAX_SENSE_CHARS = 14
const FORM_KEYS = new Set(['p', 'd', 'i', '3', 's', 'r', 't'])
const WORD = /^[a-zA-Z]+(?:['-][a-zA-Z]+)*$/
// "run的过去式" and the like: the inflected form is found through its lemma's forms instead.
const FORM_NOTE = /的(过去式|过去分词|现在分词|复数|第三人称单数|比较级|最高级|变形)/
// Domain-tagged lines ([网络], [计], [医]) are noisy or specialist.
const TAGGED = /^\[[^\]]+\]/

const path = process.argv[2]
if (!path) throw new Error('Usage: node scripts/build-ecdict.mjs <path to ecdict.csv>')
const rows = parseCsv(readFileSync(path, 'utf8'))
const header = rows.shift()
const col = Object.fromEntries(header.map((h, i) => [h, i]))

const rankOf = (r) => Math.min(...[+r[col.bnc] || 0, +r[col.frq] || 0].filter((n) => n > 0), Infinity)

/** word → { rank, phonetic, meanings, forms, lemma } for common words only. */
const kept = new Map()
for (const r of rows) {
  const word = r[col.word]
  const rank = rankOf(r)
  if (!WORD.test(word) || rank > MAX_RANK) continue
  const key = word.toLowerCase()
  const exchange = parseExchange(r[col.exchange])
  const meanings = tidy(r[col.translation])
  const prev = kept.get(key)
  if (prev && prev.rank <= rank) continue
  kept.set(key, {
    rank,
    phonetic: r[col.phonetic].replaceAll('\t', ' '),
    meanings,
    forms: [...exchange].filter(([k, v]) => FORM_KEYS.has(k) && v.toLowerCase() !== key).map(([, v]) => v.toLowerCase()),
    lemma: exchange.get('0')?.toLowerCase(),
  })
}

// MIT asks for the copyright and permission notice in every copy.
const LICENCE = `Copyright (c) 2025 Linwei

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`

const out = [
  `# ECDICT (https://github.com/skywind3000/ECDICT), MIT licence, ${new Date().toISOString().slice(0, 10)}. Trimmed to words ranked in the top ${MAX_RANK} by BNC or COCA frequency, with up to ${MAX_LINES} lines of meanings each.`,
  ...LICENCE.split('\n').map((l) => `# ${l}`.trimEnd()),
]
let skipped = 0
const lines = [...kept].sort((a, b) => a[1].rank - b[1].rank)
for (const [word, e] of lines) {
  // A pure inflection ("ran") is reached through its lemma's forms, so it needs no line of its own.
  if (!e.meanings.length || (e.lemma && e.lemma !== word && kept.has(e.lemma) && e.meanings.every((m) => FORM_NOTE.test(m)))) {
    skipped++
    continue
  }
  const meanings = e.meanings.filter((m) => !FORM_NOTE.test(m))
  out.push([word, e.phonetic, (meanings.length ? meanings : e.meanings).join('|'), [...new Set(e.forms)].join(',')].join('\t'))
}

writeFileSync('public/ecdict.txt', out.join('\n') + '\n')
console.log(`public/ecdict.txt: ${lines.length - skipped} headwords, ${skipped} inflections folded into their lemma`)

/** ECDICT's "p:ran/i:running/0:run" into a map. */
function parseExchange(text) {
  const map = new Map()
  for (const part of text.split('/')) {
    const i = part.indexOf(':')
    if (i > 0) map.set(part.slice(0, i), part.slice(i + 1))
  }
  return map
}

/** The first few lines of the Chinese translation, each cut to its first few senses. */
function tidy(translation) {
  return translation
    .split('\\n')
    .map((l) => l.trim())
    .filter((l) => l && !TAGGED.test(l))
    .slice(0, MAX_LINES)
    .map((line) => {
      const m = line.match(/^([a-z]+\.)\s*(.*)$/)
      const [pos, rest] = m ? [m[1] + ' ', m[2]] : ['', line]
      const senses = rest
        .split(/[,，;；]\s*/)
        .map((s) => s.trim())
        .filter((s) => s && s.length <= MAX_SENSE_CHARS)
        .slice(0, MAX_SENSES)
      return senses.length ? pos + senses.join('；') : ''
    })
    .filter(Boolean)
}

function parseCsv(src) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c !== '"') field += c
      else if (src[i + 1] === '"') field += src[++i]
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (c !== '\r') field += c
  }
  if (row.length || field) rows.push([...row, field])
  return rows
}
