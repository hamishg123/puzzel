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

export interface PublicCompletionIndex {
  classic?: Partial<Record<Period, Record<string, boolean>>>
  campaign?: Partial<Record<CampaignDifficulty, Record<string, boolean>>>
}

export interface PublicPlayerProfile extends Profile {
  uid: string
  stats: {
    total: number
    classic: number
    campaign: number
    daily: number
    weekly: number
    monthly: number
    easy: number
    medium: number
    hard: number
  }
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

export interface CampaignLeaderboardEntry {
  uid: string
  username: string
  elapsedMs: number
  completedAt: number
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
