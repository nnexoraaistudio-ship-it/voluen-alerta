// Testes de aceitação da DEMONSTRAÇÃO em navegador real (Chromium via Playwright).
// Uso: npm run build:demo && node scripts/testar-demo-navegador.mjs [pasta-do-build] [pasta-de-saida]
// Serve o build localmente, bloqueia toda a rede que não seja local e registra tudo o que o site tentou acessar.
import { createRequire } from 'node:module'
import http from 'node:http'
import { readFileSync, existsSync, mkdirSync, writeFileSync, statSync, realpathSync } from 'node:fs'
import { join, extname, resolve, normalize, sep } from 'node:path'
import { execSync } from 'node:child_process'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const DIST = resolve(process.argv[2] || 'dist')
const DIST_REAL = realpathSync(DIST)
const SAIDA = resolve(process.argv[3] || '/tmp/testes-demo')
mkdirSync(SAIDA, { recursive: true })
const FAIXA = 'AMBIENTE DE DEMONSTRAÇÃO — DADOS FICTÍCIOS — SEM VÍNCULO OFICIAL COM A PREFEITURA.'
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.woff': 'font/woff', '.jpg': 'image/jpeg', '.txt': 'text/plain' }
const srv = http.createServer((q, r) => {
  // Só serve arquivos de dentro da pasta do build (bloqueia ../ e caminhos absolutos).
  const rawPath = (q.url || '/').split('?')[0] || '/'
  let reqPath = '/'
  try { reqPath = decodeURIComponent(rawPath) } catch { reqPath = '/' }
  let f = join(DIST_REAL, 'index.html')

  const temNulo = reqPath.includes('\0')
  const absoluto = /^([/\\]|[a-zA-Z]:[\\/])/.test(reqPath)
  const traversal = reqPath.split(/[\\/]+/).some((p) => p === '..')

  if (!temNulo && !absoluto && !traversal) {
    const candidato = resolve(DIST_REAL, '.' + sep + normalize(reqPath))
    if (existsSync(candidato)) {
      const real = realpathSync(candidato)
      if ((real === DIST_REAL || real.startsWith(DIST_REAL + sep)) && !statSync(real).isDirectory()) f = real
    }
  }
  r.writeHead(200, { 'content-type': TIPOS[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f))
}).listen(0)
const URL_BASE = `http://localhost:${srv.address().port}/`

const resultados = []
const T = async (nome, fn) => {
  try { const det = await fn(); resultados.push({ nome, ok: true, det: det || '' }); console.log('  ok   ' + nome + (det ? ' · ' + det : '')) }
  catch (e) { resultados.push({ nome, ok: false, det: String(e.message).split('\n')[0] }); console.log('  FALHOU ' + nome + ' · ' + String(e.message).split('\n')[0]) }
}
const igual = (a, b, m = '') => { if (a !== b) throw new Error(`${m} esperado ${b}, veio ${a}`) }
const verdade = (c, m) => { if (!c) throw new Error(m) }

const browser = await chromium.launch()
const hosts = new Map(); const geoChamadas = []; const csp = []
async function novaPagina(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, ...opts })
  await ctx.addInitScript(() => { window.__geo = 0; const orig = Object.getOwnPropertyDescriptor(Navigator.prototype, 'geolocation'); window.__geoOrig = !!orig })
  const p = await ctx.newPage()
  p.on('console', (m) => { const t = m.text(); if (/Content Security Policy/i.test(t)) csp.push(t.slice(0, 160)) })
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url()); hosts.set(u.host, (hosts.get(u.host) || 0) + 1)
    if (u.hostname === 'localhost') return r.continue()
    if (u.hostname === 'tile.openstreetmap.org') return r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64') })
    return r.abort()
  })
  return p
}
const ir = async (p, h) => { await p.goto(URL_BASE + '#' + h); await p.waitForTimeout(700) }
const texto = (p) => p.innerText('body')
const perfil = async (p, nome) => { await ir(p, '/equipe'); await p.evaluate(() => sessionStorage.removeItem('voluen-alerta-demo-v3-sessao')); await p.reload(); await p.waitForTimeout(500); await p.getByRole('button', { name: new RegExp(nome) }).click(); await p.waitForURL(/#\/painel/); await p.waitForTimeout(900) }
async function sair(p) { await p.evaluate(() => sessionStorage.clear()); await p.reload(); await p.waitForTimeout(300) }

const p = await novaPagina()
await ir(p, '/'); await p.evaluate(() => { localStorage.clear(); sessionStorage.clear() }); await p.reload(); await p.waitForTimeout(900)

console.log('\nIdentificação permanente')
for (const [nome, h] of [['início', '/'], ['mapa', '/mapa'], ['registrar', '/registrar'], ['acompanhar', '/acompanhar'], ['sobre', '/sobre'], ['privacidade', '/privacidade'], ['login da equipe', '/equipe']]) {
  await T(`faixa em ${nome}`, async () => { await ir(p, h); verdade((await texto(p)).includes(FAIXA), 'faixa ausente'); verdade(await p.locator('[role=alert]').first().isVisible(), 'faixa invisível') })
}
await T('faixa fica visível ao rolar a página', async () => { await ir(p, '/sobre'); await p.mouse.wheel(0, 1800); await p.waitForTimeout(300); const b = await p.locator('[role=alert]').first().boundingBox(); verdade(b && b.y <= 1, 'faixa saiu da tela') })
await T('título e robots', async () => { verdade((await p.title()).includes('DEMONSTRAÇÃO'), 'título'); const r = await p.evaluate(() => document.querySelector('meta[name=robots]')?.content); verdade(/noindex/.test(r), 'sem noindex') })

console.log('\nIndicadores coerentes (início, mapa, painel)')
await T('início: 132 avisos, 42 em andamento, 90 resolvidos', async () => { await ir(p, '/'); const t = (await texto(p)).replace(/\n/g, ' '); verdade(/AVISOS NO MAPA 132/.test(t) && /EM ANDAMENTO 42/.test(t) && /RESOLVIDOS 90/.test(t), t.slice(t.indexOf('AVISOS'), t.indexOf('AVISOS') + 120)) })
await T('mapa: 42 em aberto, 132 em "todas", filtros por situação somam', async () => {
  await ir(p, '/mapa'); igual((await texto(p)).match(/(\d+) no mapa/)[1], '42', 'abertas')
  await p.selectOption('#fst', 'todas'); await p.waitForTimeout(200); igual((await texto(p)).match(/(\d+) no mapa/)[1], '132', 'todas')
  let soma = 0; const esperado = { recebida: 14, em_analise: 16, encaminhada: 12, resolvida: 90 }
  for (const [k, v] of Object.entries(esperado)) { await p.selectOption('#fst', k); await p.waitForTimeout(150); const n = Number((await texto(p)).match(/(\d+) no mapa/)[1]); igual(n, v, k); soma += n }
  igual(soma, 132, 'soma'); return '14+16+12+90=132'
})
await perfil(p, 'Administrador')
await T('painel: 8 aguardando, 42 em aberto, 90 resolvidas, 68% das aprovadas', async () => {
  const t = (await texto(p)).replace(/\n/g, ' ')
  verdade(/Aguardando moderação 8/.test(t), 'aguardando'); verdade(/Em aberto 42/.test(t), 'aberto'); verdade(/Resolvidas 90 68% das aprovadas/.test(t), 'resolvidas'); verdade(/42 pontos em aberto/.test(t), 'mapa do painel')
})
await T('painel: mapa de calor e pontos críticos', async () => { await p.getByRole('button', { name: /Mapa de calor/ }).first().click(); await p.waitForTimeout(500); const t = await texto(p); verdade(/Pontos críticos/.test(t) && /avisos/.test(t), 'sem pontos'); verdade(/132 avisos conferidos/.test(t), 'calor 132'); await p.screenshot({ path: join(SAIDA, 'painel-mapa-de-calor.png') }); return (t.match(/(\d+) avisos\s+\d+ em aberto/) || [])[0] })
await T('ocorrências: filtros por situação batem (8/14/16/12/90/10) e total 150', async () => {
  await ir(p, '/painel/ocorrencias'); const cont = async () => (await p.locator('table tbody tr').count()) || (await p.locator('ul.md\\:hidden li').count())
  const esp = { moderacao: 8, recebida: 14, em_analise: 16, encaminhada: 12, resolvida: 90, recusada: 10 }; let soma = 0
  await p.setViewportSize({ width: 1280, height: 900 })
  const linhas = async () => await p.locator('tbody tr').count()
  igual(await linhas(), 150, 'total')
  for (const [k, v] of Object.entries(esp)) { await p.selectOption('select[aria-label=Situação]', k); await p.waitForTimeout(100); igual(await linhas(), v, k); soma += v }
  igual(soma, 150)
})
await T('ocorrências: filtros por tipo somam 150', async () => {
  await ir(p, '/painel/ocorrencias'); await p.selectOption('select[aria-label=Situação]', ''); await p.selectOption('select[aria-label=Tipo]', ''); const esp = { alagamento: 48, bueiro: 30, canal: 25, lixo: 20, escoamento: 18, outro: 9 }; let s = 0
  for (const [k, v] of Object.entries(esp)) { await p.selectOption('select[aria-label=Tipo]', k); await p.waitForTimeout(100); igual(await p.locator('tbody tr').count(), v, k); s += v }
  igual(s, 150)
})
await T('relatório anual: 150 avisos, 132 aprovadas, 42 em aberto, 10 recusadas, 8 em moderação', async () => {
  await ir(p, '/painel/relatorio'); await p.getByRole('button', { name: /Anual/i }).click(); await p.waitForTimeout(900)
  const t = (await texto(p)).replace(/\n/g, ' ')
  verdade(/Avisos recebidos 150/.test(t), 'recebidos ' + t.match(/Avisos recebidos \S+/)); verdade(/Aprovadas 132/.test(t), 'aprovadas'); verdade(/Em aberto 42/.test(t), 'abertas'); verdade(/Recusadas 10/.test(t), 'recusadas'); verdade(/Em moderação 8/.test(t), 'moderação'); verdade(/Resolvidas 90 \(68%\)/.test(t), 'taxa')
  await p.screenshot({ path: join(SAIDA, 'relatorio-anual.png'), fullPage: true })
})
await T('PDF: nome DEMO-, faixa e marca d\'água em todas as páginas, marca Voluen Alerta', async () => {
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByRole('button', { name: /Baixar relatório em PDF/ }).click()])
  const nome = dl.suggestedFilename(); verdade(/^DEMO-relatorio-anual-voluen-alerta-/.test(nome), nome)
  const arq = join(SAIDA, nome); await dl.saveAs(arq)
  const txt = execSync(`pdftotext -layout "${arq}" -`).toString()
  const paginas = txt.split('\f').filter((x) => x.trim()).length
  const comFaixa = txt.split('\f').filter((x) => x.includes('SEM VÍNCULO OFICIAL COM A PREFEITURA')).length
  igual(comFaixa, paginas, 'páginas com faixa'); verdade(/VOLUEN ALERTA/.test(txt), 'marca'); verdade(!/IMPERATRIZ EM ALERTA/i.test(txt), 'nome antigo'); verdade(/DEMONSTRAÇÃO/.test(txt), 'marca d\'água')
  execSync(`pdftoppm -r 50 -png -f 1 -l 2 "${arq}" "${join(SAIDA, 'pdf-pagina')}"`)
  return `${nome}, ${paginas} páginas`
})

