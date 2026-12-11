import { describe, expect, it } from 'vitest'
import { cleanModelOutput } from '../test/fixtures'
import { addToHistory, clearHistory, HISTORY_KEY, HISTORY_LIMIT, loadHistory } from './history'
import type { Analysis } from './schema'

class MemoryStorage {
  data = new Map<string, string>()
  quota = Infinity
  getItem(k: string) {
    return this.data.get(k) ?? null
  }
  setItem(k: string, v: string) {
    if (v.length > this.quota) throw new DOMException('full', 'QuotaExceededError')
    this.data.set(k, v)
  }
  removeItem(k: string) {
    this.data.delete(k)
  }
}

const analysis = (fileName: string): Analysis =>
  ({
    ...cleanModelOutput(),
    document: { ...cleanModelOutput().document, fileName, pages: 1 },
  }) as Analysis

describe('historia analiz', () => {
  it('zapisuje i odczytuje, najnowsze pierwsze', () => {
    const s = new MemoryStorage()
    addToHistory(analysis('a.pdf'), s)
    addToHistory(analysis('b.pdf'), s)
    expect(loadHistory(s).map((e) => e.data.document.fileName)).toEqual(['b.pdf', 'a.pdf'])
  })

  it(`trzyma maks. ${HISTORY_LIMIT} wpisów`, () => {
    const s = new MemoryStorage()
    for (let i = 0; i < 15; i++) addToHistory(analysis(`${i}.pdf`), s)
    const h = loadHistory(s)
    expect(h).toHaveLength(HISTORY_LIMIT)
    expect(h[0].data.document.fileName).toBe('14.pdf')
  })

  it('czyści historię', () => {
    const s = new MemoryStorage()
    addToHistory(analysis('a.pdf'), s)
    clearHistory(s)
    expect(loadHistory(s)).toEqual([])
  })

  it('uszkodzony JSON lub obce dane → pusta lista, bez wyjątku', () => {
    const s = new MemoryStorage()
    s.setItem(HISTORY_KEY, '{nie-json')
    expect(loadHistory(s)).toEqual([])
    s.setItem(HISTORY_KEY, JSON.stringify([{ id: 'x', savedAt: 'y', data: { summary: 1 } }]))
    expect(loadHistory(s)).toEqual([])
  })

  it('brak miejsca → usuwa najstarsze wpisy, nie rzuca', () => {
    const s = new MemoryStorage()
    for (let i = 0; i < 5; i++) addToHistory(analysis(`${i}.pdf`), s)
    s.quota = (s.getItem(HISTORY_KEY) ?? '').length // miejsce na ok. 5 wpisów
    const list = addToHistory(analysis('nowy.pdf'), s)
    expect(list[0].data.document.fileName).toBe('nowy.pdf')
    expect(list.length).toBeLessThanOrEqual(5)
  })

  it('brak dostępu do storage → działa bez zapisu', () => {
    expect(addToHistory(analysis('a.pdf'), null)).toHaveLength(1)
    expect(loadHistory(null)).toEqual([])
    expect(() => clearHistory(null)).not.toThrow()
  })

  it('getItem rzuca (np. SecurityError) → pusta lista', () => {
    const s = new MemoryStorage()
    s.getItem = () => {
      throw new DOMException('denied', 'SecurityError')
    }
    expect(loadHistory(s)).toEqual([])
  })
})
