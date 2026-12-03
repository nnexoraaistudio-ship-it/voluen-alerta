// MODO DEMONSTRAÇÃO: tudo fica guardado no navegador (localStorage), nunca em servidor.
// Usado pelo ambiente de demonstração institucional (demo.voluen.com.br) e para testes locais.
// Os dados são 100% fictícios (ver demoDados.js). As permissões abaixo reproduzem as regras do banco
// de produção (supabase/schema.sql, função mudar_status) apenas para demonstrar o comportamento:
// elas NÃO são um mecanismo de segurança; a segurança real está no banco da versão de produção.
import { FLUXO, MOTIVOS_RECUSA } from './constants'
import { gerarBase, EQUIPE_DEMO, PREFIXO_PROTOCOLO } from './demoDados'

const CHAVE = 'voluen-alerta-demo-v3'
const VALIDADE_DIAS = 14 // depois disso a base é regerada, para os "últimos 6 meses" continuarem fazendo sentido
function semente() { return gerarBase(Date.now()) }
function ler() {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE))
    if (s && s.ocorrencias && s.versao === 3 && Date.now() - s.geradoEm < VALIDADE_DIAS * 86400000) return s
  } catch { /* sem armazenamento */ }
  const s = semente(); salvar(s); return s
}
function salvar(s) { try { localStorage.setItem(CHAVE, JSON.stringify(s)) } catch { /* cheio ou bloqueado */ } }
const publico = ({ contato_nome, contato_telefone, contato_email, ...resto }) => resto
const espera = (ms = 250) => new Promise((r) => setTimeout(r, ms))
let sessao = null
try { sessao = JSON.parse(sessionStorage.getItem(CHAVE + '-sessao')) } catch { /* nada */ }
const ouvintes = new Set()
let ultima = null

const mascarar = (e) => e.replace(/^(.).*(@.*)$/, '$1***$2')
const exigir = (papeis, msg) => { if (!papeis.includes(sessao?.papel || '')) throw new Error(msg) }
function auditar(s, acao, alvo) {
  s.auditoria.unshift({ id: 'aud-' + Date.now() + Math.random().toString(36).slice(2, 6), quando: new Date().toISOString(), acao, alvo, papel: sessao?.papel || 'sistema' })
}
// E-mails SIMULADOS: nada é enviado a ninguém. A mensagem só aparece na tela.
function simularEmail(s, o, assunto, corpo) {
  if (!o.contato_email) return null
  const n = { id: 'em-' + Date.now() + Math.random().toString(36).slice(2, 5), quando: new Date().toISOString(), para: mascarar(o.contato_email), assunto, corpo, protocolo: o.protocolo }
  s.notificacoes.unshift(n); s.notificacoes.length = Math.min(s.notificacoes.length, 30)
  ultima = n
  return n
}
const TEXTO_STATUS = { recebida: 'foi aprovada e publicada no mapa', em_analise: 'está em análise', encaminhada: 'foi encaminhada ao setor responsável', resolvida: 'foi resolvida', recusada: 'não foi publicada' }

