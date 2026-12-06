import { useEffect, useState } from 'react'
import { ConfigForm, Page, useConfig } from '../../components/patterns'
import { Field, KeyValue, Section, Segmented, Select, Status, Switch, TextInput } from '../../components/ui'
import { Term } from '../../components/Term'
import { useRpc } from '../../api/hooks'
import { hourOptions, pad2 } from './shared'
import './system.css'

interface TimeConfig {
  timeserver: string
  timezone: number
  daylight_saving: boolean
  timestamp?: string
}

type LedMode = 'on' | 'off' | 'schedule'

interface LedConfig {
  mode: LedMode
  on?: number
  off?: number
}

const timezones: [number, string][] = [
  [-720, '(GMT-12:00) 에니위톡, 콰잘렌'],
  [-660, '(GMT-11:00) 미드웨이 아일랜드, 사모아'],
  [-600, '(GMT-10:00) 하와이'],
  [-540, '(GMT-09:00) 알래스카'],
  [-480, '(GMT-08:00) 샌프란시스코, 태평양 표준시'],
  [-420, '(GMT-07:00) 산지 표준시, 애리조나'],
  [-360, '(GMT-06:00) 중부 표준시, 멕시코시티'],
  [-300, '(GMT-05:00) 동부 표준시, 뉴욕, 보고타, 리마'],
  [-240, '(GMT-04:00) 대서양 표준시, 산티아고'],
  [-210, '(GMT-03:30) 뉴펀들랜드'],
  [-180, '(GMT-03:00) 브라질리아, 부에노스아이레스'],
  [-120, '(GMT-02:00) 중부 대서양'],
  [-60, '(GMT-01:00) 아조레스, 카보베르데'],
  [0, '(GMT) 그리니치 표준시, 런던, 리스본'],
  [60, '(GMT+01:00) 파리, 베를린, 로마, 프라하'],
  [120, '(GMT+02:00) 아테네, 이스탄불, 카이로, 헬싱키'],
  [180, '(GMT+03:00) 바그다드, 모스크바, 쿠웨이트'],
  [210, '(GMT+03:30) 테헤란'],
  [240, '(GMT+04:00) 바쿠, 예레반, 아부다비'],
  [270, '(GMT+04:30) 카불'],
  [300, '(GMT+05:00) 예카테린부르크, 이슬라마바드, 카라치'],
  [330, '(GMT+05:30) 뉴델리, 콜카타'],
  [345, '(GMT+05:45) 카트만두'],
  [360, '(GMT+06:00) 알마티, 아스타나, 다카'],
  [390, '(GMT+06:30) 양곤'],
  [420, '(GMT+07:00) 방콕, 하노이, 자카르타'],
  [480, '(GMT+08:00) 베이징, 홍콩, 싱가포르'],
  [540, '(GMT+09:00) 서울, 도쿄'],
  [570, '(GMT+09:30) 애들레이드, 다윈'],
  [600, '(GMT+10:00) 괌, 블라디보스토크, 시드니'],
  [660, '(GMT+11:00) 마가단, 솔로몬 제도'],
  [720, '(GMT+12:00) 오클랜드, 웰링턴, 피지'],
  [780, '(GMT+13:00) 누쿠알로파'],
]

const timeServers = ['time.windows.com', 'ntp.kriss.re.kr', 'ntp1.epidc.co.kr', 'time.bora.net', 'time.nist.gov', 'time-nw.nist.gov', 'time-a.nist.gov', 'time-b.nist.gov']

const weekday = ['일', '월', '화', '수', '목', '금', '토']

/** 공유기 timestamp 는 끝에 Z 가 붙어도 공유기 현지 시각이다. 그 벽시계 값을 ms 로 바꾼다 */
function wallClockMs(ts: string | undefined): number | null {
  const m = ts && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(ts)
  if (!m) return null
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
}

function formatWall(ms: number): string {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${weekday[d.getUTCDay()]}) ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
}

function RouterClock({ timestamp, fetchedAt }: { timestamp: string | undefined; fetchedAt: number }) {
  const base = wallClockMs(timestamp)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  if (base == null) return <span>—</span>
  return <span className="sys-clock num">{formatWall(base + (now - fetchedAt))}</span>
}

