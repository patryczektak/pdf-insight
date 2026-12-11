import { useEffect, useRef, useState } from 'react'
import { REPO_URL, type ErrorView } from '../lib/errorView'

export function LoadingPanel({ label }: { label: string }) {
  return (
    <section className="panel panel--center" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p>{label}</p>
    </section>
  )
}

export function ErrorPanel({
  view,
  onRetry,
  onReset,
}: {
  view: ErrorView
  onRetry?: () => void
  onReset: () => void
}) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headingRef.current?.focus(), [])
  const [left, setLeft] = useState(view.retryAfterSec ?? 0)
  useEffect(() => {
    if (left <= 0) return
    const t = setTimeout(() => setLeft((n) => n - 1), 1000)
    return () => clearTimeout(t)
  }, [left])
  return (
    <section className="panel panel--error" aria-labelledby="error-title">
      <h2 id="error-title" ref={headingRef} tabIndex={-1}>
        {view.title}
      </h2>
      <div role="alert">
        <p>{view.message}</p>
        {view.note && <p className="muted">{view.note}</p>}
      </div>
      {view.repoLink && (
        <p>
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            Jak uruchomić z własnym kluczem API (README)
          </a>
        </p>
      )}
      <div className="actions">
        {view.canRetry && onRetry && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={onRetry}
            disabled={left > 0}
            aria-disabled={left > 0}
          >
            {left > 0 ? `Spróbuj ponownie (za ${left} s)` : 'Spróbuj ponownie'}
          </button>
        )}
        <button type="button" className="btn" onClick={onReset}>
          Wybierz inny plik
        </button>
      </div>
    </section>
  )
}
