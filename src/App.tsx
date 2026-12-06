import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { SessionProvider, useSession } from './api/session'
import { RpcError, ERR_UNAUTHENTICATED } from './api/rpc'
import { Shell } from './components/Shell'
import { Toaster } from './components/toast'
import { lazy, Suspense } from 'react'
import { allPages, redirects } from './nav'
import Login from './features/login/Login'

const Home = lazy(() => import('./features/home/Home'))

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: true,
      retry: (count, err) => !(err instanceof RpcError && err.code === ERR_UNAUTHENTICATED) && count < 2,
    },
  },
})

function Gate() {
  const { state } = useSession()
  if (state.status === 'checking') return <div className="boot" aria-busy="true" />
  if (state.status === 'anonymous') return <Login />
  return (
    <Routes>
      <Route
        path="/home"
        element={
          <Suspense fallback={<div className="boot" aria-busy="true" />}>
            <Home />
          </Suspense>
        }
      />
      <Route
        path="*"
        element={
          <Shell>
            <Routes>
              {allPages.map(({ path, Component }) => (
                <Route key={path} path={path} element={<Component />} />
              ))}
              {redirects.map(([from, to]) => (
                <Route key={from} path={from} element={<Navigate to={to} replace />} />
              ))}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Shell>
        }
      />
    </Routes>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <SessionProvider>
          <Gate />
          <Toaster />
        </SessionProvider>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
