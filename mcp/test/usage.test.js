import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { UsageRecorder } from '../src/usage.js'

const GB = 1e9
const MAC = '02:00:00:00:00:01'

/** 1분 간격으로 [다운로드, 업로드] 누적값을 읽었을 때 쌓이는 기기 사용량 */
async function record(t, readings) {
  const dir = await mkdtemp(join(tmpdir(), 'usage-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-01T03:00:00Z') })
  let cur
  const router = {
    call: async (method) => {
      if (method === 'port/stat/get') return [{ type: 'wan', rx: { byte: cur[0] }, tx: { byte: cur[1] } }]
      if (method === 'easymesh/show/agent') return null
      return [{ mac: MAC, info: { name: 'TV' }, connection: { wired: { down_bytes: cur[0], up_bytes: cur[1] } } }]
    },
  }
  const rec = new UsageRecorder(router, dir)
  for (cur of readings) {
    await rec.sample()
    t.mock.timers.tick(60_000)
  }
  const [day] = rec.days.values()
  return { device: day.devices[MAC], wan: day.wan }
}

test('평소 증가분을 더한다', async (t) => {
  const { device, wan } = await record(t, [[100 * GB, GB], [101 * GB, 1.1 * GB], [103 * GB, 1.2 * GB]])
  assert.equal(device.down, 3 * GB)
  assert.equal(wan.down, 3 * GB)
})

test('카운터가 한 번 튀었다 돌아와도 더하지 않는다', async (t) => {
  const { device, wan } = await record(t, [[735 * GB, 0.7 * GB], [915 * GB, 54 * GB], [735 * GB, 0.7 * GB], [736 * GB, 0.8 * GB]])
  assert.equal(device.down, GB)
  assert.ok(device.up < 0.2 * GB + 0.7 * GB)
  assert.equal(wan.down, GB)
})

test('카운터가 0부터 다시 시작하면 새 값만 더한다', async (t) => {
  const { device } = await record(t, [[735 * GB, GB], [0.5 * GB, 0.01 * GB], [1.5 * GB, 0.02 * GB]])
  assert.equal(device.down, 1.5 * GB)
})
