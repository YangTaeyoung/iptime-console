#!/usr/bin/env node
// IEEE MA-L 등록 목록(oui.csv)을 받아 data/oui.json({ "AABBCC": "제조사" })으로 저장한다.
// 사용: node scripts/build-oui.mjs [oui.csv 경로]   경로를 주지 않으면 IEEE 에서 내려받는다.
import { readFile, writeFile, mkdir } from 'node:fs/promises'

const SOURCE = 'https://standards-oui.ieee.org/oui/oui.csv'
const OUT = new URL('../data/oui.json', import.meta.url)

/** 큰따옴표로 감싼 칸과 그 안의 쉼표를 처리하는 CSV 한 줄 파서 */
function parseLine(line) {
  const out = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out
}

/** "Apple, Inc." → "Apple" 처럼 회사 형태 꼬리를 뗀다. */
function shortName(org) {
  let n = org.replace(/\s+/g, ' ').trim()
  const tail = /[\s,.]*\b(co\.?,?\s*ltd\.?|co\.?|ltd\.?|limited|inc\.?|incorporated|corp\.?|corporation|gmbh|ag|s\.?a\.?|b\.?v\.?|llc|l\.?p\.?|plc|oy|ab|as|kk|k\.k\.|pty|pte|sdn\.?\s*bhd\.?|company|group|holdings?)[\s,.]*$/i
  for (let i = 0; i < 4 && tail.test(n); i++) n = n.replace(tail, '')
  return n.trim() || org.trim()
}

const csv = process.argv[2]
  ? await readFile(process.argv[2], 'utf8')
  : await (await fetch(SOURCE, { headers: { 'user-agent': 'iptime-console-oui-builder' } })).text()

const table = {}
for (const line of csv.split(/\r?\n/).slice(1)) {
  if (!line.trim()) continue
  const [, assignment, org] = parseLine(line)
  if (/^[0-9A-F]{6}$/i.test(assignment ?? '') && org) table[assignment.toUpperCase()] = shortName(org)
}
if (Object.keys(table).length < 1000) throw new Error(`OUI 항목이 너무 적습니다 (${Object.keys(table).length}). 내려받은 내용을 확인하세요.`)
await mkdir(new URL('../data/', import.meta.url), { recursive: true })
await writeFile(OUT, JSON.stringify(table))
console.log(`data/oui.json: ${Object.keys(table).length} 항목`)
