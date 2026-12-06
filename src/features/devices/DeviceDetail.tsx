import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRightLeft, Ban, Gauge, Hash, History, PencilLine, Power } from 'lucide-react'
import { useRpc } from '../../api/hooks'
import { admin, useSetAlias } from '../../api/admin'
import type { Station } from '../../api/types'
import { Page } from '../../components/patterns'
import { Button, Dialog, Empty, KeyValue, Notice, Section, Skeleton, Status, Tag, TextInput } from '../../components/ui'
import { Pictogram, guessKind, kindLabel } from '../../components/Pictogram'
import { Term } from '../../components/Term'
import { toast } from '../../components/toast'
import { bandLabel, bandOf, formatBytes, formatDateTime, formatDuration, rssiLabel, rssiTone } from '../../lib/format'
import { isNew, useDeviceLabels } from '../../lib/devices'
import { useMeshNodes, useStationList } from '../status/shared'
import { UsageBars, type Bar } from '../usage/UsageBars'
import './devices.css'

interface UsageDevice {
  mac: string
  down: number
  up: number
  days: Record<string, [number, number]>
  hours?: [number, number][]
}

const kstDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
const shift = (date: string, days: number) =>
  new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) + days * 86_400_000).toISOString().slice(0, 10)
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']
const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`

function useDeviceUsage(mac: string, from: string, to: string) {
  return useQuery({
    queryKey: ['usage', from, to],
    queryFn: () => admin<{ days: { date: string }[]; devices: UsageDevice[] }>(`/usage?from=${from}&to=${to}`),
    select: (r) => ({ dates: new Set(r.days.map((d) => d.date)), device: r.devices.find((d) => d.mac.toUpperCase() === mac) }),
    retry: false,
    staleTime: 60_000,
  })
}

const wolMac = (m: string) => m.toUpperCase().replace(/:/g, '-')

export default function DeviceDetail() {
  const mac = (useParams().mac ?? '').toUpperCase()
  const stations = useStationList(15_000)
  const { nameOf } = useMeshNodes()
  const { label, available } = useDeviceLabels()
  const reserved = useRpc<{ mac: string; ip: string }[]>('dhcpd/reservedaddr/show', 'lan', { staleTime: 60_000 })
  const wol = useRpc<{ mac: string }[]>('wol/show', undefined, { staleTime: 60_000 })
  const [editing, setEditing] = useState(false)

  const today = kstDay.format(new Date())
  const week = useDeviceUsage(mac, shift(today, 6), today)
  const day = useDeviceUsage(mac, today, today)

  const s: Station | undefined = stations.data?.find((x) => x.mac.toUpperCase() === mac)
  const l = label(mac, s?.info.name || s?.info.product_name)
  const kind = guessKind(l.alias ?? s?.info.name ?? l.vendor ?? undefined, s?.info.product_name)
  const w = s?.connection.wireless
  const wd = s?.connection.wired
  const res = reserved.data?.find((r) => r.mac.toUpperCase().replace(/-/g, ':') === mac)
  const onWol = wol.data?.some((r) => wolMac(r.mac) === wolMac(mac))

  const weekBars: Bar[] = useMemo(() => {
    const out: Bar[] = []
    for (let i = 6; i >= 0; i--) {
      const d = shift(today, -i)
      const v = week.data?.device?.days[d]
      out.push({
        key: d,
        label: `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일 (${WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]})`,
        tick: md(d),
        down: v?.[0] ?? 0,
        up: v?.[1] ?? 0,
        missing: !week.data?.dates.has(d),
      })
    }
    return out
  }, [week.data, today])

  const hourBars: Bar[] = Array.from({ length: 24 }, (_, h) => {
    const v = day.data?.device?.hours?.[h]
    return { key: String(h), label: `${h}시 ~ ${h + 1}시`, tick: h % 6 === 0 ? `${h}시` : undefined, down: v?.[0] ?? 0, up: v?.[1] ?? 0 }
  })

  if (stations.isLoading) return <Page title="기기">{<Skeleton rows={8} />}</Page>
  if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) return <Page title="기기">{<Empty title="잘못된 기기 주소입니다." />}</Page>

  const ip = s?.info.ip ?? res?.ip ?? ''
  const nameParam = encodeURIComponent(l.name)
  const actions = [
    {
      icon: Hash,
      title: res ? `IP ${res.ip} 로 고정됨` : '이 기기 IP 고정',
      body: res ? '공유기가 이 기기에 늘 같은 주소를 줍니다. 바꾸거나 풀려면 DHCP 서버에서 고칩니다.' : '포트포워드나 원격 접속을 쓰려면 주소가 바뀌지 않게 고정해 두는 것이 좋습니다.',
      to: res ? '/internet/dhcp' : `/internet/dhcp?reserve=${encodeURIComponent(mac)}&ip=${encodeURIComponent(ip)}&name=${nameParam}`,
      done: !!res,
    },
    {
      icon: Ban,
      title: '인터넷 사용 제한',
      body: '정한 시간에 이 기기의 인터넷을 막는 규칙을 만듭니다. 아이 기기의 밤 시간 차단 같은 용도입니다.',
      to: `/security/firewall?new=${encodeURIComponent(JSON.stringify({ name: l.name.slice(0, 20), intMode: 'mac', intMac: mac }))}`,
    },
    {
      icon: Gauge,
      title: '속도 제한',
      body: '이 기기가 쓸 수 있는 최대 속도를 정합니다. 주소(IP)로 정하므로 IP 를 먼저 고정해 두세요.',
      to: `/services/qos?new=${encodeURIComponent(JSON.stringify({ ip }))}`,
      disabled: !ip,
    },
    {
      icon: ArrowRightLeft,
      title: '외부에서 접속할 포트 열기',
      body: '인터넷에서 이 기기로 들어오는 포트포워드 규칙을 만듭니다.',
      to: `/routing/portforward?new=${encodeURIComponent(JSON.stringify({ target: ip, name: l.name.replace(/[^\w가-힣-]/g, '').slice(0, 16) }))}`,
      disabled: !ip,
    },
    {
      icon: Power,
      title: onWol ? '원격 켜기에 등록됨' : '원격 켜기(WOL) 등록',
      body: '꺼진 컴퓨터를 네트워크로 깨웁니다. 컴퓨터 쪽에서도 WOL 을 켜 두어야 합니다.',
      to: onWol ? '/services/wol' : `/services/wol?mac=${encodeURIComponent(mac)}&name=${nameParam}`,
      done: onWol,
    },
    { icon: History, title: '연결 이력', body: '신호 세기와 끊김 기록을 날짜별로 봅니다.', to: '/history' },
  ]

  return (
    <Page
      title={l.name}
      description={
        <>
          {l.alias && l.routerName && l.alias !== l.routerName && <>공유기 이름 {l.routerName} · </>}
          {l.vendor ? `제조사 추정 ${l.vendor}` : l.random ? '사생활 보호용 임의 MAC 을 쓰는 기기' : '제조사를 알 수 없는 기기'}
          {l.firstSeen && <> · 처음 본 때 {formatDateTime(Date.parse(l.firstSeen) / 1000)}</>}
        </>
      }
      actions={
        available && (
          <Button onClick={() => setEditing(true)}>
            <PencilLine size={16} aria-hidden />
            {l.alias ? '별명 바꾸기' : '별명 붙이기'}
          </Button>
        )
      }
    >
      {!s && <Notice tone="info" title="지금은 연결되어 있지 않아요">마지막으로 본 정보와 사용량만 보여줍니다.</Notice>}

      <div className="dd-top">
        <section className="dd-card">
          <div className="dd-identity">
            <span className="dd-picto">
              <Pictogram kind={kind} size={40} />
            </span>
            <div>
              <p className="dd-kind">
                {kindLabel[kind]}
                {isNew(l.firstSeen) && <Tag tone="blue">새 기기</Tag>}
              </p>
              <p className="dd-ip num">{ip || 'IP 없음'}</p>
            </div>
            {s && <Status tone="ok">연결됨</Status>}
          </div>
          {w && (
            <div className="dd-signal">
              <div>
                <p className="dd-label">
                  <Term k="rssi">신호</Term>
                </p>
                <p className="dd-value num">
                  {w.rssi}
                  <small>dBm</small>
                </p>
                <Status tone={rssiTone(w.rssi)}>{rssiLabel(w.rssi)}</Status>
              </div>
              <div>
                <p className="dd-label">
                  <Term k="linkSpeed">링크 속도</Term> ↓ / ↑
                </p>
                <p className="dd-value num">
                  {w.down_speed}
                  <small>/ {w.up_speed} Mbps</small>
                </p>
              </div>
            </div>
          )}
          <KeyValue
            items={[
              {
                k: '연결',
                v: s ? (
                  wd ? (
                    `유선 · ${wd.port.toUpperCase()} · ${wd.link} Mbps`
                  ) : (
                    <Tag tone="green">{bandLabel[bandOf(w?.bss) ?? ''] ?? w?.bss}</Tag>
                  )
                ) : (
                  '—'
                ),
              },
              { k: '연결된 공유기', v: s ? nameOf(s.connection.upstream_mac) : '—' },
              { k: 'MAC', v: <span className="mono">{mac}</span> },
              { k: 'IP 할당', v: res ? '고정 할당' : s?.info.type === 'static' ? '기기에서 직접 지정' : s ? 'DHCP 자동' : '—' },
              ...(w ? [{ k: '이번 연결', v: formatDuration(w.duration) }] : []),
            ]}
          />
        </section>

        <section className="dd-card">
          <header className="dd-card-head">
            <h2>오늘 시간대별 사용량</h2>
            <p className="num">
              {day.data?.device ? `↓ ${formatBytes(day.data.device.down)} · ↑ ${formatBytes(day.data.device.up)}` : ''}
            </p>
          </header>
          {day.isError ? <p className="dd-muted">사용량 기록을 불러오지 못했습니다.</p> : <UsageBars compact bars={hourBars} />}
        </section>
      </div>

      <Section title="최근 7일 사용량">
        {week.isError ? <p className="dd-muted">사용량 기록을 불러오지 못했습니다.</p> : <UsageBars compact bars={weekBars} />}
      </Section>

      <Section title="이 기기에 할 수 있는 일" description="누르면 해당 메뉴의 추가 창이 이 기기 정보로 채워진 채 열립니다. 저장하기 전에 한 번 더 확인할 수 있습니다.">
        <ul className="dd-actions">
          {actions.map((a) => {
            const I = a.icon
            const inner = (
              <>
                <span className="dd-action-icon" aria-hidden>
                  <I size={18} strokeWidth={1.75} />
                </span>
                <span className="dd-action-text">
                  <span className="dd-action-title">
                    {a.title}
                    {a.done && <Status tone="ok">설정됨</Status>}
                  </span>
                  <span className="dd-action-body">{a.disabled ? 'IP 주소를 알 수 없어 지금은 쓸 수 없습니다.' : a.body}</span>
                </span>
              </>
            )
            return (
              <li key={a.title}>
                {a.disabled ? (
                  <span className="dd-action is-disabled">{inner}</span>
                ) : (
                  <Link className="dd-action" to={a.to}>
                    {inner}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      </Section>

      <AliasDialog open={editing} mac={mac} current={l.alias ?? ''} suggestion={l.routerName ?? ''} onClose={() => setEditing(false)} />
    </Page>
  )
}

function AliasDialog({ open, mac, current, suggestion, onClose }: { open: boolean; mac: string; current: string; suggestion: string; onClose: () => void }) {
  const [value, setValue] = useState(current)
  const set = useSetAlias()
  const save = async (alias: string) => {
    try {
      await set.mutateAsync({ mac, alias })
      toast(alias ? '별명을 저장했습니다.' : '별명을 지웠습니다.')
      onClose()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'bad')
    }
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="기기 별명"
      actions={
        <>
          {current && (
            <Button onClick={() => save('')} disabled={set.isPending}>
              별명 지우기
            </Button>
          )}
          <Button onClick={onClose}>취소</Button>
          <Button tone="primary" busy={set.isPending} onClick={() => save(value.trim())}>
            저장
          </Button>
        </>
      }
    >
      <p className="dd-muted">이 콘솔과 AI 에이전트에서만 쓰는 이름입니다. 공유기 설정은 바뀌지 않습니다.</p>
      <TextInput
        aria-label="별명"
        value={value}
        maxLength={40}
        placeholder={suggestion || '예: 아이 태블릿'}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save(value.trim())
        }}
      />
    </Dialog>
  )
}
