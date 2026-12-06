import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { rpc, describeError } from '../api/rpc'
import { useRpc } from '../api/hooks'
import { deepEqual, getIn, setIn, type Path } from '../lib/obj'
import { Button, Checkbox, Dialog, Drawer, Empty, ErrorNotice, Notice, Skeleton } from './ui'
import { Icon } from './icons'
import { toast } from './toast'
import { useLocation, useSearchParams } from 'react-router-dom'
import { pageAt } from '../nav'
import { useEmbedded } from './Tabbed'
import { NavIcon } from './NavIcon'

export function PageHeader({
  title,
  description,
  actions,
  tabs,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  tabs?: ReactNode
}) {
  const { pathname } = useLocation()
  const def = pageAt(pathname)
  return (
    <header className={`page-head ${tabs ? 'has-tabs' : ''}`}>
      <div className="page-head-row">
        <div className="page-head-main">
          {def && (
            <span className="page-icon" aria-hidden>
              <NavIcon icon={def.icon} size={22} />
            </span>
          )}
          <div>
            <h1 className="page-title">{title}</h1>
            {description && <p className="page-desc">{description}</p>}
          </div>
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
      {tabs}
    </header>
  )
}

export function Page({
  title,
  description,
  actions,
  children,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  const embedded = useEmbedded()
  if (embedded)
    return (
      <div className="page page-embedded">
        {(description || actions) && (
          <div className="page-sub">
            {description ? <p className="page-sub-desc">{description}</p> : <span />}
            {actions && <div className="page-actions">{actions}</div>}
          </div>
        )}
        <div className="page-body">{children}</div>
      </div>
    )
  return (
    <div className="page">
      <PageHeader title={title} description={description} actions={actions} />
      <div className="page-body">{children}</div>
    </div>
  )
}

export interface ConfigOptions<T> {
  /** 조회 시 함께 보낼 params */
  readParams?: unknown
  /** 저장 메서드. 생략하면 조회 메서드에 params 를 실어 보낸다 */
  writeMethod?: string
  /** draft → 저장 params */
  toParams?: (draft: T, original: T) => unknown
  /** 저장 후 다시 불러올 다른 조회 메서드 */
  invalidate?: string[]
  /** 저장 전 확인 문구. 주어지면 확인 대화상자를 거친다 */
  confirm?: (draft: T, original: T) => ReactNode | null
  successMessage?: string
}

export function useConfig<T>(method: string, opts: ConfigOptions<T> = {}) {
  const qc = useQueryClient()
  const query = useRpc<T>(method, opts.readParams)
  const [draft, setDraft] = useState<T | undefined>(undefined)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<unknown>(null)

  useEffect(() => {
    if (query.data !== undefined) setDraft(query.data)
  }, [query.data])

  const dirty = draft !== undefined && query.data !== undefined && !deepEqual(draft, query.data)

  const set = useCallback((path: Path, value: unknown) => {
    setDraft((d) => (d === undefined ? d : setIn(d, path, value)))
  }, [])

  const get = useCallback(<V,>(path: Path) => getIn<V>(draft, path), [draft])

  const reset = useCallback(() => {
    setDraft(query.data)
    setSaveError(null)
  }, [query.data])

  const save = useCallback(async () => {
    if (draft === undefined || query.data === undefined) return
    setSaving(true)
    setSaveError(null)
    try {
      const params = opts.toParams ? opts.toParams(draft, query.data) : draft
      await rpc(opts.writeMethod ?? method, params)
      await qc.invalidateQueries({ queryKey: ['rpc', method] })
      for (const m of opts.invalidate ?? []) qc.invalidateQueries({ queryKey: ['rpc', m] })
      toast(opts.successMessage ?? '저장했습니다.')
    } catch (e) {
      setSaveError(e)
      toast(describeError(e), 'bad')
    } finally {
      setSaving(false)
    }
  }, [draft, query.data, opts, method, qc])

  return { query, draft, setDraft, set, get, dirty, save, saving, saveError, reset, original: query.data }
}

export type ConfigHandle<T> = ReturnType<typeof useConfig<T>>

/** 설정 하나를 불러오고, 편집하고, 저장하는 화면 틀 */
export function ConfigForm<T>({
  cfg,
  children,
  confirm,
  saveLabel = '저장',
}: {
  cfg: ConfigHandle<T>
  children: (draft: T, cfg: ConfigHandle<T>) => ReactNode
  confirm?: (draft: T, original: T) => ReactNode | null
  saveLabel?: string
}) {
  const [asking, setAsking] = useState<ReactNode | null>(null)
  if (cfg.query.isLoading) return <Skeleton rows={6} />
  if (cfg.query.isError) return <ErrorNotice error={cfg.query.error} onRetry={() => cfg.query.refetch()} />
  if (cfg.draft === undefined) return <Skeleton rows={6} />

  const trySave = () => {
    const msg = confirm && cfg.original !== undefined ? confirm(cfg.draft as T, cfg.original) : null
    if (msg) setAsking(msg)
    else cfg.save()
  }

  return (
    <form
      className="config-form"
      onSubmit={(e) => {
        e.preventDefault()
        trySave()
      }}
    >
      {children(cfg.draft, cfg)}
      <SaveBar dirty={cfg.dirty} saving={cfg.saving} onReset={cfg.reset} label={saveLabel} />
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title="이 설정을 적용할까요?"
        tone="danger"
        actions={
          <>
            <Button onClick={() => setAsking(null)}>취소</Button>
            <Button
              tone="danger"
              onClick={() => {
                setAsking(null)
                cfg.save()
              }}
            >
              적용
            </Button>
          </>
        }
      >
        {asking}
      </Dialog>
    </form>
  )
}

export function SaveBar({ dirty, saving, onReset, label = '저장' }: { dirty: boolean; saving: boolean; onReset: () => void; label?: string }) {
  return (
    <div className={`savebar ${dirty ? 'is-dirty' : ''}`} aria-hidden={!dirty}>
      <p>저장하지 않은 변경이 있습니다.</p>
      <div className="savebar-actions">
        <Button type="button" onClick={onReset} disabled={!dirty || saving} tabIndex={dirty ? 0 : -1}>
          되돌리기
        </Button>
        <Button type="submit" tone="primary" busy={saving} disabled={!dirty} tabIndex={dirty ? 0 : -1}>
          {label}
        </Button>
      </div>
    </div>
  )
}

export interface Column<R> {
  key: string
  header: ReactNode
  render: (row: R) => ReactNode
  sort?: (row: R) => string | number
  width?: string
  align?: 'right' | 'left' | 'center'
  className?: string
}

export function DataTable<R>({
  rows,
  columns,
  rowKey,
  onRowClick,
  selectable,
  selected,
  onSelect,
  empty,
  initialSort,
  dense,
}: {
  rows: R[]
  columns: Column<R>[]
  rowKey: (r: R) => string
  onRowClick?: (r: R) => void
  selectable?: boolean
  selected?: Set<string>
  onSelect?: (s: Set<string>) => void
  empty?: ReactNode
  initialSort?: { key: string; dir: 'asc' | 'desc' }
  dense?: boolean
}) {
  const [sort, setSort] = useState(initialSort)
  const sorted = useMemo(() => {
    if (!sort) return rows
    const col = columns.find((c) => c.key === sort.key)
    if (!col?.sort) return rows
    const f = col.sort
    return [...rows].sort((a, b) => {
      const x = f(a)
      const y = f(b)
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ko')
      return sort.dir === 'asc' ? r : -r
    })
  }, [rows, columns, sort])

  if (!rows.length) return <>{empty ?? <Empty title="항목이 없습니다." />}</>

  const allOn = selectable && selected && rows.length > 0 && rows.every((r) => selected.has(rowKey(r)))

  return (
    <div className="table-wrap">
      <table className={`table ${dense ? 'table-dense' : ''}`}>
        <thead>
          <tr>
            {selectable && (
              <th className="col-check">
                <Checkbox
                  checked={!!allOn}
                  onChange={(v) => onSelect?.(new Set(v ? rows.map(rowKey) : []))}
                  label={<span className="sr-only">전체 선택</span>}
                />
              </th>
            )}
            {columns.map((c) => {
              const active = sort?.key === c.key
              return (
                <th
                  key={c.key}
                  style={{ width: c.width, textAlign: c.align }}
                  aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                >
                  {c.sort ? (
                    <span
                      role="button"
                      tabIndex={0}
                      className={`th-sort ${active ? 'is-active' : ''}`}
                      onClick={() =>
                        setSort((s) => ({ key: c.key, dir: s?.key === c.key && s.dir === 'asc' ? 'desc' : 'asc' }))
                      }
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
                        e.preventDefault()
                        setSort((s) => ({ key: c.key, dir: s?.key === c.key && s.dir === 'asc' ? 'desc' : 'asc' }))
                      }}
                    >
                      {c.header}
                      <Icon name={active && sort!.dir === 'desc' ? 'down' : 'up'} className="th-sort-icon" />
                    </span>
                  ) : (
                    c.header
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const k = rowKey(r)
            return (
              <tr
                key={k}
                className={`${onRowClick ? 'is-clickable' : ''} ${selected?.has(k) ? 'is-selected' : ''}`}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === 'Enter') onRowClick(r)
                      }
                    : undefined
                }
              >
                {selectable && (
                  <td className="col-check" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={!!selected?.has(k)}
                      onChange={(v) => {
                        const n = new Set(selected)
                        if (v) n.add(k)
                        else n.delete(k)
                        onSelect?.(n)
                      }}
                      label={<span className="sr-only">선택</span>}
                    />
                  </td>
                )}
                {columns.map((c) => (
                  <td key={c.key} style={{ textAlign: c.align }} className={c.className}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** 목록 + 추가/편집 서랍 + 삭제 확인. 화면마다 rpc 호출만 주입한다. */
export function CrudList<R, D>({
  rows,
  loading,
  error,
  onRetry,
  columns,
  rowKey,
  newDraft,
  toDraft,
  renderForm,
  onCreate,
  onUpdate,
  onDelete,
  addLabel = '추가',
  itemLabel,
  validate,
  empty,
  max,
  toolbar,
  prefillParam,
}: {
  rows: R[] | undefined
  loading: boolean
  error: unknown
  onRetry?: () => void
  columns: Column<R>[]
  rowKey: (r: R) => string
  newDraft?: () => D
  toDraft?: (r: R) => D
  renderForm?: (draft: D, set: (path: Path, v: unknown) => void, mode: 'create' | 'edit') => ReactNode
  onCreate?: (d: D) => Promise<unknown>
  onUpdate?: (d: D, original: R) => Promise<unknown>
  onDelete?: (rows: R[]) => Promise<unknown>
  addLabel?: string
  itemLabel: (r: R) => string
  validate?: (d: D) => string | null
  empty?: ReactNode
  max?: number
  toolbar?: ReactNode
  /** 이 이름의 주소 파라미터에 JSON 으로 넣은 값으로 추가 창을 채워 연다 */
  prefillParam?: string
}) {
  const [editing, setEditing] = useState<{ mode: 'create' | 'edit'; draft: D; original?: R } | null>(null)
  const [params, setParams] = useSearchParams()
  const prefill = prefillParam ? params.get(prefillParam) : null
  useEffect(() => {
    if (!prefill || !newDraft || loading) return
    try {
      setEditing({ mode: 'create', draft: { ...newDraft(), ...(JSON.parse(prefill) as Partial<D>) } })
    } catch {
      /* 잘못된 값이면 무시한다 */
    }
    const next = new URLSearchParams(params)
    next.delete(prefillParam!)
    setParams(next, { replace: true })
  }, [prefill, loading]) // eslint-disable-line react-hooks/exhaustive-deps
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirmDel, setConfirmDel] = useState<R[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const set = useCallback((path: Path, v: unknown) => {
    setEditing((e) => (e ? { ...e, draft: setIn(e.draft, path, v) } : e))
  }, [])

  if (loading) return <Skeleton rows={5} />
  if (error) return <ErrorNotice error={error} onRetry={onRetry} />

  const list = rows ?? []
  const canAdd = !!(newDraft && onCreate && renderForm) && (max == null || list.length < max)
  const selectedRows = list.filter((r) => selected.has(rowKey(r)))

  const submit = async () => {
    if (!editing) return
    const v = validate?.(editing.draft)
    if (v) {
      setFormError(v)
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      if (editing.mode === 'create') await onCreate!(editing.draft)
      else await onUpdate!(editing.draft, editing.original!)
      toast(editing.mode === 'create' ? '추가했습니다.' : '저장했습니다.')
      setEditing(null)
    } catch (e) {
      setFormError(describeError(e))
    } finally {
      setBusy(false)
    }
  }

  const doDelete = async () => {
    if (!confirmDel) return
    setBusy(true)
    try {
      await onDelete!(confirmDel)
      toast(`${confirmDel.length}개 항목을 삭제했습니다.`)
      setSelected(new Set())
      setConfirmDel(null)
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="crud">
      <div className="crud-toolbar">
        <div className="crud-toolbar-left">
          {toolbar}
          {max != null && (
            <span className="crud-count num">
              {list.length} / {max}
            </span>
          )}
        </div>
        <div className="crud-toolbar-right">
          {onDelete && selectedRows.length > 0 && (
            <Button tone="danger" size="s" onClick={() => setConfirmDel(selectedRows)}>
              <Icon name="trash" />
              {selectedRows.length}개 삭제
            </Button>
          )}
          {newDraft && onCreate && renderForm && (
            <Button
              tone="primary"
              size="s"
              disabled={!canAdd}
              title={!canAdd && max != null ? `최대 ${max}개까지 등록할 수 있습니다` : undefined}
              onClick={() => {
                setFormError(null)
                setEditing({ mode: 'create', draft: newDraft() })
              }}
            >
              <Icon name="plus" />
              {addLabel}
            </Button>
          )}
        </div>
      </div>
      <DataTable
        rows={list}
        columns={columns}
        rowKey={rowKey}
        selectable={!!onDelete}
        selected={selected}
        onSelect={setSelected}
        onRowClick={
          toDraft && onUpdate && renderForm
            ? (r) => {
                setFormError(null)
                setEditing({ mode: 'edit', draft: toDraft(r), original: r })
              }
            : undefined
        }
        empty={empty}
      />
      {renderForm && (
        <Drawer
          open={editing !== null}
          onClose={() => setEditing(null)}
          title={editing?.mode === 'create' ? addLabel : editing?.original ? itemLabel(editing.original) : ''}
          footer={
            <>
              {editing?.mode === 'edit' && onDelete && (
                <Button tone="ghost" className="mr-auto danger-text" onClick={() => setConfirmDel([editing.original!])}>
                  <Icon name="trash" />
                  삭제
                </Button>
              )}
              <Button onClick={() => setEditing(null)}>취소</Button>
              <Button tone="primary" busy={busy} onClick={submit}>
                {editing?.mode === 'create' ? '추가' : '저장'}
              </Button>
            </>
          }
        >
          {editing && (
            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              {formError && <Notice tone="bad" title={formError} />}
              {renderForm(editing.draft, set, editing.mode)}
              <button type="submit" hidden />
            </form>
          )}
        </Drawer>
      )}
      <Dialog
        open={confirmDel !== null}
        onClose={() => setConfirmDel(null)}
        title="삭제할까요?"
        tone="danger"
        actions={
          <>
            <Button onClick={() => setConfirmDel(null)}>취소</Button>
            <Button
              tone="danger"
              busy={busy}
              onClick={async () => {
                await doDelete()
                setEditing(null)
              }}
            >
              삭제
            </Button>
          </>
        }
      >
        <ul className="confirm-list">
          {confirmDel?.slice(0, 8).map((r) => (
            <li key={rowKey(r)}>{itemLabel(r)}</li>
          ))}
          {confirmDel && confirmDel.length > 8 && <li>외 {confirmDel.length - 8}개</li>}
        </ul>
      </Dialog>
    </div>
  )
}

/** 확인을 거쳐 실행하는 단발성 동작 (재부팅, 초기화 등) */
export function ActionButton({
  label,
  confirmTitle,
  confirmBody,
  method,
  params,
  tone = 'secondary',
  done,
  onDone,
}: {
  label: ReactNode
  confirmTitle?: ReactNode
  confirmBody?: ReactNode
  method: string
  params?: unknown
  tone?: 'secondary' | 'danger' | 'primary'
  done?: string
  onDone?: (result: unknown) => void
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      const r = await rpc(method, params)
      toast(done ?? '실행했습니다.')
      onDone?.(r)
      setOpen(false)
    } catch (e) {
      toast(describeError(e), 'bad')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button tone={tone} busy={busy && !confirmTitle} onClick={() => (confirmTitle ? setOpen(true) : run())}>
        {label}
      </Button>
      {confirmTitle && (
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          title={confirmTitle}
          tone={tone === 'danger' ? 'danger' : undefined}
          actions={
            <>
              <Button onClick={() => setOpen(false)}>취소</Button>
              <Button tone={tone === 'danger' ? 'danger' : 'primary'} busy={busy} onClick={run}>
                {label}
              </Button>
            </>
          }
        >
          {confirmBody}
        </Dialog>
      )}
    </>
  )
}
