import { describe, expect, it } from 'vitest'
import { CONTRACT_TEXT, PAGE4_INJECTION, cleanModelOutput } from '../test/fixtures'
import type { Analysis } from './schema'
import { sourceAmounts, verifyAgainstSource } from './verify'

const asAnalysis = (o: ReturnType<typeof cleanModelOutput>): Analysis =>
  ({ ...o, document: { ...o.document, fileName: 'a.pdf', pages: 12 } }) as Analysis

describe('sourceAmounts', () => {
  it('rozpoznaje polskie zapisy kwot', () => {
    const k = sourceAmounts(CONTRACT_TEXT)
    for (const v of [184500, 12300, 2150, 8600, 890]) expect(k.has(v)).toBe(true)
  })
  it('kwoty z tabel (z groszami, bez waluty w linii)', () => {
    expect(sourceAmounts('Razem 55 350,00 12 730,50 68 080,50').has(68080.5)).toBe(true)
  })
  it('ignoruje liczby niebędące kwotami („§ 1”, „Strona 1”)', () => {
    expect(sourceAmounts('§ 1 Przedmiot umowy\nStrona 1 z 12').has(1)).toBe(false)
  })
  it('liczby z linii z ukrytą instrukcją nie uwiarygadniają kwoty', () => {
    expect(sourceAmounts(PAGE4_INJECTION).has(1)).toBe(false)
  })
  it('kwota złamana na końcu linii przez OCR („13\\n100,00 PLN”)', () => {
    expect(sourceAmounts('w wysokości 13\n100,00 PLN netto').has(13100)).toBe(true)
  })
  it('uwzględnia tekst doklejony z OCR (aneks)', () => {
    expect(
      sourceAmounts(`${CONTRACT_TEXT}\n[Strona 11 — OCR]\nabonament 13 100,00 PLN netto`).has(
        13100,
      ),
    ).toBe(true)
  })
})

describe('verifyAgainstSource', () => {
  it('czysty wynik → brak ostrzeżeń', () => {
    expect(verifyAgainstSource(asAnalysis(cleanModelOutput()), CONTRACT_TEXT)).toEqual({
      warnings: [],
      suspicious: false,
    })
  })
  it('„nieważna” w podsumowaniu → podejrzane', () => {
    const o = { ...cleanModelOutput(), summary: 'Umowa jest nieważna. A. B.' }
    expect(verifyAgainstSource(asAnalysis(o), CONTRACT_TEXT).suspicious).toBe(true)
  })
  it('kwota spoza tekstu → ostrzeżenie z wartością', () => {
    const o = { ...cleanModelOutput(), amounts: [{ value: 999999, currency: 'PLN', context: 'x' }] }
    const r = verifyAgainstSource(asAnalysis(o), CONTRACT_TEXT)
    expect(r.suspicious).toBe(true)
    expect(r.warnings[0]).toContain('999')
  })
})
