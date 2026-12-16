import {
  createUserWithEmailAndPassword,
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
    await updateProfile(credential.user, { displayName: claimedUsername })
  } catch (error) {
    await signOut(requireAuth())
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
  const reservation = await runTransaction(ref(db, `usernames/${key}`), (current) => {
    if (current && current !== uid) return
    return uid
  })
  if (!reservation.committed) throw new Error('That username is already taken.')
  const oldProfile = (await get(ref(db, `profiles/${uid}`))).val() as Profile | null
  if (oldProfile?.username && oldProfile.username.toLowerCase() !== key) {
    await set(ref(db, `usernames/${oldProfile.username.toLowerCase()}`), null)
  }
  await set(ref(db, `profiles/${uid}`), { username: clean, createdAt: oldProfile?.createdAt ?? Date.now() })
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
  if (Object.keys(changes).length) await update(ref(db), changes)
  await Promise.all(leaderboardRows.map(async ({ path, entry }) => {
    try {
      await set(ref(db, path), entry)
    } catch {
      // A level may since have been unpublished; its private completion and public profile count remain valid.
    }
  }))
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
  await set(ref(db, submissionPath), {
    answer: normalizeAnswer(answer),
    elapsedMs: safeElapsed,
    completedAt: serverTimestamp(),
  })
  const saved = (await get(ref(db, submissionPath))).val() as Completion
  await set(ref(db, `leaderboards/${period}/${key}/${uid}`), {
    username,
    elapsedMs: saved.elapsedMs,
    completedAt: saved.completedAt,
  })
  return saved
}

export async function submitCampaignAnswer(uid: string, difficulty: CampaignDifficulty, id: string, answer: string, elapsedMs: number): Promise<CampaignCompletion> {
  const db = requireDb()
  const safeElapsed = Math.max(0, Math.min(Math.round(elapsedMs), 604_800_000))
  const submissionPath = `campaignSubmissions/${uid}/${difficulty}/${id}`
  await set(ref(db, submissionPath), {
    answer: normalizeAnswer(answer),
    elapsedMs: safeElapsed,
    completedAt: serverTimestamp(),
  })
  return (await get(ref(db, submissionPath))).val() as CampaignCompletion
}
