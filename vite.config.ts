import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.IPTIME_TARGET || 'http://192.168.0.1'
  const session = env.IPTIME_SESSION
  const proxy = {
    target,
    changeOrigin: true,
    secure: true,
    configure: (p: any) => {
      p.on('proxyReq', (req: any) => {
        req.setHeader('origin', target)
        req.setHeader('referer', `${target}/ui/`)
        if (session) req.setHeader('cookie', `efm_session_id=${session}`)
      })
    },
  }
  const mcp = {
    target: env.MCP_TARGET || 'http://localhost:8799',
    changeOrigin: true,
    configure: (p: any) => {
      p.on('proxyReq', (req: any) => {
        if (session) req.setHeader('cookie', `efm_session_id=${session}`)
      })
    },
  }
  return {
    plugins: [react()],
    server: { port: 5181, proxy: { '/cgi': proxy, '/captcha': proxy, '/mcp-admin': mcp, '/mcp': mcp } },
    build: { target: 'es2022', sourcemap: false, assetsDir: '_app' },
  }
})
