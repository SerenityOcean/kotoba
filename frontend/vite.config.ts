import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * 导 PDF 用的 pdf.js 要读 Adobe 的 CMap（日文字体常用）。它们在 pdfjs-dist/cmaps 里，
 * 一百多个小文件：开发时直接从那里给，打包时原样拷到 dist/pdfjs/cmaps/。只有导 PDF 时才会被取。
 */
function pdfCmaps(): Plugin {
  const dir = fileURLToPath(new URL('./node_modules/pdfjs-dist/cmaps/', import.meta.url))
  const valid = (name: string) => /^[\w.-]+\.bcmap$/.test(name)
  return {
    name: 'pdfjs-cmaps',
    configureServer(server) {
      server.middlewares.use('/pdfjs/cmaps/', (req, res, next) => {
        const name = (req.url ?? '').split('?')[0].replace(/^\//, '')
        if (!valid(name)) return next()
        try {
          res.setHeader('Content-Type', 'application/octet-stream')
          res.end(readFileSync(dir + name))
        } catch {
          next()
        }
      })
    },
    generateBundle() {
      for (const name of readdirSync(dir)) {
        if (valid(name)) {
          this.emitFile({ type: 'asset', fileName: `pdfjs/cmaps/${name}`, source: readFileSync(dir + name) })
        }
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfCmaps()],
  server: {
    proxy: {
      // 另起一个后端（比如别的端口上带着不同配置）时用 API_TARGET 指过去
      '/api': process.env.API_TARGET ?? 'http://localhost:8080',
    },
  },
})