console.log('\nFluxo completo: registro → moderação → mapa → protocolo → andamento')
await sair(p)
let protocolo = ''
await T('registro de ocorrência (5 passos) sem GPS e com foto ilustrativa', async () => {
  await ir(p, '/registrar'); verdade(!(await texto(p)).includes('Usar minha localização'), 'botão de GPS visível')
  await p.getByRole('button', { name: /Alagamento/ }).first().click(); await p.getByRole('button', { name: /Continuar/ }).click()
  await p.selectOption('#bairro', 'Centro'); await p.waitForTimeout(500); await p.selectOption('#rua', 'Av. Getúlio Vargas'); await p.waitForTimeout(300)
  await p.getByRole('button', { name: /Sim, é aqui/ }).click(); await p.getByRole('button', { name: /Continuar/ }).click()
  verdade(await p.locator('input[type=file]').count() === 0, 'campo de arquivo existe'); await p.getByRole('button', { name: /Anexar foto ilustrativa/ }).click(); await p.getByRole('button', { name: /Continuar/ }).click()
  await p.fill('#desc', 'Teste de aceitação da demonstração: rua alagada.'); await p.getByRole('button', { name: /Continuar/ }).click()
  await p.fill('#email', 'teste@demo.invalid'); await p.check('#aceite'); await p.getByRole('button', { name: /Enviar ocorrência/ }).click(); await p.waitForTimeout(1200)
  const t = await texto(p); protocolo = (t.match(/DEMO-\d{4}-\d{5}/) || [])[0]; verdade(protocolo, 'sem protocolo DEMO'); verdade(/E-MAIL SIMULADO · NADA FOI ENVIADO/i.test(t), 'sem e-mail simulado'); verdade(!/VA-\d{4}-/.test(t), 'protocolo VA')
  return protocolo
})
await T('acompanhamento por protocolo antes da moderação', async () => { await ir(p, '/acompanhar/' + protocolo); const t = await texto(p); verdade(t.includes(protocolo) && /moderação/i.test(t), 'protocolo não achou') })
await T('ocorrência nova não aparece no mapa antes de aprovada', async () => { await ir(p, '/mapa'); await p.selectOption('#fst', 'todas'); igual((await texto(p)).match(/(\d+) no mapa/)[1], '132') })
await perfil(p, 'Moderador')
await T('moderadora aprova (vai ao mapa) e recusa com motivo', async () => {
  await ir(p, '/painel/moderacao'); const cards = p.locator('button.card'); verdade((await cards.count()) === 9, 'esperava 9 na fila: ' + await cards.count())
  await p.getByText(protocolo).first().click(); await p.getByRole('button', { name: /Aprovar e publicar/ }).click(); await p.waitForTimeout(700)
  verdade(/Aprovada e publicada/.test(await texto(p)), 'sem confirmação'); await p.keyboard.press('Escape'); await p.waitForTimeout(200)
  await p.locator('button.card').first().click(); await p.getByRole('button', { name: /^Recusar$/ }).click(); await p.getByRole('button', { name: /Confirmar recusa/ }).click(); await p.waitForTimeout(700)
  verdade(/recusada/i.test(await texto(p)), 'sem recusa'); await p.keyboard.press('Escape')
})
await T('moderadora não vê opções de andamento nem a aba Equipe', async () => { await ir(p, '/painel/ocorrencias'); await p.locator('tbody tr', { hasText: protocolo }).first().click(); await p.waitForTimeout(300); const t = await texto(p); verdade(!/Atualizar andamento/.test(t), 'vê andamento'); verdade(!(await p.getByRole('link', { name: 'Equipe', exact: true }).count()), 'vê Equipe'); await p.keyboard.press('Escape') })
await perfil(p, 'Prefeitura')
await T('Prefeitura: sem aprovar/recusar, sem contato, sem Equipe', async () => {
  await ir(p, '/painel/moderacao'); const t = await texto(p); verdade(/só moderadores e administradores aprovam ou recusam/.test(t), 'aviso de permissão')
  await p.locator('button.card').first().click(); await p.waitForTimeout(300); const d = await texto(p)
  verdade(!(await p.getByRole('button', { name: /Aprovar e publicar|^Recusar$|Mostrar contato|Apagar dados de contato|Remover foto/ }).count()), 'botão proibido visível'); verdade(/Aguardando um moderador aprovar/.test(d), 'sem texto de espera'); await p.keyboard.press('Escape')
  verdade(!(await p.getByRole('link', { name: 'Equipe', exact: true }).count()), 'vê Equipe')
  await ir(p, '/painel/equipe'); await p.waitForTimeout(500) // acesso direto pela barra de endereços: a regra simulada do "banco" nega
  verdade(!(await texto(p)).includes('E-mails simulados'), 'viu caixa de e-mails')
})
await T('Prefeitura leva a ocorrência até resolvida; histórico e e-mails simulados', async () => {
  await ir(p, '/painel/ocorrencias'); await p.locator('tbody tr', { hasText: protocolo }).first().click(); await p.waitForTimeout(300)
  for (const [valor, msg] of [['em_analise', 'Vistoria marcada (teste).'], ['encaminhada', 'Enviado à equipe de obras (teste).'], ['resolvida', 'Serviço concluído (teste).']]) {
    await p.selectOption('#ns', valor); await p.fill('#nm', msg); await p.getByRole('button', { name: /Salvar atualização/ }).click(); await p.waitForTimeout(600)
    verdade(/E-mail simulado, nada enviado/.test(await texto(p)), 'sem e-mail simulado em ' + valor)
  }
  const t = await texto(p); for (const s of ['Em análise', 'Encaminhada', 'Resolvida']) verdade(t.includes(s), 'histórico sem ' + s); await p.keyboard.press('Escape')
})
await sair(p)
await T('acompanhamento pelo cidadão mostra o histórico completo e o recado', async () => { await ir(p, '/acompanhar/' + protocolo); const t = await texto(p); verdade(/Resolvida/.test(t) && /Serviço concluído \(teste\)/.test(t), 'sem recado final') })
await T('ocorrência resolvida aparece no mapa (133 no total, 91 resolvidas)', async () => { await ir(p, '/mapa'); await p.selectOption('#fst', 'todas'); igual((await texto(p)).match(/(\d+) no mapa/)[1], '133'); await p.selectOption('#fst', 'resolvida'); igual((await texto(p)).match(/(\d+) no mapa/)[1], '91') })
await perfil(p, 'Administrador')
await T('administrador: auditoria simulada e e-mails simulados', async () => {
  await ir(p, '/painel/equipe'); await p.waitForTimeout(500)
  await p.getByText(/Registro de ações sensíveis/).click(); await p.getByText(/E-mails simulados/).click(); await p.waitForTimeout(300)
  const t = await texto(p); verdade(/Viu o contato de um morador|Removeu uma foto/.test(t), 'sem auditoria'); verdade(new RegExp(`${protocolo}`).test(t) , 'e-mail do protocolo ausente na caixa'); verdade(!/Cadastrar pessoa da equipe/.test(t), 'cadastro com CPF visível'); await p.screenshot({ path: join(SAIDA, 'equipe-auditoria.png'), fullPage: true })
})
await T('administrador vê o contato fictício e a ação entra na auditoria', async () => {
  await ir(p, '/painel/ocorrencias'); const linha = p.locator('tbody tr', { hasText: 'DEMO-' }); const n = await linha.count()
  for (let i = 0; i < n; i++) { await linha.nth(i).click(); await p.waitForTimeout(150); const b = p.getByRole('button', { name: /Mostrar contato/ }); if (await b.count()) { await b.click(); await p.waitForTimeout(300); verdade(/demo\.invalid/.test(await texto(p)), 'contato não fictício'); return 'ok' } await p.keyboard.press('Escape') }
  throw new Error('nenhum contato encontrado')
})

