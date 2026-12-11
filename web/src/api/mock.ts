import type { AnalyzeFn, OcrFn } from './types'

/** Atrapa API do pracy nad UI bez Workera (VITE_API_URL nieustawione). */
export const mockAnalyze: AnalyzeFn = async (req, signal) => {
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, 1200)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(new DOMException('Przerwano', 'AbortError'))
    })
  })
  const firstLine = req.text.split('\n').find((l) => l.trim() && !l.startsWith('[Strona')) ?? null
  return {
    document: { language: 'pl', type: 'inne', title: firstLine, date: null },
    summary:
      'To jest przykładowe podsumowanie z atrapy API. Prawdziwa analiza pojawi się po podłączeniu Workera. Dokument został odczytany w przeglądarce.',
    keyPoints: [
      'Tryb demonstracyjny (mock)',
      'Tekst odczytany przez pdf.js',
      'Brak połączenia z AI',
    ],
    entities: { organizations: [], people: [] },
    amounts: [],
    dates: [],
    keywords: ['mock'],
    warnings: [],
  }
}

export const mockOcr: OcrFn = async () => '[atrapa OCR — brak połączenia z AI]'
