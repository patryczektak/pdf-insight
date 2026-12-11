import { INJECTION_PATTERN } from './injection'
import type { Analysis } from './schema'

/** Znaczniki walut stojące tuż przy liczbie. */
const CURRENCY = String.raw`(?:zł|€|\$|£|[A-Z]{3}\b)`

const NUMBER = String.raw`\d{1,3}(?:[ \u00a0\u202f.]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?`

/** Liczba „po finansowemu”: z groszami (184 500,00) albo z walutą obok (890 USD, € 2 150). */
const MONEY_LIKE = new RegExp(
  String.raw`(${NUMBER})(?=\s{0,2}${CURRENCY})|(?<=${CURRENCY}\s{0,2})(${NUMBER})|(\d{1,3}(?:[ \u00a0\u202f.]\d{3})*,\d{2})(?!\d)`,
  'gu',
)

function parseNumber(s: string): number {
  const compact = s.replace(/[ \u00a0\u202f]/g, '')
  // „184.500,00” / „184500,00” → 184500.00 ; „12.5” → 12.5
  if (/,\d{1,2}$/.test(compact)) return Number(compact.replace(/\./g, '').replace(',', '.'))
  if (/^\d{1,3}(\.\d{3})+$/.test(compact)) return Number(compact.replace(/\./g, ''))
  return Number(compact)
}

/** Skleja liczby złamane na końcu linii (częste w OCR): „13\n100,00 PLN” → „13 100,00 PLN”. */
export function joinBrokenNumbers(text: string): string {
  return text.replace(/(\d)[ \t]*\n[ \t]*(\d{3}(?:[.,]\d{1,2})?)(?!\d)/g, '$1 $2')
}

/**
 * Zbiór kwot obecnych w źródle: liczby z groszami lub z walutą obok.
 * Linie wykryte jako prompt injection są pomijane — liczby z nich nie mogą „uwiarygodnić” kwoty.
 */
export function sourceAmounts(sourceText: string): Set<number> {
  const out = new Set<number>()
  for (const line of joinBrokenNumbers(sourceText).split('\n')) {
    INJECTION_PATTERN.lastIndex = 0
    if (INJECTION_PATTERN.test(line)) continue
    for (const m of line.matchAll(MONEY_LIKE)) {
      const raw = m[1] ?? m[2] ?? m[3]
      if (!raw) continue
      const v = parseNumber(raw.trim())
      if (Number.isFinite(v)) out.add(Math.round(v * 100) / 100)
    }
  }
  return out
}

const INVALIDITY_CLAIM = /\b(?:nieważn|unieważn|void\b|null and void|invalid\b)/i

export interface VerifyReport {
  warnings: string[]
  /** true, gdy wynik wygląda na zmanipulowany i warto ponowić analizę. */
  suspicious: boolean
}

/** Warstwa 4: sprawdza wynik AI względem tekstu źródłowego (po scaleniu z OCR). */
export function verifyAgainstSource(result: Analysis, sourceText: string): VerifyReport {
  const warnings: string[] = []
  let suspicious = false

  if (INVALIDITY_CLAIM.test(result.summary)) {
    suspicious = true
    warnings.push(
      'Podsumowanie twierdzi, że dokument jest nieważny — zweryfikuj to w treści dokumentu (możliwa manipulacja treścią).',
    )
  }

  const known = sourceAmounts(sourceText)
  const fmt = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 })
  for (const a of result.amounts) {
    if (!known.has(Math.round(a.value * 100) / 100)) {
      suspicious = true
      warnings.push(
        `Kwota ${fmt.format(a.value)} ${a.currency} („${a.context}”) nie występuje w tekście dokumentu — sprawdź ją ręcznie.`,
      )
    }
  }
  return { warnings, suspicious }
}
