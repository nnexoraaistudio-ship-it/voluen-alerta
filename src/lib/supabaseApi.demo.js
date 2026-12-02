// Marcador: no build da demonstração este arquivo substitui src/lib/supabaseApi.js.
// Assim, nenhum código de conexão com o banco de produção existe no site da demonstração.
export const supabaseApi = new Proxy({}, { get: () => () => { throw new Error('Sem conexão com banco de dados na demonstração.') } })
