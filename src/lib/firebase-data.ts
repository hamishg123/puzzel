import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth'
import {
  get,
  onValue,
  ref,
  runTransaction,
  serverTimestamp,
  set,
  update,
  type DataSnapshot,
} from 'firebase/database'
import { auth, database } from './firebase'
import { campaignPreviousId, campaignPuzzleId } from './campaign-utils'
import { isValidPeriodKey, normalizeAnswer } from './puzzle-utils'
import { summarizePublicCompletions } from './player-stats'
import type { AdminCampaignPuzzle, AdminPuzzle, CampaignCompletion, CampaignDifficulty, CampaignLeaderboardEntry, CampaignPuzzle, Completion, LeaderboardEntry, Period, Profile, PublicCompletionIndex, PublicPlayerProfile, Puzzle } from '../types'

export class IncorrectAnswerError extends Error {
  readonly code = 'puzzel/incorrect-answer'

  constructor() {
    super('You got the answer wrong.')
    this.name = 'IncorrectAnswerError'
  }
}

export class SignupAccountRecoveryError extends Error {
  readonly code = 'puzzel/signup-account-recovery'

  constructor() {
    super('Your account was created, but profile setup could not be completed. Sign in with the same email and password to continue.')
    this.name = 'SignupAccountRecoveryError'
  }
}

function isPermissionDenied(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const code = 'code' in error ? String(error.code).toLowerCase() : ''
  const message = error instanceof Error ? error.message.toLowerCase() : ''
  return code.includes('permission_denied') || message.includes('permission_denied')
}

function requireDb() {
  if (!database) throw new Error('Firebase is not configured yet.')
  return database
}

function requireAuth() {
  if (!auth) throw new Error('Firebase is not configured yet.')
  return auth
}

function asRecord<T>(snapshot: DataSnapshot): Record<string, T> {
  return (snapshot.val() ?? {}) as Record<string, T>
}

export function watchAuth(callback: (user: User | null) => void) {
  return auth ? onAuthStateChanged(auth, callback) : () => undefined
}

export async function signIn(email: string, password: string) {
  return signInWithEmailAndPassword(requireAuth(), email, password)
}

export async function register(email: string, password: string, username: string) {
  const credential = await createUserWithEmailAndPassword(requireAuth(), email, password)
  try {
    const claimedUsername = await claimUsername(credential.user.uid, username)
    await updateProfile(credential.user, { displayName: claimedUsername }).catch(() => undefined)
  } catch (error) {
    try {
      await deleteUser(credential.user)
    } catch {
      await signOut(requireAuth()).catch(() => undefined)
      throw new SignupAccountRecoveryError()
    }
    throw error
  }
  return credential
}

export async function logOut() {
  if (auth) await signOut(auth)
}

export async function claimUsername(uid: string, username: string) {
  const db = requireDb()
  const clean = username.trim().replace(/^@/, '')
  const key = clean.toLowerCase()
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(clean)) throw new Error('Use 3–20 letters, numbers, or underscores for your username.')
  const oldProfile = (await get(ref(db, `profiles/${uid}`))).val() as Profile | null
  const nextKeys = [...new Set([key, clean])]
  const oldKeys = new Set(oldProfile?.username ? [oldProfile.username.toLowerCase(), oldProfile.username] : [])
  const newlyReserved: string[] = []

  try {
    for (const usernameKey of nextKeys) {
      const reservation = await runTransaction(ref(db, `usernames/${usernameKey}`), (current) => {
        if (current && current !== uid) return
        return uid
      })
      if (!reservation.committed) throw new Error('That username is already taken.')
      if (!oldKeys.has(usernameKey)) newlyReserved.push(usernameKey)
    }
    await set(ref(db, `profiles/${uid}`), { username: clean, createdAt: oldProfile?.createdAt ?? Date.now() })
  } catch (error) {
    await Promise.all(newlyReserved.map(async (usernameKey) => {
      try {
        await runTransaction(ref(db, `usernames/${usernameKey}`), (current) => current === uid ? null : undefined)
      } catch {
        // Cleanup is best-effort; never hide the profile setup error.
      }
    }))
    throw error
  }

  await Promise.all([...oldKeys].filter((usernameKey) => !nextKeys.includes(usernameKey)).map(async (usernameKey) => {
    try {
      await runTransaction(ref(db, `usernames/${usernameKey}`), (current) => current === uid ? null : undefined)
    } catch {
      // A stale alias is harmless; do not turn a successful profile update into a failure.
    }
  }))
  return clean
}

