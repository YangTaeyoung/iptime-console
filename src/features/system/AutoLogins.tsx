import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DataTable } from '../../components/patterns'
import { Button, ErrorNotice, Notice, Skeleton, Tag } from '../../components/ui'
import { toast } from '../../components/toast'
import { formatDateTime } from '../../lib/format'
import { admin } from '../../api/admin'
import { deviceLabel } from '../../api/session'

interface AutoLoginDevice {
  id: string
  email: string
  device: string
  createdAt: string
  lastUsedAt: string
  current: boolean
}

interface AutoLoginList {
  enabled: boolean
  days: number
  devices: AutoLoginDevice[]
}

const KEY = ['admin', 'autologin']


const when = (iso: string) => <span className="num">{formatDateTime(Date.parse(iso) / 1000)}</span>

/** 자동 로그인으로 등록된 브라우저 목록. 이 브라우저를 등록하거나 등록을 해제한다. */
export function AutoLogins() {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: KEY, queryFn: () => admin<AutoLoginList>('/autologin/devices'), retry: false })
  const enroll = useMutation({
    mutationFn: () => admin('/autologin', { method: 'POST', body: JSON.stringify({ device: deviceLabel() }) }),
    onSuccess: () => {
      toast('이 브라우저에 자동 로그인을 켰습니다.')
      qc.invalidateQueries({ queryKey: KEY })
    },
    onError: (e) => toast(e.message, 'bad'),
  })
  const revoke = useMutation({
    mutationFn: (d: AutoLoginDevice) =>
      d.current ? admin('/autologin', { method: 'DELETE' }) : admin(`/autologin/devices/${d.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast('자동 로그인을 해제했습니다.')
      qc.invalidateQueries({ queryKey: KEY })
    },
    onError: (e) => toast(e.message, 'bad'),
  })

  if (list.isPending) return <Skeleton rows={2} />
  if (list.isError) return <ErrorNotice error={list.error} onRetry={() => list.refetch()} />
  const data = list.data
  if (!data.enabled) return <Notice tone="warn">서버에 공유기 계정이 설정되지 않아 자동 로그인을 쓸 수 없습니다.</Notice>
  const hasCurrent = data.devices.some((d) => d.current)

  return (
    <div className="autologin">
      <div className="autologin-head">
        <p>
          등록한 브라우저는 로그인 화면 없이 바로 들어옵니다. {data.days}일 동안 쓰지 않으면 저절로 풀리고, 그 브라우저에서 로그아웃해도 풀립니다.
        </p>
        {!hasCurrent && (
          <Button size="s" busy={enroll.isPending} onClick={() => enroll.mutate()}>
            이 브라우저 등록
          </Button>
        )}
      </div>
      <DataTable
        rows={data.devices}
        rowKey={(d) => d.id}
        initialSort={{ key: 'used', dir: 'desc' }}
        empty={<p className="autologin-empty">자동 로그인으로 등록한 브라우저가 없습니다.</p>}
        columns={[
          {
            key: 'device',
            header: '브라우저',
            sort: (d) => d.device,
            render: (d) => (
              <span className="autologin-device">
                {d.device || '알 수 없는 브라우저'}
                {d.current && <Tag tone="blue">지금 쓰는 브라우저</Tag>}
              </span>
            ),
          },
          { key: 'email', header: '가족 계정', sort: (d) => d.email, render: (d) => d.email },
          { key: 'created', header: '등록', sort: (d) => d.createdAt, render: (d) => when(d.createdAt) },
          { key: 'used', header: '마지막 사용', sort: (d) => d.lastUsedAt, render: (d) => when(d.lastUsedAt) },
          {
            key: 'actions',
            header: <span className="sr-only">작업</span>,
            align: 'right',
            render: (d) => (
              <Button size="s" tone="ghost" busy={revoke.isPending && revoke.variables?.id === d.id} onClick={() => revoke.mutate(d)}>
                해제
              </Button>
            ),
          },
        ]}
      />
    </div>
  )
}
