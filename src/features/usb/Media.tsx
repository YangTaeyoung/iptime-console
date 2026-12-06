import { rpc } from '../../api/rpc'
import { useRpc } from '../../api/hooks'
import { ActionButton, ConfigForm, Page } from '../../components/patterns'
import { Term } from '../../components/Term'
import { Field, KeyValue, Section, Select, Status, Switch, TextInput, type StatusTone } from '../../components/ui'
import { formatDateTime } from '../../lib/format'
import { SecretInput, ServiceStatusMark, folderOptions, useFolders, useInvalidate, useServiceConfig, useServiceStatus } from './shared'

interface MediaConfig {
  enable: boolean
  name: string
  folder: string
}

interface MediaDb {
  dbfolder?: string
  dbstatus?: string
  dbupdated_time?: number
}

interface TorrentConfig {
  enable: boolean
  completed_and_clear: boolean
  webport: number
}

interface NasUser {
  service: string
  enable: boolean
  id: string
  password: string
  permission: 'rw' | 'ro'
  folder: string
  slotid?: number | null
}

interface TorrentDraft extends TorrentConfig {
  auth: boolean
  id: string
  password: string
  folder: string
  user: NasUser | null
}

const dbStatus: Record<string, { tone: StatusTone; label: string }> = {
  UPDATED: { tone: 'ok', label: '최신' },
  UPDATING: { tone: 'warn', label: '갱신 중' },
}

export default function Media() {
  return (
    <Page title="미디어 · 토렌트" description="USB 디스크의 영상·음악을 TV 로 틀고, 토렌트 파일을 공유기가 대신 받습니다.">
      <MediaSection />
      <TorrentSection />
    </Page>
  )
}

function MediaSection() {
  const status = useServiceStatus('media')
  const { folders } = useFolders()
  const db = useRpc<MediaDb>('media/db/show', undefined, { refetchInterval: 15_000 })
  const invalidate = useInvalidate()
  const cfg = useServiceConfig<MediaConfig>({
    key: 'media/config',
    service: 'media',
    load: () => rpc<MediaConfig>('media/config'),
    save: (d) => rpc('media/config', { enable: d.enable, name: d.name, folder: d.folder }),
    invalidate: ['media/db/show'],
  })
  const dbm = dbStatus[db.data?.dbstatus ?? ''] ?? { tone: 'idle' as const, label: db.data?.dbstatus ?? '확인 중' }
  return (
    <>
      <Section title={<>미디어 서버 (<Term k="dlna">DLNA</Term>)</>} description="스마트 TV·셋톱박스의 미디어 앱에서 이 이름으로 보입니다." actions={<ServiceStatusMark status={status} />}>
        <ConfigForm cfg={cfg}>
          {(d, c) => (
            <>
              <Field label="사용" inline>
                <Switch checked={d.enable} onChange={(v) => c.set('enable', v)} label={d.enable ? '켜짐' : '꺼짐'} />
              </Field>
              <div className={d.enable ? '' : 'vu-dim'} aria-disabled={!d.enable}>
                <Field label="서버 이름" inline htmlFor="media-name">
                  <TextInput id="media-name" value={d.name} onChange={(e) => c.set('name', e.target.value)} />
                </Field>
                <Field
                  label="미디어 폴더"
                  hint="이 폴더 안의 영상·음악·사진을 TV 에 보여 줍니다."
                  inline
                  htmlFor="media-folder"
                  error={/[[\]]/.test(d.folder) ? "'[' 또는 ']' 가 들어간 폴더는 쓸 수 없습니다." : undefined}
                >
                  <Select id="media-folder" value={d.folder} onChange={(e) => c.set('folder', e.target.value)} options={folderOptions(folders, d.folder, '폴더를 고르세요')} />
                </Field>
              </div>
            </>
          )}
        </ConfigForm>
      </Section>
      <Section
        title="미디어 목록 (DB)"
        description="새 파일을 넣었는데 TV 에 안 보이면 목록을 다시 만드세요."
        actions={
          <ActionButton
            label="지금 갱신"
            method="media/db/update"
            done="미디어 목록 갱신을 시작했습니다."
            onDone={() => invalidate('media/db/show')}
          />
        }
      >
        <KeyValue
          items={[
            { k: '상태', v: <Status tone={dbm.tone}>{dbm.label}</Status> },
            { k: 'DB 폴더', v: <span className="mono">{db.data?.dbfolder ?? '—'}</span> },
            { k: '마지막 갱신', v: <span className="num">{db.data?.dbupdated_time ? formatDateTime(db.data.dbupdated_time) : '—'}</span> },
          ]}
        />
      </Section>
    </>
  )
}

