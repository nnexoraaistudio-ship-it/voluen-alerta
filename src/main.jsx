import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { pronto } from './lib/api'
import { MODO_DEMO } from './config'
// Fontes servidas pelo próprio site (sem Google Fonts): o endereço IP de quem visita não vai para o Google.
import '@fontsource/outfit/400.css'
import '@fontsource/outfit/500.css'
import '@fontsource/outfit/600.css'
import '@fontsource/outfit/700.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/ibm-plex-mono/500.css'
import './index.css'

// Segurança: o site não pode ser aberto dentro de outro site (evita golpes de "clique escondido").
if (window.top !== window.self) {
  document.body.innerHTML = '<p style="font-family:sans-serif;padding:24px">Abra o Voluen Alerta diretamente no navegador.</p>'
  throw new Error('Aberto dentro de outro site')
}

// Demonstração: a localização real do aparelho é desativada de vez (nem o navegador chega a perguntar).
if (MODO_DEMO) {
  try { Object.defineProperty(navigator, 'geolocation', { get: () => undefined, configurable: true }) } catch { /* nada */ }
  document.title = 'DEMONSTRAÇÃO · Voluen Alerta'
}

pronto.then(() => {
  ReactDOM.createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>)
})
