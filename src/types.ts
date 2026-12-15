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
