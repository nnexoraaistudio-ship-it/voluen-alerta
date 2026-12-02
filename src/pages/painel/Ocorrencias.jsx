import { useMemo, useState } from 'react'
import { CATEGORIAS, STATUS, pode } from '../../lib/constants'
import { data } from '../../lib/format'
import { StatusPill, CatDot } from '../../components/ui'
import { api } from '../../lib/api'
import { usePainel } from './contexto'

export default function Ocorrencias() {
  const { lista, abrir, perfil, recarregar } = usePainel()
  const [sel, setSel] = useState([])
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState('')
  const podeTeste = pode.marcarTeste(perfil.papel)
  const [st, setSt] = useState('')
  const [cat, setCat] = useState('')
  const [bairro, setBairro] = useState('')
  const [q, setQ] = useState('')
  const bairros = useMemo(() => [...new Set(lista.map((o) => o.bairro))].sort(), [lista])
  const filtrada = lista.filter((o) => (!st || o.status === st) && (!cat || o.categoria === cat) && (!bairro || o.bairro === bairro)
    && (!q || `${o.protocolo} ${o.rua} ${o.descricao} ${o.referencia || ''}`.toLowerCase().includes(q.toLowerCase())))
  const alterna = (id) => setSel((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))
  const todosMarcados = filtrada.length > 0 && filtrada.every((o) => sel.includes(o.id))
  async function marcar() {
    if (!window.confirm(`Marcar ${sel.length} ocorrência(s) como teste? Elas somem do site, dos números e dos relatórios. Dá para desfazer na aba Testes.`)) return
    setOcupado(true); setAviso('')
    try { const n = await api.marcarTeste(sel, true); setSel([]); await recarregar(); setAviso(`${n} marcada(s) como teste.`) }
    catch (e) { setAviso('Erro: ' + e.message) } finally { setOcupado(false) }
  }
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Ocorrências</h1>
        <p className="text-sm text-slate-500">Clique em uma linha para ver os detalhes e atualizar.{podeTeste && ' Use as caixinhas para marcar várias como teste.'}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <input className="input col-span-2 sm:max-w-xs" placeholder="Buscar protocolo, rua ou texto" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" />
        <select className="input sm:w-auto" value={st} onChange={(e) => setSt(e.target.value)} aria-label="Situação"><option value="">Todas as situações</option>{Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.nome}</option>)}</select>
        <select className="input sm:w-auto" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Tipo"><option value="">Todos os tipos</option>{Object.entries(CATEGORIAS).map(([k, c]) => <option key={k} value={k}>{c.nome}</option>)}</select>
        <select className="input sm:w-auto" value={bairro} onChange={(e) => setBairro(e.target.value)} aria-label="Bairro"><option value="">Todos os bairros</option>{bairros.map((b) => <option key={b}>{b}</option>)}</select>
      </div>
      {podeTeste && (sel.length > 0 || aviso) && (
        <div className="card flex flex-wrap items-center gap-3 p-3 text-sm">
          {sel.length > 0 && <><b>{sel.length} selecionada(s)</b>
            <button disabled={ocupado} onClick={marcar} className="btn-brand">Marcar como teste</button>
            <button onClick={() => setSel([])} className="font-semibold text-slate-500">Limpar</button></>}
          {aviso && <span className="text-slate-600">{aviso}</span>}
        </div>
      )}
      <ul className="space-y-2 md:hidden">
        {filtrada.map((o) => (
          <li key={o.id}>
            <button type="button" onClick={() => abrir(o.id)} className="card flex w-full items-start gap-3 p-4 text-left active:bg-slate-50">
              <span className="mt-1.5"><CatDot categoria={o.categoria} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{CATEGORIAS[o.categoria].nome}</span>
                <span className="block truncate text-xs text-slate-500">{o.bairro} · {o.rua}</span>
                <span className="mt-1 block font-mono text-[11px] text-slate-400">{o.protocolo} · {data(o.created_at)}</span>
              </span>
              <StatusPill status={o.status} curto />
            </button>
          </li>
        ))}
        {filtrada.length === 0 && <li className="card p-6 text-center text-sm text-slate-500">Nenhuma ocorrência com esses filtros.</li>}
      </ul>
      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wider text-slate-500">
            {podeTeste && <th className="w-10 px-4 py-3"><input type="checkbox" aria-label="Selecionar todas" checked={todosMarcados} onChange={() => setSel(todosMarcados ? [] : filtrada.map((o) => o.id))} /></th>}<th className="px-4 py-3">Protocolo</th><th className="px-4 py-3">Tipo</th><th className="px-4 py-3">Bairro / rua</th><th className="px-4 py-3">Data</th><th className="px-4 py-3">Situação</th>
          </tr></thead>
          <tbody>
            {filtrada.map((o) => (
              <tr key={o.id} onClick={() => abrir(o.id)} className="cursor-pointer border-b border-slate-50 last:border-0 hover:bg-slate-50">
                {podeTeste && <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Selecionar ${o.protocolo}`} checked={sel.includes(o.id)} onChange={() => alterna(o.id)} /></td>}
                <td className="px-4 py-3 font-mono text-xs">{o.protocolo}</td>
                <td className="px-4 py-3"><span className="flex items-center gap-2"><CatDot categoria={o.categoria} />{CATEGORIAS[o.categoria].nome}</span></td>
                <td className="px-4 py-3"><div>{o.bairro}</div><div className="text-xs text-slate-500">{o.rua}</div></td>
                <td className="num px-4 py-3">{data(o.created_at)}</td>
                <td className="px-4 py-3"><StatusPill status={o.status} curto /></td>
              </tr>
            ))}
            {filtrada.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Nenhuma ocorrência com esses filtros.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">{filtrada.length} de {lista.length} ocorrências</p>
    </div>
  )
}
