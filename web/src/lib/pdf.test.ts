import { describe, expect, it } from 'vitest'
import { buildDocumentText, joinTextItems } from './pdf'

describe('joinTextItems', () => {
  it('skleja znaki diakrytyczne rozbite przez pdf.js na osobne elementy', () => {
    const items = [
      { str: 'wcze' },
      { str: 'ś' },
      { str: 'niejsze', hasEOL: true },
      { str: 'dalej' },
    ]
    expect(joinTextItems(items)).toBe('wcześniejsze\ndalej')
  })
})

describe('buildDocumentText', () => {
  it('numeruje strony i pomija puste', () => {
    expect(buildDocumentText(['a', '', 'c'])).toBe('[Strona 1]\na\n\n[Strona 3]\nc')
  })
})