export const demoApi = {
  modo: 'demo',
  async registrar(d, fotos) {
    await espera(500)
    const s = ler()
    const id = 'demo-' + Date.now()
    const agora = new Date().toISOString()
    const protocolo = `${PREFIXO_PROTOCOLO}-${new Date().getFullYear()}-${String(s.seq++).padStart(5, '0')}`
    const o = { id, protocolo, ...d, cidadao_id: null, foto_url: [].concat(fotos || [])[0]?.previa || null, foto_url_2: [].concat(fotos || [])[1]?.previa || null, status: 'moderacao', motivo_recusa: null, consentimento_em: agora, created_at: agora, resolvida_em: null }
    s.ocorrencias.unshift(o)
    s.historico.push({ id: id + '-h0', ocorrencia_id: id, status: 'moderacao', mensagem: null, created_at: agora })
    simularEmail(s, o, `Protocolo ${protocolo} recebido`, `Recebemos o seu aviso (${protocolo}). A equipe vai conferir as informações antes de publicar no mapa. Você receberá um aviso a cada mudança de situação.`)
    salvar(s)
    return { protocolo, email: ultima && ultima.protocolo === protocolo ? ultima : null }
  },
  async listarPublicas() {
    await espera()
    return ler().ocorrencias.filter((o) => ['recebida', 'em_analise', 'encaminhada', 'resolvida'].includes(o.status)).map(publico)
  },
  async consultarProtocolo(p) {
    await espera()
    const s = ler()
    const o = s.ocorrencias.find((x) => x.protocolo.toUpperCase() === p.trim().toUpperCase())
    if (!o) return null
    return { ...publico(o), historico: s.historico.filter((h) => h.ocorrencia_id === o.id).sort((a, b) => a.created_at.localeCompare(b.created_at)) }
  },
  // ----- equipe -----
  sessao: () => sessao,
  sessaoCarregada: () => true,
  aoMudarSessao(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn) },
  async entrar(email) {
    await espera()
    const u = ler().equipe.find((x) => x.email === email)
    if (!u) throw new Error('Usuário não encontrado.')
    sessao = u
    try { sessionStorage.setItem(CHAVE + '-sessao', JSON.stringify(u)) } catch { /* nada */ }
    ouvintes.forEach((f) => f(sessao))
    return u
  },
  // Sem login social na demonstração (não existe conexão com Google, Apple ou qualquer serviço externo).
  async provedores() { return { google: false, apple: false } },
  erroLogin: () => '',
  async entrarCom() { throw new Error('Login social não existe na demonstração.') },
  aoMudarOcorrencias(fn) {
    const f = (e) => { if (e.key === CHAVE) fn() }
    window.addEventListener('storage', f)
    return () => window.removeEventListener('storage', f)
  },
  async minhasOcorrencias() { return [] },
  async apagarMinhaConta() { await this.sair() },
  async entrarCpf() { throw new Error('Na demonstração, escolha um perfil acima.') },
  async trocarSenha() {},
  async criarMembro() { exigir(['admin'], 'Somente administradores gerenciam a equipe.'); throw new Error('Cadastro de pessoas está desligado na demonstração (não use dados pessoais reais).') },
  async redefinirSenha() { exigir(['admin'], 'Somente administradores gerenciam a equipe.') },
  async acharPorEmail(email) { return ler().equipe.find((u) => u.email.toLowerCase() === email.trim().toLowerCase()) || null },
  async sair() { sessao = null; try { sessionStorage.removeItem(CHAVE + '-sessao') } catch { /* nada */ } ouvintes.forEach((f) => f(null)) },
  async listarTodas() {
    await espera()
    exigir(['admin', 'moderador', 'prefeitura'], 'Entre no painel para ver as ocorrências.')
    return ler().ocorrencias.map(({ contato_nome, contato_telefone, contato_email, ...o }) => ({ ...o, tem_contato: !!(contato_nome || contato_telefone || contato_email) }))
  },
  async marcarTeste(ids, teste) {
    exigir(['admin', 'moderador'], 'Somente administradores e moderação marcam testes.')
    const s = ler(); let n = 0
    s.ocorrencias.forEach((o) => { if (ids.includes(o.id) && !!o.teste !== teste) { o.teste = teste; auditar(s, teste ? 'marcar_teste' : 'desmarcar_teste', o.protocolo); n++ } })
    salvar(s); return n
  },
  async excluirTestes(ids) {
    exigir(['admin'], 'Somente administradores excluem de vez.')
    const s = ler(); const q = new Set(ids)
    s.ocorrencias = s.ocorrencias.filter((o) => { const sai = q.has(o.id) && o.teste; if (sai) auditar(s, 'apagar_ocorrencia', o.protocolo); return !sai })
    salvar(s); return ids.length
  },
  async verContato(id) {
    exigir(['admin'], 'Somente administradores veem os dados de contato.')
    const s = ler()
    const o = s.ocorrencias.find((x) => x.id === id)
    auditar(s, 'ver_contato', o.protocolo); salvar(s)
    return { nome: o.contato_nome || null, telefone: o.contato_telefone || null, email: o.contato_email || null }
  },
  async historicoResumo(ids) {
    const q = new Set(ids)
    return ler().historico.filter((h) => q.has(h.ocorrencia_id)).map(({ ocorrencia_id, status, created_at }) => ({ ocorrencia_id, status, created_at }))
  },
  async historico(id) { return ler().historico.filter((h) => h.ocorrencia_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at)) },
  // Mesma regra de supabase/schema.sql (mudar_status): moderação só aprova ou recusa; depois, só a Prefeitura (ou admin) muda a situação.
  async mudarStatus(id, status, mensagem, motivo) {
    await espera()
    const s = ler()
    const o = s.ocorrencias.find((x) => x.id === id)
    if (!o) throw new Error('Ocorrência não encontrada.')
    if (o.status === 'moderacao') {
      exigir(['moderador', 'admin'], 'Sem permissão para moderar.')
      if (!['recebida', 'recusada'].includes(status)) throw new Error('Na moderação só é possível aprovar ou recusar.')
    } else {
      exigir(['prefeitura', 'admin'], 'Sem permissão para mudar a situação.')
      if (!FLUXO.includes(status)) throw new Error('Situação inválida.')
    }
    o.status = status
    if (status === 'recusada') o.motivo_recusa = motivo || MOTIVOS_RECUSA[0]
    if (status === 'resolvida') o.resolvida_em = new Date().toISOString()
    const texto = mensagem || (status === 'recusada' ? motivo : null)
    const email = simularEmail(s, o, `Ocorrência ${o.protocolo}: ${TEXTO_STATUS[status]}`, `Sua ocorrência ${o.protocolo} ${TEXTO_STATUS[status]}.${texto ? ' Recado da equipe: ' + texto : ''}`)
    if (status === 'resolvida' || status === 'recusada') Object.assign(o, { contato_nome: '', contato_telefone: '', contato_email: '' })
    s.historico.push({ id: id + '-' + Date.now(), ocorrencia_id: id, status, mensagem: texto, created_at: new Date().toISOString() })
    salvar(s)
    return email
  },
  async removerFoto(id, qual = 0) { exigir(['admin', 'moderador'], 'Sem permissão.'); const s = ler(); const o = s.ocorrencias.find((x) => x.id === id); if (qual !== 2) o.foto_url = null; if (qual !== 1) o.foto_url_2 = null; auditar(s, 'remover_foto', o.protocolo); salvar(s) },
  async apagarContato(id) { exigir(['admin', 'moderador'], 'Sem permissão.'); const s = ler(); const o = s.ocorrencias.find((x) => x.id === id); Object.assign(o, { contato_nome: '', contato_telefone: '', contato_email: '' }); auditar(s, 'apagar_contato', o.protocolo); salvar(s) },
  async listarEquipe() { exigir(['admin'], 'Somente administradores veem a equipe.'); return ler().equipe },
  async listarAuditoria() { exigir(['admin'], 'Somente administradores veem o registro.'); return ler().auditoria.slice(0, 50) },
  async mudarPapel(uid, papel) { exigir(['admin'], 'Somente administradores mudam funções.'); const s = ler(); s.equipe.find((u) => u.id === uid).papel = papel; auditar(s, 'mudar_papel', uid); salvar(s) },
  // Específicos da demonstração
  ultimaNotificacao: () => ultima,
  listarNotificacoes: () => ler().notificacoes,
  reiniciarDemo() {
    salvar(semente()); ultima = null
    try { localStorage.removeItem('voluen-meus-protocolos') } catch { /* nada */ }
  },
  equipeDemo: EQUIPE_DEMO,
}
