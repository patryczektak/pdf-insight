/** Żądanie do Workera: wyłącznie tekst wyekstrahowany w przeglądarce, nigdy plik PDF. */
export interface AnalyzeRequest {
  text: string
}

export type AnalyzeFn = (req: AnalyzeRequest, signal?: AbortSignal) => Promise<unknown>

/** OCR jednej strony: obraz JPEG (base64) → tekst. */
export type OcrFn = (image: string, signal?: AbortSignal) => Promise<string>

export interface Api {
  analyze: AnalyzeFn
  ocr: OcrFn
}