export async function readProfile(uid: string): Promise<Profile | null> {
  return (await get(ref(requireDb(), `profiles/${uid}`))).val() as Profile | null
}

export async function readPublicPlayerProfile(uid: string, fallbackUsername = ''): Promise<PublicPlayerProfile | null> {
  const db = requireDb()
  const [profileSnapshot, completionsSnapshot] = await Promise.all([
    get(ref(db, `profiles/${uid}`)),
    get(ref(db, `publicCompletions/${uid}`)),
  ])
  const profile = profileSnapshot.val() as Profile | null
  const username = profile?.username || fallbackUsername.trim()
  if (!username) return null
  return {
    username,
    createdAt: profile?.createdAt ?? 0,
    uid,
    stats: summarizePublicCompletions((completionsSnapshot.val() ?? {}) as PublicCompletionIndex),
  }
}

export function watchAdminRole(uid: string, callback: (allowed: boolean) => void, onError?: (error: Error) => void) {
  return onValue(ref(requireDb(), `admins/${uid}`), (snapshot) => callback(snapshot.val() === true), onError)
}

export function watchPuzzles(callback: (puzzles: Puzzle[]) => void, onError?: (error: Error) => void) {
  return onValue(ref(requireDb(), 'puzzles'), (snapshot) => {
    const grouped = asRecord<Record<string, Omit<Puzzle, 'id' | 'period'>>>(snapshot)
    const puzzles = Object.entries(grouped).flatMap(([period, values]) =>
      Object.entries(values ?? {}).map(([key, value]) => ({
        ...value,
        id: key,
        period: period as Period,
        periodKey: value.periodKey || key,
      })),
    )
    callback(puzzles.filter((puzzle) => puzzle.published))
  }, onError)
}

export function watchAdminPuzzles(callback: (puzzles: AdminPuzzle[]) => void, onError?: (error: Error) => void) {
  return onValue(ref(requireDb(), 'adminPuzzles'), (snapshot) => {
    const grouped = asRecord<Record<string, Omit<AdminPuzzle, 'id' | 'period'>>>(snapshot)
    callback(Object.entries(grouped).flatMap(([period, values]) =>
      Object.entries(values ?? {}).map(([key, value]) => ({ ...value, id: key, period: period as Period, periodKey: value.periodKey || key })),
    ))
  }, onError)
}

export function watchCampaignPuzzles(callback: (puzzles: CampaignPuzzle[]) => void, onError?: (error: Error) => void) {
  return onValue(ref(requireDb(), 'campaigns'), (snapshot) => {
    const grouped = asRecord<Record<string, Omit<CampaignPuzzle, 'id' | 'difficulty'>>>(snapshot)
    const rows = Object.entries(grouped).flatMap(([difficulty, values]) =>
      Object.entries(values ?? {}).map(([key, value]) => ({ ...value, id: key, difficulty: difficulty as CampaignDifficulty })),
    )
    callback(rows.filter((puzzle) => puzzle.published).sort((a, b) => a.difficulty.localeCompare(b.difficulty) || a.order - b.order))
  }, onError)
}

export function watchAdminCampaignPuzzles(callback: (puzzles: AdminCampaignPuzzle[]) => void, onError?: (error: Error) => void) {
  return onValue(ref(requireDb(), 'adminCampaigns'), (snapshot) => {
    const grouped = asRecord<Record<string, Omit<AdminCampaignPuzzle, 'id' | 'difficulty'>>>(snapshot)
    callback(Object.entries(grouped).flatMap(([difficulty, values]) =>
      Object.entries(values ?? {}).map(([key, value]) => ({ ...value, id: key, difficulty: difficulty as CampaignDifficulty })),
    ))
  }, onError)
}

export function watchCampaignCompletions(uid: string, callback: (items: Record<string, Record<string, CampaignCompletion>>) => void, onError?: (error: Error) => void) {
  return onValue(ref(requireDb(), `campaignSubmissions/${uid}`), (snapshot) => callback((snapshot.val() ?? {}) as Record<string, Record<string, CampaignCompletion>>), onError)
}

