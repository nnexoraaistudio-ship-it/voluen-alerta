import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { CATEGORIAS, pode } from '../../lib/constants'
import { data } from '../../lib/format'
import { api } from '../../lib/api'
import { StatusPill, CatDot } from '../../components/ui'
import { usePainel } from './contexto'

// Ocorrências marcadas como teste: escondidas do site, dos números e dos relatórios.
export default function Testes() {
  const { testes, abrir, perfil, recarregar } = usePainel()
  const [sel, setSel] = useState([])
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState('')
  if (!pode.marcarTeste(perfil.papel)) return <Navigate to="/painel" replace />
  const todos = testes.length > 0 && testes.every((o) => sel.includes(o.id))
  const alterna = (id) => setSel((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))

  async function agir(fn, texto) {
    setOcupado(true); setAviso('')
    try { await fn(); setSel([]); await recarregar(); setAviso(texto) }
    catch (e) { setAviso('Erro: ' + e.message) } finally { setOcupado(false) }
  }
  const desmarcar = () => agir(() => api.marcarTeste(sel, false), 'Voltaram a valer como ocorrências normais.')
  const excluir = () => {
    if (!window.confirm(`EXCLUIR DE VEZ ${sel.length} ocorrência(s) de teste? Isso não tem volta (a foto também é apagada). O registro fica na auditoria.`)) return
    agir(() => api.excluirTestes(sel), 'Excluídas de vez.')
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Testes</h1>
        <p className="text-sm text-slate-500">Estas ocorrências estão escondidas do site, dos números e dos relatórios. Só administração e moderação veem esta página.</p>
      </div>
      {(sel.length > 0 || aviso) && (
        <div className="card flex flex-wrap items-center gap-3 p-3 text-sm">
          {sel.length > 0 && <><b>{sel.length} selecionada(s)</b>
            <button disabled={ocupado} onClick={desmarcar} className="btn-ghost">Desmarcar (voltam a valer)</button>
            {pode.excluirTeste(perfil.papel) && <button disabled={ocupado} onClick={excluir} className="rounded-xl bg-rose-700 px-3 py-2 text-sm font-semibold text-white">Excluir de vez</button>}</>}
          {aviso && <span className="text-slate-600">{aviso}</span>}
        </div>
      )}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wider text-slate-500">
            <th className="w-10 px-4 py-3"><input type="checkbox" aria-label="Selecionar todas" checked={todos} onChange={() => setSel(todos ? [] : testes.map((o) => o.id))} /></th>
            <th className="px-4 py-3">Protocolo</th><th className="px-4 py-3">Tipo</th><th className="px-4 py-3">Bairro / rua</th><th className="px-4 py-3">Data</th><th className="px-4 py-3">Situação</th>
          </tr></thead>
          <tbody>
            {testes.map((o) => (
              <tr key={o.id} onClick={() => abrir(o.id)} className="cursor-pointer border-b border-slate-50 last:border-0 hover:bg-slate-50">
                <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Selecionar ${o.protocolo}`} checked={sel.includes(o.id)} onChange={() => alterna(o.id)} /></td>
                <td className="px-4 py-3 font-mono text-xs">{o.protocolo}</td>
                <td className="px-4 py-3"><span className="flex items-center gap-2"><CatDot categoria={o.categoria} />{CATEGORIAS[o.categoria].nome}</span></td>
                <td className="px-4 py-3"><div>{o.bairro}</div><div className="text-xs text-slate-500">{o.rua}</div></td>
                <td className="num px-4 py-3">{data(o.created_at)}</td>
                <td className="px-4 py-3"><StatusPill status={o.status} curto /></td>
              </tr>
            ))}
            {testes.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Nenhuma ocorrência marcada como teste.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
