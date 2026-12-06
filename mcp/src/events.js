import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * 이상 징후 기록. 한 줄에 이벤트 하나(JSON)이고, keep 개를 넘으면 오래된 것부터 버린다.
 * type: new_device | node_down | node_up | wan_down | wan_up | internet_down | internet_up | backup_failed
 */
export class EventLog {
  constructor(file, { keep = 2000 } = {}) {
    this.file = file
    this.keep = keep
    this.items = []
  }

  async load() {
    try {
      this.items = (await readFile(this.file, 'utf8')).split('\n').filter(Boolean).map((l) => JSON.parse(l))
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
  }

  async add(ev) {
    const item = { at: new Date().toISOString(), ...ev }
    this.items.push(item)
    await mkdir(dirname(this.file), { recursive: true })
    if (this.items.length > this.keep * 1.2) {
      this.items = this.items.slice(-this.keep)
      await writeFile(this.file, this.items.map((i) => JSON.stringify(i)).join('\n') + '\n')
    } else await appendFile(this.file, JSON.stringify(item) + '\n')
    return item
  }

  list({ limit = 100, types } = {}) {
    const out = []
    for (let i = this.items.length - 1; i >= 0 && out.length < limit; i--) {
      if (!types || types.includes(this.items[i].type)) out.push(this.items[i])
    }
    return out
  }
}
