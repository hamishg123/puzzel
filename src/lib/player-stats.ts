import type { PublicCompletionIndex } from '../types'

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
