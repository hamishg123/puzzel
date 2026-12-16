import { describe, expect, it } from 'vitest'
import { shouldClaimFallbackUsername } from './username-utils'

describe('signup profile fallback guard', () => {
  it('does not claim an email-based fallback while signup is creating the chosen profile', () => {
    expect(shouldClaimFallbackUsername(null, true)).toBe(false)
  })

  it('still creates a fallback profile for existing accounts without one', () => {
    expect(shouldClaimFallbackUsername(null, false)).toBe(true)
  })

  it('never replaces a profile that already exists', () => {
    expect(shouldClaimFallbackUsername({ username: 'ChosenName', createdAt: 1 }, false)).toBe(false)
  })
})
