// Reduz a foto no navegador para JPEG leve (o servidor só aceita JPEG de até ~1,5 MB).
// Tenta vários caminhos, porque celulares Android diferem (HEIC, fotos enormes, tipo vazio, pouca memória).
const LIMITE_BYTES = 1400 * 1024

// Erro com o motivo técnico, para mostrar na tela e facilitar o diagnóstico em celulares de verdade.
export class FotoErro extends Error {
  constructor(detalhe) { super('foto-ilegivel'); this.detalhe = detalhe }
}
const msg = (e) => String(e?.name || e?.message || e || '?').slice(0, 40)

function imgDe(src, liberar) {
  return new Promise((ok, erro) => {
    const i = new Image()
    i.onload = () => {
      const largura = i.naturalWidth || i.width
      const altura = i.naturalHeight || i.height
      if (!largura || !altura) { liberar(); erro(new Error('sem-tamanho')); return }
      ok({ fonte: i, largura, altura, liberar })
    }
    i.onerror = () => { liberar(); erro(new Error('img-erro')) }
    i.src = src
  })
}

// Abre a foto por vários caminhos e anota por que cada um falhou:
// 1) normal, 2) já reduzida na decodificação (fotos de 50 a 200 MP estouram a memória), 3) HEIC/HEIF convertido para JPEG.
async function carregar(arquivo, motivos) {
  if (typeof createImageBitmap === 'function') {
    const tentativas = [
      { imageOrientation: 'from-image' }, undefined,
      // Fotos enormes: o navegador decodifica já em tamanho menor (resizeWidth mantém a proporção).
      { imageOrientation: 'from-image', resizeWidth: 2000, resizeQuality: 'medium' },
      { imageOrientation: 'from-image', resizeWidth: 1200, resizeQuality: 'low' },
    ]
    for (const opcoes of tentativas) {
      try {
        const b = await createImageBitmap(arquivo, opcoes)
        return { fonte: b, largura: b.width, altura: b.height, liberar: () => b.close?.() }
      } catch (e) { motivos.push('bitmap:' + msg(e)) }
    }
  } else motivos.push('sem-bitmap')
  try {
    const url = URL.createObjectURL(arquivo)
    return await imgDe(url, () => URL.revokeObjectURL(url))
  } catch (e) { motivos.push('blob-url:' + msg(e)) }
  const dados = await lerComoDataUrl(arquivo)
  if (dados) {
    try { return await imgDe(dados, () => {}) } catch (e) { motivos.push('data-url:' + msg(e)) }
  } else motivos.push('leitura-falhou')
  // Último recurso: HEIC/HEIF ("foto de alta eficiência" de alguns celulares). Biblioteca carregada só se precisar.
  try {
    const { heicTo } = await import('heic-to/csp')
    const jpeg = await heicTo({ blob: arquivo, type: 'image/jpeg', quality: 0.85 })
    const url = URL.createObjectURL(jpeg)
    try { return await imgDe(url, () => URL.revokeObjectURL(url)) } catch (e) {
      URL.revokeObjectURL(url)
      const b = await createImageBitmap(jpeg, { resizeWidth: 2000 })
      return { fonte: b, largura: b.width, altura: b.height, liberar: () => b.close?.() }
    }
  } catch (e) { motivos.push('heic:' + msg(e)) }
  return null
}

function paraBlob(canvas, qualidade) {
  return new Promise((ok) => {
    try { canvas.toBlob((b) => ok(b), 'image/jpeg', qualidade) } catch { ok(null) }
  })
}

function previaDe(canvas) {
  try { return canvas.toDataURL('image/jpeg', 0.7) } catch { return null }
}

function ehJpegPequeno(arquivo) {
  return /jpe?g/i.test(arquivo.type || '') && arquivo.size <= LIMITE_BYTES
}

function lerComoDataUrl(arquivo) {
  return new Promise((ok) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => ok(null)
    r.readAsDataURL(arquivo)
  })
}

export async function comprimirFoto(arquivo, max = 1600, qualidade = 0.8) {
  const motivos = []
  const info = `tipo=${arquivo.type || 'vazio'} tam=${arquivo.size}`
  if (!arquivo.size) throw new FotoErro(`${info}; arquivo vazio (o celular não entregou a foto)`)
  let img = null
  try {
    img = await carregar(arquivo, motivos)
    if (!img) throw new Error('nenhum-caminho')
    // Tenta tamanhos e qualidades cada vez menores até caber no limite (ajuda em celulares com pouca memória).
    for (const lado of [max, 1280, 1024, 800]) {
      const escala = Math.min(1, lado / Math.max(img.largura, img.altura))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.largura * escala))
      c.height = Math.max(1, Math.round(img.altura * escala))
      const ctx = c.getContext('2d')
      if (!ctx) { motivos.push('sem-canvas'); continue }
      ctx.fillStyle = '#fff' // PNG/WebP com transparência não viram fundo preto
      ctx.fillRect(0, 0, c.width, c.height)
      try { ctx.drawImage(img.fonte, 0, 0, c.width, c.height) } catch (e) { motivos.push('desenho:' + msg(e)); continue }
      for (const q of [qualidade, 0.65, 0.5]) {
        const blob = await paraBlob(c, q)
        if (blob && blob.size > 0 && blob.size <= LIMITE_BYTES) {
          return { blob, previa: previaDe(c) || URL.createObjectURL(blob) }
        }
        motivos.push(blob ? `jpeg-grande:${blob.size}` : 'jpeg-nulo')
      }
    }
  } catch (e) { motivos.push(msg(e)) } finally {
    img?.liberar()
  }
  // Última tentativa: se o arquivo original já é um JPEG pequeno, envia como está.
  if (ehJpegPequeno(arquivo)) {
    const previa = await lerComoDataUrl(arquivo)
    if (previa) return { blob: arquivo, previa }
  }
  throw new FotoErro(`${info}; ${[...new Set(motivos)].join(', ')}`)
}
