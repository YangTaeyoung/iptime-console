import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export interface McpToken {
  id: string
  name: string
  client: string
  scope: 'read' | 'write'
  hint: string
  createdAt: string
  lastUsedAt: string | null
}

export interface McpStatus {
  endpoint: string
  routerConfigured: boolean
  routerLogin: string
}

export class AdminError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function admin<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/mcp-admin${path}`, {
    credentials: 'same-origin',
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  })
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new AdminError(res.status, body.error ?? `MCP 서버 오류 (HTTP ${res.status})`)
  return body as T
}

export function useMcpStatus() {
  return useQuery({ queryKey: ['mcp', 'status'], queryFn: () => admin<McpStatus>('/status'), retry: false, staleTime: 30_000 })
}

export function useMcpTokens() {
  return useQuery({
    queryKey: ['mcp', 'tokens'],
    queryFn: () => admin<{ tokens: McpToken[] }>('/tokens').then((r) => r.tokens),
    retry: false,
  })
}

export function useIssueToken() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { name: string; client: string; scope: 'read' | 'write' }) =>
      admin<McpToken & { token: string }>('/tokens', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['mcp', 'tokens'] }),
  })
}

export function useRevokeToken() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => admin<void>(`/tokens/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['mcp', 'tokens'] }),
  })
}
