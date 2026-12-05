import { describe, expect, it } from 'vitest'
import { formatDate, formatNeededBy } from './labels'

describe('Dates', () => {
  it('uses one format on every browser (R3-8)', () => {
    expect(formatDate('2026-12-05T17:25:00Z')).toMatch(/^5 Dec 2026, \d{2}:\d{2}$/)
  })

  it('shows a deadline with the days left and due soon (R3-5)', () => {
    const today = new Date(2026, 11, 5) // Saturday 5 Dec 2026
    expect(formatNeededBy('2026-12-11', today)).toBe('Fri, 11 Dec 2026 (6 days left · due soon)')
    expect(formatNeededBy('2026-12-06', today)).toBe('Sun, 6 Dec 2026 (1 day left · due soon)')
    expect(formatNeededBy('2026-12-05', today)).toBe('Sat, 5 Dec 2026 (today · due soon)')
    expect(formatNeededBy('2026-12-31', today)).toBe('Thu, 31 Dec 2026 (26 days left)')
    expect(formatNeededBy('2026-12-03', today)).toBe('Thu, 3 Dec 2026 (passed 2 days ago)')
  })
})
