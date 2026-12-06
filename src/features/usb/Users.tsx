import { useState } from 'react'
import { rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { CrudList, DataTable, Page, type Column } from '../../components/patterns'
import { Term } from '../../components/Term'
import { Checkbox, Empty, ErrorNotice, Field, Notice, Section, Segmented, Select, Skeleton, Status, Switch, Tag, TextInput } from '../../components/ui'
import { formatDateTime } from '../../lib/format'
import { SecretInput, folderOptions, useFolders, useInvalidate } from './shared'

type Svc = 'samba' | 'ftp'

interface NasUser {
  service: string
  enable: boolean
  id: string
  password: string
  permission: 'rw' | 'ro'
  folder: string
  slotid?: number | null
}

interface NasUserInfo {
  service: string
  maxuser: number
}

interface NasOnline {
  service: string
  id: string
  ip: string
  access_time: number
}

interface Guest {
  id: string
  pw: string
  enabled: boolean
  readonly: boolean
}

interface GuestOnline {
  id: string
  ip: string
  readonly: boolean
  login_time: number
}

const svcLabel: Record<string, string> = { samba: '윈도우 파일 공유', ftp: 'FTP', torrent: '토렌트', media: '미디어', url: 'URL', cloudbackup: '클라우드 백업', iptimecloud: 'ipTIME Cloud' }

const permLabel = { rw: '읽기/쓰기', ro: '읽기 전용' }

export default function Users() {
  return (
    <Page title="사용자 계정" description="USB 디스크에 파일 공유(윈도우 공유·FTP)로 들어올 사람의 계정입니다.">
      <NasUsers />
      <OnlineUsers />
      <Guests />
    </Page>
  )
}

interface UserDraft {
  id: string
  password: string
  permission: 'rw' | 'ro'
  folder: string
  enable: boolean
}

function NasUsers() {
  const [svc, setSvc] = useState<Svc>('samba')
  const params = { service: svc }
  const users = useRpc<NasUser[]>('nas/user/show', params)
  const info = useRpc<NasUserInfo[]>('nas/user/info')
  const { folders } = useFolders()
  const invalidate = useInvalidate()
  const max = info.data?.find((i) => i.service === svc)?.maxuser

  const after = async () => {
    await rpc('usb/service/apply', [svc])
    await invalidate('nas/user/show', 'usb/service/status')
  }

  const columns: Column<NasUser>[] = [
    { key: 'id', header: '사용자', render: (u) => <strong>{u.id}</strong>, sort: (u) => u.id },
    { key: 'perm', header: '권한', render: (u) => <Tag tone={u.permission === 'rw' ? 'red' : undefined}>{permLabel[u.permission] ?? u.permission}</Tag> },
    { key: 'folder', header: '폴더', render: (u) => (u.folder ? <span className="mono">{u.folder}</span> : '모든 폴더') },
    { key: 'en', header: '상태', render: (u) => (u.enable ? <Status tone="ok">사용</Status> : <Status tone="idle">사용 안 함</Status>) },
  ]

  return (
    <Section
      title="파일 공유 사용자"
      description="서비스마다 따로 만듭니다. 같은 사람이 윈도우 공유와 FTP 를 모두 쓰면 양쪽에 계정을 만드세요."
    >
      <CrudList<NasUser, UserDraft>
        rows={users.data}
        loading={users.isLoading}
        error={users.error}
        onRetry={() => users.refetch()}
        columns={columns}
        rowKey={(u) => u.id}
        itemLabel={(u) => u.id}
        addLabel="사용자 추가"
        max={max}
        toolbar={
          <Segmented
            label="서비스"
            value={svc}
            onChange={setSvc}
            options={[
              { value: 'samba', label: '윈도우 파일 공유' },
              { value: 'ftp', label: 'FTP' },
            ]}
          />
        }
        empty={<Empty title="등록된 사용자가 없습니다.">사용자 추가를 눌러 이 서비스로 들어올 사람의 아이디와 암호를 만드세요.</Empty>}
        newDraft={() => ({ id: '', password: '', permission: 'rw', folder: '', enable: true })}
        toDraft={(u) => ({ id: u.id, password: u.password, permission: u.permission, folder: u.folder, enable: u.enable })}
        validate={(d) => {
          if (!d.id.trim()) return '사용자 ID 를 입력하세요.'
          if (!/^[A-Za-z0-9._-]+$/.test(d.id.trim())) return '사용자 ID 는 영문·숫자·. _ - 만 쓸 수 있습니다.'
          if (!d.password) return '암호를 입력하세요.'
          return null
        }}
        renderForm={(d, set) => (
          <>
            <Field label="서비스">
              <Tag>{svcLabel[svc]}</Tag>
            </Field>
            <Field label="사용자 ID" htmlFor="nu-id">
              <TextInput id="nu-id" autoComplete="off" value={d.id} onChange={(e) => set('id', e.target.value)} />
            </Field>
            <Field label="암호" htmlFor="nu-pw">
              <SecretInput id="nu-pw" label="암호" value={d.password} onChange={(e) => set('password', e.target.value)} />
            </Field>
            <Field label="권한">
              <Segmented
                label="권한"
                value={d.permission}
                onChange={(v) => set('permission', v)}
                options={[
                  { value: 'rw', label: '읽기/쓰기' },
                  { value: 'ro', label: '읽기 전용' },
                ]}
              />
            </Field>
            <Field label="폴더" hint="이 사용자가 볼 수 있는 폴더" htmlFor="nu-folder">
              <Select id="nu-folder" value={d.folder} onChange={(e) => set('folder', e.target.value)} options={folderOptions(folders, d.folder, '모든 폴더')} />
            </Field>
            <Field label="사용">
              <Switch checked={d.enable} onChange={(v) => set('enable', v)} label={d.enable ? '사용' : '사용 안 함'} />
            </Field>
          </>
        )}
        onCreate={async (d) => {
          await rpc('nas/user/add', {
            service: svc,
            enable: d.enable,
            id: d.id.trim(),
            password: d.password,
            permission: d.permission,
            folder: d.folder,
            slotid: null,
          })
          await after()
        }}
        onUpdate={async (d, o) => {
          const body = {
            service: svc,
            enable: d.enable,
            id: d.id.trim(),
            password: d.password,
            permission: d.permission,
            folder: d.folder,
            slotid: o.slotid ?? null,
          }
          if (d.id.trim() !== o.id) {
            await rpc('nas/user/del', { service: svc, id: [o.id] })
            await rpc('nas/user/add', body)
          } else {
            await rpc('nas/user/modify', body)
          }
          await after()
        }}
        onDelete={async (rows) => {
          await rpc('nas/user/del', { service: svc, id: rows.map((r) => r.id) })
          await after()
        }}
      />
    </Section>
  )
}

function OnlineUsers() {
  const q = useRpc<NasOnline[]>('nas/user/show/online', undefined, { refetchInterval: 15_000 })
  return (
    <Section title="지금 접속 중인 사용자" flush>
      {q.isLoading ? (
        <Skeleton rows={2} />
      ) : q.isError ? (
        <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <DataTable<NasOnline>
          rows={q.data ?? []}
          rowKey={(o) => `${o.service}-${o.id}-${o.ip}`}
          columns={[
            { key: 'svc', header: '서비스', render: (o) => svcLabel[o.service] ?? o.service },
            { key: 'id', header: '사용자', render: (o) => <strong>{o.id}</strong> },
            { key: 'ip', header: <Term k="ip">접속 IP</Term>, render: (o) => <span className="num">{o.ip}</span> },
            { key: 't', header: '접속 시각', render: (o) => <span className="num">{o.access_time ? formatDateTime(o.access_time) : '—'}</span> },
          ]}
          empty={<Empty title="접속 중인 사용자가 없습니다.">누군가 파일 공유로 들어오면 여기에 나타납니다.</Empty>}
        />
      )}
    </Section>
  )
}

interface GuestDraft {
  id: string
  pw: string
  enabled: boolean
  readonly: boolean
}

function Guests() {
  const has = useRpc<boolean>('api/has', 'fm/list')
  const list = useRpc<Guest[]>('fm/guest/account')
  const online = useRpc<GuestOnline[]>('fm/guest/online', undefined, { refetchInterval: 15_000 })
  const invalidate = useInvalidate()
  if (has.data === false) return null

  const columns: Column<Guest>[] = [
    { key: 'id', header: '게스트 ID', render: (g) => <strong>{g.id}</strong>, sort: (g) => g.id },
    { key: 'ro', header: '권한', render: (g) => <Tag tone={g.readonly ? undefined : 'red'}>{g.readonly ? '읽기 전용' : '읽기/쓰기'}</Tag> },
    { key: 'en', header: '상태', render: (g) => (g.enabled ? <Status tone="ok">사용</Status> : <Status tone="idle">사용 안 함</Status>) },
    {
      key: 'on',
      header: '접속',
      render: (g) => {
        const o = online.data?.find((x) => x.id === g.id)
        return o ? <Status tone="ok">접속 중 · {o.ip}</Status> : <span className="vu-muted">—</span>
      },
    },
  ]

  const save = async (d: GuestDraft) => {
    await rpc('fm/guest/account', { id: d.id.trim(), pw: d.pw, enabled: d.enabled, readonly: d.readonly })
  }

  return (
    <Section
      title="파일 탐색기 게스트"
      description="웹 브라우저의 파일 탐색기로 USB 디스크에 들어올 손님 계정입니다. 관리자 계정과 따로 씁니다."
    >
      <Notice tone="info">게스트는 공유기 로그인 방식이 ‘세션 방식’일 때만 쓸 수 있습니다.</Notice>
      <CrudList<Guest, GuestDraft>
        rows={list.data}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        columns={columns}
        rowKey={(g) => g.id}
        itemLabel={(g) => g.id}
        addLabel="게스트 추가"
        empty={<Empty title="등록된 게스트가 없습니다.">게스트 추가를 눌러 손님이 쓸 아이디와 암호를 만드세요.</Empty>}
        newDraft={() => ({ id: '', pw: '', enabled: true, readonly: true })}
        toDraft={(g) => ({ ...g })}
        validate={(d) => {
          if (!d.id.trim()) return '게스트 ID 를 입력하세요.'
          if (!d.pw) return '암호를 입력하세요.'
          return null
        }}
        renderForm={(d, set) => (
          <>
            <Field label="게스트 ID" htmlFor="g-id">
              <TextInput id="g-id" autoComplete="off" value={d.id} onChange={(e) => set('id', e.target.value)} />
            </Field>
            <Field label="암호" htmlFor="g-pw">
              <SecretInput id="g-pw" label="암호" value={d.pw} onChange={(e) => set('pw', e.target.value)} />
            </Field>
            <Checkbox checked={d.readonly} onChange={(v) => set('readonly', v)} label="읽기 전용 (파일을 지우거나 올리지 못함)" />
            <Field label="사용">
              <Switch checked={d.enabled} onChange={(v) => set('enabled', v)} label={d.enabled ? '사용' : '사용 안 함'} />
            </Field>
          </>
        )}
        onCreate={async (d) => {
          await save(d)
          await invalidate('fm/guest/account')
        }}
        onUpdate={async (d, o) => {
          if (d.id.trim() !== o.id) await rpc('fm/guest/account/delete', { id: o.id })
          await save(d)
          await invalidate('fm/guest/account', 'fm/guest/online')
        }}
        onDelete={async (rows) => {
          for (const r of rows) await rpc('fm/guest/account/delete', { id: r.id })
          await invalidate('fm/guest/account', 'fm/guest/online')
        }}
      />
    </Section>
  )
}
