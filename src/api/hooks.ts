import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query'
import { rpc } from './rpc'

export function rpcKey(method: string, params?: unknown) {
  return params === undefined ? ['rpc', method] : ['rpc', method, params]
}

/** 조회 요청이 이 시간 안에 끝나지 않으면 끊고 다시 시도한다. */
const READ_TIMEOUT_MS = 12_000

type Opts<T> = Omit<UseQueryOptions<T, Error, T, readonly unknown[]>, 'queryKey' | 'queryFn'> & {
  /** 기본 READ_TIMEOUT_MS 대신 쓸 제한 시간 */
  timeoutMs?: number
}

export function useRpc<T>(method: string, params?: unknown, opts?: Opts<T>) {
  const { timeoutMs = READ_TIMEOUT_MS, ...rest } = opts ?? {}
  return useQuery<T, Error, T, readonly unknown[]>({
    queryKey: rpcKey(method, params),
    queryFn: ({ signal }) => rpc<T>(method, params, AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])),
    ...rest,
  })
}

export interface WriteOptions {
  /** 성공 후 다시 불러올 조회 메서드 */
  invalidate?: string[]
}

export function useRpcWrite<P = unknown, R = unknown>(method: string, options: WriteOptions = {}) {
  const qc = useQueryClient()
  return useMutation<R, Error, P>({
    mutationFn: (params: P) => rpc<R>(method, params),
    onSuccess: () => {
      for (const m of options.invalidate ?? []) qc.invalidateQueries({ queryKey: ['rpc', m] })
    },
  })
}
