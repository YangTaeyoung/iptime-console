import { createContext, Suspense, useContext, type ComponentType, type LazyExoticComponent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Skeleton } from './ui'

export interface TabDef {
  id: string
  label: string
  Component: LazyExoticComponent<ComponentType> | ComponentType
}

/** 탭 안에 들어간 페이지는 자기 머리글을 그리지 않는다. */
export const EmbedContext = createContext(false)
export const useEmbedded = () => useContext(EmbedContext)

/**
 * 여러 페이지를 한 머리글 아래 탭으로 묶는다. 선택한 탭은 ?tab= 에 남는다.
 */
export function makeTabbed(tabs: TabDef[], header: (tabs: React.ReactNode) => React.ReactNode) {
  return function Tabbed() {
    const [params, setParams] = useSearchParams()
    const current = tabs.find((t) => t.id === params.get('tab')) ?? tabs[0]
    const C = current.Component
    return (
      <>
        {header(
          <div className="page-tabs" role="tablist" aria-label="하위 화면">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={t.id === current.id}
                className="page-tab"
                onClick={() => setParams(t.id === tabs[0].id ? {} : { tab: t.id }, { replace: true })}
              >
                {t.label}
              </button>
            ))}
          </div>,
        )}
        <EmbedContext.Provider value={true}>
          <Suspense
            fallback={
              <div className="page">
                <Skeleton rows={6} />
              </div>
            }
          >
            <C key={current.id} />
          </Suspense>
        </EmbedContext.Provider>
      </>
    )
  }
}
