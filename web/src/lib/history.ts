import { z } from 'zod'
import type { InjectionHit } from './injection'
import { analysisSchema, type Analysis } from './schema'

export const HISTORY_KEY = 'pdf-insight:history:v1'
export const HISTORY_LIMIT = 10

export interface HistoryEntry {
  id: string
  savedAt: string // ISO 8601
  data: Analysis
  /** Trafienia detektora (tylko UI). */
  injectionHits?: InjectionHit[]
}

const hitSchema = z.object({
  page: z.number().int().positive().nullable(),
  excerpt: z.string().max(2000),
})
const entrySchema = z.object({
  id: z.string(),
  savedAt: z.string(),
  data: analysisSchema,
  injectionHits: z.array(hitSchema).max(50).optional(),
})

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function defaultStorage(): StorageLike | null {
  try {
    return window.localStorage
  } catch {
    return null // np. zablokowane cookies / tryb prywatny
  }
}

/** Wczytuje historię; uszkodzone lub niezgodne ze schematem wpisy są pomijane. */
export function loadHistory(storage: StorageLike | null = defaultStorage()): HistoryEntry[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((e) => entrySchema.safeParse(e))
      .filter((r) => r.success)
      .map((r) => r.data)
      .slice(0, HISTORY_LIMIT)
  } catch {
    return []
  }
}

/** Dodaje wynik na początek (maks. HISTORY_LIMIT). Przy braku miejsca usuwa najstarsze wpisy. */
export function addToHistory(
  data: Analysis,
  storage: StorageLike | null = defaultStorage(),
  now: Date = new Date(),
  injectionHits: InjectionHit[] = [],
): HistoryEntry[] {
  const entry: HistoryEntry = {
    id: `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    savedAt: now.toISOString(),
    data,
    ...(injectionHits.length > 0
      ? {
          injectionHits: injectionHits
            .slice(0, 50)
            .map((h) => ({ page: h.page, excerpt: h.excerpt.slice(0, 500) })),
        }
      : {}),
  }
  let list = [entry, ...loadHistory(storage)].slice(0, HISTORY_LIMIT)
  if (!storage) return list
  while (list.length > 0) {
    try {
      storage.setItem(HISTORY_KEY, JSON.stringify(list))
      return list
    } catch {
      list = list.slice(0, -1) // QuotaExceededError → usuń najstarszy i spróbuj ponownie
    }
  }
  return []
}

export function clearHistory(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem(HISTORY_KEY)
  } catch {
    // brak dostępu do storage — nic do zrobienia
  }
}
