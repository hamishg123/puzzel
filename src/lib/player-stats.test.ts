import { describe, expect, it } from 'vitest'
import { summarizeAccountCompletions, summarizePublicCompletions } from './player-stats'

describe('public player statistics', () => {
  it('counts classic completions and campaign levels by difficulty', () => {
    expect(summarizePublicCompletions({
      classic: {
        daily: { '2026-12-01': true, '2026-12-02': true },
        weekly: { '2026-W49': true },
        monthly: { '2026-12': true },
      },
      campaign: {
        easy: { '001': true, '002': true },
        medium: { '001': true },
        hard: {},
      },
    })).toEqual({ total: 7, classic: 4, campaign: 3, daily: 2, weekly: 1, monthly: 1, easy: 2, medium: 1, hard: 0 })
  })

  it('ignores incomplete, false, or missing markers', () => {
    expect(summarizePublicCompletions({ classic: { daily: { '2026-12-01': false, '2026-12-02': true } } })).toEqual({
      total: 1, classic: 1, campaign: 0, daily: 1, weekly: 0, monthly: 0, easy: 0, medium: 0, hard: 0,
    })
    expect(summarizePublicCompletions({})).toEqual({
      total: 0, classic: 0, campaign: 0, daily: 0, weekly: 0, monthly: 0, easy: 0, medium: 0, hard: 0,
    })
  })
})

describe('account completion statistics', () => {
  it('includes daily, weekly, monthly and every campaign difficulty in the total', () => {
    const completion = { elapsedMs: 12_345, completedAt: 100 }
    expect(summarizeAccountCompletions([
      { period: 'daily', completion },
      { period: 'weekly', completion },
      { period: 'monthly', completion },
      { period: 'daily', completion },
    ], {
      easy: { '001': completion, '002': completion },
      medium: { '001': completion },
      hard: { '001': completion, '002': completion, '003': completion },
    })).toEqual({ daily: 2, weekly: 1, monthly: 1, easy: 2, medium: 1, hard: 3, classic: 4, campaign: 6, total: 10 })
  })

  it('returns zero counts for an account with no completions', () => {
    expect(summarizeAccountCompletions([], {})).toEqual({
      daily: 0, weekly: 0, monthly: 0, easy: 0, medium: 0, hard: 0, classic: 0, campaign: 0, total: 0,
    })
  })
})
