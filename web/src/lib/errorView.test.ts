import { describe, expect, it } from 'vitest'
import { errorView } from './errorView'

const now = new Date('2026-12-11T10:00:00Z')
const v = (code: string, retryAfterSec?: number) =>
  errorView(code, 'domyślny', { retryAfterSec, hasFile: true, now, timeZone: 'Europe/Warsaw' })

describe('komunikaty błędów wg kodu', () => {
  it('UPSTREAM_OVERLOADED → przeciążenie + ponowienie', () => {
    expect(v('UPSTREAM_OVERLOADED')).toMatchObject({ canRetry: true })
    expect(v('UPSTREAM_OVERLOADED').message).toMatch(/chwilowo przeciążona.*kilkanaście sekund/)
  })
  it('QUOTA_RATE → limit minutowy, odliczanie z retryAfterSec', () => {
    expect(v('QUOTA_RATE', 41)).toMatchObject({ canRetry: true, retryAfterSec: 41 })
    expect(v('QUOTA_RATE').message).toMatch(/na minutę/)
  })
  it('QUOTA_DAILY → wróć jutro, godzina lokalna, bez ponowienia, link do repo', () => {
    const d = v('QUOTA_DAILY', 30)
    expect(d.canRetry).toBe(false)
    expect(d.repoLink).toBe(true)
    expect(d.message).toMatch(/jutro/)
    expect(d.message).toContain('ok. 09:00 CET')
    expect(d.note).toMatch(/wspólny dla wszystkich/)
  })
  it('RATE_LIMITED → N s w treści i odliczanie', () => {
    expect(v('RATE_LIMITED', 60)).toMatchObject({ canRetry: true, retryAfterSec: 60 })
    expect(v('RATE_LIMITED', 60).message).toContain('za 60 s')
  })
  it('QUOTA_UNKNOWN → obie możliwości', () => {
    expect(v('QUOTA_UNKNOWN').message).toMatch(/za chwilę.*wróć jutro/)
  })
  it('nieznany kod → komunikat z serwera; brak pliku → bez ponowienia', () => {
    expect(v('AI_ERROR').message).toBe('domyślny')
    expect(errorView('UPSTREAM_OVERLOADED', 'x', { hasFile: false }).canRetry).toBe(false)
  })
})
