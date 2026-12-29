/**
 * Píxel de Meta: dice qué anuncio trajo a cada visita y quién pulsó «Crear mi
 * menú».
 *
 * Se carga desde aquí y no con el fragmento que Meta da para pegar en
 * `index.html`, porque ese arranca siempre. Este sólo arranca si:
 *
 * - `VITE_META_PIXEL_ID` tiene un ID. Vacío, el sitio no mide nada.
 * - La página está en `eniu.app`: ni desarrollo ni las vistas previas de
 *   Vercel deben sumar visitas falsas a la campaña.
 * - La visita viene de México, que es donde corren los anuncios. Así no hace
 *   falta pedir el permiso previo que exige Europa para cargar cookies.
 * - Quien visita no lo apagó, ni su navegador manda Global Privacy Control.
 *
 * Por lo mismo no hay `<noscript>` con la imagen de Meta: se saltaría todo.
 *
 * Lo que se mide y a quién se envía está escrito en el aviso de privacidad
 * (`pages/legal/`). Si cambia algo aquí, cambia allá.
 */

const HOSTS = ['eniu.app', 'www.eniu.app']
const CHOICE_KEY = 'eniu-medicion'

// Se deduce de la zona horaria del navegador para no consultar la ubicación.
const MEXICO_TIME_ZONES = new Set([
  'America/Mexico_City', 'America/Monterrey', 'America/Merida', 'America/Cancun',
  'America/Matamoros', 'America/Chihuahua', 'America/Ciudad_Juarez', 'America/Ojinaga',
  'America/Mazatlan', 'America/Bahia_Banderas', 'America/Hermosillo', 'America/Tijuana',
  'America/Ensenada', 'America/Santa_Isabel',
  'Mexico/General', 'Mexico/BajaSur', 'Mexico/BajaNorte',
])

const listeners = new Set()

// `undefined` es «todavía no se ha leído»; `null`, «no ha elegido».
let choice

function pixelId() {
  const id = (import.meta.env.VITE_META_PIXEL_ID || '').trim()
  return /^\d+$/.test(id) ? id : null
}

/** Si a esta visita le toca medirse, antes de preguntar qué eligió. */
export function canMeasure() {
  return Boolean(pixelId())
    && HOSTS.includes(window.location.hostname)
    && !navigator.globalPrivacyControl
    && MEXICO_TIME_ZONES.has(Intl.DateTimeFormat().resolvedOptions().timeZone)
}

/** `'si'`, `'no'` o `null` si no ha contestado el aviso. */
export function getChoice() {
  if (choice === undefined) {
    // Con el almacenamiento bloqueado el acceso lanza una excepción.
    try { choice = window.localStorage.getItem(CHOICE_KEY) } catch { choice = null }
  }
  return choice
}

export function subscribeToChoice(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setChoice(next) {
  choice = next
  // Si no se puede guardar, la elección vale al menos para esta visita.
  try { window.localStorage.setItem(CHOICE_KEY, next) } catch { /* sin almacenamiento */ }

  if (next === 'no') {
    window.fbq?.('consent', 'revoke')
    deleteMetaCookies()
  } else {
    window.fbq?.('consent', 'grant')
  }
  listeners.forEach((listener) => listener())
}

function deleteMetaCookies() {
  for (const name of ['_fbp', '_fbc']) {
    // Meta las pone en el dominio raíz, y sólo se borran nombrándolo.
    for (const domain of ['', '; domain=.eniu.app']) {
      document.cookie = `${name}=; path=/; max-age=0${domain}`
    }
  }
}

function load() {
  if (window.fbq) return

  // Lo mismo que el fragmento oficial: una cola que `fbevents.js` vacía al llegar.
  const fbq = function () {
    if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments)
    else fbq.queue.push(arguments)
  }
  fbq.push = fbq
  fbq.loaded = true
  fbq.version = '2.0'
  fbq.queue = []
  // El sitio cambia de página sin recargar y avisa él mismo: sin esto, cada
  // cambio de ancla contaría como otra visita.
  fbq.disablePushState = true
  window.fbq = fbq
  window._fbq = fbq

  const script = document.createElement('script')
  script.async = true
  script.src = 'https://connect.facebook.net/en_US/fbevents.js'
  document.head.appendChild(script)

  // Sin configuración automática: si no, Meta registra por su cuenta los
  // botones que se pulsan y los datos de la página.
  fbq('set', 'autoConfig', false, pixelId())
  fbq('init', pixelId())
}

function track(event, params) {
  if (!canMeasure() || getChoice() === 'no') return
  load()
  window.fbq('track', event, params)
}

export function trackPageView() {
  track('PageView')
}

/**
 * Clic hacia el registro. No es una cuenta creada: eso ocurre ya en el panel,
 * en `app.eniu.app`, donde este píxel no está.
 */
export function trackSignupClick(origin) {
  track('Lead', { content_name: origin })
}
