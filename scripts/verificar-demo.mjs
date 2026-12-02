// Verificação automática da base e das regras da DEMONSTRAÇÃO (sem navegador).
// Rodar: npm run verificar:demo
import assert from 'node:assert/strict'

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.localStorage = mem()
globalThis.sessionStorage = mem()
globalThis.window = { addEventListener() {}, removeEventListener() {} }

const { gerarBase, BAIRROS_DEMO, CATEGORIAS_QTD, SITUACOES_QTD } = await import('../src/lib/demoDados.js')
const { demoApi } = await import('../src/lib/demo.js')
const { calcular, periodo } = await import('../src/lib/relatorio.js')
const { pontosCriticos } = await import('../src/lib/calor.js')
const C = await import('../src/lib/conceitos.js')
const { CATEGORIAS, STATUS } = await import('../src/lib/constants.js')

let n = 0
const ok = async (nome, fn) => { await fn(); n++; console.log('  ok  ' + nome) }
const contar = (l, f) => l.reduce((m, o) => { const k = f(o); m[k] = (m[k] || 0) + 1; return m }, {})
const agora = Date.now()
const base = gerarBase(agora)
const oc = base.ocorrencias

console.log('Base fictícia')
await ok('150 ocorrências', () => assert.equal(oc.length, 150))
await ok('situações: 90 resolvidas, 42 em aberto (14/16/12), 8 em moderação, 10 recusadas', () => assert.deepEqual(contar(oc, (o) => o.status), SITUACOES_QTD))
await ok('seis categorias com as quantidades definidas', () => assert.deepEqual(contar(oc, (o) => o.categoria), CATEGORIAS_QTD))
await ok('15 bairros, cada um com a quantidade planejada', () => {
  const c = contar(oc, (o) => o.bairro)
  assert.equal(Object.keys(c).length, 15)
  for (const [b, { n: q }] of Object.entries(BAIRROS_DEMO)) assert.equal(c[b], q, b)
})
await ok('janela de seis meses (até 183 dias) e nada no futuro', () => {
  const ts = oc.map((o) => Date.parse(o.created_at))
  assert.ok(Math.max(...ts) <= agora); assert.ok(agora - Math.min(...ts) <= 184 * 86400000)
  assert.ok(agora - Math.min(...ts) >= 150 * 86400000, 'precisa usar quase toda a janela')
})
await ok('protocolos DEMO-AAAA-NNNNN únicos, em ordem cronológica', () => {
  const ps = oc.map((o) => o.protocolo)
  ps.forEach((p) => assert.match(p, /^DEMO-20\d\d-\d{5}$/))
  assert.equal(new Set(ps).size, 150)
  const porData = [...oc].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((o) => o.protocolo)
  assert.deepEqual(porData, [...ps].sort())
})
await ok('sem dados pessoais: contatos só fictícios e apagados nas encerradas', () => {
  oc.forEach((o) => {
    if (o.contato_email) assert.match(o.contato_email, /@demo\.invalid$/)
    if (o.contato_telefone) assert.equal(o.contato_telefone, '(00) 00000-0000')
    if (o.status === 'resolvida' || o.status === 'recusada') assert.ok(!o.contato_nome && !o.contato_telefone && !o.contato_email)
    if (o.status === 'recusada') assert.equal(o.foto_url, null)
  })
})
await ok('pontos dentro de Imperatriz e perto do centro da rua', () => oc.forEach((o) => { assert.ok(o.lat < -5.4 && o.lat > -5.7 && o.lng < -47.3 && o.lng > -47.6) }))
await ok('as 8 em moderação são as mais recentes', () => {
  const mod = oc.filter(C.pendente).map((o) => Date.parse(o.created_at))
  const outras = oc.filter((o) => !C.pendente(o)).map((o) => Date.parse(o.created_at))
  assert.ok(Math.min(...mod) > Math.max(...outras))
})

