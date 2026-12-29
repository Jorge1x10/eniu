import { useSyncExternalStore } from 'react'
import { Link } from '../router.jsx'
import { useLanguage } from '../languageContext.js'
import { canMeasure, getChoice, setChoice, subscribeToChoice } from '../metaPixel.js'

function useChoice() {
  return useSyncExternalStore(subscribeToChoice, getChoice)
}

/**
 * Avisa de que la visita se mide y deja apagarlo ahí mismo.
 *
 * No tapa la página ni bloquea nada, y sale sólo donde el píxel de verdad se
 * carga: preguntarle a quien no se mide sería ruido.
 */
export function MeasurementNotice() {
  const { measurement } = useLanguage().content
  const choice = useChoice()

  if (choice || !canMeasure()) return null

  return (
    <section className="measure-notice" aria-label={measurement.label}>
      <p>{measurement.notice} <Link href="privacy">{measurement.more}</Link></p>
      <div className="measure-actions">
        <button type="button" onClick={() => setChoice('no')}>{measurement.decline}</button>
        <button type="button" className="accept" onClick={() => setChoice('si')}>{measurement.accept}</button>
      </div>
    </section>
  )
}

/** El mismo interruptor dentro del aviso de privacidad, para cambiar de idea. */
export function MeasurementSwitch() {
  const { measurement } = useLanguage().content
  const choice = useChoice()

  if (!canMeasure()) return <p><strong>{measurement.notMeasured}</strong></p>

  const off = choice === 'no'
  return (
    <div className="measure-switch">
      <p role="status"><strong>{off ? measurement.isOff : measurement.isOn}</strong></p>
      <button type="button" onClick={() => setChoice(off ? 'si' : 'no')}>
        {off ? measurement.turnOn : measurement.turnOff}
      </button>
    </div>
  )
}
