import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { CrudList } from '../../components/patterns'
import { Checkbox, Empty, Field, Segmented, Select, Status, Switch, Tag, TextInput } from '../../components/ui'
import { toast } from '../../components/toast'
import type { Path } from '../../lib/obj'
import { StationPicker } from '../routing/shared'
import {
  WDAY_KO,
  parseRule,
  protoLabel,
  scheduleText,
  targetText,
  toParams,
  validate,
  newDraft,
  type ExtMode,
  type FwDirection,
  type FwDraft,
  type FwPolicy,
  type FwProto,
  type FwRuleRaw,
  type FwSched,
  type FwType,
  type IntMode,
} from './firewallModel'
import './security.css'
import { Term } from '../../components/Term'

export const FW_GET = 'firewall/get'

export function useFirewall() {
  return useRpc<FwRuleRaw[]>(FW_GET)
}

export function useFirewallMax() {
  return useRpc<{ wifi: number; internet: number }>('firewall/max')
}

type SetFn = (path: Path, v: unknown) => void

function TimeInput({ value, onChange, label, disabled }: { value: string; onChange: (v: string) => void; label: string; disabled?: boolean }) {
  return (
    <TextInput
      type="time"
      aria-label={label}
      className="num"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

function ScheduleFields({ d, set }: { d: FwDraft; set: SetFn }) {
  return (
    <>
      <Field label="반복">
        {d.sched === 'once' ? (
          <p className="sc-note">
            한 번만 동작하는 규칙입니다 ({d.onceStart || '?'} ~ {d.onceEnd || '?'}). 이 화면에서는 기간을 바꿀 수 없고 그대로 저장됩니다.
          </p>
        ) : (
          <Segmented<FwSched>
            label="반복"
            value={d.sched}
            onChange={(v) => set('sched', v)}
            options={[
              { value: 'weekly', label: '매주' },
              { value: 'monthly', label: '매월' },
            ]}
          />
        )}
      </Field>
      {d.sched === 'weekly' && (
        <Field label="요일">
          <div className="sc-days" role="group" aria-label="요일">
            {WDAY_KO.map((w, i) => (
              <button
                key={w}
                type="button"
                className={`sc-day ${d.days[i] ? 'is-on' : ''}`}
                aria-pressed={d.days[i]}
                onClick={() => set(['days', i], !d.days[i])}
              >
                {w}
              </button>
            ))}
          </div>
          <div className="sc-quick">
            <button type="button" className="sc-link" onClick={() => set('days', [false, true, true, true, true, true, false])}>
              평일
            </button>
            <button type="button" className="sc-link" onClick={() => set('days', [true, false, false, false, false, false, true])}>
              주말
            </button>
            <button type="button" className="sc-link" onClick={() => set('days', [true, true, true, true, true, true, true])}>
              매일
            </button>
          </div>
        </Field>
      )}
      {d.sched === 'monthly' && (
        <Field label="날짜">
          <div className="sc-mdays" role="group" aria-label="날짜">
            {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => {
              const on = d.mdays.includes(n)
              return (
                <button
                  key={n}
                  type="button"
                  className={`sc-day num ${on ? 'is-on' : ''}`}
                  aria-pressed={on}
                  onClick={() => set('mdays', on ? d.mdays.filter((x) => x !== n) : [...d.mdays, n])}
                >
                  {n}
                </button>
              )
            })}
          </div>
        </Field>
      )}
      {d.sched !== 'once' && (
        <Field label="시간">
          <Checkbox checked={d.allDay} onChange={(v) => set('allDay', v)} label="하루 종일" />
          {!d.allDay && (
            <div className="sc-range">
              <TimeInput label="시작 시간" value={d.hStart} onChange={(v) => set('hStart', v)} />
              <span aria-hidden>~</span>
              <TimeInput label="종료 시간" value={d.hEnd} onChange={(v) => set('hEnd', v)} />
            </div>
          )}
        </Field>
      )}
      <p className="sc-summary">{scheduleText(d)}</p>
    </>
  )
}

function InternalFields({ d, set }: { d: FwDraft; set: SetFn }) {
  return (
    <Field label="대상 기기" hint={<>규칙을 적용할 집 안 기기입니다. <Term k="ip">IP</Term> 또는 <Term k="mac">MAC</Term> 주소로 정합니다.</>}>
      <Segmented<IntMode>
        label="대상 기기"
        value={d.intMode}
        onChange={(v) => set('intMode', v)}
        options={[
          { value: 'ip', label: 'IP 주소' },
          { value: 'range', label: 'IP 범위' },
          { value: 'mac', label: 'MAC 주소' },
          { value: 'all', label: '모든 기기' },
        ]}
      />
      {(d.intMode === 'ip' || d.intMode === 'range') && (
        <div className="sc-pair">
          <TextInput
            aria-label="내부 IP 주소"
            className="num"
            placeholder="192.168.0.10"
            value={d.intStart}
            onChange={(e) => set('intStart', e.target.value.trim())}
          />
          {d.intMode === 'range' ? (
            <TextInput
              aria-label="내부 IP 범위 끝"
              className="num"
              placeholder="192.168.0.20"
              value={d.intEnd}
              onChange={(e) => set('intEnd', e.target.value.trim())}
            />
          ) : (
            <StationPicker pick="ip" onPick={(ip) => set('intStart', ip)} />
          )}
        </div>
      )}
      {d.intMode === 'mac' && (
        <div className="sc-pair">
          <TextInput
            aria-label="MAC 주소"
            className="mono"
            placeholder="AA:BB:CC:DD:EE:FF"
            value={d.intMac}
            onChange={(e) => set('intMac', e.target.value.trim())}
          />
          <StationPicker pick="mac" onPick={(mac) => set('intMac', mac)} />
        </div>
      )}
    </Field>
  )
}

function RuleForm({ d, set }: { d: FwDraft; set: SetFn }) {
  return (
    <>
      <Field label="규칙 이름" htmlFor="fw-name">
        <TextInput id="fw-name" value={d.name} maxLength={32} onChange={(e) => set('name', e.target.value)} autoFocus />
      </Field>
      <Field label="규칙 사용" hint={d.active ? undefined : '꺼 둔 채 저장하면 사용 여부만 바뀌고 다른 항목은 저장되지 않습니다.'}>
        <Switch checked={d.active} onChange={(v) => set('active', v)} label={d.active ? '켜짐' : '꺼짐'} />
      </Field>
      {d.type !== 'band' && (
        <Field label="동작">
          <Segmented<FwPolicy>
            label="동작"
            value={d.policy}
            onChange={(v) => set('policy', v)}
            options={[
              { value: 'drop', label: '차단' },
              { value: 'accept', label: '허용' },
            ]}
          />
        </Field>
      )}
      {d.type !== 'band' && <InternalFields d={d} set={set} />}
      {d.type === 'url' && (
        <Field label="사이트" htmlFor="fw-url" hint="막거나 허용할 사이트 이름입니다. 예: youtube.com">
          <TextInput id="fw-url" value={d.url} placeholder="youtube.com" onChange={(e) => set('url', e.target.value.trim())} />
        </Field>
      )}
      {d.type === 'net' && (
        <>
          <Field label="방향">
            <Segmented<FwDirection>
              label="방향"
              value={d.direction}
              onChange={(v) => set('direction', v)}
              options={[
                { value: 'out', label: '내부 → 인터넷' },
                { value: 'in', label: '인터넷 → 내부' },
                { value: 'both', label: '양방향' },
              ]}
            />
          </Field>
          <Field label="외부 IP">
            <Segmented<ExtMode>
              label="외부 IP"
              value={d.extMode}
              onChange={(v) => set('extMode', v)}
              options={[
                { value: 'all', label: '모든 외부 IP' },
                { value: 'ip', label: 'IP 주소' },
                { value: 'range', label: 'IP 범위' },
              ]}
            />
            {d.extMode !== 'all' && (
              <div className="sc-pair">
                <TextInput
                  aria-label="외부 IP 주소"
                  className="num"
                  value={d.extStart}
                  onChange={(e) => set('extStart', e.target.value.trim())}
                />
                {d.extMode === 'range' && (
                  <TextInput
                    aria-label="외부 IP 범위 끝"
                    className="num"
                    value={d.extEnd}
                    onChange={(e) => set('extEnd', e.target.value.trim())}
                  />
                )}
              </div>
            )}
          </Field>
          <Field label={<Term k="protocol">프로토콜</Term>}>
            <Select
              value={d.proto}
              onChange={(e) => set('proto', e.target.value)}
              options={(Object.keys(protoLabel) as FwProto[]).map((k) => ({ value: k, label: protoLabel[k] }))}
            />
          </Field>
          {(d.proto === 'tcp' || d.proto === 'udp' || d.proto === 'tcpudp') && (
            <Field label="목적지 포트" hint="비워 두면 모든 포트에 적용합니다.">
              <div className="sc-range">
                <TextInput
                  aria-label="목적지 포트 시작"
                  inputMode="numeric"
                  className="num"
                  value={d.portStart}
                  onChange={(e) => set('portStart', e.target.value.replace(/\D/g, ''))}
                />
                <span aria-hidden>~</span>
                <TextInput
                  aria-label="목적지 포트 끝"
                  inputMode="numeric"
                  className="num"
                  placeholder="끝(선택)"
                  value={d.portEnd}
                  onChange={(e) => set('portEnd', e.target.value.replace(/\D/g, ''))}
                />
              </div>
            </Field>
          )}
        </>
      )}
      {d.type === 'band' && (
        <Field label="차단할 WiFi">
          <p className="sc-note">{d.band === 'all' ? '모든 WiFi' : d.band}</p>
        </Field>
      )}
      <ScheduleFields d={d} set={set} />
    </>
  )
}

function ActiveToggle({ raw }: { raw: FwRuleRaw }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  return (
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Switch
        checked={raw.active}
        disabled={busy}
        label={<span className="sr-only">{raw.name} 사용</span>}
        onChange={async (v) => {
          setBusy(true)
          try {
            const params = v ? toParams({ ...parseRule(raw), active: true }, raw.name) : { current: raw.name, active: false }
            await rpc('firewall/set', params)
            await qc.invalidateQueries({ queryKey: ['rpc', FW_GET] })
            toast(v ? `${raw.name} 규칙을 켰습니다.` : `${raw.name} 규칙을 껐습니다.`)
          } catch (e) {
            toast(describeError(e), 'bad')
          } finally {
            setBusy(false)
          }
        }}
      />
    </span>
  )
}

function stateCell(r: FwRuleRaw) {
  if (!r.active) return <Status tone="idle">꺼짐</Status>
  if (r.running) return <Status tone="warn">지금 동작 중</Status>
  return <Status tone="ok">대기</Status>
}

/** firewall/get 목록 중 지정한 종류만 보여주고 추가·수정·삭제한다 */
export function FirewallRules({
  types,
  createType,
  max,
  emptyTitle,
  emptyBody,
  notice,
  addLabel = '규칙 추가',
  prefillParam,
}: {
  types: FwType[]
  createType?: FwType
  max?: number
  emptyTitle: string
  emptyBody: string
  notice?: ReactNode
  addLabel?: string
  prefillParam?: string
}) {
  const qc = useQueryClient()
  const q = useFirewall()
  const all = q.data ?? []
  const rows = all.filter((r) => types.includes(r.type))
  const names = all.map((r) => r.name)
  const refresh = () => qc.invalidateQueries({ queryKey: ['rpc', FW_GET] })

  return (
    <>
      {notice}
      <CrudList<FwRuleRaw, FwDraft>
        rows={q.data ? rows : undefined}
        loading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        rowKey={(r) => r.name}
        itemLabel={(r) => r.name}
        max={max}
        addLabel={addLabel}
        prefillParam={prefillParam}
        columns={[
          { key: 'on', header: '사용', width: '72px', render: (r) => <ActiveToggle raw={r} /> },
          {
            key: 'name',
            header: '이름',
            sort: (r) => r.name,
            render: (r) => {
              const d = parseRule(r)
              return (
                <>
                  <span className="cell-main">{r.name}</span>
                  <span className="cell-sub">
                    {r.type === 'url' ? d.url : r.type === 'band' ? `WiFi: ${d.band === 'all' ? '전체' : d.band}` : targetText(d)}
                  </span>
                </>
              )
            },
          },
          {
            key: 'policy',
            header: '동작',
            width: '90px',
            render: (r) =>
              r.type === 'band' ? <Tag tone="red">차단</Tag> : r.policy === 'accept' ? <Tag tone="green">허용</Tag> : <Tag tone="red">차단</Tag>,
          },
          ...(types.includes('net')
            ? [
                {
                  key: 'target',
                  header: '대상',
                  render: (r: FwRuleRaw) => {
                    const d = parseRule(r)
                    if (r.type !== 'net') return <span className="sc-dim">{types.length > 1 ? '—' : targetText(d)}</span>
                    const parts = [
                      d.direction === 'in' ? '인터넷 → 내부' : d.direction === 'both' ? '양방향' : '내부 → 인터넷',
                      d.proto ? protoLabel[d.proto] + (d.portStart ? ` ${d.portStart}${d.portEnd ? `–${d.portEnd}` : ''}` : '') : null,
                      d.extMode !== 'all' ? `외부 ${d.extStart}${d.extEnd ? `~${d.extEnd}` : ''}` : null,
                    ].filter(Boolean)
                    return <span className="cell-sub">{parts.join(' · ')}</span>
                  },
                },
              ]
            : []),
          { key: 'sched', header: '시간', render: (r) => <span className="num">{scheduleText(parseRule(r))}</span> },
          { key: 'state', header: '상태', width: '120px', render: stateCell },
        ]}
        newDraft={createType ? () => newDraft(createType) : undefined}
        toDraft={parseRule}
        renderForm={(d, set) => <RuleForm d={d} set={set} />}
        onCreate={
          createType
            ? async (d) => {
                const v = validate(d, names)
                if (v) throw new Error(v)
                await rpc('firewall/add', toParams({ ...d, name: d.name.trim() }))
                await refresh()
              }
            : undefined
        }
        onUpdate={async (d, orig) => {
          const v = validate(d, names, orig.name)
          if (v) throw new Error(v)
          const params = d.active ? toParams({ ...d, name: d.name.trim() }, orig.name) : { current: orig.name, active: false }
          await rpc('firewall/set', params)
          await refresh()
        }}
        onDelete={async (list) => {
          await rpc(
            'firewall/del',
            list.map((r) => r.name),
          )
          await refresh()
        }}
        empty={<Empty title={emptyTitle}>{emptyBody}</Empty>}
      />
    </>
  )
}
