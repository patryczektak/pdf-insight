import { useCallback, useState } from 'react'
import { ApiError, api, isMockApi } from './api/client'
import { Dropzone } from './components/Dropzone'
import { HistoryList } from './components/HistoryList'
import { ResultsView } from './components/ResultsView'
import { ErrorPanel, LoadingPanel } from './components/StatusPanels'
import { validatePdfFile } from './lib/fileValidation'
import { errorView, type ErrorView } from './lib/errorView'
import { addToHistory, clearHistory, loadHistory, type HistoryEntry } from './lib/history'
import type { InjectionHit } from './lib/injection'
import { extractPdf } from './lib/pdf'
import { AnalysisError, analyzeExtracted } from './lib/pipeline'
import type { Analysis } from './lib/schema'

type State =
  | { kind: 'idle' }
  | { kind: 'loading'; label: string }
  | { kind: 'error'; view: ErrorView; retryFile: File | null }
  | { kind: 'done'; data: Analysis; hits: InjectionHit[] }

export default function App() {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory())

  const run = useCallback(async (file: File) => {
    setState({ kind: 'loading', label: 'Sprawdzam plik…' })
    const check = await validatePdfFile(file)
    if (!check.ok) {
      setState({
        kind: 'error',
        view: errorView(undefined, check.message, { hasFile: false }),
        retryFile: null,
      })
      return
    }
    try {
      setState({ kind: 'loading', label: 'Odczytuję tekst z PDF…' })
      const pdf = await extractPdf(await file.arrayBuffer())
      setState({ kind: 'loading', label: 'Analizuję treść z pomocą AI…' })
      let hits: InjectionHit[] = []
      const data = await analyzeExtracted(pdf, file.name, api, {
        onProgress: (label) => setState({ kind: 'loading', label }),
        onInjectionHits: (h) => (hits = h),
      })
      setState({ kind: 'done', data, hits })
      setHistory(addToHistory(data, undefined, undefined, hits))
    } catch (e) {
      const message =
        e instanceof AnalysisError || e instanceof ApiError
          ? e.message
          : e instanceof Error && e.name === 'PasswordException'
            ? 'Plik jest chroniony hasłem — nie można go odczytać.'
            : 'Nie udało się przetworzyć pliku. Sprawdź połączenie i spróbuj ponownie.'
      const apiErr = e instanceof ApiError ? e : undefined
      setState({
        kind: 'error',
        view: errorView(apiErr?.code, message, {
          retryAfterSec: apiErr?.retryAfterSec,
          hasFile: true,
        }),
        retryFile: file,
      })
    }
  }, [])

  const reset = () => setState({ kind: 'idle' })

  return (
    <div className={state.kind === 'done' && state.hits.length > 0 ? 'app app--wide' : 'app'}>
      <header className="app__header">
        <h1>PDF Insight</h1>
        <p className="muted">Wgraj PDF — otrzymasz krótkie podsumowanie i dane w formacie JSON.</p>
        {isMockApi && (
          <p className="notice" role="note">
            Tryb demonstracyjny: brak VITE_API_URL, wyniki pochodzą z atrapy API.
          </p>
        )}
      </header>

      <main>
        {state.kind === 'idle' && (
          <>
            <Dropzone onFile={run} />
            <p className="notice" role="note">
              Treść pliku zostanie wysłana do zewnętrznego API AI (Google). Nie wgrywaj dokumentów
              zawierających dane, których nie możesz udostępnić.
            </p>
            <HistoryList
              entries={history}
              onOpen={(e) => setState({ kind: 'done', data: e.data, hits: e.injectionHits ?? [] })}
              onClear={() => {
                clearHistory()
                setHistory([])
              }}
            />
          </>
        )}
        {state.kind === 'loading' && <LoadingPanel label={state.label} />}
        {state.kind === 'error' && (
          <ErrorPanel
            key={state.retryFile?.name ?? 'err'}
            view={state.view}
            onRetry={state.retryFile ? () => state.retryFile && run(state.retryFile) : undefined}
            onReset={reset}
          />
        )}
        {state.kind === 'done' && (
          <ResultsView data={state.data} injectionHits={state.hits} onReset={reset} />
        )}
      </main>
    </div>
  )
}