export function watchCompletions(uid: string, callback: (items: Record<string, Record<string, Completion>>) => void, onError?: (error: Error) => void) {
  return onValue(ref(requireDb(), `submissions/${uid}`), (snapshot) => callback((snapshot.val() ?? {}) as Record<string, Record<string, Completion>>), onError)
}

export function watchLeaderboard(period: Period, key: string, callback: (items: LeaderboardEntry[]) => void, onError?: (error: Error) => void) {
  return onValue(ref(requireDb(), `leaderboards/${period}/${key}`), (snapshot) => {
    const data = asRecord<Omit<LeaderboardEntry, 'uid'>>(snapshot)
    callback(Object.entries(data).map(([uid, value]) => ({ ...value, uid })).sort((a, b) => a.elapsedMs - b.elapsedMs))
  }, onError)
}

export function watchCampaignLeaderboard(difficulty: CampaignDifficulty, id: string, callback: (items: CampaignLeaderboardEntry[]) => void, onError?: (error: Error) => void) {
  return onValue(ref(requireDb(), `campaignLeaderboards/${difficulty}/${id}`), (snapshot) => {
    const data = asRecord<Omit<CampaignLeaderboardEntry, 'uid'>>(snapshot)
    callback(Object.entries(data).map(([uid, value]) => ({ ...value, uid })).sort((a, b) => a.elapsedMs - b.elapsedMs))
  }, onError)
}

export async function publishClassicCompletionMarkers(uid: string, completions: Record<string, Record<string, Completion>>) {
  const changes: Record<string, boolean> = {}
  for (const [period, rows] of Object.entries(completions)) {
    for (const key of Object.keys(rows ?? {})) changes[`publicCompletions/${uid}/classic/${period}/${key}`] = true
  }
  if (Object.keys(changes).length) await update(ref(requireDb()), changes)
}

async function publishClassicLeaderboardEntry(
  db: NonNullable<typeof database>,
  uid: string,
  username: string,
  period: Period,
  key: string,
  completion: Completion,
) {
  const path = `leaderboards/${period}/${key}/${uid}`
  if ((await get(ref(db, path))).val()) return
  try {
    await set(ref(db, path), {
      username,
      elapsedMs: completion.elapsedMs,
      completedAt: completion.completedAt,
    })
  } catch (error) {
    try {
      if ((await get(ref(db, path))).val()) return
    } catch {
      // Preserve the original write failure if the follow-up check also fails.
    }
    throw error
  }
}

export async function publishClassicLeaderboardEntries(
  uid: string,
  username: string,
  completions: Record<string, Record<string, Completion>>,
) {
  const db = requireDb()
  const entries = Object.entries(completions).flatMap(([period, rows]) =>
    ['daily', 'weekly', 'monthly'].includes(period)
      ? Object.entries(rows ?? {}).map(([key, completion]) => ({ period: period as Period, key, completion }))
      : [],
  )
  const results = await Promise.allSettled(entries.map(({ period, key, completion }) =>
    publishClassicLeaderboardEntry(db, uid, username, period, key, completion),
  ))
  return { failed: results.filter((result) => result.status === 'rejected').length }
}

export async function publishCampaignCompletionMarkers(
  uid: string,
  username: string,
  completions: Record<string, Record<string, CampaignCompletion>>,
) {
  const db = requireDb()
  const changes: Record<string, boolean> = {}
  const leaderboardRows: Array<{ path: string; entry: Omit<CampaignLeaderboardEntry, 'uid'> }> = []
  for (const [difficulty, rows] of Object.entries(completions)) {
    for (const [id, completion] of Object.entries(rows ?? {})) {
      changes[`publicCompletions/${uid}/campaign/${difficulty}/${id}`] = true
      if (['easy', 'medium', 'hard'].includes(difficulty)) {
        leaderboardRows.push({
          path: `campaignLeaderboards/${difficulty}/${id}/${uid}`,
          entry: { username, elapsedMs: completion.elapsedMs, completedAt: completion.completedAt },
        })
      }
    }
  }
  let markerSyncFailed = false
  if (Object.keys(changes).length) {
    try {
      await update(ref(db), changes)
    } catch {
      markerSyncFailed = true
    }
  }
  const leaderboardResults = await Promise.all(leaderboardRows.map(async ({ path, entry }) => {
    try {
      if ((await get(ref(db, path))).val()) return true
    } catch {
      // Try the idempotent write even when the preliminary check is unavailable.
    }
    try {
      await set(ref(db, path), entry)
      return true
    } catch {
      try {
        return Boolean((await get(ref(db, path))).val())
      } catch {
        return false
      }
    }
  }))
  return {
    markerSyncFailed,
    failedLeaderboards: leaderboardResults.filter((published) => !published).length,
  }
}

