import { describe, expect, it } from 'vitest'
import type { AdminCampaignPuzzle, CampaignPuzzle } from '../types'
import { campaignLevelState, campaignPreviousId, campaignPuzzleId, nextCampaignOrder } from './campaign-utils'

function puzzle(id: string, order: number, previousId = ''): CampaignPuzzle {
  return { id, difficulty: 'easy', order, previousId, title: `Level ${order}`, html: '', published: true, updatedAt: 0 }
}

describe('campaign level IDs and append order', () => {
  it('creates stable, sequential level IDs and previous links', () => {
    expect(campaignPuzzleId(1)).toBe('001')
    expect(campaignPuzzleId(18)).toBe('018')
    expect(campaignPreviousId(1)).toBe('')
    expect(campaignPreviousId(3)).toBe('002')
  })

  it('rejects non-positive or non-integer campaign orders', () => {
    expect(() => campaignPuzzleId(0)).toThrow()
    expect(() => campaignPuzzleId(1.5)).toThrow()
  })

  it('appends each difficulty independently, including drafts', () => {
    const rows = [
      { id: '001', difficulty: 'easy', order: 1 },
      { id: '002', difficulty: 'easy', order: 2 },
      { id: '001', difficulty: 'hard', order: 1 },
    ] as AdminCampaignPuzzle[]
    expect(nextCampaignOrder(rows, 'easy')).toBe(3)
    expect(nextCampaignOrder(rows, 'medium')).toBe(1)
    expect(nextCampaignOrder(rows, 'hard')).toBe(2)
  })
})

describe('campaign progression', () => {
  it('opens only the first level until its predecessor is complete', () => {
    const first = puzzle('001', 1)
    const second = puzzle('002', 2, '001')
    const third = puzzle('003', 3, '002')
    expect(campaignLevelState(first, new Set())).toBe('available')
    expect(campaignLevelState(second, new Set())).toBe('locked')
    expect(campaignLevelState(third, new Set(['001']))).toBe('locked')
    expect(campaignLevelState(second, new Set(['001']))).toBe('available')
    expect(campaignLevelState(third, new Set(['001', '002']))).toBe('available')
    expect(campaignLevelState(second, new Set(['001', '002']))).toBe('completed')
  })
})
