import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { writeFileSync } from 'node:fs'

// BUILD DA DEMONSTRAÇÃO (VITE_MODO_DEMO=1): site separado, com dados fictícios, sem banco e sem serviços externos.
const DEMO = process.env.VITE_MODO_DEMO === '1'
const aqui = (p) => fileURLToPath(new URL(p, import.meta.url))

// Regras de segurança da página (Content Security Policy): o navegador só carrega
// scripts do próprio site e só conversa com os serviços listados aqui.
const SUPA = 'https://jpkmbxubifxzcekzsspt.supabase.co'
const CSP = (DEMO ? [
  // Demonstração: nenhuma conexão de rede além do próprio site. Só os mapas (imagens) do OpenStreetMap.
  "default-src 'self'",
  "script-src 'self'",
  // blob: só para a conversão de fotos HEIC (feita por um worker criado pelo próprio app).
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  'upgrade-insecure-requests',
] : [
  "default-src 'self'",
  "script-src 'self'",
  // blob: só para a conversão de fotos HEIC (feita por um worker criado pelo próprio app).
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  `img-src 'self' data: blob: https://tile.openstreetmap.org ${SUPA}`,
  `connect-src 'self' ${SUPA} wss://jpkmbxubifxzcekzsspt.supabase.co https://overpass-api.de https://overpass.kumi.systems https://overpass.private.coffee https://nominatim.openstreetmap.org`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'upgrade-insecure-requests',
]).join('; ')

const seguranca = {
  name: 'cabecalhos-de-seguranca',
  apply: 'build',
  transformIndexHtml: (html) => {
    const meta = `<meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />${DEMO ? '\n    <meta name="robots" content="noindex, nofollow, noarchive" />' : ''}`
    html = html.replace('<meta charset="UTF-8" />', meta)
    if (!DEMO) return html
    return html
      .replace(/https:\/\/imperatriz\.voluen\.com\.br/g, 'https://demo.voluen.com.br')
      .replace('<title>Voluen Alerta</title>', '<title>DEMONSTRAÇÃO · Voluen Alerta</title>')
      .replace(/(<meta property="og:title" content=")/, '$1DEMONSTRAÇÃO · ')
  },
}

// Só na demonstração: troca os módulos que falam com serviços de produção ou de terceiros por versões
// locais e fictícias. O código original deles NÃO entra no site da demonstração.
const isolamentoDemo = {
  name: 'isolamento-demo',
  enforce: 'pre',
  resolveId(origem) {
    if (!DEMO) return null
    if (/(^|\/)supabaseApi$/.test(origem)) return aqui('./src/lib/supabaseApi.demo.js')
    if (/(^|\/)endereco$/.test(origem)) return aqui('./src/lib/endereco.demo.js')
    if (origem === '@supabase/supabase-js') return aqui('./src/lib/supabaseApi.demo.js')
    return null
  },
  // robots.txt e CNAME próprios da demonstração (o CNAME do app real nunca vai para o site da demo).
  writeBundle(opcoes) {
    if (!DEMO) return
    const dir = opcoes.dir || 'dist'
    writeFileSync(`${dir}/robots.txt`, 'User-agent: *\nDisallow: /\n')
    writeFileSync(`${dir}/CNAME`, 'demo.voluen.com.br\n')
  },
}

// base './' faz o site funcionar em qualquer endereço (GitHub Pages incluído)
export default defineConfig({
  plugins: [isolamentoDemo, react(), seguranca],
  base: './',
})