function TimeForm() {
  const cfg = useConfig<TimeConfig>('time/config', {
    successMessage: '시간 설정을 저장했습니다.',
    toParams: (d) => {
      if (!d.timeserver.trim()) throw new Error('시간 서버 주소를 입력하세요. 예: time.windows.com')
      return { timeserver: d.timeserver.trim(), timezone: d.timezone, daylight_saving: d.daylight_saving }
    },
  })
  const [custom, setCustom] = useState(false)
  return (
    <>
      <KeyValue items={[{ k: '공유기 현재 시각', v: <RouterClock timestamp={cfg.original?.timestamp} fetchedAt={cfg.query.dataUpdatedAt} /> }]} />
      <ConfigForm
        cfg={cfg}
        confirm={(d, o) =>
          d.timezone !== o.timezone ? (
            <>
              <p>표준시간대를 바꾸면 로그 시각과 예약 기능(자동 재시작, 나이트 LED 등)의 기준 시각이 바뀝니다.</p>
              <p>바꾼 뒤에는 공유기를 한 번 재시작하는 것이 좋습니다.</p>
            </>
          ) : null
        }
      >
        {(d, c) => {
          const known = timeServers.includes(d.timeserver)
          const manual = custom || !known
          return (
            <>
              <Field label={<Term k="ntp">시간 서버</Term>} inline hint="공유기가 인터넷에서 시각을 맞출 때 묻는 서버입니다.">
                <div className="form-stack">
                  <Select
                    value={manual ? '' : d.timeserver}
                    onChange={(e) => {
                      if (e.target.value === '') setCustom(true)
                      else {
                        setCustom(false)
                        c.set('timeserver', e.target.value)
                      }
                    }}
                    options={[...timeServers.map((s) => ({ value: s, label: s })), { value: '', label: '직접 입력' }]}
                    aria-label="시간 서버 선택"
                  />
                  {manual && <TextInput value={d.timeserver} onChange={(e) => c.set('timeserver', e.target.value)} spellCheck={false} aria-label="시간 서버 주소" />}
                </div>
              </Field>
              <Field label="표준시간대" inline>
                <Select value={d.timezone} onChange={(e) => c.set('timezone', Number(e.target.value))} options={timezones.map(([v, l]) => ({ value: v, label: l }))} />
              </Field>
              <Field label="일광절약시간" inline hint="한국은 쓰지 않습니다.">
                <Switch checked={d.daylight_saving} onChange={(v) => c.set('daylight_saving', v)} label={d.daylight_saving ? '적용' : '적용 안 함'} />
              </Field>
            </>
          )
        }}
      </ConfigForm>
    </>
  )
}

function NameForm() {
  const cfg = useConfig<string>('system/name', {
    invalidate: ['easymesh/show/agent'],
    successMessage: '공유기 이름을 저장했습니다.',
    toParams: (d) => d.trim(),
  })
  return (
    <ConfigForm cfg={cfg}>
      {(d, c) => (
        <Field label="공유기 이름" inline hint="비워 두면 모델 이름(ipTIME Router)으로 표시됩니다. 관리 화면 제목과 탭에 쓰입니다.">
          <TextInput value={d ?? ''} maxLength={32} placeholder="설정되지 않음" onChange={(e) => c.setDraft(e.target.value)} />
        </Field>
      )}
    </ConfigForm>
  )
}

const ledOptions: { value: LedMode; label: string }[] = [
  { value: 'on', label: '항상 켜기' },
  { value: 'schedule', label: '시간 정해 끄기' },
  { value: 'off', label: '항상 끄기' },
]

function LedForm() {
  const status = useRpc<boolean>('led/status', undefined, { refetchInterval: 30_000 })
  const cfg = useConfig<LedConfig>('led/config', {
    invalidate: ['led/status'],
    successMessage: 'LED 설정을 저장했습니다.',
    toParams: (d) => {
      if (d.mode !== 'schedule') return { mode: d.mode }
      if (d.on === d.off) throw new Error('끄는 시각과 다시 켜는 시각을 다르게 정하세요.')
      return { mode: 'schedule', on: d.on ?? 0, off: d.off ?? 0 }
    },
  })
  return (
    <>
      <KeyValue
        items={[
          {
            k: '지금 LED',
            v: status.data === undefined ? '—' : status.data ? <Status tone="ok">켜져 있음</Status> : <Status tone="idle">꺼져 있음</Status>,
          },
        ]}
      />
      <ConfigForm cfg={cfg}>
        {(d, c) => (
          <>
            <Field label="나이트 LED" inline hint={d.mode === 'on' ? undefined : '전원 LED 처럼 일부 LED 는 꺼지지 않을 수 있습니다.'}>
              <Segmented<LedMode>
                label="나이트 LED"
                value={d.mode}
                onChange={(v) => {
                  c.set('mode', v)
                  if (v === 'schedule' && d.on === d.off) c.setDraft({ mode: 'schedule', on: 22, off: 7 })
                }}
                options={ledOptions}
              />
            </Field>
            {d.mode === 'schedule' && (
              <Field label="끄는 시간" inline error={d.on === d.off ? '두 시각을 다르게 정하세요.' : undefined}>
                <div className="sys-row">
                  <Select value={d.on ?? 0} onChange={(e) => c.set('on', Number(e.target.value))} options={hourOptions} aria-label="LED 를 끄기 시작하는 시각" />
                  <span className="sys-row-text">부터</span>
                  <Select value={d.off ?? 0} onChange={(e) => c.set('off', Number(e.target.value))} options={hourOptions} aria-label="LED 를 다시 켜는 시각" />
                  <span className="sys-row-text">까지 꺼짐</span>
                </div>
              </Field>
            )}
          </>
        )}
      </ConfigForm>
    </>
  )
}

export default function TimeLed() {
  return (
    <Page title="시간 · LED" description="공유기 시계와 이름, 밤에 LED 를 끄는 시간을 정합니다.">
      <Section title="시간" description="로그 시각과 예약 기능이 이 시계를 기준으로 동작합니다.">
        <TimeForm />
      </Section>
      <Section title="공유기 이름">
        <NameForm />
      </Section>
      <Section title="LED" description="침실 근처라면 밤에 LED 를 꺼 둘 수 있습니다.">
        <LedForm />
      </Section>
    </Page>
  )
}
