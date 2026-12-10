import type { AnalyzeFn } from '../api/types'
import { detectInjection, INJECTION_WARNING } from './injection'
import { buildDocumentText, type ExtractedPdf } from './pdf'
import { validateAnalysis, type Analysis } from './schema'
import { verifyAgainstSource } from './verify'

export class AnalysisError extends Error {}

/** Maks. 2 wywołania API: pierwsze + 1 ponowienie (błędny schemat lub podejrzany wynik). */
const MAX_ATTEMPTS = 2

/**
 * Wysyła tekst do API, uzupełnia pola znane frontendowi (fileName, pages, extraction),
 * waliduje Zodem i sprawdza wynik względem tekstu źródłowego.
 * Błędny schemat lub podejrzany wynik → 1 ponowna próba.
 */
export async function analyzeExtracted(
  pdf: ExtractedPdf,
  fileName: string,
  analyze: AnalyzeFn,
  signal?: AbortSignal,
): Promise<Analysis> {
  // Tekst źródłowy = to, co wysyłamy (po ewentualnym scaleniu z OCR) — wobec niego weryfikujemy kwoty.
  const text = buildDocumentText(pdf.pageTexts)
  if (!text.trim()) {
    throw new AnalysisError(
      'Nie znaleziono tekstu w pliku. To prawdopodobnie skan bez warstwy tekstowej.',
    )
  }

  const localWarnings: string[] = []
  if (detectInjection(text).length > 0) localWarnings.push(INJECTION_WARNING)
  if (pdf.pagesWithoutText.length > 0) {
    localWarnings.push(
      `Strony bez warstwy tekstowej (pominięte w analizie): ${pdf.pagesWithoutText.join(', ')}.`,
    )
  }

  let lastIssues: string[] = []
  let suspiciousResult: Analysis | null = null
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const raw = await analyze({ text }, signal)
    const result = validateAnalysis(enrich(raw, pdf, fileName))
    if (!result.ok) {
      lastIssues = result.issues
      continue
    }
    const report = verifyAgainstSource(result.data, text)
    const finalResult = withWarnings(result.data, [...localWarnings, ...report.warnings])
    if (!report.suspicious) return finalResult
    suspiciousResult = finalResult
  }
  // Oba wyniki podejrzane: pokazujemy ostatni poprawny, ale z widocznymi ostrzeżeniami.
  if (suspiciousResult) return suspiciousResult
  throw new AnalysisError(
    `AI zwróciło odpowiedź niezgodną ze schematem (2 próby). Szczegóły: ${lastIssues.slice(0, 3).join('; ')}`,
  )
}

function enrich(raw: unknown, pdf: ExtractedPdf, fileName: string): unknown {
  if (typeof raw !== 'object' || raw === null) return raw
  const r = raw as Record<string, unknown>
  const doc = typeof r.document === 'object' && r.document !== null ? r.document : {}
  return {
    ...r,
    document: { ...doc, fileName, pages: pdf.pages },
    extraction: { method: 'text', pagesWithoutText: pdf.pagesWithoutText },
  }
}

/** Scala ostrzeżenia lokalne z ostrzeżeniami modelu. Ostrzeżenie o injection tylko raz (wersja modelu ma cytat). */
function withWarnings(data: Analysis, local: string[]): Analysis {
  const fromModel = data.warnings ?? []
  const modelReportedInjection = fromModel.some((w) => w.startsWith(INJECTION_WARNING))
  const ours = local.filter((w) => !(w === INJECTION_WARNING && modelReportedInjection))
  return { ...data, warnings: [...new Set([...ours, ...fromModel])] }
}
