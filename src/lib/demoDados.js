// DADOS 100% FICTÍCIOS da demonstração institucional (demo.voluen.com.br).
// Nada aqui vem do banco de produção. Todos os nomes, contatos e registros são inventados.
// O gerador é determinístico: a mesma "semente" sempre produz a mesma base.
//
// Base: 150 ocorrências, 15 bairros, 6 categorias, 6 meses até a data de geração.
//   90 resolvidas · 42 em aberto (14 recebidas, 16 em análise, 12 encaminhadas)
//   8 aguardando moderação · 10 recusadas
import { MOTIVOS_RECUSA } from './constants'

export const PREFIXO_PROTOCOLO = 'DEMO'

// Bairro -> centro aproximado, número de ocorrências e ruas (o desenho das ruas é ilustrativo).
export const BAIRROS_DEMO = {
  Bacuri: { c: [-5.5405, -47.478], n: 18, ruas: ['Rua Ceará', 'Rua Pernambuco', 'Rua Maranhão', 'Rua Piauí'] },
  'Parque Anhanguera': { c: [-5.545, -47.465], n: 16, ruas: ['Rua do Canal', 'Rua São Francisco', 'Rua Rio Grande', 'Rua das Palmeiras'] },
  Centro: { c: [-5.5265, -47.479], n: 14, ruas: ['Av. Getúlio Vargas', 'Rua Godofredo Viana', 'Rua Simplício Moreira', 'Rua Coronel Manoel Bandeira'] },
  'Vila Lobão': { c: [-5.53, -47.458], n: 12, ruas: ['Rua Principal', 'Rua Duque de Caxias', 'Rua Boa Esperança', 'Travessa do Ponto'] },
  Juçara: { c: [-5.534, -47.474], n: 11, ruas: ['Rua Paraíba', 'Rua Amazonas', 'Rua Bahia', 'Rua da Praça'] },
  'Santa Rita': { c: [-5.505, -47.47], n: 10, ruas: ['Rua Benedito Leite', 'Rua Santa Rita', 'Rua do Riacho', 'Rua Projetada 1'] },
  'Beira Rio': { c: [-5.523, -47.4865], n: 9, ruas: ['Av. Beira Rio', 'Rua da Orla', 'Rua do Porto', 'Travessa Beira Rio'] },
  Mercadinho: { c: [-5.518, -47.476], n: 9, ruas: ['Rua 15 de Novembro', 'Travessa do Mercado', 'Rua do Comércio', 'Rua das Flores'] },
  'Nova Imperatriz': { c: [-5.515, -47.465], n: 9, ruas: ['Rua Barão do Rio Branco', 'Rua Manaus', 'Rua Belém', 'Rua Nova'] },
  'Vila Redenção': { c: [-5.555, -47.455], n: 8, ruas: ['Rua Santa Luzia', 'Rua São Pedro', 'Rua Redenção', 'Rua do Campo'] },
  'Bom Sucesso': { c: [-5.5, -47.45], n: 7, ruas: ['Av. Pedro Neiva de Santana', 'Rua Bom Sucesso', 'Rua Sete', 'Rua Oito'] },
  'Vila Nova': { c: [-5.548, -47.48], n: 7, ruas: ['Rua Tocantins', 'Rua Vila Nova', 'Rua Goiás', 'Rua do Capivara'] },
  Cafeteira: { c: [-5.556, -47.472], n: 7, ruas: ['Rua Projetada 3', 'Rua Cafeteira', 'Rua Nove', 'Rua Dez'] },
  'São José do Egito': { c: [-5.52, -47.445], n: 7, ruas: ['Rua da Feira', 'Rua São José', 'Rua Egito', 'Rua Quatro'] },
  'Santa Inês': { c: [-5.508, -47.48], n: 6, ruas: ['Rua Rui Barbosa', 'Rua Santa Inês', 'Rua Três', 'Rua Cinco'] },
}

// Distância (em graus) entre o centro do bairro e o centro de cada uma das 4 ruas.
const DESLOCAMENTO = [[0, 0], [0.0035, 0.002], [-0.003, 0.0035], [0.001, -0.0045]]
export const centroDaRua = (bairro, i) => {
  const { c } = BAIRROS_DEMO[bairro]
  const [a, b] = DESLOCAMENTO[i]
  return [c[0] + a, c[1] + b]
}