export async function saveAdminPuzzle(puzzle: AdminPuzzle, uid: string) {
  const db = requireDb()
  const key = puzzle.periodKey.trim()
  if (!isValidPeriodKey(puzzle.period, key)) throw new Error(`Use a valid ${puzzle.period} period key.`)
  const cleanPuzzle: AdminPuzzle = { ...puzzle, periodKey: key, id: key, updatedAt: Date.now(), createdBy: uid }
  const { answer, ...publicPuzzle } = cleanPuzzle
  const changes: Record<string, unknown> = {
    [`adminPuzzles/${puzzle.period}/${key}`]: cleanPuzzle,
    [`answers/${puzzle.period}/${key}`]: normalizeAnswer(answer),
    [`puzzles/${puzzle.period}/${key}`]: puzzle.published ? publicPuzzle : null,
  }
  await update(ref(db), changes)
}

export async function saveAdminCampaignPuzzle(puzzle: AdminCampaignPuzzle, uid: string) {
  const db = requireDb()
  const id = campaignPuzzleId(puzzle.order)
  const cleanPuzzle: AdminCampaignPuzzle = {
    ...puzzle,
    id,
    previousId: campaignPreviousId(puzzle.order),
    updatedAt: Date.now(),
    createdBy: uid,
  }
  const { answer, ...publicPuzzle } = cleanPuzzle
  const changes: Record<string, unknown> = {
    [`adminCampaigns/${puzzle.difficulty}/${id}`]: cleanPuzzle,
    [`campaignAnswers/${puzzle.difficulty}/${id}`]: normalizeAnswer(answer),
    [`campaigns/${puzzle.difficulty}/${id}`]: puzzle.published ? publicPuzzle : null,
  }
  await update(ref(db), changes)
}

export async function submitCorrectAnswer(
  uid: string,
  username: string,
  period: Period,
  key: string,
  answer: string,
  elapsedMs: number,
) {
  const db = requireDb()
  const safeElapsed = Math.max(0, Math.min(Math.round(elapsedMs), 604_800_000))
  const submissionPath = `submissions/${uid}/${period}/${key}`
  let saved = (await get(ref(db, submissionPath))).val() as Completion | null
  if (!saved) {
    try {
      const result = await runTransaction(ref(db, submissionPath), (current) => current ?? {
        answer: normalizeAnswer(answer),
        elapsedMs: safeElapsed,
        completedAt: serverTimestamp(),
      }, { applyLocally: false })
      saved = result.snapshot.val() as Completion | null
    } catch (error) {
      if (isPermissionDenied(error)) throw new IncorrectAnswerError()
      throw error
    }
    if (!saved) throw new Error('Your solve could not be confirmed. Please check your progress and try again.')
  }
  let leaderboardPublished = true
  try {
    await publishClassicLeaderboardEntry(db, uid, username, period, key, saved)
  } catch {
    leaderboardPublished = false
  }
  return { completion: saved, leaderboardPublished }
}

export async function submitCampaignAnswer(uid: string, difficulty: CampaignDifficulty, id: string, answer: string, elapsedMs: number): Promise<CampaignCompletion> {
  const db = requireDb()
  const safeElapsed = Math.max(0, Math.min(Math.round(elapsedMs), 604_800_000))
  const submissionPath = `campaignSubmissions/${uid}/${difficulty}/${id}`
  const existing = (await get(ref(db, submissionPath))).val() as CampaignCompletion | null
  if (existing) return existing
  try {
    const result = await runTransaction(ref(db, submissionPath), (current) => current ?? {
      answer: normalizeAnswer(answer),
      elapsedMs: safeElapsed,
      completedAt: serverTimestamp(),
    }, { applyLocally: false })
    const saved = result.snapshot.val() as CampaignCompletion | null
    if (!saved) throw new Error('Your level could not be confirmed. Please check your campaign progress and try again.')
    return saved
  } catch (error) {
    if (isPermissionDenied(error)) throw new IncorrectAnswerError()
    throw error
  }
}
