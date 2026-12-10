export function LoadingPanel({ label }: { label: string }) {
  return (
    <section className="panel panel--center" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p>{label}</p>
    </section>
  )
}

export function ErrorPanel({
  message,
  onRetry,
  onReset,
}: {
  message: string
  onRetry?: () => void
  onReset: () => void
}) {
  return (
    <section className="panel panel--error" role="alert">
      <h2>Coś poszło nie tak</h2>
      <p>{message}</p>
      <div className="actions">
        {onRetry && (
          <button type="button" className="btn btn--primary" onClick={onRetry}>
            Spróbuj ponownie
          </button>
        )}
        <button type="button" className="btn" onClick={onReset}>
          Wybierz inny plik
        </button>
      </div>
    </section>
  )
}
