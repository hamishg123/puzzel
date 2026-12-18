import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: {},
  database: {},
  createUserWithEmailAndPassword: vi.fn(),
  deleteUser: vi.fn(),
  onAuthStateChanged: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  updateProfile: vi.fn(),
  get: vi.fn(),
  onValue: vi.fn(),
  ref: vi.fn((database: unknown, path: string) => ({ database, path })),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
}))

vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: mocks.createUserWithEmailAndPassword,
  deleteUser: mocks.deleteUser,
  onAuthStateChanged: mocks.onAuthStateChanged,
  signInWithEmailAndPassword: mocks.signInWithEmailAndPassword,
  signOut: mocks.signOut,
  updateProfile: mocks.updateProfile,
}))

vi.mock('firebase/database', () => ({
  get: mocks.get,
  onValue: mocks.onValue,
  ref: mocks.ref,
  runTransaction: mocks.runTransaction,
  serverTimestamp: mocks.serverTimestamp,
  set: mocks.set,
  update: mocks.update,
}))

vi.mock('./firebase', () => ({ auth: mocks.auth, database: mocks.database }))

import {
  publishCampaignCompletionMarkers,
  publishClassicLeaderboardEntries,
  register,
  submitCampaignAnswer,
  submitCorrectAnswer,
} from './firebase-data'

function denied() {
  return Object.assign(new Error('PERMISSION_DENIED: Permission denied.'), { code: 'PERMISSION_DENIED' })
}

function commitSubmissionOnce() {
  mocks.runTransaction.mockImplementationOnce(async (...args) => {
    const update = args[1] as (current: unknown) => unknown
    const value = update(null)
    return { committed: true, snapshot: { val: () => value } }
  })
}

