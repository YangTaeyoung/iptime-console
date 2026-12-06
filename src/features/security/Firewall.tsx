import { Page } from '../../components/patterns'
import { Notice, Section } from '../../components/ui'
import { FirewallRules, useFirewall, useFirewallMax } from './FirewallRules'
import { Term } from '../../components/Term'

export default function Firewall() {
  const max = useFirewallMax()
  const fw = useFirewall()
  const hasBand = (fw.data ?? []).some((r) => r.type === 'band')

  return (
    <Page
      title="방화벽"
      description={<>기기별로 인터넷 사용을 시간대에 맞춰 막거나 허용합니다(<Term k="firewall">방화벽</Term>). 아이 기기의 밤 시간 인터넷 차단 같은 규칙을 여기서 만듭니다.</>}
    >
      <Section
        title="인터넷 사용 제한"
        description="대상 기기·방향·프로토콜·시간을 정해 막거나 허용합니다. 사이트 단위로 막으려면 사이트 차단 메뉴를 쓰세요."
        flush
      >
        <FirewallRules
          types={['net']}
          createType="net"
          prefillParam="new"
          max={max.data?.internet}
          emptyTitle="등록된 인터넷 사용 제한 규칙이 없습니다."
          emptyBody="규칙 추가를 누르고 대상 기기와 시간을 정하면 그 시간에 인터넷이 막힙니다."
        />
      </Section>

      {hasBand && (
        <Section
          title="WiFi 사용 차단"
          description="정한 시간에 WiFi 를 끄는 규칙입니다. 켜고 끄기·시간 수정·삭제만 할 수 있습니다."
          flush
        >
          <FirewallRules
            types={['band']}
            max={max.data?.wifi}
            emptyTitle="등록된 WiFi 사용 차단 규칙이 없습니다."
            emptyBody="기존 관리 화면에서 만든 규칙이 여기에 나타납니다."
            notice={<Notice tone="info">메시(EasyMesh)가 켜져 있으면 WiFi 사용 차단 규칙은 동작하지 않습니다.</Notice>}
          />
        </Section>
      )}
    </Page>
  )
}
