/** Żądanie do Workera: wyłącznie tekst wyekstrahowany w przeglądarce, nigdy plik PDF. */
export interface AnalyzeRequest {
  text: string
}

export type AnalyzeFn = (req: AnalyzeRequest, signal?: AbortSignal) => Promise<unknown>