console.log('\nRestauração e isolamento')
await T('restaurar base original (botão da faixa) volta aos 150 e apaga o protocolo de teste', async () => {
  p.once('dialog', (d) => d.accept()); await p.getByRole('button', { name: 'Restaurar base original' }).first().click(); await p.waitForTimeout(1500)
  await ir(p, '/acompanhar/' + protocolo); verdade(/não encontrado/i.test(await texto(p)), 'protocolo ainda existe')
  await ir(p, '/mapa'); await p.selectOption('#fst', 'todas'); igual((await texto(p)).match(/(\d+) no mapa/)[1], '132')
})
await T('rede: só o próprio site e os mapas do OpenStreetMap (imagens)', async () => { const h = [...hosts.keys()].filter((x) => !x.startsWith('localhost')); verdade(h.every((x) => x === 'tile.openstreetmap.org'), 'hosts: ' + h.join(', ')); return [...hosts.entries()].map(([k, v]) => `${k.replace(/:\d+/, '')}×${v}`).join(' ') })
await T('CSP bloqueia Supabase, Brevo, Overpass, Nominatim e Google', async () => {
  const alvos = ['https://jpkmbxubifxzcekzsspt.supabase.co/rest/v1/', 'https://api.brevo.com/v3/smtp/email', 'https://overpass-api.de/api/interpreter', 'https://nominatim.openstreetmap.org/search', 'https://accounts.google.com/o/oauth2/v2/auth']
  for (const u of alvos) { const r = await p.evaluate((x) => fetch(x, { mode: 'no-cors' }).then(() => 'passou', () => 'bloqueado'), u); igual(r, 'bloqueado', u) }
  const r = await p.evaluate(() => new Promise((ok) => { try { const w = new WebSocket('wss://jpkmbxubifxzcekzsspt.supabase.co/realtime/v1/websocket'); w.onerror = () => ok('bloqueado'); w.onopen = () => ok('passou') } catch { ok('bloqueado') } })); igual(r, 'bloqueado', 'websocket')
  verdade(csp.length >= 5, 'violações de CSP registradas: ' + csp.length); return csp.length + ' bloqueios registrados'
})
await T('geolocalização desativada (navigator.geolocation indefinido)', async () => { igual(await p.evaluate(() => typeof navigator.geolocation), 'undefined') })
await T('armazenamento só local e sem dados pessoais', async () => { const k = await p.evaluate(() => Object.keys(localStorage)); verdade(k.every((x) => /^voluen/.test(x)), k.join()) ; return k.join(', ') })

