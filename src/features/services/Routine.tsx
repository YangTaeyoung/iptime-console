import { useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { CrudList, Page, type Column } from '../../components/patterns'
import { Button, Checkbox, Empty, Field, Notice, Section, Select, Status, Switch, TextInput } from '../../components/ui'
import { toast } from '../../components/toast'
import {
  actionLabel,
  actionText,
  buildCondition,
  dayNames,
  groupLabel,
  opposite,
  parseCondition,
  scheduleText,
  serviceLabel,
  type Routine as RoutineRule,
  type RoutineActionName,
  type RoutineService,
  type RoutineStatus,
} from './routineModel'
import './services.css'

interface Draft {
  id?: string
  service: string
  action: RoutineActionName | ''
  days: number[]
  start: string
  end: string
  oneshot: boolean
  enabled: boolean
  editable: boolean
}

const RISKY = new Set(['reboot', 'firmware.upgrade'])
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

function DayPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const toggle = (d: number) => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort((a, b) => a - b))
  return (
    <div className="form-stack">
      <div className="svc-days" role="group" aria-label="요일">
        {dayNames.map((n, d) => (
          <button key={d} type="button" aria-pressed={value.includes(d)} onClick={() => toggle(d)}>
            {n}
          </button>
        ))}
      </div>
      <div className="svc-inline">
        <Button size="s" type="button" onClick={() => onChange([0, 1, 2, 3, 4, 5, 6])}>
          매일
        </Button>
        <Button size="s" type="button" onClick={() => onChange([1, 2, 3, 4, 5])}>
          평일
        </Button>
        <Button size="s" type="button" onClick={() => onChange([0, 6])}>
          주말
        </Button>
      </div>
    </div>
  )
}

function EnableSwitch({ rule }: { rule: RoutineRule }) {
  const qc = useQueryClient()
  return (
    <span onClick={(e) => e.stopPropagation()}>
      <Switch
        checked={rule.enabled}
        label={<span className="sr-only">사용</span>}
        onChange={async (v) => {
          try {
            await rpc('routine/set', { id: rule.id, enabled: v })
            await qc.invalidateQueries({ queryKey: ['rpc', 'routine/get'] })
            qc.invalidateQueries({ queryKey: ['rpc', 'routine/status'] })
          } catch (e) {
            toast(describeError(e), 'bad')
          }
        }}
      />
    </span>
  )
}

