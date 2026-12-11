import type { PDFPageProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

/** Strona z mniej niż tyloma znakami (bez białych) traktowana jest jako „bez tekstu” (skan). */
const MIN_PAGE_CHARS = 20

/** Maks. liczba stron-skanów wysyłanych do OCR (limit czasu i darmowego API). */
export const MAX_OCR_PAGES = 5
/** Docelowa szerokość renderu strony do OCR (px) — czytelne dla modelu, mały plik. */
const OCR_RENDER_WIDTH = 1400

export interface ExtractedPdf {
  pages: number
  pageTexts: string[]
  pagesWithoutText: number[]
  /** Wyrenderowane strony bez tekstu (JPEG base64, bez prefiksu data:). */
  scans: Array<{ page: number; image: string }>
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
    const scans: ExtractedPdf['scans'] = []
    for (const n of pagesWithoutText.slice(0, MAX_OCR_PAGES)) {
      try {
        scans.push({ page: n, image: await renderPageJpeg(await doc.getPage(n)) })
      } catch {
        // brak obrazu → pipeline zgłosi ostrzeżenie, że strony nie odczytano
      }
    }
    return { pages: doc.numPages, pageTexts, pagesWithoutText, scans }
  } finally {
    await task.destroy()
  }
}

async function renderPageJpeg(page: PDFPageProxy): Promise<string> {
  const scale = OCR_RENDER_WIDTH / page.getViewport({ scale: 1 }).width
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  await page.render({ canvas, viewport }).promise
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  canvas.width = canvas.height = 0 // zwolnij pamięć
  return dataUrl.slice(dataUrl.indexOf(',') + 1)
}

/** Tekst wysyłany do API: strony oznaczone numerami, puste pominięte. */
export function buildDocumentText(pageTexts: string[], ocrPages: number[] = []): string {
  return pageTexts
    .map((t, i) =>
      t
        ? `[Strona ${i + 1}${ocrPages.includes(i + 1) ? ' — tekst odczytany przez OCR' : ''}]\n${t}`
        : '',
    )
    .filter(Boolean)
    .join('\n\n')
}
