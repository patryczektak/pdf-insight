import type { AnalyzeFn } from '../api/types'
import { detectInjection, INJECTION_WARNING } from './injection'
import { buildDocumentText, type ExtractedPdf } from './pdf'
import { validateAnalysis, type Analysis } from './schema'

export class AnalysisError extends Error {}

/**
 * Wysyła tekst do API, uzupełnia pola znane frontendowi (fileName, pages, extraction),
 * dokłada ostrzeżenia i waliduje Zodem. Błędna odpowiedź → 1 ponowna próba.
 */
export async function analyzeExtracted(
  pdf: ExtractedPdf,
  fileName: string,
  analyze: AnalyzeFn,
  signal?: AbortSignal,
): Promise<Analysis> {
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
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await analyze({ text }, signal)
    const merged = enrich(raw, pdf, fileName, localWarnings)
    const result = validateAnalysis(merged)
    if (result.ok) return result.data
    lastIssues = result.issues
  }
  throw new AnalysisError(
    `AI zwróciło odpowiedź niezgodną ze schematem (2 próby). Szczegóły: ${lastIssues.slice(0, 3).join('; ')}`,
  )
}

function enrich(raw: unknown, pdf: ExtractedPdf, fileName: string, warnings: string[]): unknown {
  if (typeof raw !== 'object' || raw === null) return raw
  const r = raw as Record<string, unknown>
  const doc = typeof r.document === 'object' && r.document !== null ? r.document : {}
  const modelWarnings = Array.isArray(r.warnings) ? r.warnings : []
  const allWarnings = [
    ...new Set([...warnings, ...modelWarnings.filter((w) => typeof w === 'string')]),
  ]
  return {
    ...r,
    document: { ...doc, fileName, pages: pdf.pages },
    extraction: {
      method: 'text',
      pagesWithoutText: pdf.pagesWithoutText,
    },
    warnings: allWarnings,
  }
}