console.log('\nResponsividade')
for (const [nome, vp] of [['celular', { width: 390, height: 844 }], ['tablet', { width: 768, height: 1024 }], ['computador', { width: 1440, height: 900 }]]) {
  await T(`${nome} (${vp.width}px): sem rolagem lateral e faixa visível`, async () => {
    const q = await novaPagina({ viewport: vp, isMobile: vp.width < 600, hasTouch: vp.width < 800 })
    for (const [pag, h] of [['inicio', '/'], ['mapa', '/mapa'], ['registrar', '/registrar'], ['sobre', '/sobre'], ['login', '/equipe']]) {
      await ir(q, h); await q.waitForTimeout(500)
      const [w, iw] = await q.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]); verdade(w <= iw + 1, `${pag}: largura ${w} > ${iw}`)
      verdade((await texto(q)).includes(FAIXA), pag + ': sem faixa')
      await q.screenshot({ path: join(SAIDA, `${nome}-${pag}.png`) })
    }
    await perfil(q, 'Administrador'); for (const [pag, h] of [['painel', '/painel'], ['moderacao', '/painel/moderacao'], ['ocorrencias', '/painel/ocorrencias'], ['relatorio', '/painel/relatorio']]) {
      await ir(q, h); await q.waitForTimeout(600)
      const [w, iw] = await q.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]); verdade(w <= iw + 1, `${pag}: largura ${w} > ${iw}`)
      verdade((await texto(q)).includes(FAIXA), pag + ': sem faixa'); await q.screenshot({ path: join(SAIDA, `${nome}-${pag}.png`) })
    }
    await q.context().close()
  })
}

