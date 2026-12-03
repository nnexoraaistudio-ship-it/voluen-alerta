import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { CATEGORIAS } from '../lib/constants'
import { comprimirFoto } from '../lib/imagem'
import { MAX_FOTOS } from '../lib/fotosOcorrencia'
import { bairrosFixos, carregarBairros, acharBairro, ruasDoBairro, pontoDaRua, localizarTexto, normalizar, dentroDeImperatriz, enderecoDoPonto, bairroDoPonto } from '../lib/endereco'
import Mapa from '../components/Mapa'
import { Icone, CatDot } from '../components/ui'
import { AVISOS_EMAIL_LIGADOS, TEL_DEFESA_CIVIL, TEL_BOMBEIROS, MODO_DEMO } from '../config'
import { FOTO_ILUSTRATIVA } from '../lib/demoDados'
import { guardarProtocolo } from '../lib/meusProtocolos'
import { compartilhar, enderecoSite } from '../lib/compartilhar'
import { useSessao } from '../lib/hooks'
import EntrarSocial, { useProvedores } from '../components/EntrarSocial'

const ETAPAS = ['Tipo', 'Local', 'Foto', 'Descrição', 'Enviar']
const INICIAL = { categoria: '', bairro: '', rua: '', referencia: '', lat: null, lng: null, descricao: '', contato_nome: '', contato_telefone: '', contato_email: '' }

