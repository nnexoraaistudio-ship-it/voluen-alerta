// MODO REAL: dados no Supabase (servidor em São Paulo).
// As regras de quem pode ver e mudar o quê estão no banco (supabase/schema.sql),
// não aqui. Mesmo que alguém mexa neste código, o banco recusa o que não é permitido.
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config'
import { cpfValido, emailDoCpf, soDigitos } from './cpf'

// flowType 'pkce': depois do login com Google/Apple o Supabase devolve um ?code= no endereço,
// que convive bem com o HashRouter (os endereços com #/...).
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true } })
const CHAVE_VOLTA = 'voluen-login-volta'
const BUCKET = 'fotos'
const urlFoto = (path) => (path ? sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : null)
const comFoto = (o) => ({ ...o, foto_url: urlFoto(o.foto_path), foto_url_2: urlFoto(o.foto_path_2) })
const COLUNAS_EQUIPE = 'id, protocolo, categoria, bairro, rua, referencia, lat, lng, descricao, foto_path, foto_path_2, status, motivo_recusa, consentimento_em, created_at, resolvida_em, tem_contato, teste, teste_em'
async function caminhosDasFotos(id) {
  let r = await sb.from('ocorrencias').select('foto_path, foto_path_2').eq('id', id).single()
  // Banco ainda sem a segunda foto (duas-fotos.sql não rodado): só a primeira.
  if (r.error) r = await sb.from('ocorrencias').select('foto_path').eq('id', id).single()
  return [r.data?.foto_path, r.data?.foto_path_2].filter(Boolean)
}
const checar = ({ data, error }) => { if (error) throw new Error(error.message); return data }

let perfil = null
let carregado = false
const ouvintes = new Set()
const nomeDoUsuario = (u) => u.user_metadata?.full_name || u.user_metadata?.name || u.user_metadata?.nome || null

async function carregarPerfil(user) {
  if (!user) { perfil = null } else {
    let { data, error } = await sb.from('perfis').select('id, nome, email, papel, cpf, trocar_senha').eq('id', user.id).maybeSingle()
    // Banco ainda sem as colunas de CPF (login-cpf.sql não rodado): segue com o básico.
    if (error) ({ data } = await sb.from('perfis').select('id, nome, email, papel').eq('id', user.id).maybeSingle())
    const nome = nomeDoUsuario(user)
    perfil = { id: user.id, email: user.email, papel: null, ...(data || {}) }
    // O nome que veio do Google/Apple vale mais que o e-mail repetido como nome.
    if (nome && (!perfil.nome || perfil.nome === perfil.email)) perfil.nome = nome
    if (!perfil.nome) perfil.nome = perfil.email
  }
  carregado = true
  ouvintes.forEach((f) => f(perfil))
}

// Volta da tela do Google/Apple: tira o ?code= (ou o erro) do endereço e leva a pessoa
// direto para onde ela estava quando tocou no botão.
let erroLogin = ''
const busca = new URLSearchParams(window.location.search)
if (busca.get('error_description') || busca.get('error')) {
  const msg = busca.get('error_description') || busca.get('error')
  erroLogin = /signup|sign up|not allowed/i.test(msg)
    ? 'Não foi possível criar sua conta agora. Tente de novo mais tarde.'
    : 'Não foi possível entrar. Tente de novo.'
}
function limparEndereco() {
  if (!window.location.search) return
  window.history.replaceState(null, '', window.location.pathname + window.location.hash)
}
function irParaVolta() {
  let volta = null
  try { volta = sessionStorage.getItem(CHAVE_VOLTA); sessionStorage.removeItem(CHAVE_VOLTA) } catch { /* nada */ }
  limparEndereco()
  if (volta && volta.startsWith('/')) window.location.hash = '#' + volta
}
if (erroLogin) { try { sessionStorage.removeItem(CHAVE_VOLTA) } catch { /* nada */ } limparEndereco() }

sb.auth.getSession().then(({ data }) => {
  if (data.session && busca.get('code')) irParaVolta()
  carregarPerfil(data.session?.user)
})
sb.auth.onAuthStateChange((e, s) => {
  if (e === 'SIGNED_IN' && busca.get('code')) irParaVolta()
  carregarPerfil(s?.user)
})