export default function Routine() {
  const qc = useQueryClient()
  const rules = useRpc<RoutineRule[]>('routine/get')
  const services = useRpc<RoutineService[]>('routine/services', undefined, { staleTime: 5 * 60_000 })
  const status = useRpc<RoutineStatus[]>('routine/status', undefined, { refetchInterval: 30_000, retry: false })

  const usable = useMemo(() => (services.data ?? []).filter((s) => s.list === null), [services.data])
  const statusOf = useMemo(() => new Map((status.data ?? []).map((s) => [s.id, s])), [status.data])

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['rpc', 'routine/get'] })
    qc.invalidateQueries({ queryKey: ['rpc', 'routine/status'] })
  }

  const columns: Column<RoutineRule>[] = [
    {
      key: 'when',
      header: '언제',
      render: (r) => (
        <div>
          <span className="cell-main num">{scheduleText(r.if)}</span>
          {r.oneshot && <span className="cell-sub">한 번 실행 후 삭제</span>}
        </div>
      ),
    },
    {
      key: 'what',
      header: '무엇을',
      render: (r) => (
        <div>
          <span>{r.then.map(actionText).join(', ')}</span>
          {r.else?.length ? <span className="cell-sub">그 외 시간: {r.else.map(actionText).join(', ')}</span> : null}
        </div>
      ),
    },
    {
      key: 'state',
      header: '상태',
      render: (r) => {
        if (!r.enabled) return <Status tone="idle">꺼짐</Status>
        const s = r.id ? statusOf.get(r.id) : undefined
        if (s?.current) return <Status tone="ok">실행 중</Status>
        return <Status tone="info">대기</Status>
      },
    },
    { key: 'on', header: '사용', align: 'right', render: (r) => <EnableSwitch rule={r} /> },
  ]

  const toDraft = (r: RoutineRule): Draft => {
    const s = parseCondition(r.if)
    const first = r.then[0]
    const simple = !!s && r.then.length === 1 && !first?.name && (!r.else || r.else.length <= 1)
    return {
      id: r.id,
      service: first?.type ?? '',
      action: first?.action ?? '',
      days: s?.days ?? [],
      start: s?.start ?? '',
      end: s?.end ?? '',
      oneshot: !!r.oneshot,
      enabled: r.enabled,
      editable: simple,
    }
  }

  const toParams = (d: Draft): RoutineRule => {
    const action = d.action as RoutineActionName
    const opp = d.end ? opposite(action) : null
    const p: RoutineRule = {
      ...(d.id ? { id: d.id } : {}),
      if: buildCondition({ days: d.days, start: d.start, end: d.end }),
      then: [{ type: d.service, name: '', action }],
      enabled: d.enabled,
    }
    const svc = usable.find((s) => s.service === d.service)
    if (opp && svc?.actions.includes(opp)) p.else = [{ type: d.service, name: '', action: opp }]
    if (d.oneshot) p.oneshot = true
    return p
  }

  return (
    <Page title="예약 작업" description="정해진 요일·시각에 공유기 기능을 켜고 끄거나 공유기를 다시 시작합니다.">
      {(services.isError || status.isError) && (
        <Notice tone="warn" title="일부 정보를 불러오지 못했습니다">
          {services.isError ? '예약할 수 있는 작업 목록을 읽지 못했습니다. 새로고침해 보세요.' : '작업 실행 상태를 읽지 못했습니다.'}
        </Notice>
      )}
      <Section title="예약 목록">
        <CrudList<RoutineRule, Draft>
          rows={rules.data}
          loading={rules.isLoading}
          error={rules.error}
          onRetry={() => rules.refetch()}
          columns={columns}
          rowKey={(r) => r.id ?? JSON.stringify(r.if)}
          itemLabel={(r) => `${scheduleText(r.if)} · ${r.then.map(actionText).join(', ')}`}
          addLabel="예약 추가"
          empty={<Empty title="예약한 작업이 없습니다.">예약 추가를 눌러 요일과 시각, 할 일을 고르세요.</Empty>}
          newDraft={() => ({
            service: usable[0]?.service ?? '',
            action: usable[0]?.actions[0] ?? '',
            days: [0, 1, 2, 3, 4, 5, 6],
            start: '04:00',
            end: '',
            oneshot: false,
            enabled: true,
            editable: true,
          })}
          toDraft={toDraft}
          validate={(d) => {
            if (!d.editable) return '이 예약은 기존 관리 화면에서 만든 복잡한 조건이라 여기서 고칠 수 없습니다. 목록에서 켜고 끄거나 삭제만 할 수 있습니다.'
            if (!d.service || !d.action) return '할 일을 고르세요.'
            if (!d.days.length) return '요일을 하나 이상 고르세요.'
            if (!TIME_RE.test(d.start)) return '시작 시각을 입력하세요.'
            if (d.end && !TIME_RE.test(d.end)) return '종료 시각 형식이 잘못되었습니다.'
            if (d.end && d.end === d.start) return '시작 시각과 종료 시각이 같습니다.'
            return null
          }}
          renderForm={(d, set) => {
            const svc = usable.find((s) => s.service === d.service)
            const opp = d.action ? opposite(d.action) : null
            const canRange = !!opp && !!svc?.actions.includes(opp)
            if (!d.editable)
              return (
                <Notice tone="info" title="여기서 고칠 수 없는 예약입니다">
                  기존 관리 화면에서 만든 복잡한 조건입니다. 목록의 스위치로 켜고 끄거나 삭제할 수 있습니다.
                </Notice>
              )
            return (
              <>
                <Field label="할 일">
                  <Select
                    value={d.service}
                    onChange={(e) => {
                      const next = usable.find((s) => s.service === e.target.value)
                      set('service', e.target.value)
                      set('action', next?.actions[0] ?? '')
                      set('end', '')
                    }}
                    options={usable.map((s) => ({
                      value: s.service,
                      label: `${serviceLabel[s.service] ?? s.service} · ${groupLabel[s.group] ?? s.group}`,
                    }))}
                  />
                </Field>
                {svc && svc.actions.length > 1 && (
                  <Field label="동작">
                    <Select
                      value={d.action}
                      onChange={(e) => {
                        set('action', e.target.value)
                        set('end', '')
                      }}
                      options={svc.actions.map((a) => ({ value: a, label: actionLabel[a] ?? a }))}
                    />
                  </Field>
                )}
                {RISKY.has(d.service) && (
                  <Notice tone="warn" title="정한 시각에 공유기가 다시 시작됩니다">
                    1~2분 동안 인터넷과 이 콘솔 접속이 끊깁니다. 아무도 쓰지 않는 새벽 시간을 고르세요.
                  </Notice>
                )}
                <Field label="요일">
                  <DayPicker value={d.days} onChange={(v) => set('days', v)} />
                </Field>
                <div className="form-row">
                  <Field label={canRange ? '시작 시각' : '실행 시각'}>
                    <TextInput type="time" value={d.start} onChange={(e) => set('start', e.target.value)} />
                  </Field>
                  {canRange && (
                    <Field label="종료 시각" hint={`비우면 시작 시각에 한 번 ${actionLabel[d.action as RoutineActionName]}합니다.`}>
                      <TextInput type="time" value={d.end} onChange={(e) => set('end', e.target.value)} />
                    </Field>
                  )}
                </div>
                {canRange && d.end && opp && (
                  <p className="cell-sub">
                    {d.start}~{d.end} 동안 {actionLabel[d.action as RoutineActionName]}, 그 외 시간에는 {actionLabel[opp]} 상태로 둡니다.
                  </p>
                )}
                <Checkbox checked={d.oneshot} onChange={(v) => set('oneshot', v)} label="한 번 실행한 뒤 이 예약을 삭제" />
              </>
            )
          }}
          onCreate={async (d) => {
            await rpc('routine/add', toParams(d))
            refresh()
          }}
          onUpdate={async (d) => {
            await rpc('routine/set', toParams(d))
            refresh()
          }}
          onDelete={async (rows) => {
            await rpc(
              'routine/del',
              rows.map((r) => r.id).filter((x): x is string => !!x),
            )
            refresh()
          }}
        />
      </Section>
    </Page>
  )
}