// Desenho ilustrativo da rua: uma linha curta passando pelo centro dela.
export function linhasDaRua(bairro, i) {
  const [lat, lng] = centroDaRua(bairro, i)
  return i % 2 === 0
    ? [[[lat - 0.0004, lng - 0.0025], [lat, lng], [lat + 0.0003, lng + 0.0025]]]
    : [[[lat - 0.0025, lng - 0.0003], [lat, lng], [lat + 0.0025, lng + 0.0004]]]
}

export const CATEGORIAS_QTD = { alagamento: 48, bueiro: 30, canal: 25, lixo: 20, escoamento: 18, outro: 9 }
export const SITUACOES_QTD = { resolvida: 90, recebida: 14, em_analise: 16, encaminhada: 12, moderacao: 8, recusada: 10 }

// Foto ilustrativa (desenho, não é fotografia de lugar nenhum). Única "foto" aceita na demonstração.
const FOTO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFE6F7"/><stop offset="1" stop-color="#F3F6FA"/></linearGradient></defs><rect width="640" height="400" fill="url(#c)"/><rect y="250" width="640" height="150" fill="#9DB3CC"/><path d="M0 285 Q160 262 320 285 T640 285 V400 H0Z" fill="#2BB3E6" opacity=".55"/><path d="M0 325 Q160 302 320 325 T640 325 V400 H0Z" fill="#0B4DA2" opacity=".45"/><rect x="60" y="150" width="120" height="105" fill="#E2E8F0"/><rect x="230" y="130" width="150" height="125" fill="#CBD5E1"/><rect x="440" y="160" width="110" height="95" fill="#E2E8F0"/><text x="320" y="60" text-anchor="middle" font-family="Arial,sans-serif" font-size="26" font-weight="700" fill="#072B5A">FOTO ILUSTRATIVA</text><text x="320" y="92" text-anchor="middle" font-family="Arial,sans-serif" font-size="18" fill="#072B5A">DEMONSTRAÇÃO · DADOS FICTÍCIOS</text></svg>`
export const FOTO_ILUSTRATIVA = 'data:image/svg+xml;utf8,' + encodeURIComponent(FOTO_SVG)

const DESCRICOES = {
  alagamento: ['Rua alagada depois da chuva, água na altura do joelho.', 'A esquina alaga toda vez que chove forte e o trânsito para.', 'Água entrando nas calçadas e na entrada das casas.', 'Ponto de alagamento recorrente, já aconteceu outras vezes neste período.'],
  bueiro: ['Bueiro entupido, água empoçada há dois dias.', 'Boca de lobo sem grade, com risco de queda.', 'Bueiro cheio de areia e folhas, a água não escoa.', 'Tampa quebrada na calçada, a água volta para a rua.'],
  canal: ['O canal transbordou e a água chegou perto das casas.', 'Riacho muito cheio, encostando nas casas da margem.', 'Canal com água acima do normal depois da chuva da madrugada.', 'Margem do riacho cedendo, risco para quem passa.'],
  lixo: ['Lixo e entulho dentro do canal, a água não passa.', 'Entulho de obra jogado na margem do riacho.', 'Sacos de lixo acumulados na boca do bueiro.', 'Galhos e lixo bloqueando a passagem da água.'],
  escoamento: ['Rua sem saída de água, vira lagoa quando chove.', 'Água parada desde a última chuva, mosquitos no local.', 'Rua de terra sem escoamento, carros atolam.', 'Poça grande que não seca, o escoamento não funciona.'],
  outro: ['Água minando do chão perto do poste.', 'Buraco com água acumulada no meio da pista.', 'Calçada afundando perto da rede de drenagem.', 'Cheiro forte vindo da rede pluvial.'],
}
const REFERENCIAS = ['', '', 'Em frente à escola', 'Perto da praça', 'Esquina do mercado', 'Ao lado do posto de saúde', 'Perto da ponte', 'Atrás da igreja']
const MSG = {
  recebida: null,
  em_analise: ['Equipe fará vistoria no local (mensagem de exemplo).', 'Em análise pela equipe técnica (mensagem de exemplo).'],
  encaminhada: ['Caso encaminhado ao setor responsável (mensagem de exemplo).', 'Serviço programado pela equipe de obras (mensagem de exemplo).'],
  resolvida: ['Serviço concluído (mensagem de exemplo).', 'Limpeza realizada e local liberado (mensagem de exemplo).'],
}

