import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ID = '1234567890'
let stored
let scripts

/** Una visita: el módulo se importa de nuevo porque recuerda la elección. */
async function visit({ id = ID, host = 'eniu.app', timeZone = 'America/Mexico_City', gpc = false } = {}) {
  vi.resetModules()
  vi.stubEnv('VITE_META_PIXEL_ID', id)
  vi.stubGlobal('window', {
    location: { hostname: host },
    localStorage: {
      getItem: (key) => stored[key] ?? null,
      setItem: (key, value) => { stored[key] = value },
    },
  })
  vi.stubGlobal('navigator', { globalPrivacyControl: gpc })
  vi.stubGlobal('document', {
    cookie: '',
    createElement: () => ({}),
    head: { appendChild: (script) => scripts.push(script.src) },
  })
  vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function () {
    return { resolvedOptions: () => ({ timeZone }) }
  })
  return import('./metaPixel.js')
}

const sent = () => (window.fbq?.queue || []).map((args) => [...args])

beforeEach(() => { stored = {}; scripts = [] })
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('píxel de Meta', () => {
  it('se carga una vez y manda la página y el clic al registro', async () => {
    const pixel = await visit()
    pixel.trackPageView()
    pixel.trackSignupClick('pro')

    expect(scripts).toEqual(['https://connect.facebook.net/en_US/fbevents.js'])
    expect(sent()).toEqual([
      ['set', 'autoConfig', false, ID],
      ['init', ID],
      ['track', 'PageView', undefined],
      ['track', 'Lead', { content_name: 'pro' }],
    ])
  })

  it.each([
    ['no hay ID', { id: '' }],
    ['el ID no es un número', { id: 'PENDIENTE' }],
    ['es una vista previa', { host: 'eniu-git-rama.vercel.app' }],
    ['la visita viene de Europa', { timeZone: 'Europe/Madrid' }],
    ['el navegador manda Global Privacy Control', { gpc: true }],
  ])('no carga nada si %s', async (_, options) => {
    const pixel = await visit(options)
    pixel.trackPageView()
    pixel.trackSignupClick('pro')

    expect(pixel.canMeasure()).toBe(false)
    expect(scripts).toEqual([])
    expect(window.fbq).toBeUndefined()
  })

  it('apagarlo corta la visita en curso y las siguientes', async () => {
    let pixel = await visit()
    pixel.trackPageView()
    pixel.setChoice('no')
    pixel.trackSignupClick('pro')

    expect(sent().at(-1)).toEqual(['consent', 'revoke'])
    expect(sent().some(([, event]) => event === 'Lead')).toBe(false)

    scripts = []
    pixel = await visit()
    pixel.trackPageView()
    expect(scripts).toEqual([])
  })

  it('respeta la elección aunque el navegador no deje guardarla', async () => {
    const pixel = await visit()
    window.localStorage = {
      getItem() { throw new Error('bloqueado') },
      setItem() { throw new Error('bloqueado') },
    }
    expect(pixel.getChoice()).toBe(null)
    pixel.setChoice('no')
    pixel.trackPageView()
    expect(scripts).toEqual([])
  })
})