console.log('\nArtefato publicado')
await T('sem segredos nem referências operacionais ao Supabase/Brevo/Google/Overpass/Nominatim no build', async () => {
  const lista = execSync(`grep -rIl "" "${DIST}"`).toString().trim().split('\n'); const achados = []
  const padroes = { 'URL do Supabase de produção': /jpkmbxubifxzcekzsspt|\.supabase\.co/, 'chave publicável': /sb_publishable_/, 'JWT': /eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/, 'service_role': /service_role/, 'chave Brevo': /xkeysib-|api\.brevo\.com/, 'segredo Google': /GOCSPX-|accounts\.google\.com/, 'Overpass': /overpass/i, 'Nominatim': /nominatim/i, 'domínio de produção': /imperatriz\.voluen\.com\.br/, 'segredo genérico': /(secret|password|passwd|token)["']?\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}/i }
  for (const f of lista) { const c = readFileSync(f, 'utf8'); for (const [n, re] of Object.entries(padroes)) if (re.test(c)) achados.push(`${n} em ${f.replace(DIST, '')}`) }
  verdade(!achados.length, achados.join('; ')); return lista.length + ' arquivos verificados'
})
await T('CNAME e robots.txt da demonstração', async () => { igual(readFileSync(join(DIST, 'CNAME'), 'utf8').trim(), 'demo.voluen.com.br'); verdade(/Disallow: \//.test(readFileSync(join(DIST, 'robots.txt'), 'utf8')), 'robots') })

await browser.close(); srv.close()
const falhas = resultados.filter((r) => !r.ok)
writeFileSync(join(SAIDA, 'resultados.json'), JSON.stringify(resultados, null, 2))
console.log(`\n${resultados.length - falhas.length}/${resultados.length} testes passaram.`)
process.exit(falhas.length ? 1 : 0)
