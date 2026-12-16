import type { Period, Puzzle } from '../types'

export function dailyKey(date = new Date()): string {
  return date.toISOString().slice(0, 10)
}

export function monthlyKey(date = new Date()): string {
  return date.toISOString().slice(0, 7)
}

export function weeklyKey(date = new Date()): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = utc.getUTCDay() || 7
  utc.setUTCDate(utc.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

export function periodKey(period: Period, date = new Date()): string {
  if (period === 'daily') return dailyKey(date)
  if (period === 'weekly') return weeklyKey(date)
  return monthlyKey(date)
}

export function isValidPeriodKey(period: Period, key: string): boolean {
  const patterns: Record<Period, RegExp> = {
    daily: /^\d{4}-\d{2}-\d{2}$/,
    weekly: /^\d{4}-W\d{2}$/,
    monthly: /^\d{4}-\d{2}$/,
  }
  return patterns[period].test(key.trim())
}

export function normalizeAnswer(answer: string): string {
  return answer.normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, '')
}

export function formatElapsed(milliseconds: number): string {
  if (!Number.isFinite(milliseconds)) return '—'
  const centiseconds = Math.floor(Math.max(0, milliseconds) / 10)
  const seconds = Math.floor(centiseconds / 100)
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  const hundredths = centiseconds % 100
  return `${minutes}:${String(remainder).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`
}

export function formatDate(date = new Date()): string {
  return new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(date)
}

export function makeDemoPuzzles(date = new Date()): Puzzle[] {
  return [
    {
      id: periodKey('daily', date), period: 'daily', periodKey: periodKey('daily', date),
      title: 'The next step', published: true, updatedAt: date.getTime(),
      html: '<p class="prompt-kicker">NUMBER SEQUENCE</p><h2>Find the missing number.</h2><p class="sequence">12 <span>·</span> 16 <span>·</span> 20 <span>·</span> ?</p><p>What number keeps the pattern going?</p>',
    },
    {
      id: periodKey('weekly', date), period: 'weekly', periodKey: periodKey('weekly', date),
      title: 'Letter ladder', published: true, updatedAt: date.getTime(),
      html: '<p class="prompt-kicker">PATTERN PLAY</p><h2>One letter at a time.</h2><p class="sequence">A <span>·</span> C <span>·</span> F <span>·</span> J <span>·</span> ?</p><p>Each jump grows by one. Which letter comes next?</p>',
    },
    {
      id: periodKey('monthly', date), period: 'monthly', periodKey: periodKey('monthly', date),
      title: 'Odd one out', published: true, updatedAt: date.getTime(),
      html: '<p class="prompt-kicker">WORD PUZZLE</p><h2>Which one doesn’t belong?</h2><p class="sequence sequence-words">ROSE <span>·</span> LILY <span>·</span> TULIP <span>·</span> OAK</p><p>Find the one that isn’t a flower.</p>',
    },
  ]
}