const DIA = 86400000
const H = 3600000

function prng(semente) {
  let a = semente >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const embaralhar = (lista, r) => {
  const l = [...lista]
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]] }
  return l
}

export const EQUIPE_DEMO = [
  { id: 'u-admin', nome: 'Administrador (exemplo)', email: 'admin@demo.invalid', papel: 'admin' },
  { id: 'u-mod', nome: 'Moderadora (exemplo)', email: 'moderacao@demo.invalid', papel: 'moderador' },
  { id: 'u-pref', nome: 'Prefeitura (exemplo)', email: 'prefeitura@demo.invalid', papel: 'prefeitura' },
]

export function gerarBase(agora = Date.now()) {
  const r = prng(20261202)
  const escolher = (l) => l[Math.floor(r() * l.length)]

  // 1. Um "espaço" para cada ocorrência: bairro e rua. A primeira rua de cada bairro concentra metade dos registros.
  const espacos = []
  Object.entries(BAIRROS_DEMO).forEach(([bairro, { n }]) => {
    for (let i = 0; i < n; i++) espacos.push({ bairro, rua: i < Math.ceil(n / 2) ? 0 : 1 + (i % 3), principal: i < Math.ceil(n / 2) })
  })

  // 2. Categorias: as ruas principais dos bairros maiores concentram os alagamentos (pontos críticos).
  const sobra = { ...CATEGORIAS_QTD }
  espacos.forEach((e) => { if (e.principal && sobra.alagamento > 0 && r() < 0.8) { e.categoria = 'alagamento'; sobra.alagamento-- } })
  const restantes = embaralhar(Object.entries(sobra).flatMap(([k, q]) => Array(q).fill(k)), r)
  espacos.forEach((e) => { if (!e.categoria) e.categoria = restantes.pop() })

  // 3. Situações. As 8 aguardando moderação são as mais recentes; as em aberto tendem a ser as mais novas.
  const ordem = embaralhar(espacos.map((_, i) => i), r)
  const moderacao = new Set(ordem.slice(0, SITUACOES_QTD.moderacao))
  const demais = ordem.slice(SITUACOES_QTD.moderacao)

  // Datas: 6 meses, com mais registros nos meses recentes (início do período de chuvas).
  const pesos = [0.7, 0.8, 1.0, 1.2, 1.5, 1.8]
  const total = pesos.reduce((a, b) => a + b, 0)
  // Quantos dias atrás (3 a 183): primeiro sorteia o bloco de ~30 dias (0 = o mais antigo), depois o dia dentro dele.
  const diaAleatorio = () => {
    let x = r() * total, b = 0
    while (b < pesos.length - 1 && x > pesos[b]) { x -= pesos[b]; b++ }
    return Math.max(3, 183 - (b * 30.5 + r() * 30.5))
  }
  const criado = new Array(espacos.length)
  demais.forEach((i) => { criado[i] = agora - diaAleatorio() * DIA - Math.floor(r() * 16) * H - Math.floor(r() * 60) * 60000 })
  moderacao.forEach((i) => { criado[i] = agora - (0.1 + r() * 2.6) * DIA })

  const maisNovasPrimeiro = [...demais].sort((a, b) => criado[b] - criado[a])
  const candidatas = embaralhar(maisNovasPrimeiro.slice(0, 64), r)
  const abertas = candidatas.slice(0, 42).sort((a, b) => criado[a] - criado[b]) // da mais antiga para a mais nova
  const resto = embaralhar(demais.filter((i) => !abertas.includes(i)), r)
  const status = new Array(espacos.length)
  moderacao.forEach((i) => { status[i] = 'moderacao' })
  abertas.forEach((i, k) => { status[i] = k < 12 ? 'encaminhada' : k < 28 ? 'em_analise' : 'recebida' })
  resto.forEach((i, k) => { status[i] = k < SITUACOES_QTD.recusada ? 'recusada' : 'resolvida' })

  // 4. Protocolos em ordem cronológica.
  const cronologica = espacos.map((_, i) => i).sort((a, b) => criado[a] - criado[b])
  const seq = new Array(espacos.length)
  cronologica.forEach((i, k) => { seq[i] = k + 1 })

  const ocorrencias = []
  const historico = []
  espacos.forEach((e, i) => {
    const [clat, clng] = centroDaRua(e.bairro, e.rua)
    const t0 = criado[i]
    const idade = agora - t0
    const st = status[i]
    const protocolo = `${PREFIXO_PROTOCOLO}-${new Date(t0).getFullYear()}-${String(seq[i]).padStart(5, '0')}`
    const id = `demo-${String(seq[i]).padStart(3, '0')}`
    // Cada etapa acontece depois da anterior e nunca no futuro: o tempo de cada etapa é limitado a uma fração da idade.
    const atraso = [(1 + r() * 5) * H, (4 + r() * 40) * H, (6 + r() * 30) * H, (1 + r() * 8) * DIA]
    const fracao = [0.12, 0.3, 0.5, 0.85]
    let t = t0
    const etapa = (k) => { t = Math.max(t + 60000, t0 + Math.min(atraso.slice(0, k + 1).reduce((a, b) => a + b, 0), idade * fracao[k])); return t }
    const h = (s, quando, mensagem = null) => historico.push({ id: `${id}-${s}`, ocorrencia_id: id, status: s, mensagem, created_at: new Date(quando).toISOString() })
    const aberta = ['recebida', 'em_analise', 'encaminhada'].includes(st)
    let resolvidaEm = null
    let motivo = null
    h('moderacao', t0)
    if (st === 'recusada') { motivo = escolher(MOTIVOS_RECUSA); h('recusada', Math.max(t0 + 3600000, t0 + Math.min(r() * DIA, idade * 0.3)), motivo) }
    if (['recebida', 'em_analise', 'encaminhada', 'resolvida'].includes(st)) h('recebida', etapa(0))
    if (['em_analise', 'encaminhada', 'resolvida'].includes(st)) h('em_analise', etapa(1), escolher(MSG.em_analise))
    if (['encaminhada', 'resolvida'].includes(st)) h('encaminhada', etapa(2), escolher(MSG.encaminhada))
    if (st === 'resolvida') { resolvidaEm = etapa(3); h('resolvida', resolvidaEm, escolher(MSG.resolvida)) }

    const comContato = (aberta || st === 'moderacao') && r() < 0.35 // contato fictício; é apagado quando a ocorrência é encerrada
    const comFoto = st !== 'recusada' && ['alagamento', 'canal', 'lixo'].includes(e.categoria) && r() < 0.45
    ocorrencias.push({
      id, protocolo, categoria: e.categoria, bairro: e.bairro, rua: BAIRROS_DEMO[e.bairro].ruas[e.rua],
      referencia: escolher(REFERENCIAS), descricao: escolher(DESCRICOES[e.categoria]),
      lat: clat + (r() - 0.5) * 0.0012, lng: clng + (r() - 0.5) * 0.0012,
      foto_url: comFoto ? FOTO_ILUSTRATIVA : null,
      contato_nome: comContato ? `Contato fictício ${seq[i]}` : '', contato_telefone: comContato ? '(00) 00000-0000' : '', contato_email: comContato ? `contato${seq[i]}@demo.invalid` : '',
      status: st, motivo_recusa: motivo, consentimento_em: new Date(t0).toISOString(), created_at: new Date(t0).toISOString(),
      resolvida_em: resolvidaEm ? new Date(resolvidaEm).toISOString() : null,
    })
  })
  ocorrencias.sort((a, b) => b.created_at.localeCompare(a.created_at))
  historico.sort((a, b) => a.created_at.localeCompare(b.created_at))

  // 5. Registro de auditoria fictício (ações sensíveis da equipe).
  const acoes = [['ver_contato', 'admin'], ['remover_foto', 'moderador'], ['apagar_contato', 'moderador'], ['ver_contato', 'admin'], ['mudar_papel', 'admin'], ['remover_foto', 'moderador'], ['apagar_contato', 'moderador'], ['ver_contato', 'admin']]
  const auditoria = acoes.map(([acao, papel], k) => ({ id: `aud-${k}`, quando: new Date(agora - (k * 2.4 + 0.5) * DIA).toISOString(), acao, alvo: 'registro fictício', papel }))

  return { seq: espacos.length + 1, ocorrencias, historico, auditoria, notificacoes: [], equipe: EQUIPE_DEMO.map((u) => ({ ...u })), geradoEm: agora, versao: 3 }
}
