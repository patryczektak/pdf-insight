export const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB

export type FileCheck = { ok: true } | { ok: false; message: string }

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46] // "%PDF"

/** Sprawdza, czy pierwsze bajty to sygnatura %PDF. */
export function hasPdfHeader(bytes: Uint8Array): boolean {
  return PDF_MAGIC.every((b, i) => bytes[i] === b)
}

/** Szybka kontrola bez czytania pliku: typ MIME / rozszerzenie i rozmiar. */
export function checkFileMeta(file: Pick<File, 'name' | 'size' | 'type'>): FileCheck {
  const isPdfMime = file.type === 'application/pdf'
  // Niektóre systemy nie podają MIME (pusty string) — wtedy decyduje rozszerzenie + nagłówek.
  const unknownMimeButPdfName = file.type === '' && /\.pdf$/i.test(file.name)
  if (!isPdfMime && !unknownMimeButPdfName) {
    return { ok: false, message: 'To nie jest plik PDF. Wybierz plik z rozszerzeniem .pdf.' }
  }
  if (file.size === 0) return { ok: false, message: 'Plik jest pusty.' }
  if (file.size > MAX_FILE_SIZE) {
    const mb = (Math.ceil((file.size / 1024 / 1024) * 10) / 10).toFixed(1).replace('.', ',')
    return { ok: false, message: `Plik ma ${mb} MB. Maksymalny rozmiar to 10 MB.` }
  }
  return { ok: true }
}

/** Pełna walidacja: metadane + sygnatura %PDF w treści. */
export async function validatePdfFile(file: File): Promise<FileCheck> {
  const meta = checkFileMeta(file)
  if (!meta.ok) return meta
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  if (!hasPdfHeader(head)) {
    return { ok: false, message: 'Plik ma rozszerzenie PDF, ale jego zawartość nie jest PDF-em.' }
  }
  return { ok: true }
}
