import { useMemo, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import type { Station } from '../../api/types'
import { ConfigForm, CrudList, Page } from '../../components/patterns'
import { Empty, ErrorNotice, Field, Section, Select, Skeleton, Status, TextInput } from '../../components/ui'
import { bandOf, isValidMac, normalizeMac } from '../../lib/format'
import { deepEqual } from '../../lib/obj'
import {
  BandTitle,
  ConfirmLines,
  MeshLockNotice,
  bandName,
  bandOrder,
  useCallsConfig,
  useMeshActive,
  type BssShow,
  type WirelessInfo,
} from './shared'
import './wireless.css'
import { Term } from '../../components/Term'
import { CONSOLE_HOST } from '../../lib/console'

type Policy = 'off' | 'accept' | 'drop'

interface MacEntry {
  mac: string
  info: string
}

interface MacAuth {
  bsstag: string
  policy: Policy
  maclist: MacEntry[]
}

const policyLabel: Record<Policy, string> = {
  off: '사용 안 함',
  accept: '등록한 기기만 차단',
  drop: '등록한 기기만 허용',
}

const policyHint: Record<Policy, string> = {
  off: '모든 기기가 이 무선에 접속할 수 있습니다.',
  accept: '아래 목록에 있는 기기는 이 무선에 접속하지 못합니다.',
  drop: '아래 목록에 있는 기기만 이 무선에 접속할 수 있습니다.',
}

export default function MacFilter() {
  const mesh = useMeshActive()
  const macQ = useRpc<MacAuth[]>('wireless/mac/show')
  const bssQ = useRpc<BssShow[]>('wireless/bss/show')
  const infoQ = useRpc<WirelessInfo[]>('wireless/info')
  const stQ = useRpc<Station[]>('network/interface/lan/stations', undefined, { staleTime: 30_000 })

  const lists = useMemo(
    () => [...(macQ.data ?? [])].sort((a, b) => bandOrder(bandOf(a.bsstag) ?? '') - bandOrder(bandOf(b.bsstag) ?? '') || a.bsstag.localeCompare(b.bsstag)),
    [macQ.data],
  )

  return (
    <Page title="무선 MAC 필터" description="무선 네트워크마다 특정 기기만 막거나, 등록한 기기만 들어오게 합니다.">
      {mesh.active && <MeshLockNotice what="무선 MAC 필터" />}
      {macQ.isLoading || mesh.loading ? (
        <Skeleton rows={6} />
      ) : macQ.isError ? (
        <ErrorNotice error={macQ.error} onRetry={() => macQ.refetch()} />
      ) : !lists.length ? (
        <Empty title="MAC 필터를 걸 무선 네트워크가 없습니다.">무선 네트워크를 먼저 켜면 여기에 나타납니다.</Empty>
      ) : (
        lists.map((l) => (
          <BssFilter
            key={l.bsstag}
            tag={l.bsstag}
            ssid={mesh.active ? undefined : bssQ.data?.find((b) => b.bss === l.bsstag)?.ssid}
            max={infoQ.data?.find((i) => i.band === bandOf(l.bsstag))?.maxmac}
            stations={stQ.data ?? []}
            locked={!!mesh.active}
          />
        ))
      )}
    </Page>
  )
}

function BssFilter({
  tag,
  ssid,
  max,
  stations,
  locked,
}: {
  tag: string
  ssid: string | undefined
  max: number | undefined
  stations: Station[]
  locked: boolean
}) {
  const qc = useQueryClient()
  const macQ = useRpc<MacAuth[]>('wireless/mac/show')
  const entry = macQ.data?.find((x) => x.bsstag === tag)
  const band = bandOf(tag) ?? ''
  const cfg = useCallsConfig<MacAuth[]>('wireless/mac/show', {
    toCalls: (d, o) => {
      const n = d.find((x) => x.bsstag === tag)
      const p = o.find((x) => x.bsstag === tag)
      if (!n || !p || n.policy === p.policy) return []
      return [{ method: 'wireless/mac/policy', params: { bsstag: tag, policy: n.policy } }]
    },
    successMessage: 'MAC 필터 방식을 바꿨습니다.',
  })

  const refresh = () => qc.invalidateQueries({ queryKey: ['rpc', 'wireless/mac/show'] })

  const candidates = useMemo(
    () =>
      stations
        .filter((s) => s.connection.type === 'wireless' && bandOf(s.connection.wireless?.bss) === band)
        .filter((s) => !(entry?.maclist ?? []).some((m) => normalizeMac(m.mac) === normalizeMac(s.mac)))
        .sort((a, b) => (a.info.name || a.mac).localeCompare(b.info.name || b.mac, 'ko')),
    [stations, band, entry?.maclist],
  )

  const policyConfirm = (d: MacAuth[], o: MacAuth[]): ReactNode | null => {
    const n = d.find((x) => x.bsstag === tag)
    const p = o.find((x) => x.bsstag === tag)
    if (!n || !p || deepEqual(n, p)) return null
    const lines: ReactNode[] = []
    if (n.policy === 'drop') {
      lines.push('목록에 등록한 기기만 이 무선에 접속할 수 있습니다. 목록에 없는 기기는 지금 연결돼 있어도 끊깁니다.')
      if (!n.maclist.length) lines.push(<strong>지금 등록된 기기가 없어 이 무선에 연결된 모든 기기가 끊깁니다.</strong>)
    } else if (n.policy === 'accept') {
      lines.push('목록에 등록한 기기는 이 무선에 접속할 수 없게 됩니다.')
    } else {
      lines.push('MAC 필터를 끄면 누구나 이 무선에 접속할 수 있습니다(암호는 그대로 필요합니다).')
    }
    lines.push(`${CONSOLE_HOST}가 유선으로 연결돼 있으면 콘솔 접속은 유지됩니다.`)
    return <ConfirmLines lines={lines} />
  }

  return (
    <Section
      title={<BandTitle band={band} extra={<span>{ssid ? `“${ssid}”` : tag}</span>} />}
      description={`${bandName[band] ?? band} · ${tag}`}
    >
      <div className="wl-block">
        {locked ? (
          <Field inline label="필터 방식">
            <Status tone={entry?.policy && entry.policy !== 'off' ? 'info' : 'idle'}>{policyLabel[entry?.policy ?? 'off']}</Status>
          </Field>
        ) : (
          <ConfigForm cfg={cfg} confirm={policyConfirm} saveLabel="적용">
            {(d, c) => {
              const i = d.findIndex((x) => x.bsstag === tag)
              const cur = d[i]
              if (!cur) return null
              return (
                <Field inline label={<Term k="macFilter">필터 방식</Term>} hint={policyHint[cur.policy]}>
                  <Select
                    value={cur.policy}
                    onChange={(e) => c.set([i, 'policy'], e.target.value)}
                    options={(Object.keys(policyLabel) as Policy[]).map((p) => ({ value: p, label: policyLabel[p] }))}
                    aria-label="필터 방식"
                  />
                </Field>
              )
            }}
          </ConfigForm>
        )}
      </div>
      <CrudList<MacEntry, MacEntry>
        rows={entry?.maclist}
        loading={macQ.isLoading}
        error={macQ.error}
        onRetry={() => macQ.refetch()}
        max={max}
        rowKey={(r) => r.mac}
        itemLabel={(r) => (r.info ? `${r.info} (${r.mac})` : r.mac)}
        addLabel="기기 등록"
        empty={
          <Empty title="등록된 기기가 없습니다.">
            {locked ? 'EasyMesh 를 끄면 기기를 등록할 수 있습니다.' : '‘기기 등록’으로 지금 연결된 기기를 고르거나 MAC 주소를 직접 넣으세요.'}
          </Empty>
        }
        columns={[
          { key: 'info', header: '설명', render: (r) => r.info || <span className="wl-muted">설명 없음</span>, sort: (r) => r.info },
          { key: 'mac', header: 'MAC 주소', render: (r) => <span className="mono">{r.mac}</span>, sort: (r) => r.mac, width: '200px' },
        ]}
        newDraft={locked ? undefined : () => ({ mac: '', info: '' })}
        toDraft={locked ? undefined : (r) => ({ ...r })}
        validate={(d) => {
          if (!isValidMac(d.mac.trim())) return 'MAC 주소 형식이 잘못되었습니다. 예: AA:BB:CC:DD:EE:FF'
          return null
        }}
        renderForm={
          locked
            ? undefined
            : (d, set, mode) => (
                <>
                  {mode === 'create' && candidates.length > 0 && (
                    <Field label="지금 이 대역에 연결된 기기에서 고르기">
                      <Select
                        value=""
                        onChange={(e) => {
                          const s = candidates.find((x) => x.mac === e.target.value)
                          if (!s) return
                          set('mac', normalizeMac(s.mac))
                          set('info', (s.info.name || s.info.product_name || '').slice(0, 32))
                        }}
                        options={[
                          { value: '', label: `기기 고르기 (${candidates.length}대)` },
                          ...candidates.map((s) => ({ value: s.mac, label: `${s.info.name || s.info.product_name || '이름 없음'} · ${s.mac}` })),
                        ]}
                      />
                    </Field>
                  )}
                  <Field label={<Term k="mac">MAC 주소</Term>}>
                    <TextInput value={d.mac} onChange={(e) => set('mac', e.target.value)} placeholder="AA:BB:CC:DD:EE:FF" className="mono" />
                  </Field>
                  <Field label="설명" hint="어떤 기기인지 알아볼 수 있게 적습니다.">
                    <TextInput value={d.info} onChange={(e) => set('info', e.target.value)} maxLength={32} />
                  </Field>
                </>
              )
        }
        onCreate={
          locked
            ? undefined
            : async (d) => {
                await rpc('wireless/mac/add', { bsstag: tag, maclist: [{ mac: normalizeMac(d.mac.trim()), info: d.info.trim() }] })
                await refresh()
              }
        }
        onUpdate={
          locked
            ? undefined
            : async (d, orig) => {
                await rpc('wireless/mac/del', { bsstag: tag, maclist: [orig.mac] })
                await rpc('wireless/mac/add', { bsstag: tag, maclist: [{ mac: normalizeMac(d.mac.trim()), info: d.info.trim() }] })
                await refresh()
              }
        }
        onDelete={
          locked
            ? undefined
            : async (rows) => {
                await rpc('wireless/mac/del', { bsstag: tag, maclist: rows.map((r) => r.mac) })
                await refresh()
              }
        }
      />
    </Section>
  )
}
