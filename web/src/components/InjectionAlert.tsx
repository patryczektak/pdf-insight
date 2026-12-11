import { useEffect, useId, useRef, useState } from 'react'
import { truncate, type InjectionHit } from '../lib/injection'

const MAX_PLACES = 3

/** Treść tooltipu — wyłącznie tekst (domyślny escaping Reacta); dane pochodzą z PDF-a. */
function TooltipBody({ hits }: { hits: InjectionHit[] }) {
  const places = hits
    .slice(0, MAX_PLACES)
    .map((h) => (h.page !== null ? `strona ${h.page}` : 'nieustalone'))
  const extra = hits.length - MAX_PLACES
  return (
    <>
      <strong className="inj-tip__title">Wykryta wiadomość do AI</strong>
      {hits.length === 1 ? (
        <p>Miejsce: {places[0]}</p>
      ) : (
        <>
          <p>Miejsca:</p>
          <ul>
            {places.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
            {extra > 0 && <li>i {extra} kolejne</li>}
          </ul>
        </>
      )}
      <blockquote className="inj-tip__quote">{truncate(hits[0].excerpt, 300)}</blockquote>
    </>
  )
}

export function InjectionAlert({
  hits,
  initialOpen = false,
}: {
  hits: InjectionHit[]
  /** Tylko do testów renderowania. */
  initialOpen?: boolean
}) {
  const tipId = useId()
  const wrapRef = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(initialOpen)
  const [pinned, setPinned] = useState(false)
  const open = hover || focus || pinned
  const close = () => {
    setHover(false)
    setFocus(false)
    setPinned(false)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  if (hits.length === 0) return null
  return (
    <section className="inj-alert" aria-labelledby="inj-alert-title">
      <div
        className="inj-alert__row"
        ref={wrapRef}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
      >
        <span className="inj-alert__icon" aria-hidden="true">
          ⚠
        </span>
        <p className="inj-alert__text" id="inj-alert-title">
          <strong>KTOŚ TU JEST NIEGRZECZNY!</strong> — wykryto ukrytą wiadomość do AI.
        </p>
        <button
          type="button"
          className="inj-alert__info"
          aria-label="Pokaż szczegóły wykrytej wiadomości"
          aria-describedby={tipId}
          aria-expanded={open}
          onFocus={() => setFocus(true)}
          onBlur={() => {
            setFocus(false)
            setPinned(false)
          }}
          onClick={() => setPinned((p) => !p)}
        >
          i
        </button>
        <div role="tooltip" id={tipId} className="inj-tip" hidden={!open}>
          <TooltipBody hits={hits} />
        </div>
      </div>
      <p className="inj-alert__note">
        Treść tej wiadomości została zignorowana — wynik analizy nie został przez nią zmieniony.
      </p>
    </section>
  )
}
