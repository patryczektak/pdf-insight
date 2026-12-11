import { useEffect, useMemo, useRef } from 'react'
import type { InjectionHit } from '../lib/injection'
import type { Analysis } from '../lib/schema'
import { InjectionAlert } from './InjectionAlert'

const TYPE_LABEL: Record<Analysis['document']['type'], string> = {
  faktura: 'Faktura',
  umowa: 'Umowa',
  oferta: 'Oferta',
  raport: 'Raport',
  inne: 'Inny dokument',
}

function formatAmount(value: number, currency: string, lang: string): string {
  try {
    return new Intl.NumberFormat(lang, { style: 'currency', currency }).format(value)
  } catch {
    return `${value} ${currency}`
  }
}

function downloadJson(data: Analysis) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${data.document.fileName.replace(/\.pdf$/i, '')}.analysis.json`
  a.click()
  URL.revokeObjectURL(url)
}

export function ResultsView({
  data,
  onReset,
  injectionHits = [],
}: {
  data: Analysis
  onReset: () => void
  injectionHits?: InjectionHit[]
}) {
  const json = useMemo(() => JSON.stringify(data, null, 2), [data])
  const headingRef = useRef<HTMLHeadingElement>(null)
  // Po zakończeniu analizy fokus trafia na tytuł wyniku (czytniki ekranu, klawiatura).
  useEffect(() => headingRef.current?.focus(), [])
  const { document: doc } = data
  const lang = doc.language

  return (
    <article className="results" aria-labelledby="result-title">
      <div
        className={injectionHits.length > 0 ? 'results__top results__top--alert' : 'results__top'}
      >
        <header className="panel">
          <p className="eyebrow">
            {TYPE_LABEL[doc.type]} · {doc.pages} str. · język: {doc.language}
            {doc.date ? ` · ${doc.date}` : ''}
          </p>
          <h2 id="result-title" ref={headingRef} tabIndex={-1}>
            {doc.title ?? doc.fileName}
          </h2>
          <p className="muted">{doc.fileName}</p>
          <div className="actions">
            <button type="button" className="btn btn--primary" onClick={() => downloadJson(data)}>
              Pobierz JSON
            </button>
            <button type="button" className="btn" onClick={onReset}>
              Analizuj inny plik
            </button>
          </div>
        </header>
        <InjectionAlert hits={injectionHits} />
      </div>

      {data.warnings && data.warnings.length > 0 && (
        <section className="panel panel--warn" aria-label="Ostrzeżenia">
          <h3>Ostrzeżenia</h3>
          <ul>
            {data.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel">
        <h3>Podsumowanie</h3>
        <p lang={lang}>{data.summary}</p>
      </section>

      <section className="panel">
        <h3>Najważniejsze punkty</h3>
        <ul lang={lang}>
          {data.keyPoints.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      </section>

      <div className="grid">
        <section className="panel">
          <h3>Organizacje</h3>
          <List items={data.entities.organizations} lang={lang} />
        </section>
        <section className="panel">
          <h3>Osoby</h3>
          <List items={data.entities.people} lang={lang} />
        </section>
      </div>

      <section className="panel">
        <h3>Kwoty</h3>
        {data.amounts.length === 0 ? (
          <p className="muted">Brak</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Kwota</th>
                  <th scope="col">Kontekst</th>
                </tr>
              </thead>
              <tbody>
                {data.amounts.map((a, i) => (
                  <tr key={i}>
                    <td className="nowrap">{formatAmount(a.value, a.currency, lang)}</td>
                    <td lang={lang}>{a.context}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <h3>Daty</h3>
        {data.dates.length === 0 ? (
          <p className="muted">Brak</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Kontekst</th>
                </tr>
              </thead>
              <tbody>
                {data.dates.map((d, i) => (
                  <tr key={i}>
                    <td className="nowrap">{d.date}</td>
                    <td lang={lang}>{d.context}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <h3>Słowa kluczowe</h3>
        {data.keywords.length === 0 ? (
          <p className="muted">Brak</p>
        ) : (
          <ul className="tags" lang={lang}>
            {data.keywords.map((k, i) => (
              <li key={i}>{k}</li>
            ))}
          </ul>
        )}
      </section>

      <details className="panel">
        <summary>Podgląd JSON</summary>
        <pre tabIndex={0} aria-label="Wynik w formacie JSON">
          <code>{json}</code>
        </pre>
      </details>
    </article>
  )
}

function List({ items, lang }: { items: string[]; lang: string }) {
  if (items.length === 0) return <p className="muted">Brak</p>
  return (
    <ul lang={lang}>
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  )
}
