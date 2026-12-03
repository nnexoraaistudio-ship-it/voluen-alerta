// Cada ocorrência pode ter até 2 fotos (foto_url e foto_url_2). Devolve só as que existem.
export const MAX_FOTOS = 2
export const fotosDe = (o) => [o?.foto_url, o?.foto_url_2].filter(Boolean)