console.log('Coerência cronológica')
const ORDEM = ['moderacao', 'recebida', 'em_analise', 'encaminhada', 'resolvida']
await ok('histórico: ordem das etapas, datas crescentes, nada no futuro, fecha no status atual', () => {
  const porOc = {}
  base.historico.forEach((h) => (porOc[h.ocorrencia_id] ||= []).push(h))
  oc.forEach((o) => {
    const h = porOc[o.id]
    assert.equal(h[0].status, 'moderacao'); assert.equal(h[0].created_at, o.created_at)
    for (let i = 1; i < h.length; i++) assert.ok(h[i].created_at > h[i - 1].created_at, `${o.protocolo} etapa ${i}`)
    assert.ok(Date.parse(h.at(-1).created_at) <= agora, o.protocolo)
    assert.equal(h.at(-1).status, o.status, o.protocolo)
    if (o.status !== 'recusada') h.forEach((x, i) => assert.equal(x.status, ORDEM[i], o.protocolo))
    if (o.status === 'resolvida') assert.equal(o.resolvida_em, h.at(-1).created_at); else assert.equal(o.resolvida_em, null)
    if (o.status === 'recusada') assert.ok(o.motivo_recusa)
  })
})

console.log('Indicadores, filtros e relatórios (mesma lista, mesmos conceitos)')
const hist = base.historico.map(({ ocorrencia_id, status, created_at }) => ({ ocorrencia_id, status, created_at }))
const aprov = oc.filter(C.aprovada), abertas = oc.filter(C.aberta), res = oc.filter(C.resolvida)
await ok('aprovadas = 132 = abertas 42 + resolvidas 90; taxa = 90/132 (68%)', () => {
  assert.equal(aprov.length, 132); assert.equal(abertas.length + res.length, aprov.length)
  assert.equal(Math.round((res.length / aprov.length) * 100), 68)
})
await ok('mapa público mostra exatamente as 132 aprovadas (42 em aberto)', async () => {
  const pub = await demoApi.listarPublicas()
  assert.equal(pub.length, 132); assert.equal(pub.filter(C.aberta).length, 42)
  assert.ok(pub.every((o) => !('contato_email' in o)))
})
await ok('relatório de todo o período = painel (mesma taxa, mesmos totais)', () => {
  const p = { inicio: new Date(agora - 200 * 86400000), fim: new Date(agora + 86400000), tipo: 'ano', ano: new Date().getFullYear(), indice: 0, chave: 'tudo', rotulo: 'tudo' }
  const r = calcular(oc, hist, p, new Date(agora))
  assert.equal(r.total, 150); assert.equal(r.validas, 132); assert.equal(r.resolvidas, 90); assert.equal(r.emAberto, 42)
  assert.equal(r.recusadas, 10); assert.equal(r.moderacao, 8)
  assert.equal(r.tipos.reduce((a, t) => a + t.total, 0), 132)
  assert.equal(r.bairros.reduce((a, b) => a + b.total, 0), 132)
  assert.equal(Math.round(r.taxaResolucao * 100), 68)
})
await ok('soma dos meses = 150 (relatórios mensais)', () => {
  let soma = 0
  for (let m = 0; m < 9; m++) {
    const d = new Date(new Date(agora).getFullYear(), new Date(agora).getMonth() - m, 1)
    const p = periodo('mes', d.getFullYear(), d.getMonth())
    soma += calcular(oc, hist, p, new Date(agora)).total
  }
  assert.equal(soma, 150)
})
await ok('pontos críticos: existem aglomerados claros (o maior com 6 ou mais avisos)', () => {
  const g = pontosCriticos(aprov).filter((x) => x.total >= 2)
  console.log('      (' + g.length + ' aglomerados, maior com ' + g[0].total + ' avisos em ' + g[0].rua + ', ' + g[0].bairro + ')')
  assert.ok(g.length >= 3 && g[0].total >= 6)
})
await ok('categorias e status conhecidos', () => oc.forEach((o) => { assert.ok(CATEGORIAS[o.categoria]); assert.ok(STATUS[o.status]) }))