// Quais botões mostrar: o próprio Supabase diz quais provedores estão ligados.
// Assim os botões aparecem sozinhos quando o Google (ou a Apple) é ativado no painel do Supabase.
let provedoresCache = null
function lerProvedores() {
  if (!provedoresCache) {
    provedoresCache = fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } })
      .then((r) => (r.ok ? r.json() : {}))
      .then((j) => ({ google: !!j.external?.google, apple: !!j.external?.apple }))
      .catch(() => ({ google: false, apple: false }))
  }
  return provedoresCache
}

export const supabaseApi = {
  modo: 'real',
  async registrar(d, fotos) {
    // Até 2 fotos. Cada uma vai para a pasta de fotos; o registro guarda só o nome dos arquivos.
    const caminhos = []
    for (const f of [].concat(fotos || []).slice(0, 2)) {
      const caminho = `${crypto.randomUUID()}.jpg`
      checar(await sb.storage.from(BUCKET).upload(caminho, f.blob, { contentType: 'image/jpeg' }))
      caminhos.push(caminho)
    }
    const protocolo = checar(await sb.rpc('registrar_ocorrencia', {
      p_categoria: d.categoria, p_bairro: d.bairro, p_rua: d.rua, p_referencia: d.referencia || null,
      p_lat: d.lat, p_lng: d.lng, p_descricao: d.descricao, p_foto_path: caminhos[0] || null,
      p_contato_nome: d.contato_nome || null, p_contato_telefone: d.contato_telefone || null, p_contato_email: d.contato_email || null,
      // Só manda a segunda foto quando existe (assim o site continua funcionando mesmo antes do SQL novo).
      ...(caminhos[1] ? { p_foto_path_2: caminhos[1] } : {}),
    }))
    return { protocolo }
  },
  async listarPublicas() {
    return checar(await sb.from('ocorrencias_publicas').select('*').order('created_at', { ascending: false })).map(comFoto)
  },
  async consultarProtocolo(p) {
    const r = checar(await sb.rpc('consultar_protocolo', { p_protocolo: p.trim().toUpperCase() }))
    return r ? { ...comFoto(r), historico: r.historico || [] } : null
  },
  sessao: () => perfil,
  sessaoCarregada: () => carregado,
  aoMudarSessao(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn) },
  async entrar(email, senha) {
    checar(await sb.auth.signInWithPassword({ email, password: senha }))
  },
  async entrarCpf(cpf, senha) {
    if (!cpfValido(cpf)) throw new Error('CPF inválido. Confira os números.')
    const { error } = await sb.auth.signInWithPassword({ email: emailDoCpf(cpf), password: senha })
    if (error) throw new Error(/Invalid login/i.test(error.message) ? 'CPF ou senha incorretos.' : error.message)
  },
  async trocarSenha(nova) {
    checar(await sb.auth.updateUser({ password: nova }))
    checar(await sb.rpc('senha_trocada'))
    const { data } = await sb.auth.getUser()
    await carregarPerfil(data.user)
  },
  async criarMembro({ nome, cpf, papel, senha }) {
    return checar(await sb.rpc('criar_membro', { p_nome: nome, p_cpf: soDigitos(cpf), p_papel: papel, p_senha: senha }))
  },
  async redefinirSenha(uid, senha) { checar(await sb.rpc('redefinir_senha', { p_uid: uid, p_senha: senha })) },
  async sair() { await sb.auth.signOut() },
  provedores: lerProvedores,
  erroLogin: () => { const e = erroLogin; erroLogin = ''; return e },
  async entrarCom(provedor, volta) {
    try { sessionStorage.setItem(CHAVE_VOLTA, volta || '/') } catch { /* nada */ }
    checar(await sb.auth.signInWithOAuth({
      provider: provedor,
      options: { redirectTo: window.location.origin + window.location.pathname },
    }))
  },
  // Avisa o painel quando entra algo novo no histórico (ocorrência nova ou mudança de situação).
  // Precisa da tabela historico na publicação do Realtime (supabase/tempo-real.sql).
  aoMudarOcorrencias(fn) {
    const canal = sb.channel('painel-historico')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'historico' }, () => fn())
      .subscribe()
    return () => { sb.removeChannel(canal) }
  },
  async minhasOcorrencias() { return checar(await sb.rpc('minhas_ocorrencias')) || [] },
  // LGPD: o morador apaga a própria conta e os contatos deixados nas ocorrências dele.
  async apagarMinhaConta() {
    checar(await sb.rpc('apagar_minha_conta'))
    await sb.auth.signOut({ scope: 'local' })
  },
  async listarTodas() {
    return checar(await sb.from('ocorrencias').select(COLUNAS_EQUIPE).order('created_at', { ascending: false })).map(comFoto)
  },
  // Para o relatório: só situação e data de cada mudança (sem mensagens nem autor).
  async historicoResumo(ids) {
    const r = []
    for (let i = 0; i < ids.length; i += 150) {
      r.push(...checar(await sb.from('historico').select('ocorrencia_id, status, created_at').in('ocorrencia_id', ids.slice(i, i + 150))))
    }
    return r
  },
  async historico(id) {
    return checar(await sb.from('historico').select('*').eq('ocorrencia_id', id).order('created_at'))
  },
  async mudarStatus(id, status, mensagem, motivo) {
    // Aviso recusado não fica com foto guardada (LGPD: não manter o que não será usado).
    const fotos = status === 'recusada' ? await caminhosDasFotos(id) : []
    checar(await sb.rpc('mudar_status', { p_id: id, p_status: status, p_mensagem: mensagem || null, p_motivo: motivo || null }))
    if (fotos.length) {
      try {
        checar(await sb.storage.from(BUCKET).remove(fotos))
        checar(await sb.rpc('remover_foto', { p_id: id }))
      } catch { /* a recusa já valeu; a foto pode ser removida depois na tela da ocorrência */ }
    }
  },
  // qual: 1 ou 2 remove só aquela foto; sem número remove todas.
  async removerFoto(id, qual = 0) {
    const { data } = await sb.from('ocorrencias').select('foto_path, foto_path_2').eq('id', id).single()
    const caminhos = [qual === 0 || qual === 1 ? data?.foto_path : null, qual === 0 || qual === 2 ? data?.foto_path_2 : null].filter(Boolean)
    if (caminhos.length) checar(await sb.storage.from(BUCKET).remove(caminhos))
    // Com uma foto só, o banco ainda aceita a chamada antiga (sem p_qual).
    checar(await sb.rpc('remover_foto', qual ? { p_id: id, p_qual: qual } : { p_id: id }))
  },
  async marcarTeste(ids, teste) { return checar(await sb.rpc('marcar_teste', { p_ids: ids, p_teste: teste })) },
  async excluirTestes(ids) {
    const r = checar(await sb.rpc('excluir_testes', { p_ids: ids }))
    const fotos = r?.fotos || []
    if (fotos.length) { try { checar(await sb.storage.from(BUCKET).remove(fotos)) } catch { /* registros já excluídos; fotos soltas podem ser limpas depois */ } }
    return ids.length
  },
  async verContato(id) { return checar(await sb.rpc('ver_contato', { p_id: id })) },
  async apagarContato(id) { checar(await sb.rpc('apagar_contato', { p_id: id })) },
  async listarEquipe() {
    const r = await sb.from('perfis').select('id, nome, email, papel, cpf').not('papel', 'is', null).order('nome')
    if (!r.error) return r.data
    return checar(await sb.from('perfis').select('id, nome, email, papel').not('papel', 'is', null).order('nome'))
  },
  async acharPorEmail(email) {
    return checar(await sb.from('perfis').select('id, nome, email, papel').ilike('email', email.trim().replace(/[%_\\]/g, '\\$&')).limit(1).maybeSingle())
  },
  async listarAuditoria() { return checar(await sb.from('auditoria').select('id, quando, acao, alvo, papel').order('quando', { ascending: false }).limit(50)) },
  async mudarPapel(uid, papel) { checar(await sb.from('perfis').update({ papel }).eq('id', uid)) },
}
