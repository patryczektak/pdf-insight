import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

/** Strona z mniej niż tyloma znakami (bez białych) traktowana jest jako „bez tekstu” (skan). */
const MIN_PAGE_CHARS = 20

export interface ExtractedPdf {
  pages: number
  pageTexts: string[]
  pagesWithoutText: number[]
}

/** Łączy fragmenty tekstu pdf.js. Spacje są osobnymi elementami, więc łączymy bez separatora. */
export function joinTextItems(items: ReadonlyArray<{ str?: string; hasEOL?: boolean }>): string {
  return items
    .map((it) => (it.str ?? '') + (it.hasEOL ? '\n' : ''))
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .trim()
}

export async function extractPdf(data: ArrayBuffer): Promise<ExtractedPdf> {
  // Import dynamiczny: pdf.js (~400 kB) ładuje się dopiero przy pierwszym pliku.
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const task = pdfjs.getDocument({ data: new Uint8Array(data) })
  const doc = await task.promise
  try {
    const pageTexts: string[] = []
    const pagesWithoutText: number[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      const text = joinTextItems(content.items as Array<{ str?: string; hasEOL?: boolean }>)
      pageTexts.push(text)
      if (text.replace(/\s/g, '').length < MIN_PAGE_CHARS) pagesWithoutText.push(n)
    }
    return { pages: doc.numPages, pageTexts, pagesWithoutText }
  } finally {
    await task.destroy()
  }
}

/** Tekst wysyłany do API: strony oznaczone numerami, puste pominięte. */
export function buildDocumentText(pageTexts: string[]): string {
  return pageTexts
    .map((t, i) => (t ? `[Strona ${i + 1}]\n${t}` : ''))
    .filter(Boolean)
    .join('\n\n')
}
