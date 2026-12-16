import type { AdminCampaignPuzzle, CampaignDifficulty, CampaignPuzzle } from '../types'

export function campaignPuzzleId(order: number): string {
  if (!Number.isSafeInteger(order) || order < 1) throw new Error('Campaign levels must use a positive whole-number order.')
  return String(order).padStart(3, '0')
}

export function campaignPreviousId(order: number): string {
  return order <= 1 ? '' : campaignPuzzleId(order - 1)
}

export function nextCampaignOrder(puzzles: AdminCampaignPuzzle[], difficulty: CampaignDifficulty): number {
  return puzzles
    .filter((puzzle) => puzzle.difficulty === difficulty)
    .reduce((highest, puzzle) => Math.max(highest, puzzle.order), 0) + 1
}

export type CampaignLevelState = 'locked' | 'available' | 'completed'

export function campaignLevelState(puzzle: CampaignPuzzle, completedIds: ReadonlySet<string>): CampaignLevelState {
  if (completedIds.has(puzzle.id)) return 'completed'
  return !puzzle.previousId || completedIds.has(puzzle.previousId) ? 'available' : 'locked'
}
