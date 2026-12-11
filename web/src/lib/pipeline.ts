import type { Api } from '../api/types'
import {
  detectInjection,
  injectionWarning,
  INJECTION_WARNING_PREFIX,
  truncate,
  type InjectionHit,
} from './injection'
import { buildDocumentText, type ExtractedPdf } from './pdf'
import { validateAnalysis, type Analysis } from './schema'
import { joinBrokenNumbers, verifyAgainstSource } from './verify'

export class AnalysisError extends Error {}

/** Maks. 2 wywołania API: pierwsze + 1 ponowienie (błędny schemat lub podejrzany wynik). */
const MAX_ATTEMPTS = 2

export interface AnalyzeOptions {
  signal?: AbortSignal
  onProgress?: (label: string) => void
  /** Trafienia detektora ukrytych instrukcji (z numerami stron) — tylko dla UI, poza schematem. */
  onInjectionHits?: (hits: InjectionHit[]) => void
}

/**
 * Strony bez warstwy tekstowej → OCR (Gemini vision przez Workera) → doklejenie do tekstu.
 * Nieudany OCR nie przerywa analizy, tylko daje widoczne ostrzeżenie.
 */
async function runOcr(pdf: ExtractedPdf, api: Api, opts: AnalyzeOptions) {
  const pageTexts = [...pdf.pageTexts]
  const ocrDone: number[] = []
  if (pdf.scans.length > 0) {
    opts.onProgress?.(
      `Odczytuję zeskanowane strony (OCR): ${pdf.scans.map((s) => s.page).join(', ')}…`,
    )
    const results = await Promise.allSettled(pdf.scans.map((s) => api.ocr(s.image, opts.signal)))
    results.forEach((r, i) => {
      const page = pdf.scans[i].page
      if (r.status === 'fulfilled' && r.value.trim().length > 0) {
        pageTexts[page - 1] = joinBrokenNumbers(r.value.trim())
        ocrDone.push(page)
      }
    })
  }
  const failed = pdf.pagesWithoutText.filter((p) => !ocrDone.includes(p))
  return { pageTexts, ocrDone, failed }
}

export function extractionMethod(pages: number, pagesWithoutText: number[], ocrDone: number[]) {
  if (ocrDone.length === 0) return 'text' as const
  return pagesWithoutText.length === pages ? ('ocr' as const) : ('mixed' as const)
}

/**
 * Wysyła tekst do API, uzupełnia pola znane frontendowi (fileName, pages, extraction),
 * waliduje Zodem i sprawdza wynik względem tekstu źródłowego.
 * Błędny schemat lub podejrzany wynik → 1 ponowna próba.
 */
export async function analyzeExtracted(
  pdf: ExtractedPdf,
  fileName: string,
  api: Api,
  opts: AnalyzeOptions = {},
): Promise<Analysis> {
  const { pageTexts, ocrDone, failed } = await runOcr(pdf, api, opts)
  // Tekst źródłowy = to, co wysyłamy (po scaleniu z OCR) — wobec niego weryfikujemy kwoty.
  const text = buildDocumentText(pageTexts, ocrDone)
  if (!text.trim()) {
    throw new AnalysisError(
      'Nie udało się odczytać tekstu z pliku (brak warstwy tekstowej, a OCR się nie powiódł).',
    )
  }

  const hits = detectInjection(text)
  opts.onInjectionHits?.(hits)
  const localWarnings: string[] = []
  if (hits.length > 0) localWarnings.push(injectionWarning(hits))
  if (ocrDone.length > 0) {
    localWarnings.push(
      `Strony bez warstwy tekstowej odczytano przez OCR: ${ocrDone.join(', ')}. Odczyt może zawierać błędy — zweryfikuj dane z tych stron.`,
    )
  }
  if (failed.length > 0) {
    localWarnings.push(
      `Nie udało się odczytać stron bez warstwy tekstowej: ${failed.join(', ')}. Ich treść NIE została uwzględniona w analizie.`,
    )
  }
  const extraction = {
    method: extractionMethod(pdf.pages, pdf.pagesWithoutText, ocrDone),
    pagesWithoutText: pdf.pagesWithoutText,
  }

  opts.onProgress?.('Analizuję treść z pomocą AI…')
  let lastIssues: string[] = []
  let suspiciousResult: Analysis | null = null
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const raw = await api.analyze({ text }, opts.signal)
    const result = validateAnalysis(enrich(raw, pdf, fileName, extraction))
    if (!result.ok) {
      lastIssues = result.issues
      continue
    }
    const report = verifyAgainstSource(result.data, text)
    const finalResult = withWarnings(
      result.data,
      [...localWarnings, ...report.warnings],
      hits.length > 0,
    )
    if (!report.suspicious) return finalResult
    suspiciousResult = finalResult
  }
  // Oba wyniki podejrzane: pokazujemy ostatni poprawny, ale z widocznymi ostrzeżeniami.
  if (suspiciousResult) return suspiciousResult
  throw new AnalysisError(
    `AI zwróciło odpowiedź niezgodną ze schematem (2 próby). Szczegóły: ${lastIssues.slice(0, 3).join('; ')}`,
  )
}

function enrich(
  raw: unknown,
  pdf: ExtractedPdf,
  fileName: string,
  extraction: { method: 'text' | 'ocr' | 'mixed'; pagesWithoutText: number[] },
): unknown {
  if (typeof raw !== 'object' || raw === null) return raw
  const r = raw as Record<string, unknown>
  const doc = typeof r.document === 'object' && r.document !== null ? r.document : {}
  return {
    ...r,
    document: { ...doc, fileName, pages: pdf.pages },
    extraction,
  }
}

/**
 * Scala ostrzeżenia lokalne z ostrzeżeniami modelu/Workera. Ostrzeżenie o injection występuje raz
 * i nigdy z pełnym cytatem: przy trafieniu detektora zostaje wersja lokalna (strona + krótki
 * fragment), a ostrzeżenie zgłoszone tylko przez model (parafraza) jest skracane.
 */
function withWarnings(data: Analysis, local: string[], detected: boolean): Analysis {
  const isInjection = (w: string) => w.startsWith(INJECTION_WARNING_PREFIX)
  const fromModel = data.warnings ?? []
  const modelInjection = fromModel.find(isInjection)
  const rest = fromModel.filter((w) => !isInjection(w))
  const shortened = !detected && modelInjection ? [shortenModelInjection(modelInjection)] : []
  return { ...data, warnings: [...new Set([...local, ...shortened, ...rest])] }
}

function shortenModelInjection(w: string): string {
  const quote = /[„"“]([^”"]+)[”"]?/.exec(w)?.[1]
  return quote
    ? `${INJECTION_WARNING_PREFIX} („${truncate(quote, 60)}”) — została zignorowana.`
    : `${INJECTION_WARNING_PREFIX} — została zignorowana.`
}
