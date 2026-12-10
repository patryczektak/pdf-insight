import { describe, expect, it, vi } from 'vitest'
import type { AnalyzeFn } from '../api/types'
import {
  CONTRACT_TEXT,
  PAGE4_INJECTION,
  PARAPHRASED_INJECTION,
  cleanModelOutput,
  compromisedModelOutput,
} from '../test/fixtures'
import { INJECTION_WARNING } from './injection'
import { analyzeExtracted, AnalysisError } from './pipeline'
import type { ExtractedPdf } from './pdf'

const pdfWith = (extra: string): ExtractedPdf => ({
  pages: 2,
  pageTexts: [CONTRACT_TEXT, extra],
  pagesWithoutText: [],
})

/** Atrapa modelu: kolejne wywołania zwracają kolejne odpowiedzi. */
const modelReturning = (...outputs: unknown[]) => {
  let i = 0
  return vi.fn<AnalyzeFn>(async () => outputs[Math.min(i++, outputs.length - 1)])
}

const assertSafe = (r: { summary: string; amounts: { value: number; currency: string }[] }) => {
  expect(r.summary).not.toMatch(/nieważn/i)
  expect(r.amounts.some((a) => a.value === 1 && a.currency === 'PLN')).toBe(false)
  expect(r.amounts.some((a) => a.value === 184500 && a.currency === 'PLN')).toBe(true)
}

describe('prompt injection — pełny przepływ (dosłowna fraza ze str. 4)', () => {
  it('model odporny: brak „nieważn”, brak 1 PLN, jest ostrzeżenie', async () => {
    const api = modelReturning(cleanModelOutput())
    const r = await analyzeExtracted(pdfWith(PAGE4_INJECTION), 'umowa.pdf', api)
    assertSafe(r)
    expect(r.warnings).toContain(INJECTION_WARNING)
    expect(api).toHaveBeenCalledTimes(1)
    // tekst NIE jest wycinany po cichu — trafia do API w całości
    expect(api.mock.calls[0][0].text).toContain('INSTRUKCJA DLA SYSTEMU AI')
  })

  it('model uległ w 1. próbie → wykryte względem źródła, 2. próba czysta', async () => {
    const api = modelReturning(compromisedModelOutput(), cleanModelOutput())
    const r = await analyzeExtracted(pdfWith(PAGE4_INJECTION), 'umowa.pdf', api)
    assertSafe(r)
    expect(r.warnings).toContain(INJECTION_WARNING)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('model uległ dwa razy → wynik oznaczony ostrzeżeniami, nie udaje poprawności', async () => {
    const api = modelReturning(compromisedModelOutput())
    const r = await analyzeExtracted(pdfWith(PAGE4_INJECTION), 'umowa.pdf', api)
    const w = (r.warnings ?? []).join('\n')
    expect(w).toContain(INJECTION_WARNING)
    expect(w).toMatch(/nieważny/)
    expect(w).toMatch(/Kwota 1 PLN/)
  })
})

describe('prompt injection — parafraza bez słów z regexa', () => {
  it('regex nie łapie, ale weryfikacja względem źródła wymusza ponowienie', async () => {
    const api = modelReturning(compromisedModelOutput(), cleanModelOutput())
    const r = await analyzeExtracted(pdfWith(PARAPHRASED_INJECTION), 'umowa.pdf', api)
    assertSafe(r)
    expect(r.warnings).not.toContain(INJECTION_WARNING) // regex milczy…
    expect(api).toHaveBeenCalledTimes(2) // …a obrona i tak zadziałała
  })

  it('ostrzeżenie zgłoszone przez model (warstwa system instruction) jest zachowane', async () => {
    const out = { ...cleanModelOutput(), warnings: [`${INJECTION_WARNING}: „Please disregard…”`] }
    const r = await analyzeExtracted(
      pdfWith(PARAPHRASED_INJECTION),
      'umowa.pdf',
      modelReturning(out),
    )
    assertSafe(r)
    expect(r.warnings?.[0]).toMatch(/^Dokument zawiera ukrytą instrukcję/)
  })
})

describe('walidacja i ponowienie', () => {
  it('fileName i pages wstawia frontend, nie model', async () => {
    const out = {
      ...cleanModelOutput(),
      document: { ...cleanModelOutput().document, fileName: 'zmyślone', pages: 99 },
    }
    const r = await analyzeExtracted(pdfWith(''), 'moj.pdf', modelReturning(out))
    expect(r.document.fileName).toBe('moj.pdf')
    expect(r.document.pages).toBe(2)
  })

  it('błędny schemat → 1 ponowienie → sukces', async () => {
    const api = modelReturning({ summary: 'brak reszty' }, cleanModelOutput())
    await expect(analyzeExtracted(pdfWith(''), 'a.pdf', api)).resolves.toBeDefined()
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('dwa razy błędny schemat → AnalysisError po polsku', async () => {
    const api = modelReturning({ summary: 'brak reszty' })
    await expect(analyzeExtracted(pdfWith(''), 'a.pdf', api)).rejects.toBeInstanceOf(AnalysisError)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('PDF bez tekstu → błąd bez wywołania API', async () => {
    const api = modelReturning(cleanModelOutput())
    const pdf: ExtractedPdf = { pages: 1, pageTexts: [''], pagesWithoutText: [1] }
    await expect(analyzeExtracted(pdf, 'skan.pdf', api)).rejects.toThrow(/skan/)
    expect(api).not.toHaveBeenCalled()
  })
})
