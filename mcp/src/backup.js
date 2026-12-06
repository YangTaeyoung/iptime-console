import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dayOf } from './usage.js'

/** 하루 한 번 공유기 설정 백업(config/backup)을 받아 keep 개까지 보관한다. 파일에 계정·암호가 들어 있어 600 으로 쓴다. */
export class BackupKeeper {
  constructor(router, dir, events, { keep = 30, checkMs = 3_600_000 } = {}) {
    this.router = router
    this.dir = dir
    this.events = events
    this.keep = keep
    this.checkMs = checkMs
  }

  async list() {
    const files = (await readdir(this.dir).catch(() => [])).filter((f) => /^\d{4}-\d{2}-\d{2}\.config$/.test(f)).sort().reverse()
    return files
  }

  async take() {
    const data = await this.router.call('config/backup')
    if (!data) throw new Error('공유기가 백업 파일을 주지 않았습니다')
    await mkdir(this.dir, { recursive: true })
    const name = `${dayOf(new Date())}.config`
    await writeFile(join(this.dir, name), Buffer.from(data, 'base64'), { mode: 0o600 })
    const files = await this.list()
    for (const f of files.slice(this.keep)) await unlink(join(this.dir, f))
    return name
  }

  async ensureToday() {
    const today = `${dayOf(new Date())}.config`
    if ((await this.list()).includes(today)) return
    try {
      await this.take()
    } catch (e) {
      await this.events.add({ type: 'backup_failed', error: e.message })
    }
  }

  read(name) {
    if (!/^\d{4}-\d{2}-\d{2}\.config$/.test(name)) return null
    return readFile(join(this.dir, name)).catch(() => null)
  }

  start() {
    const tick = () => this.ensureToday().catch(() => {})
    setTimeout(tick, 120_000).unref()
    setInterval(tick, this.checkMs).unref()
  }
}
