import { useEffect, useRef } from 'react'
import { MODO_DEMO, TEXTO_FAIXA_DEMO } from '../config'
import { api } from '../lib/api'

// Faixa permanente do ambiente de demonstração. Aparece em TODAS as telas, inclusive no login e no painel,
// não pode ser fechada e é impressa junto com a página.
export default function FaixaDemo() {
  const ref = useRef(null)
  useEffect(() => {
    if (!MODO_DEMO || !ref.current) return
    document.documentElement.classList.add('demo-on')
    const medir = () => document.documentElement.style.setProperty('--faixa-h', `${ref.current.offsetHeight}px`)
    medir()
    const ro = new ResizeObserver(medir); ro.observe(ref.current)
    return () => { ro.disconnect(); document.documentElement.classList.remove('demo-on') }
  }, [])
  if (!MODO_DEMO) return null
  function restaurar() {
    if (!window.confirm('Restaurar a base original da demonstração? Tudo o que foi registrado ou alterado nesta demonstração será apagado.')) return
    api.reiniciarDemo()
    try { sessionStorage.removeItem('voluen-alerta-demo-v3-sessao') } catch { /* nada */ }
    window.location.hash = '#/'
    window.location.reload()
  }
  return (
    <div ref={ref} role="alert" className="sticky top-0 z-[3000] flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-amber-300 px-3 py-1.5 text-center text-[11px] font-bold uppercase leading-snug tracking-wide text-slate-900 sm:text-xs">
      <span>{TEXTO_FAIXA_DEMO}</span>
      <button type="button" onClick={restaurar} className="no-print rounded-full bg-slate-900 px-3 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-amber-200 hover:bg-slate-700">Restaurar base original</button>
    </div>
  )
}

// Aviso no topo de páginas que descrevem o produto real (Sobre, Privacidade).
export function AvisoPaginaDemo() {
  if (!MODO_DEMO) return null
  return (
    <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950" role="note">
      <b>Ambiente de demonstração.</b> O texto desta página descreve o produto real. Nesta demonstração todos os dados são fictícios, nada é enviado a servidores, serviços de e-mail ou terceiros, e não há vínculo oficial com a Prefeitura.
    </div>
  )
}