describe('Firebase account and completion persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.createUserWithEmailAndPassword.mockResolvedValue({ user: { uid: 'new-player', displayName: null } })
    mocks.deleteUser.mockResolvedValue(undefined)
    mocks.get.mockResolvedValue({ val: () => null })
    mocks.runTransaction.mockResolvedValue({ committed: true, snapshot: { val: () => null } })
    mocks.serverTimestamp.mockReturnValue(1234)
    mocks.set.mockResolvedValue(undefined)
    mocks.update.mockResolvedValue(undefined)
    mocks.updateProfile.mockResolvedValue(undefined)
    mocks.signOut.mockResolvedValue(undefined)
  })

  it('preserves the entered username while reserving lowercase uniqueness and the exact-case rules lookup', async () => {
    const credential = await register('player@example.com', 'password123', '  PatternPro  ')

    expect(credential.user.uid).toBe('new-player')
    expect(mocks.runTransaction.mock.calls.slice(0, 2).map(([usernameRef]) => usernameRef.path)).toEqual([
      'usernames/patternpro',
      'usernames/PatternPro',
    ])
    expect(mocks.set).toHaveBeenCalledWith(
      { database: mocks.database, path: 'profiles/new-player' },
      expect.objectContaining({ username: 'PatternPro' }),
    )
    expect(mocks.updateProfile).toHaveBeenCalledWith(
      credential.user,
      { displayName: 'PatternPro' },
    )
  })

  it('deletes the newly created Auth user if profile setup fails', async () => {
    const user = { uid: 'new-player', displayName: null }
    mocks.createUserWithEmailAndPassword.mockResolvedValue({ user })
    mocks.set.mockRejectedValueOnce(denied())

    await expect(register('player@example.com', 'password123', 'PatternPro')).rejects.toThrow('PERMISSION_DENIED')

    expect(mocks.deleteUser).toHaveBeenCalledWith(user)
  })

  it('saves a correct classic solve and publishes its saved time to the leaderboard', async () => {
    const submissionPath = 'submissions/player-1/daily/2026-12-16'
    commitSubmissionOnce()

    const result = await submitCorrectAnswer('player-1', 'PatternPro', 'daily', '2026-12-16', '2 4', 8750)

    expect(result).toEqual({
      completion: { answer: '24', elapsedMs: 8750, completedAt: 1234 },
      leaderboardPublished: true,
    })
    expect(mocks.runTransaction).toHaveBeenCalledWith(
      { database: mocks.database, path: submissionPath },
      expect.any(Function),
      { applyLocally: false },
    )
    expect(mocks.set).toHaveBeenCalledWith(
      { database: mocks.database, path: 'leaderboards/daily/2026-12-16/player-1' },
      { username: 'PatternPro', elapsedMs: 8750, completedAt: 1234 },
    )
  })

  it('uses plain wrong-answer feedback when Firebase rejects the classic answer', async () => {
    const submissionPath = 'submissions/player-1/daily/2026-12-16'
    mocks.runTransaction.mockRejectedValueOnce(denied())

    await expect(submitCorrectAnswer('player-1', 'PatternPro', 'daily', '2026-12-16', 'wrong', 1000))
      .rejects.toMatchObject({ message: 'You got the answer wrong.' })
    expect(mocks.runTransaction).toHaveBeenCalledWith(
      { database: mocks.database, path: submissionPath },
      expect.any(Function),
      { applyLocally: false },
    )
    expect(mocks.set).not.toHaveBeenCalledWith({ database: mocks.database, path: submissionPath }, expect.anything())
  })

  it('keeps a saved solve when leaderboard publication fails', async () => {
    commitSubmissionOnce()
    mocks.set.mockRejectedValue(denied())

    const result = await submitCorrectAnswer('player-1', 'PatternPro', 'daily', '2026-12-16', '24', 8750)

    expect(result).toEqual({
      completion: { answer: '24', elapsedMs: 8750, completedAt: 1234 },
      leaderboardPublished: false,
    })
  })

  it('retries leaderboard publication from an already-saved classic completion', async () => {
    const completion = { answer: '24', elapsedMs: 8750, completedAt: 1234 }
    mocks.get.mockImplementation(async (target: { path: string }) => ({
      val: () => target.path === 'submissions/player-1/daily/2026-12-16' ? completion : null,
    }))

    const result = await submitCorrectAnswer('player-1', 'PatternPro', 'daily', '2026-12-16', '24', 9000)

    expect(result).toEqual({ completion, leaderboardPublished: true })
    expect(mocks.set).toHaveBeenCalledTimes(1)
    expect(mocks.set).toHaveBeenCalledWith(
      { database: mocks.database, path: 'leaderboards/daily/2026-12-16/player-1' },
      { username: 'PatternPro', elapsedMs: 8750, completedAt: 1234 },
    )
  })

  it('retries missing classic leaderboard rows from account completion history', async () => {
    const result = await publishClassicLeaderboardEntries('player-1', 'PatternPro', {
      daily: { '2026-12-16': { elapsedMs: 8750, completedAt: 1234 } },
    })

    expect(result).toEqual({ failed: 0 })
    expect(mocks.set).toHaveBeenCalledWith(
      { database: mocks.database, path: 'leaderboards/daily/2026-12-16/player-1' },
      { username: 'PatternPro', elapsedMs: 8750, completedAt: 1234 },
    )
  })

  it('reports campaign leaderboard write failures instead of silently swallowing them', async () => {
    mocks.set.mockRejectedValue(denied())

    const result = await publishCampaignCompletionMarkers('player-1', 'PatternPro', {
      easy: { '001': { elapsedMs: 8750, completedAt: 1234 } },
    })

    expect(result).toEqual({ markerSyncFailed: false, failedLeaderboards: 1 })
  })

  it('uses plain wrong-answer feedback when the protected campaign answer check rejects a submission', async () => {
    const submissionPath = 'campaignSubmissions/player-1/easy/001'
    mocks.runTransaction.mockRejectedValueOnce(denied())

    await expect(submitCampaignAnswer('player-1', 'easy', '001', 'wrong', 1000))
      .rejects.toMatchObject({ message: 'You got the answer wrong.' })
    expect(mocks.runTransaction).toHaveBeenCalledWith(
      { database: mocks.database, path: submissionPath },
      expect.any(Function),
      { applyLocally: false },
    )
    expect(mocks.set).not.toHaveBeenCalledWith({ database: mocks.database, path: submissionPath }, expect.anything())
  })

  it('saves a correct campaign solve only after its transaction is confirmed', async () => {
    const submissionPath = 'campaignSubmissions/player-1/easy/001'
    commitSubmissionOnce()

    const result = await submitCampaignAnswer('player-1', 'easy', '001', 'answer', 8750)

    expect(result).toEqual({ answer: 'answer', elapsedMs: 8750, completedAt: 1234 })
    expect(mocks.runTransaction).toHaveBeenCalledWith(
      { database: mocks.database, path: submissionPath },
      expect.any(Function),
      { applyLocally: false },
    )
  })
})
