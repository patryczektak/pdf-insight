import type { HistoryEntry } from '../lib/history'

const TYPE_LABEL: Record<string, string> = {
  faktura: 'Faktura',
  umowa: 'Umowa',
  oferta: 'Oferta',
  raport: 'Raport',
  inne: 'Inny',
}

const dateFmt = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'short', timeStyle: 'short' })

interface Props {
  entries: HistoryEntry[]
  onOpen: (entry: HistoryEntry) => void
  onClear: () => void
}

export function HistoryList({ entries, onOpen, onClear }: Props) {
  if (entries.length === 0) return null
  return (
    <section className="panel history" aria-labelledby="history-title">
      <div className="history__head">
        <h2 id="history-title">Ostatnie analizy</h2>
        <button type="button" className="btn btn--small" onClick={onClear}>
          Wyczyść historię
        </button>
      </div>
      <p className="muted history__note">Zapisane tylko w tej przeglądarce (localStorage).</p>
      <ul className="history__list">
        {entries.map((e) => (
          <li key={e.id}>
            <button type="button" className="history__item" onClick={() => onOpen(e)}>
              <span className="history__name">
                {e.data.document.title ?? e.data.document.fileName}
              </span>
              <span className="history__meta">
                {TYPE_LABEL[e.data.document.type] ?? e.data.document.type} ·{' '}
                {e.data.document.fileName} · {dateFmt.format(new Date(e.savedAt))}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
