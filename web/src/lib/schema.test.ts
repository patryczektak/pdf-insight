import { describe, expect, it } from 'vitest'
import { validateAnalysis, type Analysis } from './schema'

const valid = (): Analysis => ({
  document: {
    fileName: 'umowa.pdf',
    pages: 4,
    language: 'pl',
    type: 'umowa',
    title: 'Umowa serwisowa',
    date: '2026-09-01',
  },
  summary: 'Umowa określa zasady współpracy. Strony to Przykład sp. z o.o. i Jan Kowalski.',
  keyPoints: ['Okres umowy 12 mies.', 'Wynagrodzenie 12 500 PLN', 'SLA 99,9%'],
  entities: { organizations: ['Przykład sp. z o.o.'], people: [] },
  amounts: [{ value: 12500, currency: 'PLN', context: 'wynagrodzenie' }],
  dates: [{ date: '2026-10-01', context: 'termin płatności' }],
  keywords: ['serwis', 'SLA'],
})

type Mut = Record<string, unknown> & { document: Record<string, unknown> }
const mutate = (fn: (o: Mut) => void): unknown => {
  const o = valid() as unknown as Mut
  fn(o)
  return o
}

describe('validateAnalysis', () => {
  it('akceptuje poprawny wynik', () => {
    expect(validateAnalysis(valid()).ok).toBe(true)
  })

  it('akceptuje null i puste tablice tam, gdzie brak informacji', () => {
    const r = validateAnalysis(
      mutate((o) => {
        o.document.title = null
        o.document.date = null
        o.entities = { organizations: [], people: [] }
        o.amounts = []
        o.dates = []
        o.keywords = []
      }),
    )
    expect(r.ok).toBe(true)
  })

  it('pozwala na dodatkowe pola i je zachowuje', () => {
    const r = validateAnalysis(
      mutate((o) => {
        o.extraction = { method: 'mixed', pagesWithoutText: [11] }
        o.warnings = ['OCR strony 11']
        o.custom = 42
        o.document.extra = 'x'
      }),
    )
    expect(r.ok).toBe(true)
    if (r.ok) expect((r.data as Record<string, unknown>).custom).toBe(42)
  })

  it.each(['summary', 'keyPoints', 'entities', 'amounts', 'dates', 'keywords', 'document'])(
    'odrzuca brak wymaganego pola %s',
    (key) => {
      expect(validateAnalysis(mutate((o) => Reflect.deleteProperty(o, key))).ok).toBe(false)
    },
  )

  it('odrzuca brak document.fileName', () => {
    expect(validateAnalysis(mutate((o) => delete o.document.fileName)).ok).toBe(false)
  })

  it.each(['2026-13-01', '2026-02-30', '01.09.2026', '2026-9-1', '2026-09-01T10:00'])(
    'odrzuca złą datę %s',
    (d) => {
      expect(validateAnalysis(mutate((o) => (o.dates = [{ date: d, context: 'x' }]))).ok).toBe(
        false,
      )
      expect(validateAnalysis(mutate((o) => (o.document.date = d))).ok).toBe(false)
    },
  )

  it.each(['zł', 'pln', 'EURO', 'US', ''])('odrzuca złą walutę %s', (c) => {
    const r = validateAnalysis(
      mutate((o) => (o.amounts = [{ value: 1, currency: c, context: 'x' }])),
    )
    expect(r.ok).toBe(false)
  })

  it('odrzuca kwotę jako string', () => {
    const r = validateAnalysis(
      mutate((o) => (o.amounts = [{ value: '12 500', currency: 'PLN', context: 'x' }])),
    )
    expect(r.ok).toBe(false)
  })

  it.each(['pol', 'PL', 'polski'])('odrzuca zły kod języka %s', (l) => {
    expect(validateAnalysis(mutate((o) => (o.document.language = l))).ok).toBe(false)
  })

  it('odrzuca nieznany typ dokumentu', () => {
    expect(validateAnalysis(mutate((o) => (o.document.type = 'list'))).ok).toBe(false)
  })

  it('odrzuca niecałkowitą liczbę stron', () => {
    expect(validateAnalysis(mutate((o) => (o.document.pages = 2.5))).ok).toBe(false)
  })

  it('wymaga 3–7 kluczowych punktów', () => {
    expect(validateAnalysis(mutate((o) => (o.keyPoints = ['a', 'b']))).ok).toBe(false)
    expect(validateAnalysis(mutate((o) => (o.keyPoints = Array(8).fill('a')))).ok).toBe(false)
  })

  it('ogranicza amounts do 15 pozycji', () => {
    const many = Array.from({ length: 16 }, () => ({ value: 1, currency: 'PLN', context: 'x' }))
    expect(validateAnalysis(mutate((o) => (o.amounts = many))).ok).toBe(false)
  })

  it('zwraca czytelne ścieżki błędów', () => {
    const r = validateAnalysis(mutate((o) => (o.document.language = 'POL')))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.issues[0]).toMatch(/^document\.language:/)
  })

  it('odrzuca nie-obiekt', () => {
    expect(validateAnalysis(null).ok).toBe(false)
    expect(validateAnalysis('{}').ok).toBe(false)
  })
})
