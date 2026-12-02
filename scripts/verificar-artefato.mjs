// Confere o site compilado da DEMONSTRAÇÃO: sem segredos, sem referências a serviços de produção ou de terceiros.
// Rodar: npm run build:demo && npm run verificar:artefato
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
const DIST = resolve(process.argv[2] || 'dist')
const listar = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? listar(p) : [p] })
const arquivos = listar(DIST).filter((f) => !/\.(png|jpg|ttf|woff2?)$/.test(f))
const padroes = {
  'Supabase de produção': /jpkmbxubifxzcekzsspt|\.supabase\.co/, 'chave publicável': /sb_publishable_/, JWT: /eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/, service_role: /service_role/,
  Brevo: /xkeysib-|api\.brevo\.com/, 'Google OAuth': /GOCSPX-|accounts\.google\.com/, Overpass: /overpass/i, Nominatim: /nominatim/i,
  'domínio de produção': /imperatriz\.voluen\.com\.br/, 'segredo genérico': /(secret|password|passwd|token)["']?\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}/i,
}
const erros = []
for (const f of arquivos) { const c = readFileSync(f, 'utf8'); for (const [n, re] of Object.entries(padroes)) if (re.test(c)) erros.push(`${n}: ${f.replace(DIST, '')}`) }
const html = readFileSync(join(DIST, 'index.html'), 'utf8')
if (!/connect-src 'self';/.test(html)) erros.push("CSP: connect-src deve ser só 'self'")
if (!/noindex/.test(html)) erros.push('falta noindex')
if (!existsSync(join(DIST, 'CNAME')) || readFileSync(join(DIST, 'CNAME'), 'utf8').trim() !== 'demo.voluen.com.br') erros.push('CNAME incorreto')
if (!arquivos.some((f) => f.endsWith('.js') && readFileSync(f, 'utf8').includes('SEM VÍNCULO OFICIAL COM A PREFEITURA'))) erros.push('faixa de demonstração ausente do código')
if (erros.length) { console.error('REPROVADO:\n - ' + erros.join('\n - ')); process.exit(1) }
console.log(`Artefato aprovado: ${arquivos.length} arquivos de texto verificados, nenhum segredo ou serviço externo.`)
