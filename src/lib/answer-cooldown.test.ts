import { describe, expect, it } from 'vitest'
import {
  ANSWER_COOLDOWN_DURATION_MS,
  ANSWER_COOLDOWN_THRESHOLD,
  ANSWER_COOLDOWN_WINDOW_MS,
  formatCooldownMessage,
  readAnswerCooldown,
  recordIncorrectAnswer,
} from './answer-cooldown'

class MemoryStorage {
  private values = new Map<string, string>()

  getItem(key: string) {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string) {
    this.values.set(key, value)
  }
}

const owner = 'user:player-1'

describe('shared answer cooldown', () => {
  it('starts a cooldown on the third incorrect answer within the rolling window', () => {
    const storage = new MemoryStorage()
    recordIncorrectAnswer(owner, 1_000, storage)
    recordIncorrectAnswer(owner, 8_000, storage)
    const third = recordIncorrectAnswer(owner, 19_000, storage)

    expect(ANSWER_COOLDOWN_THRESHOLD).toBe(3)
    expect(third).toEqual({ attempts: [], cooldownUntil: 19_000 + ANSWER_COOLDOWN_DURATION_MS })
    expect(readAnswerCooldown(owner, 19_001, storage)).toEqual(third)
  })

  it('drops attempts that fall outside the rolling 20-second window', () => {
    const storage = new MemoryStorage()
    recordIncorrectAnswer(owner, 1_000, storage)
    recordIncorrectAnswer(owner, 1_000 + ANSWER_COOLDOWN_WINDOW_MS + 1, storage)

    expect(readAnswerCooldown(owner, 1_000 + ANSWER_COOLDOWN_WINDOW_MS + 1, storage)).toEqual({
      attempts: [1_000 + ANSWER_COOLDOWN_WINDOW_MS + 1],
      cooldownUntil: 0,
    })
  })

  it('persists the same account cooldown across reloads and shares it across puzzle modes', () => {
    const storage = new MemoryStorage()
    const modes = ['classic', 'campaign', 'classic']
    modes.forEach((_, index) => recordIncorrectAnswer(owner, 5_000 + index * 100, storage))

    const reloadedState = readAnswerCooldown(owner, 5_201, storage)
    expect(reloadedState.cooldownUntil).toBe(15_200)
    expect(readAnswerCooldown('user:another-player', 5_201, storage)).toEqual({ attempts: [], cooldownUntil: 0 })
  })

  it('does not extend an active cooldown and clears it after expiry', () => {
    const storage = new MemoryStorage()
    recordIncorrectAnswer(owner, 10_000, storage)
    recordIncorrectAnswer(owner, 10_100, storage)
    recordIncorrectAnswer(owner, 10_200, storage)
    const active = recordIncorrectAnswer(owner, 10_300, storage)

    expect(active.cooldownUntil).toBe(10_200 + ANSWER_COOLDOWN_DURATION_MS)
    expect(readAnswerCooldown(owner, active.cooldownUntil, storage)).toEqual({ attempts: [], cooldownUntil: 0 })
    expect(recordIncorrectAnswer(owner, active.cooldownUntil, storage)).toEqual({
      attempts: [active.cooldownUntil],
      cooldownUntil: 0,
    })
  })

  it('shows a rounded-up countdown in readable singular and plural form', () => {
    expect(formatCooldownMessage(1)).toBe('Too many guesses. Try again in 1 second.')
    expect(formatCooldownMessage(1_001)).toBe('Too many guesses. Try again in 2 seconds.')
  })
})
