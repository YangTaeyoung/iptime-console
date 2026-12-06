import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { rpc, describeError } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { CrudList, Page, type Column } from '../../components/patterns'
import { Button, Drawer, Empty, Field, Notice, Section, Status, TextInput } from '../../components/ui'
import { Icon } from '../../components/icons'
import { Term } from '../../components/Term'
import { toast } from '../../components/toast'
import { isValidMac } from '../../lib/format'
import { StationPicker, macKey, stationTitle, useStations } from './shared'
import './services.css'

interface WolItem {
  mac: string
  pcname?: string
}

interface Draft {
  mac: string
  pcname: string
}

const MAX = 500

/** 공유기에 보낼 MAC 형태(대문자, 하이픈 구분) */
function wolMac(mac: string): string {
  return mac.trim().replace(/:/g, '-').toUpperCase()
}

function WakeButton({ item }: { item: WolItem }) {
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      await rpc('wol/signal', [item.mac])
      toast(`${item.pcname || item.mac} 에 켜기 신호를 보냈습니다.`)
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button
      size="s"
      tone="primary"
      busy={busy}
      onClick={(e) => {
        e.stopPropagation()
        run()
      }}
    >
      <Icon name="power" />
      지금 켜기
    </Button>
  )
}

export default function Wol() {
  const qc = useQueryClient()
  const list = useRpc<WolItem[]>('wol/show')
  const stations = useStations()
  const [params, setParams] = useSearchParams()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    const mac = params.get('mac')
    if (!mac) return
    setFormError(null)
    setDraft({ mac: wolMac(mac), pcname: params.get('name') ?? '' })
    const next = new URLSearchParams(params)
    next.delete('mac')
    next.delete('name')
    setParams(next, { replace: true })
  }, [params, setParams])

  const online = useMemo(() => new Set((stations.data ?? []).map((s) => macKey(s.mac))), [stations.data])
  const rows = list.data ?? []

  const columns: Column<WolItem>[] = [
    {
      key: 'name',
      header: 'PC 이름',
      sort: (r) => r.pcname ?? '',
      render: (r) => <span className="cell-main">{r.pcname || '이름 없음'}</span>,
    },
    { key: 'mac', header: 'MAC 주소', sort: (r) => r.mac, render: (r) => <span className="mono">{r.mac}</span> },
    {
      key: 'state',
      header: '지금',
      render: (r) => (online.has(macKey(r.mac)) ? <Status tone="ok">접속 중</Status> : <Status tone="idle">접속 안 됨</Status>),
    },
    { key: 'act', header: '', align: 'right', render: (r) => <WakeButton item={r} /> },
  ]

  const validate = (d: Draft): string | null => {
    if (!isValidMac(d.mac.trim())) return 'MAC 주소 형식이 잘못되었습니다. 예: 00-11-22-AA-BB-CC'
    if (rows.some((r) => macKey(r.mac) === macKey(d.mac))) return '이미 등록한 MAC 주소입니다.'
    if (!d.pcname.trim()) return 'PC 이름을 입력하세요.'
    return null
  }

  const submit = async () => {
    if (!draft) return
    const err = validate(draft)
    if (err) {
      setFormError(err)
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      await rpc('wol/add', { mac: wolMac(draft.mac), pcname: draft.pcname.trim() })
      await qc.invalidateQueries({ queryKey: ['rpc', 'wol/show'] })
      toast('추가했습니다.')
      setDraft(null)
    } catch (e) {
      setFormError(describeError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page
      title="원격 켜기 (WOL)"
      description={
        <>
          꺼져 있는 PC 에 네트워크로 켜기 신호(<Term k="wol">WOL</Term>)를 보냅니다. PC 의 BIOS·랜카드에서 WOL 이 켜져 있어야 동작합니다.
        </>
      }
    >
      <Section title="등록한 PC">
        <CrudList<WolItem, Draft>
          rows={list.data}
          loading={list.isLoading}
          error={list.error}
          onRetry={() => list.refetch()}
          columns={columns}
          rowKey={(r) => r.mac}
          itemLabel={(r) => r.pcname || r.mac}
          max={MAX}
          empty={<Empty title="등록한 PC 가 없습니다.">PC 추가를 눌러 접속 기기 목록에서 고르거나 MAC 주소를 직접 넣으세요.</Empty>}
          toolbar={
            <Button
              tone="primary"
              size="s"
              disabled={rows.length >= MAX}
              onClick={() => {
                setFormError(null)
                setDraft({ mac: '', pcname: '' })
              }}
            >
              <Icon name="plus" />
              PC 추가
            </Button>
          }
          onDelete={async (sel) => {
            await rpc(
              'wol/del',
              sel.map((r) => r.mac),
            )
            await qc.invalidateQueries({ queryKey: ['rpc', 'wol/show'] })
          }}
        />
      </Section>

      <Drawer
        open={draft !== null}
        onClose={() => setDraft(null)}
        title="PC 추가"
        footer={
          <>
            <Button onClick={() => setDraft(null)}>취소</Button>
            <Button tone="primary" busy={busy} onClick={submit}>
              추가
            </Button>
          </>
        }
      >
        {draft && (
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            {formError && <Notice tone="bad" title={formError} />}
            <Field label="접속 기기에서 고르기" hint="지금 켜져 있는 PC 를 고르면 MAC 주소와 이름이 채워집니다.">
              <StationPicker
                onPick={(s) =>
                  setDraft((d) => (d ? { mac: wolMac(s.mac), pcname: d.pcname || stationTitle(s) || s.info.ip } : d))
                }
              />
            </Field>
            <Field label="PC 이름">
              <TextInput value={draft.pcname} onChange={(e) => setDraft({ ...draft, pcname: e.target.value })} placeholder="거실 PC" />
            </Field>
            <Field label={<Term k="mac">MAC 주소</Term>}>
              <TextInput
                className="mono"
                value={draft.mac}
                onChange={(e) => setDraft({ ...draft, mac: e.target.value })}
                placeholder="00-11-22-AA-BB-CC"
              />
            </Field>
            <button type="submit" hidden />
          </form>
        )}
      </Drawer>
    </Page>
  )
}
