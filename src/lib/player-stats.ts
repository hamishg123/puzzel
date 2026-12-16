import type { CampaignCompletion, Completion, Period, PublicCompletionIndex } from '../types'

function countCompleted(records: Record<string, boolean> | undefined): number {
  return Object.values(records ?? {}).filter((completed) => completed === true).length
}

export function summarizePublicCompletions(index: PublicCompletionIndex) {
  const daily = countCompleted(index.classic?.daily)
  const weekly = countCompleted(index.classic?.weekly)
  const monthly = countCompleted(index.classic?.monthly)
  const easy = countCompleted(index.campaign?.easy)
  const medium = countCompleted(index.campaign?.medium)
  const hard = countCompleted(index.campaign?.hard)
  const classic = daily + weekly + monthly
  const campaign = easy + medium + hard

  return {
    total: classic + campaign,
    classic,
    campaign,
    daily,
    weekly,
    monthly,
    easy,
    medium,
    hard,
  }
}

export function summarizeAccountCompletions(
  classicCompletions: Array<{ period: Period; completion: Completion }>,
  campaignCompletions: Record<string, Record<string, CampaignCompletion>>,
) {
  const counts = {
    daily: classicCompletions.filter((row) => row.period === 'daily').length,
    weekly: classicCompletions.filter((row) => row.period === 'weekly').length,
    monthly: classicCompletions.filter((row) => row.period === 'monthly').length,
    easy: Object.keys(campaignCompletions.easy ?? {}).length,
    medium: Object.keys(campaignCompletions.medium ?? {}).length,
    hard: Object.keys(campaignCompletions.hard ?? {}).length,
  }
  const classic = counts.daily + counts.weekly + counts.monthly
  const campaign = counts.easy + counts.medium + counts.hard
  return { ...counts, classic, campaign, total: classic + campaign }
}
