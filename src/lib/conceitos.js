// Conceitos usados em TODAS as telas e relatórios (painel, mapa, início, PDF).
// Uma definição só, para os números nunca divergirem entre uma tela e outra.
//
//   pendente  = aguardando moderação (ainda não foi conferida; não aparece no mapa)
//   recusada  = conferida e não publicada
//   aprovada  = conferida e publicada: recebida, em análise, encaminhada ou resolvida
//   aberta    = aprovada e ainda não resolvida (recebida, em análise ou encaminhada)
//   resolvida = aprovada e com o problema solucionado
//
// Taxa de resolução = resolvidas ÷ aprovadas. Pendentes e recusadas ficam fora da conta.
export const APROVADAS = ['recebida', 'em_analise', 'encaminhada', 'resolvida']
export const ABERTAS = ['recebida', 'em_analise', 'encaminhada']

export const pendente = (o) => o.status === 'moderacao'
export const recusada = (o) => o.status === 'recusada'
export const aprovada = (o) => APROVADAS.includes(o.status)
export const aberta = (o) => ABERTAS.includes(o.status)
export const resolvida = (o) => o.status === 'resolvida'
