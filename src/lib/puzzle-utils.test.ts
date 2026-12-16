import { describe, expect, it } from 'vitest'
import { dailyKey, formatElapsed, isValidPeriodKey, monthlyKey, normalizeAnswer, periodKey, weeklyKey } from './puzzle-utils'

describe('UTC puzzle period keys', () => {
  it('formats day and month keys in UTC', () => {
    const date = new Date('2026-12-15T23:30:00-08:00')
    expect(dailyKey(date)).toBe('2026-12-16')
    expect(monthlyKey(date)).toBe('2026-12')
    expect(periodKey('daily', date)).toBe('2026-12-16')
  })

  it('uses ISO week numbering across New Year', () => {
    expect(weeklyKey(new Date('2021-01-01T12:00:00Z'))).toBe('2020-W53')
    expect(weeklyKey(new Date('2021-01-04T12:00:00Z'))).toBe('2021-W01')
  })

  it('accepts each cadence key shape and rejects the wrong cadence', () => {
    expect(isValidPeriodKey('daily', '2026-12-15')).toBe(true)
    expect(isValidPeriodKey('weekly', '2026-W51')).toBe(true)
    expect(isValidPeriodKey('monthly', '2026-12')).toBe(true)
    expect(isValidPeriodKey('daily', '2026-W51')).toBe(false)
  })
})

describe('puzzle answer and time helpers', () => {
  it('ignores capitalization and all whitespace when matching answers', () => {
    const expected = normalizeAnswer('The Hidden Word')
    expect(normalizeAnswer('thehiddenword')).toBe(expected)
    expect(normalizeAnswer('  THE   HIDDEN\tWORD  ')).toBe(expected)
  })

  it('formats elapsed time for rankings', () => {
    expect(formatElapsed(42_347)).toBe('0:42.34')
    expect(formatElapsed(125_999)).toBe('2:05.99')
    expect(formatElapsed(60_000)).toBe('1:00.00')
    expect(formatElapsed(-50)).toBe('0:00.00')
    expect(formatElapsed(Number.NaN)).toBe('—')
  })
})
