import { useQueryClient } from '@tanstack/react-query'
import { rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { CrudList, Page } from '../../components/patterns'
import { Checkbox, Empty, Field, Notice, Section, TextInput } from '../../components/ui'
import { isValidMac, normalizeMac } from '../../lib/format'
import { StationPicker, useSession, useStations, stationLabel } from './shared'
import './routing.css'
import { Term } from '../../components/Term'
import { CONSOLE_HOST } from '../../lib/console'

interface MacvlanItem {
  mac: string
  desc?: string | null
  agentName?: string | null
  bandList?: string[] | null
}

interface MacvlanRules {
  max: number
  rules: MacvlanItem[]
}

interface MvDraft {
  mac: string
  desc: string
  ack: boolean
}

const GET = 'macvlan/get'

const iptvModeLabel: Record<string, string> = {
  off: '사용 안 함',
  private: '사설 IP',
  public: '공인 IP(포트 지정)',
  macvlan: 'IPTV MAC 주소에 공인 IP 할당',
}

const sameMac = (a?: string, b?: string) => !!a && !!b && normalizeMac(a) === normalizeMac(b)

export default function Macvlan() {
  const qc = useQueryClient()
  const list = useRpc<MacvlanRules>(GET)
  const iptv = useRpc<string>('iptv/config')
  const session = useSession()
  const stations = useStations()
  const myMac = session.data?.mac
  const refresh = () => qc.invalidateQueries({ queryKey: ['rpc', GET] })

  const deviceName = (mac: string) => {
    const s = stations.data?.find((x) => sameMac(x.mac, mac))
    return s ? stationLabel(s) : null
  }

  const add = (d: MvDraft) =>
    rpc('macvlan/add', { mac: normalizeMac(d.mac), desc: d.desc.trim(), agentName: null, bandList: null })

  const check = (d: MvDraft): string | null => {
    if (!isValidMac(d.mac)) return 'MAC 주소를 AA:BB:CC:DD:EE:FF 형식으로 입력하세요.'
    if (sameMac(d.mac, myMac) && !d.ack) return '이 콘솔이 쓰는 기기의 MAC 입니다. 아래 확인란을 체크해야 등록할 수 있습니다.'
    return null
  }

  return (
    <Page
      title="가상 MAC"
      description={<>집 안 기기의 <Term k="mac">MAC 주소</Term>를 <Term k="wan">WAN</Term> 쪽에도 등록해, 그 기기가 인터넷 회선에서 <Term k="publicIp">공인 IP</Term> 를 직접 받게 합니다(<Term k="macvlan">WAN용 MACVLAN</Term>). 통신사가 여러 공인 IP 를 주는 회선에서만 동작합니다.</>}
    >
      {iptv.data && iptv.data !== 'off' && iptv.data !== 'private' && (
        <Notice tone="info" title={`IPTV 설정이 '${iptvModeLabel[iptv.data] ?? iptv.data}' 입니다.`}>
          IPTV 모드에 따라 공유기가 이 기능을 막을 수 있습니다. 등록이 거부되면 IPTV 설정을 먼저 확인하세요.
        </Notice>
      )}
      <Section flush>
        <CrudList<MacvlanItem, MvDraft>
          rows={list.data?.rules}
          loading={list.isLoading}
          error={list.error}
          onRetry={() => list.refetch()}
          rowKey={(r) => r.mac}
          itemLabel={(r) => (r.desc ? `${r.desc} (${r.mac})` : r.mac)}
          max={list.data?.max}
          addLabel="MAC 주소 등록"
          columns={[
            {
              key: 'mac',
              header: 'MAC 주소',
              sort: (r) => r.mac,
              render: (r) => <span className="cell-main mono">{r.mac}</span>,
            },
            { key: 'desc', header: '설명', sort: (r) => r.desc ?? '', render: (r) => r.desc || <span className="rt-dim">—</span> },
            {
              key: 'dev',
              header: '지금 접속한 기기',
              render: (r) => deviceName(r.mac) ?? <span className="rt-dim">접속 안 함</span>,
            },
          ]}
          newDraft={() => ({ mac: '', desc: '', ack: false })}
          toDraft={(r) => ({ mac: r.mac, desc: r.desc ?? '', ack: false })}
          validate={check}
          renderForm={(d, set) => (
            <>
              <Field label="MAC 주소" htmlFor="mv-mac">
                <div className="rt-pair">
                  <TextInput
                    id="mv-mac"
                    className="mono"
                    value={d.mac}
                    placeholder="AA:BB:CC:DD:EE:FF"
                    onChange={(e) => set('mac', e.target.value.trim())}
                    autoFocus
                  />
                  <StationPicker
                    pick="mac"
                    onPick={(mac, s) => {
                      set('mac', normalizeMac(mac))
                      if (!d.desc) set('desc', s.info.name?.trim() || '')
                    }}
                  />
                </div>
              </Field>
              <Field label="설명" htmlFor="mv-desc">
                <TextInput id="mv-desc" value={d.desc} maxLength={32} onChange={(e) => set('desc', e.target.value)} />
              </Field>
              {sameMac(d.mac, myMac) && (
                <Notice tone="bad" title={`이 콘솔이 거치는 기기(${CONSOLE_HOST})의 MAC 입니다.`}>
                  <p>등록하면 이 기기가 공유기 LAN 이 아닌 WAN 쪽 주소를 받게 되어, 이 콘솔과 외부 접속 터널이 모두 끊길 수 있습니다.</p>
                  <Checkbox checked={d.ack} onChange={(v) => set('ack', v)} label="콘솔 접속이 끊길 수 있음을 알고 등록합니다" />
                </Notice>
              )}
            </>
          )}
          onCreate={async (d) => {
            await add(d)
            await refresh()
          }}
          onUpdate={async (d, orig) => {
            await rpc('macvlan/del', [orig.mac])
            await add(d)
            await refresh()
          }}
          onDelete={async (rows) => {
            await rpc(
              'macvlan/del',
              rows.map((r) => r.mac),
            )
            await refresh()
          }}
          empty={<Empty title="등록된 MAC 주소가 없습니다.">MAC 주소 등록을 누르고 공인 IP 를 직접 받을 기기를 고르세요.</Empty>}
        />
      </Section>
    </Page>
  )
}
