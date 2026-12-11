import { describe, expect, it } from 'vitest'
import { formatQuotaReset, nextQuotaReset } from './quota'

const at = (iso: string) => new Date(iso)

describe('odnowienie dziennego limitu (północ czasu pacyficznego)', () => {
  it('zima: PST (UTC−8) → 08:00 UTC, w Polsce 09:00 CET', () => {
    const now = at('2026-12-11T10:00:00Z')
    expect(nextQuotaReset(now).toISOString()).toBe('2026-12-12T08:00:00.000Z')
    expect(formatQuotaReset(now, 'Europe/Warsaw')).toBe('09:00 CET')
  })

  it('lato: PDT (UTC−7) → 07:00 UTC, w Polsce 09:00 CEST', () => {
    const now = at('2026-07-15T12:00:00Z')
    expect(nextQuotaReset(now).toISOString()).toBe('2026-07-16T07:00:00.000Z')
    expect(formatQuotaReset(now, 'Europe/Warsaw')).toBe('09:00 CEST')
  })

  it('tuż przed i tuż po północy w LA', () => {
    expect(nextQuotaReset(at('2026-12-12T07:59:59Z')).toISOString()).toBe(
      '2026-12-12T08:00:00.000Z',
    )
    expect(nextQuotaReset(at('2026-12-12T08:00:00Z')).toISOString()).toBe(
      '2026-12-13T08:00:00.000Z',
    )
  })

  it('okres, gdy USA już zmieniły czas, a UE jeszcze nie (marzec) → w Polsce 08:00', () => {
    // USA: PDT od 8.03.2026; UE: CEST od 29.03.2026
    const now = at('2026-03-15T12:00:00Z')
    expect(nextQuotaReset(now).toISOString()).toBe('2026-03-16T07:00:00.000Z')
    expect(formatQuotaReset(now, 'Europe/Warsaw')).toBe('08:00 CET')
  })

  it('noc zmiany czasu w USA (8.03.2026): północ po zmianie liczona z nowym przesunięciem', () => {
    expect(nextQuotaReset(at('2026-03-08T09:00:00Z')).toISOString()).toBe(
      '2026-03-09T07:00:00.000Z',
    )
    expect(nextQuotaReset(at('2026-03-07T09:00:00Z')).toISOString()).toBe(
      '2026-03-08T08:00:00.000Z',
    )
  })

  it('jesień (1.11.2026, powrót do PST)', () => {
    expect(nextQuotaReset(at('2026-11-01T12:00:00Z')).toISOString()).toBe(
      '2026-11-02T08:00:00.000Z',
    )
  })

  it('inna strefa użytkownika (Tokio)', () => {
    expect(formatQuotaReset(at('2026-12-11T10:00:00Z'), 'Asia/Tokyo')).toMatch(/^17:00 /)
  })
})
