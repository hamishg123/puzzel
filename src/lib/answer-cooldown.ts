export const ANSWER_COOLDOWN_THRESHOLD = 3
export const ANSWER_COOLDOWN_WINDOW_MS = 20_000
export const ANSWER_COOLDOWN_DURATION_MS = 10_000

const STORAGE_KEY = 'puzzel-answer-cooldowns-v1'

type CooldownStorage = Pick<Storage, 'getItem' | 'setItem'>

export type AnswerCooldownState = {
  attempts: number[]
  cooldownUntil: number
}

type CooldownMap = Record<string, AnswerCooldownState>

function browserStorage(): CooldownStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function readAll(storage: CooldownStorage | null): CooldownMap {
  if (!storage) return {}
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).flatMap(([scope, value]) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return []
      const record = value as Partial<AnswerCooldownState>
      return [[scope, {
        attempts: Array.isArray(record.attempts)
          ? record.attempts.filter((time): time is number => typeof time === 'number' && Number.isFinite(time) && time >= 0)
          : [],
        cooldownUntil: typeof record.cooldownUntil === 'number' && Number.isFinite(record.cooldownUntil) && record.cooldownUntil > 0
          ? record.cooldownUntil
          : 0,
      }]]
    }))
  } catch {
    return {}
  }
}

function writeState(scope: string, state: AnswerCooldownState, storage: CooldownStorage | null) {
  if (!storage) return
  const all = readAll(storage)
  all[scope] = state
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(all))
  } catch {
    // Storage can be unavailable or full; keep the current page usable.
  }
}

function activeAttempts(attempts: number[], now: number) {
  return attempts.filter((time) => time <= now && now - time <= ANSWER_COOLDOWN_WINDOW_MS)
}

export function readAnswerCooldown(
  scope: string,
  now = Date.now(),
  storage: CooldownStorage | null = browserStorage(),
): AnswerCooldownState {
  const saved = readAll(storage)[scope] ?? { attempts: [], cooldownUntil: 0 }
  if (saved.cooldownUntil > now) return { attempts: [], cooldownUntil: saved.cooldownUntil }
  return { attempts: activeAttempts(saved.attempts, now), cooldownUntil: 0 }
}

export function recordIncorrectAnswer(
  scope: string,
  now = Date.now(),
  storage: CooldownStorage | null = browserStorage(),
): AnswerCooldownState {
  const current = readAnswerCooldown(scope, now, storage)
  if (current.cooldownUntil > now) return current

  const attempts = [...current.attempts, now]
  if (attempts.length >= ANSWER_COOLDOWN_THRESHOLD) {
    const cooldown = { attempts: [], cooldownUntil: now + ANSWER_COOLDOWN_DURATION_MS }
    writeState(scope, cooldown, storage)
    return cooldown
  }

  const next = { attempts, cooldownUntil: 0 }
  writeState(scope, next, storage)
  return next
}

export function formatCooldownMessage(remainingMs: number) {
  const seconds = Math.max(1, Math.ceil(remainingMs / 1000))
  return `Too many guesses. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`
}
