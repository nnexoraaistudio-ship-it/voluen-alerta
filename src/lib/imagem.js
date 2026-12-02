// Reduz a foto no navegador para JPEG leve (o servidor só aceita JPEG de até ~1,5 MB).
// Tenta vários caminhos, porque celulares Android diferem (HEIC, fotos enormes, tipo vazio, pouca memória).
const LIMITE_BYTES = 1400 * 1024

function carregarPorImg(arquivo) {
  const url = URL.createObjectURL(arquivo)
  return new Promise((ok, erro) => {
    const i = new Image()
    i.onload = () => ok({ fonte: i, largura: i.naturalWidth || i.width, altura: i.naturalHeight || i.height, liberar: () => URL.revokeObjectURL(url) })
    i.onerror = () => { URL.revokeObjectURL(url); erro(new Error('img')) }
    i.src = url
  })
}

async function carregar(arquivo) {
  if (typeof createImageBitmap === 'function') {
    try {
      const b = await createImageBitmap(arquivo, { imageOrientation: 'from-image' })
      return { fonte: b, largura: b.width, altura: b.height, liberar: () => b.close?.() }
    } catch { /* tenta o caminho antigo */ }
  }
  return carregarPorImg(arquivo)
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
  let img = null
  try {
    img = await carregar(arquivo)
    // Tenta tamanhos e qualidades cada vez menores até caber no limite (ajuda em celulares com pouca memória).
    for (const lado of [max, 1280, 1024, 800]) {
      const escala = Math.min(1, lado / Math.max(img.largura, img.altura))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.largura * escala))
      c.height = Math.max(1, Math.round(img.altura * escala))
      const ctx = c.getContext('2d')
      if (!ctx) continue
      ctx.fillStyle = '#fff' // PNG/WebP com transparência não viram fundo preto
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(img.fonte, 0, 0, c.width, c.height)
      for (const q of [qualidade, 0.65, 0.5]) {
        const blob = await paraBlob(c, q)
        if (blob && blob.size > 0 && blob.size <= LIMITE_BYTES) {
          return { blob, previa: previaDe(c) || URL.createObjectURL(blob) }
        }
      }
    }
  } catch { /* cai para o arquivo original abaixo */ } finally {
    img?.liberar()
  }
  // Última tentativa: se o arquivo original já é um JPEG pequeno, envia como está.
  if (ehJpegPequeno(arquivo)) {
    const previa = await lerComoDataUrl(arquivo)
    if (previa) return { blob: arquivo, previa }
  }
  throw new Error('foto-ilegivel')
}