console.log('Permissões simuladas e fluxo completo')
const falha = async (fn, msg) => { await assert.rejects(fn, (e) => { assert.match(e.message, msg); return true }) }
const entrar = (email) => demoApi.entrar(email)
await entrar('moderacao@demo.invalid').then(async () => {
  const novo = await demoApi.registrar({ categoria: 'alagamento', bairro: 'Centro', rua: 'Av. Getúlio Vargas', referencia: '', lat: -5.5265, lng: -47.479, descricao: 'Teste do fluxo completo.', contato_nome: '', contato_telefone: '', contato_email: 'teste@demo.invalid' }, null)
  n++; console.log('  ok  registro gera protocolo ' + novo.protocolo + ' e e-mail simulado para ' + novo.email.para)
  assert.match(novo.protocolo, /^DEMO-/); assert.equal(demoApi.listarNotificacoes().length, 1)
  const todas = await demoApi.listarTodas()
  const o = todas.find((x) => x.protocolo === novo.protocolo)
  assert.equal(o.status, 'moderacao')
  assert.ok(!(await demoApi.listarPublicas()).some((x) => x.id === o.id)); n++; console.log('  ok  ocorrência nova NÃO aparece no mapa antes da moderação')
  await falha(() => demoApi.mudarStatus(o.id, 'resolvida'), /moderação só|Na moderação/); n++; console.log('  ok  moderador não pula etapas (só aprova ou recusa)')
  await demoApi.mudarStatus(o.id, 'recebida', 'Aprovada.')
  assert.ok((await demoApi.listarPublicas()).some((x) => x.id === o.id)); n++; console.log('  ok  aprovada -> publicada no mapa')
  await falha(() => demoApi.mudarStatus(o.id, 'em_analise'), /Sem permissão para mudar/); n++; console.log('  ok  moderador NÃO muda a situação depois de aprovada')
  await falha(() => demoApi.verContato(o.id), /administradores/); n++; console.log('  ok  moderador não vê contato')
  await demoApi.sair()
  await entrar('prefeitura@demo.invalid')
  const outra = todas.find((x) => x.status === 'moderacao' && x.id !== o.id)
  await falha(() => demoApi.mudarStatus(outra.id, 'recebida'), /Sem permissão para moderar/)
  await falha(() => demoApi.mudarStatus(outra.id, 'recusada', null, 'x'), /Sem permissão para moderar/)
  await falha(() => demoApi.removerFoto(outra.id), /Sem permissão/)
  await falha(() => demoApi.apagarContato(outra.id), /Sem permissão/)
  await falha(() => demoApi.verContato(outra.id), /administradores/)
  await falha(() => demoApi.listarEquipe(), /administradores/)
  await falha(() => demoApi.mudarPapel('u-mod', 'admin'), /administradores/)
  await falha(() => demoApi.listarAuditoria(), /administradores/)
  n++; console.log('  ok  Prefeitura NÃO aprova, recusa, remove foto, apaga contato, vê contato, gerencia equipe nem vê auditoria')
  for (const s of ['em_analise', 'encaminhada', 'resolvida']) await demoApi.mudarStatus(o.id, s, 'Recado de exemplo.')
  const fim = (await demoApi.consultarProtocolo(novo.protocolo))
  assert.equal(fim.status, 'resolvida'); assert.deepEqual(fim.historico.map((h) => h.status), ['moderacao', 'recebida', 'em_analise', 'encaminhada', 'resolvida'])
  assert.ok(demoApi.listarNotificacoes().length >= 5); n++; console.log('  ok  Prefeitura conduz até resolvida; protocolo mostra o histórico; e-mails simulados a cada etapa')
  await demoApi.sair()
  await entrar('admin@demo.invalid')
  const comContato = (await demoApi.listarTodas()).find((x) => x.tem_contato)
  await demoApi.verContato(comContato.id)
  assert.equal((await demoApi.listarAuditoria())[0].acao, 'ver_contato'); n++; console.log('  ok  administrador vê contato e a ação entra na auditoria simulada')
  await demoApi.sair()
  await falha(() => demoApi.listarTodas(), /Entre no painel/); n++; console.log('  ok  sem login não há acesso ao painel')
  demoApi.reiniciarDemo()
  await entrar('admin@demo.invalid')
  const depois = await demoApi.listarTodas()
  assert.equal(depois.length, 150); assert.equal(demoApi.listarNotificacoes().length, 0); assert.equal((await demoApi.listarAuditoria()).length, 8); n++; console.log('  ok  restauração volta exatamente à base de 150')
})
console.log(`\n${n} verificações passaram.`)
