export const ERR_UNAUTHENTICATED = -31998
export const ERR_INSUFFICIENT_PARAMS = -31997
export const ERR_CONFLICT = -31996
export const ERR_METHOD_NOT_FOUND = -32601
export const ERR_INVALID_PARAMS = -32602

export class RpcError extends Error {
  readonly code: number
  readonly data: unknown
  readonly method: string

  constructor(method: string, code: number, message: string, data?: unknown) {
    super(message)
    this.name = 'RpcError'
    this.method = method
    this.code = code
    this.data = data
  }
}

type Listener = () => void
const unauthListeners = new Set<Listener>()

export function onUnauthenticated(fn: Listener): () => void {
  unauthListeners.add(fn)
  return () => unauthListeners.delete(fn)
}

interface RpcEnvelope<T> {
  result?: T
  error?: { code: number; message: string; data?: unknown }
}

export async function rpc<T = unknown>(method: string, params?: unknown, signal?: AbortSignal): Promise<T> {
  const body = params === undefined ? { method } : { method, params }
  const res = await fetch('/cgi/service.cgi', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body: JSON.stringify(body),
    credentials: 'same-origin',
    signal,
  })
  if (!res.ok) throw new RpcError(method, res.status, `공유기가 HTTP ${res.status} 로 응답했습니다.`)
  const text = await res.text()
  if (!text.trim()) throw new RpcError(method, -1, '공유기가 결과를 만들지 못하고 빈 응답을 보냈습니다. 잠시 뒤 다시 시도하세요.')
  let json: RpcEnvelope<T>
  try {
    json = JSON.parse(text)
  } catch {
    throw new RpcError(method, -1, '공유기 응답을 해석하지 못했습니다.')
  }
  if (json.error) {
    if (json.error.code === ERR_UNAUTHENTICATED) unauthListeners.forEach((fn) => fn())
    throw new RpcError(method, json.error.code, json.error.message, json.error.data)
  }
  return json.result as T
}

export function describeError(err: unknown): string {
  if (err instanceof RpcError) {
    switch (err.code) {
      case ERR_UNAUTHENTICATED:
        return '로그인이 만료되었습니다.'
      case ERR_INVALID_PARAMS:
        return `입력값을 공유기가 받아들이지 않았습니다${err.data ? ` (${String(err.data)})` : ''}.`
      case ERR_CONFLICT:
        return err.data === 'duplicated' ? '같은 항목이 이미 있습니다.' : `요청이 기존 설정과 충돌합니다${err.data ? ` (${String(err.data)})` : ''}.`
      case ERR_METHOD_NOT_FOUND:
        return '이 공유기에서 지원하지 않는 기능입니다.'
      default:
        return err.message || `오류 ${err.code}`
    }
  }
  if (err instanceof DOMException && err.name === 'TimeoutError') return '공유기가 제때 응답하지 않았습니다.'
  if (err instanceof DOMException && err.name === 'AbortError') return '요청이 취소되었습니다.'
  if (err instanceof TypeError) return '공유기에 연결하지 못했습니다. 네트워크를 확인하세요.'
  return err instanceof Error ? err.message : String(err)
}