export default function Registrar() {
  const [etapa, setEtapa] = useState(0)
  const [d, setD] = useState(INICIAL)
  const [fotos, setFotos] = useState([])
  const [lendoFoto, setLendoFoto] = useState(false)
  const [aceite, setAceite] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState(null)
  const [emailSim, setEmailSim] = useState(null)
  const [gps, setGps] = useState('')
  const [bairros, setBairros] = useState(bairrosFixos)
  const [bairroManual, setBairroManual] = useState(false)
  const [ruaManual, setRuaManual] = useState(false)
  const [bairroInfo, setBairroInfo] = useState(null)
  const [ruas, setRuas] = useState(null)
  const [linhas, setLinhas] = useState([])
  const [foco, setFoco] = useState(null)
  const bairroAtual = useRef('')
  const bairrosRef = useRef(bairros)
  bairrosRef.current = bairros
  // Local: 'gps' (padrão: localização do celular + confirmar no mapa) ou 'lista' (escolher bairro e rua).
  const [modo, setModo] = useState(MODO_DEMO ? 'lista' : 'gps') // na demonstração não há GPS: só bairro e rua
  const [confirmado, setConfirmado] = useState(false)
  const [precisao, setPrecisao] = useState(null)
  const [buscandoGps, setBuscandoGps] = useState(false)
  // Qualquer mudança no ponto pede uma nova confirmação.
  useEffect(() => { setConfirmado(false) }, [d.lat, d.lng])
  const set = (k) => (e) => setD({ ...d, [k]: e.target ? e.target.value : e })
  const { perfil } = useSessao()
  const prov = useProvedores()

  // Quem entrou com Google/Apple já tem nome e e-mail preenchidos (pode apagar se não quiser enviar).
  useEffect(() => {
    if (!perfil) return
    setD((x) => ({
      ...x,
      contato_nome: x.contato_nome || (perfil.nome && perfil.nome !== perfil.email ? perfil.nome : ''),
      contato_email: x.contato_email || perfil.email || '',
    }))
  }, [perfil?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (etapa === 1) carregarBairros().then(setBairros) }, [etapa]) // eslint-disable-line react-hooks/exhaustive-deps

  async function mudarBairro(valor) {
    bairroAtual.current = valor
    setD((x) => ({ ...x, bairro: valor, rua: '', lat: null, lng: null }))
    setLinhas([]); setRuas(null); setBairroInfo(null); setRuaManual(false)
    if (!valor.trim()) return
    setGps('Procurando o bairro no mapa…')
    const b = await acharBairro(valor).catch(() => null)
    if (bairroAtual.current !== valor) return
    // Bairro sem posição no mapa (ou serviço fora do ar): a pessoa digita a rua e marca o ponto no mapa.
    if (!b) { setRuas([]); setRuaManual(true); setGps('Não achamos esse bairro no mapa. Digite a rua e toque no mapa no local exato.'); return }
    setBairroInfo(b); setFoco([b.lat, b.lng])
    setGps('Carregando as ruas do bairro…')
    try {
      const lista = await Promise.race([ruasDoBairro(b), new Promise((_, rej) => setTimeout(() => rej(new Error('lento')), 6000))])
      if (bairroAtual.current !== valor) return
      setRuas(lista)
      if (!lista.length) setRuaManual(true)
      setGps(lista.length ? `Agora escolha a rua (${lista.length} ruas encontradas em ${b.nome}).` : 'Não achamos as ruas desse bairro. Digite a rua e toque no mapa no local exato.')
    } catch { setRuas([]); setRuaManual(true); setGps('A lista de ruas não respondeu. Digite a rua e toque no mapa no local exato.') }
  }

  function mudarRua(valor) {
    const r = ruas?.find((x) => normalizar(x.nome) === normalizar(valor))
    if (!r) { setD((x) => ({ ...x, rua: valor })); setLinhas([]); return }
    const centro = bairroInfo ? [bairroInfo.lat, bairroInfo.lng] : r.linhas[0][0]
    const [lat, lng] = pontoDaRua(r, centro)
    setD((x) => ({ ...x, rua: r.nome, lat, lng }))
    setLinhas(r.linhas); setFoco([lat, lng])
    setGps('A rua está destacada no mapa. Toque no ponto exato do problema para ajustar o pino.')
  }

  async function ruaDigitada() {
    if (!d.rua.trim() || d.lat != null || linhas.length) return
    setGps('Procurando a rua perto do bairro…')
    try {
      const r = await localizarTexto(d.rua.trim(), bairroInfo)
      if (!r) { setGps('Não encontramos essa rua. Toque no mapa no local exato do problema.'); return }
      setD((x) => ({ ...x, lat: r.lat, lng: r.lng })); setFoco([r.lat, r.lng])
      setGps('Confira o ponto e toque no mapa para ajustar ao local exato.')
    } catch { setGps('A busca não respondeu. Toque no mapa no local exato do problema.') }
  }

  const valido = [
    !!d.categoria,
    d.bairro.trim().length > 1 && d.rua.trim().length > 1 && d.lat != null && confirmado,
    true,
    d.descricao.trim().length >= 5,
    aceite,
  ][etapa]

  async function escolherFoto(e) {
    const f = e.target.files?.[0]
    if (!f) return
    // Alguns celulares Android mandam o tipo vazio: só recusa o que claramente não é imagem.
    if (f.type && !f.type.startsWith('image/')) { setErro('Escolha um arquivo de imagem.'); return }
    setErro('')
    setLendoFoto(true)
    try {
      const nova = await comprimirFoto(f)
      setFotos((atual) => [...atual, nova].slice(0, MAX_FOTOS))
    } catch (err) {
      setErro('Não conseguimos usar essa foto. Tente tirar a foto de novo pela câmera, ou toque em “Pular” e envie a ocorrência sem foto.' + (err?.detalhe ? ` (Detalhe técnico: ${err.detalhe})` : ''))
    } finally { e.target.value = ''; setLendoFoto(false) }
  }

  // Preenche bairro e rua a partir do ponto (sem apagar o que a pessoa já digitou por cima).
  async function preencherEndereco(lat, lng) {
    try {
      const e = await enderecoDoPonto(lat, lng)
      // O bairro do mapa aberto às vezes erra em Imperatriz: só aceitamos se bater com a nossa lista (ou ficar bem perto de um centro de bairro).
      const bairro = bairroDoPonto(lat, lng, bairrosRef.current, e.bairro)
      setBairroManual(false)
      setD((x) => ({ ...x, rua: e.rua || x.rua, bairro: bairro || x.bairro }))
      setGps(!e.rua && !bairro ? 'Confira o ponto no mapa e digite o bairro e a rua.' : !bairro ? 'Confira o ponto e escolha o seu bairro.' : !e.rua ? 'Confira o ponto e digite o nome da rua.' : 'Confira o pino, o bairro e a rua. Se algo estiver errado, corrija.')
    } catch { setGps('Não conseguimos achar o nome da rua agora. Digite o bairro e a rua abaixo.') }
  }

  function marcarPonto([lat, lng]) {
    setD((x) => ({ ...x, lat, lng })); setConfirmado(false)
    if (modo === 'gps') preencherEndereco(lat, lng)
  }

  function minhaLocalizacao() {
    if (MODO_DEMO) { setModo('lista'); return } // demonstração: localização real desativada
    if (!navigator.geolocation) { setGps('Seu aparelho não permite usar a localização. Escolha o bairro e a rua.'); setModo('lista'); return }
    setGps('Buscando sua localização…'); setBuscandoGps(true)
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        setBuscandoGps(false)
        const { latitude: lat, longitude: lng, accuracy } = p.coords
        if (!dentroDeImperatriz(lat, lng)) {
          setGps('Parece que você não está em Imperatriz agora. Escolha o bairro e a rua do local do problema.')
          setModo('lista'); return
        }
        setModo('gps'); setPrecisao(accuracy); setFoco([lat, lng]); setLinhas([]); setConfirmado(false)
        setD((x) => ({ ...x, lat, lng, bairro: '', rua: '' })); setBairroManual(false)
        setGps(accuracy > 60 ? `A localização está aproximada (cerca de ${Math.round(accuracy)} m). Arraste o pino até o ponto exato.` : 'Achamos você! Confira o pino no mapa.')
        await preencherEndereco(lat, lng)
      },
      (e) => {
        setBuscandoGps(false)
        setGps(e.code === 1
          ? 'Você não permitiu usar a localização. Sem problema: escolha o bairro e a rua.'
          : 'Não foi possível pegar a localização agora. Escolha o bairro e a rua.')
        setModo('lista')
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }

  async function enviar() {
    setEnviando(true); setErro('')
    try {
      const r = await api.registrar(d, fotos)
      guardarProtocolo({ protocolo: r.protocolo, categoria: d.categoria, bairro: d.bairro, rua: d.rua, criado_em: new Date().toISOString() })
      setFeito(r.protocolo); setEmailSim(r.email || null)
      window.scrollTo(0, 0)
    } catch (e) {
      setErro('Não foi possível enviar agora. Confira sua internet e tente de novo. (' + e.message + ')')
    } finally { setEnviando(false) }
  }

  if (feito) return <Sucesso protocolo={feito} email={emailSim} novo={() => { setFeito(null); setD(INICIAL); setFotos([]); setAceite(false); setEtapa(0) }} />

  return (
    <div className="bg-mist">
      <div className="wrap max-w-3xl py-10 sm:py-14">
        <div className="eyebrow">Nova ocorrência</div>
        <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">Registrar um problema</h1>
        <p className="mt-2 text-slate-600">Cinco passos rápidos. Nenhum dado pessoal é obrigatório.</p>

        <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-900 sm:flex-row sm:items-center" role="note">
          <Icone.alerta className="hidden shrink-0 sm:block" />
          <p className="flex-1 text-sm leading-relaxed"><b>Risco de vida, pessoa ilhada ou casa invadida pela água?</b> Ligue agora. Este site não substitui o atendimento de emergência.</p>
          <div className="flex shrink-0 flex-wrap gap-2">
            <a href={`tel:${TEL_DEFESA_CIVIL}`} className="btn flex-1 whitespace-nowrap bg-rose-700 px-3 py-2 text-[13px] sm:text-sm text-white hover:bg-rose-800"><Icone.telefone /> Defesa Civil {TEL_DEFESA_CIVIL}</a>
            <a href={`tel:${TEL_BOMBEIROS}`} className="btn flex-1 whitespace-nowrap border border-rose-300 bg-white px-3 py-2 text-[13px] sm:text-sm text-rose-800 hover:bg-rose-100"><Icone.telefone /> Bombeiros {TEL_BOMBEIROS}</a>
          </div>
        </div>

        {etapa === 0 && !perfil && (prov.google || prov.apple) && (
          <div className="card mt-6 grid gap-4 p-5 sm:grid-cols-[1fr_16rem] sm:items-center">
            <div>
              <div className="font-semibold text-deep">Quer ir mais rápido? (opcional)</div>
              <p className="mt-1 text-sm text-slate-500">Entre com a sua conta e seu nome e e-mail já vêm preenchidos. Você também passa a ver suas ocorrências em qualquer aparelho.</p>
            </div>
            <EntrarSocial volta="/registrar" />
          </div>
        )}
        {perfil && etapa === 0 && (
          <p className="mt-6 text-sm text-slate-500">Registrando como <b className="text-deep">{perfil.nome}</b>. Esta ocorrência vai aparecer em <Link to="/conta" className="font-semibold text-brand">Minha conta</Link>.</p>
        )}

        <div className="card mt-8 p-5 sm:p-8">
          <ol className="grid grid-cols-5 gap-2" aria-label="Etapas">
            {ETAPAS.map((e, i) => (
              <li key={e} className="min-w-0">
                <div className={`h-1.5 rounded-full ${i <= etapa ? 'bg-brand' : 'bg-slate-200'}`} />
                <div className={`mt-2 hidden truncate text-xs font-semibold sm:block ${i === etapa ? 'text-deep' : 'text-slate-400'}`}>{i + 1}. {e}</div>
              </li>
            ))}
          </ol>
          <div className="mt-2 text-xs font-semibold text-slate-500 sm:hidden">Passo {etapa + 1} de 5 · {ETAPAS[etapa]}</div>

          <div className="mt-7 min-h-[260px]">
            {etapa === 0 && (
              <fieldset>
                <legend className="font-display text-xl font-semibold">Qual é o problema?</legend>
                <p className="mt-1 text-sm text-slate-500">Escolha o tipo que mais se parece com o que você encontrou.</p>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {Object.entries(CATEGORIAS).map(([k, c]) => (
                    <button type="button" key={k} onClick={() => setD({ ...d, categoria: k })} aria-pressed={d.categoria === k}
                      className={`flex gap-3 rounded-2xl border p-4 text-left transition ${d.categoria === k ? 'border-brand bg-brand-50 ring-2 ring-brand/20' : 'border-slate-200 hover:border-slate-300'}`}>
                      <span className="mt-1"><CatDot categoria={k} size={12} /></span>
                      <span><span className="block font-semibold">{c.nome}</span><span className="block text-sm text-slate-500">{c.desc}</span></span>
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            {etapa === 1 && (
              <div>
                <h2 className="font-display text-xl font-semibold">Onde está o problema?</h2>
                <p className="mt-1 text-sm text-slate-500">Se você está no local agora, use a localização do celular. É o jeito mais rápido e preciso.</p>

                {MODO_DEMO && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Na demonstração a localização do aparelho fica desligada. Escolha um dos bairros de exemplo e a rua, e toque no mapa para marcar o ponto.</p>}
                {!MODO_DEMO && <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-brand/20 bg-brand-50 p-4 sm:flex-row sm:items-center">
                  <div className="flex-1">
                    <div className="font-semibold text-deep">Estou no local do problema</div>
                    <div className="text-sm text-slate-600">O mapa mostra onde você está e você confirma o ponto.</div>
                  </div>
                  <button type="button" onClick={minhaLocalizacao} disabled={buscandoGps} className="btn-brand shrink-0 py-3"><Icone.pin /> {buscandoGps ? 'Buscando…' : d.lat != null && modo === 'gps' ? 'Buscar de novo' : 'Usar minha localização'}</button>
                </div>}
                {!MODO_DEMO && <button type="button" onClick={() => { setModo(modo === 'lista' ? 'gps' : 'lista'); setGps('') }} className="mt-3 text-sm font-semibold text-brand underline">
                  {modo === 'lista' ? 'Usar a localização do celular' : 'Não estou no local: escolher bairro e rua'}
                </button>}

                {modo === 'lista' && (
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="label" htmlFor="bairro">Bairro *</label>
                      <select id="bairro" className="input" value={bairroManual ? '__outro' : d.bairro}
                        onChange={(e) => { const v = e.target.value; if (v === '__outro') { setBairroManual(true); mudarBairro('') } else { setBairroManual(false); mudarBairro(v) } }}>
                        <option value="" disabled>Escolha o bairro</option>
                        {bairros.map((b) => <option key={b.nome} value={b.nome}>{b.nome}</option>)}
                        <option value="__outro">Meu bairro não está na lista</option>
                      </select>
                      {bairroManual && <input className="input mt-2" value={d.bairro} onChange={(e) => mudarBairro(e.target.value)} placeholder="Digite o nome do bairro" maxLength={80} autoFocus />}
                    </div>
                    <div>
                      <label className="label" htmlFor="rua">Rua ou avenida *</label>
                      {ruas?.length > 0 && (
                        <select id="rua" className="input" value={ruaManual ? '__outro' : d.rua}
                          onChange={(e) => { const v = e.target.value; if (v === '__outro') { setRuaManual(true); setLinhas([]); setD((x) => ({ ...x, rua: '', lat: null, lng: null })) } else { setRuaManual(false); mudarRua(v) } }}>
                          <option value="" disabled>Escolha a rua</option>
                          {ruas.map((r) => <option key={r.nome} value={r.nome}>{r.nome}</option>)}
                          <option value="__outro">Minha rua não está na lista</option>
                        </select>
                      )}
                      {(!ruas?.length || ruaManual) && (
                        <input id={ruas?.length ? undefined : 'rua'} className={`input ${ruas?.length ? 'mt-2' : ''}`} value={d.rua} onChange={(e) => setD((x) => ({ ...x, rua: e.target.value }))} onBlur={ruaDigitada}
                          placeholder={!d.bairro.trim() ? 'Escolha o bairro primeiro' : ruas === null && !bairroManual ? 'Carregando as ruas… (ou digite aqui)' : 'Digite o nome da rua'} maxLength={120} disabled={!d.bairro.trim()} />
                      )}
                    </div>
                  </div>
                )}

                <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200">
                  <Mapa escolha={d.lat != null ? [d.lat, d.lng] : null} onPick={marcarPonto} foco={foco} linhas={linhas} precisao={modo === 'gps' ? precisao : null} className="h-[320px]" />
                </div>
                <p className="mt-2 text-xs text-slate-500" role="status">{gps || (d.lat != null ? 'Arraste o pino ou toque no mapa para ajustar.' : modo === 'gps' ? 'Toque em "Usar minha localização" ou toque no mapa no local do problema.' : 'Escolha o bairro: o mapa vai até ele e mostra a lista de ruas.')}</p>

                {d.lat != null && (
                  confirmado ? (
                    <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-900">
                      <span><b>Local confirmado.</b> Se mudar o pino, confirme de novo.</span>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
                      <p className="flex-1 text-sm text-amber-900"><b>O pino está no lugar exato do problema?</b> Se não estiver, arraste o pino ou toque no ponto certo.</p>
                      <button type="button" onClick={() => setConfirmado(true)} className="btn shrink-0 bg-emerald-600 text-white hover:bg-emerald-700">Sim, é aqui</button>
                    </div>
                  )
                )}

                {modo === 'gps' && d.lat != null && (
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="label" htmlFor="bairro-gps">Seu bairro *</label>
                      <select id="bairro-gps" className="input" value={bairroManual ? '__outro' : d.bairro}
                        onChange={(e) => { const v = e.target.value; setBairroManual(v === '__outro'); setD((x) => ({ ...x, bairro: v === '__outro' ? '' : v })) }}>
                        <option value="" disabled>Escolha o bairro</option>
                        {bairros.map((b) => <option key={b.nome} value={b.nome}>{b.nome}</option>)}
                        <option value="__outro">Meu bairro não está na lista</option>
                      </select>
                      {bairroManual && <input className="input mt-2" value={d.bairro} onChange={set('bairro')} placeholder="Digite o nome do bairro" maxLength={80} autoFocus />}
                    </div>
                    <div><label className="label" htmlFor="rua-gps">Rua ou avenida *</label><input id="rua-gps" className="input" value={d.rua} onChange={set('rua')} maxLength={120} placeholder="Digite a rua" /></div>
                  </div>
                )}

                <div className="mt-4">
                  <label className="label" htmlFor="ref">Ponto de referência</label>
                  <input id="ref" className="input" value={d.referencia} onChange={set('referencia')} placeholder="Ex.: em frente à escola do bairro" maxLength={160} />
                </div>
              </div>
            )}

            {etapa === 2 && (
              <div>
                <h2 className="font-display text-xl font-semibold">Tem fotos?</h2>
                <p className="mt-1 text-sm text-slate-500">As fotos ajudam a equipe a entender o tamanho do problema. É opcional, e você pode enviar até 2 fotos.</p>
                <div className="mt-4 flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><Icone.alerta className="mt-0.5 shrink-0" /> Evite fotos que mostrem o rosto de pessoas ou placas de carros.</div>
                {MODO_DEMO ? (
                  <div className="mt-4 rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50 p-6 text-center text-sm text-amber-950">
                    <p>Na demonstração não é possível enviar fotos reais (para não expor ninguém). Use a foto ilustrativa.</p>
                    {fotos.length ? <img src={fotos[0].previa} alt="Foto ilustrativa" className="mx-auto mt-3 max-h-56 rounded-xl" /> : null}
                    <button type="button" onClick={() => setFotos(fotos.length ? [] : [{ previa: FOTO_ILUSTRATIVA }])} className="btn-brand mt-3">{fotos.length ? 'Remover a foto ilustrativa' : 'Anexar foto ilustrativa'}</button>
                  </div>
                ) : <>
                {fotos.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    {fotos.map((f, i) => (
                      <div key={i} className="relative">
                        <img src={f.previa} alt={`Foto ${i + 1} escolhida`} className="h-40 w-full rounded-xl object-cover" />
                        <button type="button" onClick={() => setFotos(fotos.filter((_, j) => j !== i))} className="mt-1 text-sm font-semibold text-rose-700">Remover foto {i + 1}</button>
                      </div>
                    ))}
                  </div>
                )}
                {fotos.length < MAX_FOTOS && (
                  <>
                    <label htmlFor="foto" className="mt-4 flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 p-6 text-center text-slate-500 hover:border-brand hover:text-brand">
                      <Icone.camera width="32" height="32" />
                      <span className="text-sm font-semibold">{lendoFoto ? 'Preparando a foto…' : fotos.length ? 'Adicionar mais uma foto (opcional)' : 'Tirar ou escolher uma foto'}</span>
                    </label>
                    <input id="foto" type="file" accept="image/*" className="sr-only" onChange={escolherFoto} disabled={lendoFoto} />
                  </>
                )}
                </>}
              </div>
            )}

            {etapa === 3 && (
              <div>
                <label htmlFor="desc" className="font-display text-xl font-semibold">Conte o que está acontecendo</label>
                <p className="mt-1 text-sm text-slate-500">Desde quando? A água entra nas casas? Tem risco para quem passa?</p>
                <textarea id="desc" className="input mt-4 min-h-[140px]" value={d.descricao} onChange={set('descricao')} maxLength={1000} placeholder="Ex.: a rua alaga toda vez que chove, a água chega na altura do joelho e entra nas casas da esquina." />
                <div className="mt-1 text-right text-xs text-slate-400">{d.descricao.length}/1000</div>
                <p className="text-xs text-slate-500">Não escreva nomes, telefones ou outros dados pessoais aqui. Este texto pode aparecer no mapa.</p>
              </div>
            )}

            {etapa === 4 && (
              <div>
                <h2 className="font-display text-xl font-semibold">Quer receber um retorno?</h2>
                <p className="mt-1 text-sm text-slate-500">Opcional. {AVISOS_EMAIL_LIGADOS ? '' : 'A equipe pode usar estes dados para tirar dúvidas sobre o problema. '}Seus dados de contato nunca aparecem no mapa: só a equipe vê, e eles são apagados quando a ocorrência é encerrada.</p>
                {MODO_DEMO && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><b>Não digite dados reais.</b> Use nomes e contatos inventados (ex.: <span className="font-mono">teste@demo.invalid</span>). Nenhum e-mail ou mensagem é enviado a ninguém: o aviso aparece só na tela, como exemplo.</p>}
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <div><label className="label" htmlFor="nome">Nome</label><input id="nome" className="input" value={d.contato_nome} onChange={set('contato_nome')} maxLength={100} autoComplete={MODO_DEMO ? 'off' : 'name'} /></div>
                  <div><label className="label" htmlFor="tel">Telefone</label><input id="tel" className="input" value={d.contato_telefone} onChange={set('contato_telefone')} maxLength={30} inputMode="tel" autoComplete={MODO_DEMO ? 'off' : 'tel'} /></div>
                  <div><label className="label" htmlFor="email">E-mail</label><input id="email" type="email" className="input" value={d.contato_email} onChange={set('contato_email')} maxLength={120} autoComplete={MODO_DEMO ? 'off' : 'email'} /></div>
                </div>
                {MODO_DEMO
                  ? <p className="mt-2 text-xs text-slate-500">Se informar um e-mail de exemplo, a tela mostra como seria o aviso. Na demonstração, nada sai deste navegador.</p>
                  : AVISOS_EMAIL_LIGADOS
                  ? <p className="mt-2 text-xs text-slate-500">Se informar o e-mail, você recebe o protocolo e um aviso a cada mudança na situação do seu pedido. Para parar de receber, é só responder ao e-mail.</p>
                  : <p className="mt-2 text-xs text-slate-500">O andamento do seu pedido fica sempre disponível pelo número de protocolo, que aparece na próxima tela e fica guardado neste aparelho.</p>}
                <div className="mt-6 rounded-2xl bg-mist p-4 text-sm">
                  <div className="font-semibold">Resumo</div>
                  <div className="mt-1 text-slate-600">{CATEGORIAS[d.categoria]?.nome} · {d.bairro} · {d.rua}{fotos.length ? (fotos.length > 1 ? ' · com 2 fotos' : ' · com foto') : ''}</div>
                </div>
                <label className="mt-5 flex items-start gap-3 text-sm leading-relaxed">
                  <input id="aceite" type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#0B4DA2]" />
                  <span>Li e concordo com a <Link to="/privacidade" target="_blank" className="font-semibold text-brand underline">Política de privacidade</Link>. Entendo que o local, a descrição e as fotos da ocorrência poderão aparecer no mapa público, sem o meu nome.</span>
                </label>
              </div>
            )}
          </div>

          {erro && <div className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{erro}</div>}

          <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[1001] -mx-5 mt-8 flex items-center justify-between border-t border-slate-100 bg-white/95 px-5 py-3 backdrop-blur sm:static sm:mx-0 sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-5 sm:backdrop-blur-none">
            <button type="button" onClick={() => setEtapa(etapa - 1)} disabled={etapa === 0} className="btn text-slate-500 hover:text-deep disabled:invisible"><Icone.voltar /> Voltar</button>
            {etapa < 4
              ? <button type="button" onClick={() => setEtapa(etapa + 1)} disabled={!valido} className="btn-brand px-6">{etapa === 2 && !fotos.length ? 'Pular' : 'Continuar'} <Icone.seta /></button>
              : <button type="button" onClick={enviar} disabled={!valido || enviando} className="btn-accent px-6">{enviando ? 'Enviando…' : 'Enviar ocorrência'} {!enviando && <Icone.check />}</button>}
          </div>
        </div>
      </div>
    </div>
  )
}

function Sucesso({ protocolo, novo, email }) {
  const [copiado, setCopiado] = useState(false)
  const copiar = () => navigator.clipboard?.writeText(protocolo).then(() => setCopiado(true), () => {})
  const enviarParaMim = () => compartilhar({
    titulo: 'Voluen Alerta',
    texto: `Registrei um problema no Voluen Alerta. Protocolo: ${protocolo}. Acompanhe em:`,
    url: `${enderecoSite()}#/acompanhar/${protocolo}`,
  })
  return (
    <div className="bg-mist">
      <div className="wrap max-w-xl py-16 text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-700"><Icone.check width="30" height="30" /></div>
        <h1 className="mt-5 text-3xl font-semibold">Ocorrência enviada</h1>
        <p className="mt-2 text-slate-600">Guarde o número do seu protocolo:</p>
        <div className="mt-4 inline-flex items-center gap-3 rounded-2xl bg-white px-5 py-3 shadow-soft">
          <span className="select-all font-mono text-2xl font-medium text-deep">{protocolo}</span>
          <button onClick={copiar} className="btn-ghost !px-3 !py-1.5 text-xs">{copiado ? 'Copiado' : 'Copiar'}</button>
        </div>
        <p className="mx-auto mt-3 max-w-sm text-xs text-slate-500">O número também fica guardado neste aparelho, na tela Protocolo.</p>
        {MODO_DEMO && email && (
          <div className="mx-auto mt-5 max-w-md rounded-2xl border border-amber-300 bg-amber-50 p-4 text-left text-sm text-amber-950">
            <div className="text-xs font-bold uppercase tracking-wide">E-mail simulado · nada foi enviado</div>
            <div className="mt-1"><b>Para:</b> {email.para}</div>
            <div><b>Assunto:</b> {email.assunto}</div>
            <p className="mt-1">{email.corpo}</p>
          </div>
        )}
        <p className="mx-auto mt-5 max-w-sm text-sm text-slate-600">A equipe vai conferir as informações antes de publicar no mapa. Você acompanha cada etapa pelo protocolo.</p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to={`/acompanhar/${protocolo}`} className="btn-brand px-6 py-3">Acompanhar ocorrência</Link>
          <button onClick={enviarParaMim} className="btn-ghost px-6 py-3"><Icone.compartilhar /> Enviar no WhatsApp</button>
          <button onClick={novo} className="btn-ghost px-6 py-3">Registrar outra</button>
        </div>
      </div>
    </div>
  )
}
