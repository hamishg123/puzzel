import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: {},
  database: {},
  createUserWithEmailAndPassword: vi.fn(),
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

import { register } from './firebase-data'

describe('signup username persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const user = { uid: 'new-player', displayName: null }
    mocks.createUserWithEmailAndPassword.mockResolvedValue({ user })
    mocks.get.mockResolvedValue({ val: () => null })
    mocks.runTransaction.mockResolvedValue({ committed: true })
    mocks.set.mockResolvedValue(undefined)
    mocks.updateProfile.mockResolvedValue(undefined)
  })

  it('stores the entered username casing and uses a lowercase key only for uniqueness', async () => {
    const credential = await register('player@example.com', 'password123', '  PatternPro  ')

    expect(credential.user.uid).toBe('new-player')
    expect(mocks.runTransaction).toHaveBeenCalledWith(
      { database: mocks.database, path: 'usernames/patternpro' },
      expect.any(Function),
    )
    expect(mocks.set).toHaveBeenCalledWith(
      { database: mocks.database, path: 'profiles/new-player' },
      expect.objectContaining({ username: 'PatternPro' }),
    )
    expect(mocks.updateProfile).toHaveBeenCalledWith(
      credential.user,
      { displayName: 'PatternPro' },
    )
  })
})