function TorrentSection() {
  const status = useServiceStatus('torrent')
  const { folders } = useFolders()
  const lan = useRpc<{ ip?: string }>('network/interface/lan/info')
  const cfg = useServiceConfig<TorrentDraft>({
    key: 'torrent/config',
    service: 'torrent',
    invalidate: ['nas/user/show'],
    load: async () => {
      const [c, users] = await Promise.all([
        rpc<TorrentConfig>('torrent/config'),
        rpc<NasUser[]>('nas/user/show', { service: 'torrent' }).catch(() => [] as NasUser[]),
      ])
      const u = users?.[0] ?? null
      return {
        enable: c.enable,
        completed_and_clear: c.completed_and_clear,
        webport: c.webport,
        auth: !!u?.id,
        id: u?.id ?? '',
        password: u?.password ?? '',
        folder: u?.folder ?? '',
        user: u,
      }
    },
    save: async (d) => {
      await rpc('nas/user/add', {
        service: 'torrent',
        enable: d.user?.enable ?? true,
        id: d.auth ? d.id.trim() : '',
        password: d.auth ? d.password : '',
        permission: d.user?.permission ?? 'rw',
        folder: d.folder,
        slotid: 0,
      })
      await rpc('torrent/config', { enable: d.enable, completed_and_clear: d.completed_and_clear, webport: d.webport || 9091 })
    },
  })
  const webui = lan.data?.ip && cfg.original?.webport ? `http://${lan.data.ip}:${cfg.original.webport}` : null
  return (
    <Section title={<Term k="torrent">토렌트</Term>} description="공유기가 USB 디스크로 토렌트를 다운로드합니다. 다운로드한 파일은 다운로드 폴더에 쌓입니다." actions={<ServiceStatusMark status={status} />}>
      <ConfigForm
        cfg={cfg}
        confirm={(d, o) => (d.enable && !d.auth && o.auth ? '로그인을 끄면 집 안 누구나 토렌트 웹 화면에 들어와 다운로드를 추가·삭제할 수 있습니다.' : null)}
      >
        {(d, c) => (
          <>
            <Field label="사용" inline>
              <Switch checked={d.enable} onChange={(v) => c.set('enable', v)} label={d.enable ? '켜짐' : '꺼짐'} />
            </Field>
            <div className={d.enable ? '' : 'vu-dim'} aria-disabled={!d.enable}>
              <Field
                label="다운로드 폴더"
                inline
                htmlFor="tr-folder"
                error={d.enable && !d.folder ? '다운로드 폴더를 고르세요.' : /[[\]]/.test(d.folder) ? "'[' 또는 ']' 가 들어간 폴더는 쓸 수 없습니다." : undefined}
              >
                <Select id="tr-folder" value={d.folder} onChange={(e) => c.set('folder', e.target.value)} options={folderOptions(folders, d.folder, '폴더를 고르세요')} />
              </Field>
              <Field label="완료 목록 자동 삭제" hint="다운로드가 끝난 항목을 목록에서만 지웁니다. 파일은 남습니다." inline>
                <Switch checked={d.completed_and_clear} onChange={(v) => c.set('completed_and_clear', v)} label={d.completed_and_clear ? '사용' : '사용 안 함'} />
              </Field>
              <Field label={<>웹 화면 <Term k="port">포트</Term></>} hint="기본 9091" inline htmlFor="tr-port">
                <TextInput
                  id="tr-port"
                  inputMode="numeric"
                  className="num"
                  value={d.webport ? String(d.webport) : ''}
                  onChange={(e) => c.set('webport', parseInt(e.target.value.replace(/\D/g, ''), 10) || 0)}
                />
              </Field>
              <Field label="웹 화면 로그인" hint="토렌트 웹 화면에 들어갈 때 아이디·암호를 묻습니다." inline>
                <Switch checked={d.auth} onChange={(v) => c.set('auth', v)} label={d.auth ? '사용' : '사용 안 함'} />
              </Field>
              {d.auth && (
                <>
                  <Field label="아이디" inline htmlFor="tr-id">
                    <TextInput id="tr-id" autoComplete="off" value={d.id} onChange={(e) => c.set('id', e.target.value)} />
                  </Field>
                  <Field label="암호" inline htmlFor="tr-pw">
                    <SecretInput id="tr-pw" label="암호" value={d.password} onChange={(e) => c.set('password', e.target.value)} />
                  </Field>
                </>
              )}
              {webui && status === 'STARTED' && (
                <Field label="토렌트 웹 화면" hint="집 네트워크 안에서만 열립니다." inline>
                  <a href={webui} target="_blank" rel="noreferrer" className="num">
                    {webui}
                  </a>
                </Field>
              )}
            </div>
          </>
        )}
      </ConfigForm>
    </Section>
  )
}
