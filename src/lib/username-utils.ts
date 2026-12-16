import type { Profile } from '../types'

export function shouldClaimFallbackUsername(profile: Profile | null, signupInProgress: boolean): boolean {
  return profile === null && !signupInProgress
}
