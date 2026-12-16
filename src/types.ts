export type Period = 'daily' | 'weekly' | 'monthly'

export interface Puzzle {
  id: string
  period: Period
  periodKey: string
  title: string
  html: string
  published: boolean
  updatedAt: number
  createdBy?: string
}

export interface AdminPuzzle extends Puzzle {
  answer: string
}

export type CampaignDifficulty = 'easy' | 'medium' | 'hard'

export interface CampaignPuzzle {
  id: string
  difficulty: CampaignDifficulty
  order: number
  previousId: string
  title: string
  html: string
  published: boolean
  updatedAt: number
  createdBy?: string
}

export interface AdminCampaignPuzzle extends CampaignPuzzle {
  answer: string
}

export interface Profile {
  username: string
  createdAt: number
}

export interface Completion {
  answer?: string
  elapsedMs: number
  completedAt: number
  username?: string
}

export interface CampaignCompletion {
  answer?: string
  elapsedMs: number
  completedAt: number
}

export interface LeaderboardEntry extends Completion {
  uid: string
  username: string
}

export const PERIODS: Period[] = ['daily', 'weekly', 'monthly']

export const PERIOD_LABELS: Record<Period, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
}

export const CAMPAIGN_DIFFICULTIES: CampaignDifficulty[] = ['easy', 'medium', 'hard']

export const CAMPAIGN_DIFFICULTY_LABELS: Record<CampaignDifficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
}
