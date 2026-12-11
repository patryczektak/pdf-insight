import { useCallback, useState } from 'react'
import { ApiError, api, isMockApi } from './api/client'
import { Dropzone } from './components/Dropzone'
import { HistoryList } from './components/HistoryList'
import { ResultsView } from './components/ResultsView'
import { ErrorPanel, LoadingPanel } from './components/StatusPanels'
import { validatePdfFile } from './lib/fileValidation'
import { addToHistory, clearHistory, loadHistory, type HistoryEntry } from './lib/history'
import { extractPdf } from './lib/pdf'
import { AnalysisError, analyzeExtracted } from './lib/pipeline'
import type { Analysis } from './lib/schema'

type State =
  | { kind: 'idle' }
  | { kind: 'loading'; label: string }
  | { kind: 'error'; message: string; retryFile: File | null }
  | { kind: 'done'; data: Analysis }

export default function App() {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory())

  const run = useCallback(async (file: File) => {
    setState({ kind: 'loading', label: 'Sprawdzam plik…' })
    const check = await validatePdfFile(file)
    if (!check.ok) {
      setState({ kind: 'error', message: check.message, retryFile: null })
      return
    }
    try {
      setState({ kind: 'loading', label: 'Odczytuję tekst z PDF…' })
      const pdf = await extractPdf(await file.arrayBuffer())
      setState({ kind: 'loading', label: 'Analizuję treść z pomocą AI…' })
      const data = await analyzeExtracted(pdf, file.name, api, {
        onProgress: (label) => setState({ kind: 'loading', label }),
      })
      setState({ kind: 'done', data })
      setHistory(addToHistory(data))
    } catch (e) {
      const message =
        e instanceof AnalysisError || e instanceof ApiError
          ? e.message
          : e instanceof Error && e.name === 'PasswordException'
            ? 'Plik jest chroniony hasłem — nie można go odczytać.'
            : 'Nie udało się przetworzyć pliku. Sprawdź połączenie i spróbuj ponownie.'
      setState({ kind: 'error', message, retryFile: file })
    }
  }, [])

  const reset = () => setState({ kind: 'idle' })

  return (
    <div className="app">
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
              onOpen={(e) => setState({ kind: 'done', data: e.data })}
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
            message={state.message}
            onRetry={state.retryFile ? () => state.retryFile && run(state.retryFile) : undefined}
            onReset={reset}
          />
        )}
        {state.kind === 'done' && <ResultsView data={state.data} onReset={reset} />}
      </main>
    </div>
  )
}
