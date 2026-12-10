import { describe, expect, it } from 'vitest'
import { checkFileMeta, hasPdfHeader, MAX_FILE_SIZE, validatePdfFile } from './fileValidation'

const pdfBytes = new TextEncoder().encode('%PDF-1.7\n...')

describe('walidacja pliku', () => {
  it('akceptuje PDF o poprawnym MIME i nagłówku', async () => {
    const f = new File([pdfBytes], 'a.pdf', { type: 'application/pdf' })
    expect(await validatePdfFile(f)).toEqual({ ok: true })
  })

  it('odrzuca inny MIME', () => {
    expect(checkFileMeta({ name: 'a.png', size: 10, type: 'image/png' }).ok).toBe(false)
  })

  it('akceptuje pusty MIME przy rozszerzeniu .pdf (decyduje nagłówek)', () => {
    expect(checkFileMeta({ name: 'A.PDF', size: 10, type: '' }).ok).toBe(true)
  })

  it('odrzuca plik > 10 MB', () => {
    const r = checkFileMeta({ name: 'a.pdf', size: MAX_FILE_SIZE + 1, type: 'application/pdf' })
    expect(r.ok).toBe(false)
  })

  it('akceptuje dokładnie 10 MB', () => {
    expect(checkFileMeta({ name: 'a.pdf', size: MAX_FILE_SIZE, type: 'application/pdf' }).ok).toBe(
      true,
    )
  })

  it('odrzuca plik z MIME PDF, ale bez nagłówka %PDF', async () => {
    const f = new File(['<html>'], 'fake.pdf', { type: 'application/pdf' })
    expect((await validatePdfFile(f)).ok).toBe(false)
  })

  it('hasPdfHeader', () => {
    expect(hasPdfHeader(pdfBytes)).toBe(true)
    expect(hasPdfHeader(new Uint8Array([0x25, 0x50]))).toBe(false)
  })
})
