// Endereços da DEMONSTRAÇÃO: usa só a lista fictícia local (demoDados.js).
// Substitui src/lib/endereco.js no build da demonstração (ver vite.config.js).
// Não faz NENHUMA requisição de rede (nada de OpenStreetMap/Overpass/Nominatim) e nunca usa GPS.
import { BAIRROS_DEMO, linhasDaRua, centroDaRua } from './demoDados'

export const normalizar = (t) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

const LISTA = Object.entries(BAIRROS_DEMO).map(([nome, { c }]) => ({ nome, lat: c[0], lng: c[1], area: null })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))

export const bairrosFixos = () => LISTA
export const carregarBairros = () => Promise.resolve(LISTA)
export async function acharBairro(texto) { const k = normalizar(texto); return LISTA.find((b) => normalizar(b.nome) === k) || null }
export async function ruasDoBairro(b) {
  const d = BAIRROS_DEMO[b.nome]
  return d ? d.ruas.map((nome, i) => ({ nome, linhas: linhasDaRua(b.nome, i) })) : []
}
export function pontoDaRua(rua, centro) {
  let melhor = null, dist = Infinity
  for (const linha of rua.linhas) for (const p of linha) {
    const d = (p[0] - centro[0]) ** 2 + (p[1] - centro[1]) ** 2
    if (d < dist) { dist = d; melhor = p }
  }
  return melhor
}
export async function localizarTexto() { return null }
export const dentroDeImperatriz = (lat, lng) => lat >= -5.75 && lat <= -5.30 && lng >= -47.70 && lng <= -47.25
export async function enderecoDoPonto() { throw new Error('Busca de endereço desligada na demonstração.') }
export { centroDaRua }
export const bairroDoPonto = () => '' // demonstração: sem GPS, o bairro é escolhido na lista
