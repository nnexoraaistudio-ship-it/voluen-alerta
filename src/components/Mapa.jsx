import { fotosDe } from '../lib/fotosOcorrencia'
import { useEffect } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle, useMapEvents, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { CATEGORIAS } from '../lib/constants'
import { CENTRO_MAPA } from '../config'
import { StatusPill } from './ui'
import { data } from '../lib/format'
import CamadaCalor from './CamadaCalor'

const icones = {}
const iconeDe = (cor, grande) => {
  const k = cor + grande
  if (!icones[k]) icones[k] = L.divIcon({ className: '', html: `<div class="pin ${grande ? 'pin-escolha' : ''}" style="background:${cor}"></div>`, iconSize: grande ? [30, 30] : [18, 18], iconAnchor: grande ? [15, 15] : [9, 9] })
  return icones[k]
}
const LIMITES = [[-5.75, -47.7], [-5.3, -47.25]]

function Clique({ onPick }) {
  useMapEvents({ click: (e) => onPick && onPick([e.latlng.lat, e.latlng.lng]) })
  return null
}
function Voar({ alvo, zoom }) {
  const map = useMap()
  useEffect(() => { if (alvo) map.flyTo(alvo, zoom ?? Math.max(map.getZoom(), 15), { duration: 0.6 }) }, [alvo?.[0], alvo?.[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export default function Mapa({ pontos = [], escolha, onPick, foco, linhas = [], className = 'h-[420px]', zoom = 13, interativo = true, calor = null, precisao = null }) {
  return (
    <MapContainer center={escolha || CENTRO_MAPA} zoom={escolha ? 16 : zoom} minZoom={11} maxBounds={LIMITES} scrollWheelZoom={interativo} dragging={interativo} className={`w-full ${className}`}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />
      <Clique onPick={onPick} />
      <Voar alvo={foco || escolha} />
      {calor && <CamadaCalor pontos={calor} />}
      {!calor && pontos.map((o) => (
        <Marker key={o.id} position={[o.lat, o.lng]} icon={iconeDe(CATEGORIAS[o.categoria]?.cor || '#475569')}>
          <Popup maxWidth={260}>
            <div className="w-56 space-y-2">
              {fotosDe(o).length > 0 && (
                <div className="flex gap-1">
                  {fotosDe(o).map((u) => <img key={u} src={u} alt="" className={`h-28 min-w-0 flex-1 rounded-lg object-cover ${fotosDe(o).length > 1 ? 'w-1/2' : 'w-full'}`} loading="lazy" />)}
                </div>
              )}
              <div className="font-display text-[15px] font-semibold text-deep">{CATEGORIAS[o.categoria]?.nome}</div>
              <div className="text-xs text-slate-500">{o.bairro} · {o.rua} · {data(o.created_at)}</div>
              {o.descricao && <p className="!my-1 text-[13px] leading-snug text-slate-700">{o.descricao}</p>}
              <div className="flex items-center justify-between gap-2"><StatusPill status={o.status} /><span className="font-mono text-[11px] text-slate-400">{o.protocolo}</span></div>
            </div>
          </Popup>
        </Marker>
      ))}
      {linhas.length > 0 && <Polyline positions={linhas} pathOptions={{ color: '#2BB3E6', weight: 7, opacity: 0.85 }} />}
      {escolha && precisao > 15 && <Circle center={escolha} radius={Math.min(precisao, 500)} pathOptions={{ color: '#2BB3E6', weight: 1, fillOpacity: 0.12 }} />}
      {escolha && (
        <Marker position={escolha} icon={iconeDe('#0B4DA2', true)} draggable={!!onPick}
          eventHandlers={onPick ? { dragend: (e) => { const p = e.target.getLatLng(); onPick([p.lat, p.lng]) } } : undefined} />
      )}
    </MapContainer>
  )
}
