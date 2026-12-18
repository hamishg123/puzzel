import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import DOMPurify from 'dompurify'
import type { User } from 'firebase/auth'
import CampaignAdminPanel from './CampaignAdminPanel'
import CampaignPage from './CampaignPage'
import LeaderboardPage from './LeaderboardPage'
import PublicPlayerPage from './PublicPlayerPage'
import {
  IncorrectAnswerError,
  claimUsername,
  logOut,
  publishCampaignCompletionMarkers,
  publishClassicCompletionMarkers,
  publishClassicLeaderboardEntries,
  readProfile,
  readPublicPlayerProfile,
  register,
  saveAdminCampaignPuzzle,
  saveAdminPuzzle,
  signIn,
  submitCampaignAnswer,
  submitCorrectAnswer,
  watchAdminCampaignPuzzles,
  watchAdminPuzzles,
  watchAdminRole,
  watchAuth,
  watchCampaignLeaderboard,
  watchCampaignCompletions,
  watchCampaignPuzzles,
  watchCompletions,
  watchLeaderboard,
  watchPuzzles,
} from './lib/firebase-data'
import { firebaseConfigured } from './lib/firebase'
import { summarizeAccountCompletions } from './lib/player-stats'
import { formatDate, formatElapsed, isValidPeriodKey, makeDemoPuzzles, normalizeAnswer, periodKey } from './lib/puzzle-utils'
import { usePersistedPuzzleTimer } from './lib/use-persisted-puzzle-timer'
import { formatCooldownMessage } from './lib/answer-cooldown'
import { restoreAnswerInputFocus } from './lib/answer-input'
import { useAnswerCooldown } from './lib/use-answer-cooldown'
import { shouldClaimFallbackUsername } from './lib/username-utils'
import { PERIOD_LABELS, PERIODS, type AdminCampaignPuzzle, type AdminPuzzle, type CampaignCompletion, type CampaignPuzzle, type Completion, type LeaderboardEntry, type Period, type Profile, type PublicPlayerProfile, type Puzzle } from './types'

const STORE_KEY = 'puzzel-demo-v1'
type DemoState = {
  puzzles: AdminPuzzle[]
  completions: Record<string, Completion>
  campaignPuzzles: AdminCampaignPuzzle[]
  campaignCompletions: Record<string, Record<string, CampaignCompletion>>
}
type Tab = 'play' | 'campaign' | 'leaderboard' | 'account' | 'admin' | 'player'

function makeInitialDemo(): DemoState {
  const puzzles = makeDemoPuzzles().map((puzzle, index) => ({
    ...puzzle,
    answer: ['24', 'o', 'oak'][index],
  }))
  return { puzzles, completions: {}, campaignPuzzles: [], campaignCompletions: {} }
}

function readDemo(): DemoState {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as Partial<DemoState> | null
    if (parsed && Array.isArray(parsed.puzzles) && parsed.puzzles.length) {
      return {
        puzzles: parsed.puzzles,
        completions: parsed.completions ?? {},
        campaignPuzzles: parsed.campaignPuzzles ?? [],
        campaignCompletions: parsed.campaignCompletions ?? {},
      }
    }
  } catch {
    // Start a clean local preview if demo storage is unavailable or malformed.
  }
  return makeInitialDemo()
}

function errorText(error: unknown): string {
  if (!error || typeof error !== 'object') return ''
  const code = 'code' in error ? String(error.code) : ''
  const message = error instanceof Error ? error.message : ''
  return `${code} ${message}`
}

function displayError(error: unknown): string {
  if (error instanceof Error) {
    const details = errorText(error).toLowerCase()
    if (details.includes('auth/email-already-in-use')) return 'That email already has an account. Try signing in instead.'
    if (details.includes('auth/invalid-credential')) return 'Those sign-in details did not match an account.'
    if (details.includes('permission_denied')) return 'That could not be saved right now. Please try again.'
    return error.message
  }
  return 'Something went wrong. Please try again.'
}

function NavMark({ kind }: { kind: Tab }) {
  const shapes: Record<Tab, string> = {
    play: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
    campaign: 'M4 5h4l2 4h4l2 4h4 M4 19h4l2-4h4l2-4h4 M4 5v14',
    leaderboard: 'M5 19V11h3v8z M10.5 19V5h3v14z M16 19v-9h3v9z',
    account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 21a7.5 7.5 0 0 1 15 0z',
    player: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 21a7.5 7.5 0 0 1 15 0z',
    admin: 'M4 5h16v3H4z M4 10.5h10v3H4z M4 16h16v3H4z',
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={shapes[kind]} /></svg>
}

function Logo() {
  return <div className="brand"><span className="brand-mark"><i /><i /><i /><i /></span><span>puzzel<span className="brand-dot">.</span></span></div>
}

function App() {
  const isDemo = !firebaseConfigured
  const [demo, setDemo] = useState<DemoState>(() => readDemo())
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(isDemo ? { username: 'guest', createdAt: Date.now() } : null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminPuzzles, setAdminPuzzles] = useState<AdminPuzzle[]>(isDemo ? demo.puzzles : [])
  const [puzzles, setPuzzles] = useState<Puzzle[]>(isDemo ? demo.puzzles : [])
  const [campaignPuzzles, setCampaignPuzzles] = useState<CampaignPuzzle[]>(isDemo ? demo.campaignPuzzles : [])
  const [adminCampaignPuzzles, setAdminCampaignPuzzles] = useState<AdminCampaignPuzzle[]>(isDemo ? demo.campaignPuzzles : [])
  const [campaignCompletions, setCampaignCompletions] = useState<Record<string, Record<string, CampaignCompletion>>>(isDemo ? demo.campaignCompletions : {})
  const [completions, setCompletions] = useState<Array<{ period: Period; key: string; completion: Completion }>>([])
  const [tab, setTab] = useState<Tab>('play')
  const [activePeriod, setActivePeriod] = useState<Period>('daily')
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])
  const [answer, setAnswer] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [showAuth, setShowAuth] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin')
  const [selectedPlayerUid, setSelectedPlayerUid] = useState('')
  const [selectedPlayerFallbackUsername, setSelectedPlayerFallbackUsername] = useState('')
  const [selectedPlayer, setSelectedPlayer] = useState<PublicPlayerProfile | null>(null)
  const [selectedPlayerLoading, setSelectedPlayerLoading] = useState(false)
  const [selectedPlayerError, setSelectedPlayerError] = useState('')
  const [profileReturnTab, setProfileReturnTab] = useState<Tab>('leaderboard')
  const signupPendingRef = useRef(false)

  useEffect(() => {
    if (isDemo) {
      localStorage.setItem(STORE_KEY, JSON.stringify(demo))
      setPuzzles(demo.puzzles)
      setAdminPuzzles(demo.puzzles)
      setCampaignPuzzles(demo.campaignPuzzles)
      setAdminCampaignPuzzles(demo.campaignPuzzles)
      return
    }
    return watchPuzzles(setPuzzles, (error) => setNotice(`Firebase setup needed: ${displayError(error)}`))
  }, [demo, isDemo])

  useEffect(() => {
    if (isDemo) return
    return watchAuth(setUser)
  }, [isDemo])

  useEffect(() => {
    if (isDemo) {
      setProfile({ username: 'guest', createdAt: Date.now() })
      setIsAdmin(true)
      setCampaignCompletions(demo.campaignCompletions)
      setCompletions(Object.entries(demo.completions).map(([compound, completion]) => {
        const [period, ...keyParts] = compound.split('/')
        return { period: period as Period, key: keyParts.join('/'), completion }
      }))
      return
    }
    setProfile(null)
    setIsAdmin(false)
    setCompletions([])
    setCampaignCompletions({})
    if (!user) return
    const signupWasPending = signupPendingRef.current
    let active = true
    readProfile(user.uid).then(async (value) => {
      if (!active) return
      if (value) setProfile(value)
      else if (shouldClaimFallbackUsername(value, signupWasPending)) {
        const base = (user.displayName || user.email?.split('@')[0] || 'player').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 14) || 'player'
        const fallback = `${base}_${user.uid.slice(0, 4)}`
        const username = await claimUsername(user.uid, fallback)
        if (active) setProfile({ username, createdAt: Date.now() })
      }
    }).catch((error) => setNotice(displayError(error)))
    const stopRole = watchAdminRole(user.uid, setIsAdmin, (error) => setNotice(`Firebase admin lookup failed: ${displayError(error)}`))
    const stopCompletions = watchCompletions(user.uid, (data) => {
      const rows = Object.entries(data).flatMap(([period, periodRows]) =>
        Object.entries(periodRows ?? {}).map(([key, completion]) => ({ period: period as Period, key, completion })),
      )
      setCompletions(rows)
      void publishClassicCompletionMarkers(user.uid, data).catch(() => undefined)
    }, (error) => setNotice(`Firebase progress lookup failed: ${displayError(error)}`))
    const stopCampaignCompletions = watchCampaignCompletions(user.uid, (data) => {
      setCampaignCompletions(data)
    }, (error) => setNotice(`Campaign progress lookup failed: ${displayError(error)}`))
    return () => {
      active = false
      stopRole()
      stopCompletions()
      stopCampaignCompletions()
    }
  }, [demo.campaignCompletions, demo.completions, isDemo, user])

  useEffect(() => {
    if (isDemo || !user || !profile?.username || !completions.length) return
    let active = true
    const grouped = completions.reduce<Record<string, Record<string, Completion>>>((groups, row) => {
      groups[row.period] ??= {}
      groups[row.period][row.key] = row.completion
      return groups
    }, {})
    void publishClassicLeaderboardEntries(user.uid, profile.username, grouped).then(({ failed }) => {
      if (active && failed) setNotice('Your solve is saved, but one or more times are not on the leaderboard yet. The app will retry when you return.')
    }).catch(() => {
      if (active) setNotice('Your solve is saved, but leaderboard sync could not be completed. The app will retry when you return.')
    })
    return () => { active = false }
  }, [completions, isDemo, profile?.username, user])

  useEffect(() => {
    if (isDemo || !user || !profile?.username) return
    const hasCompletions = Object.values(campaignCompletions).some((levels) => Object.keys(levels ?? {}).length > 0)
    if (!hasCompletions) return
    let active = true
    void publishCampaignCompletionMarkers(user.uid, profile.username, campaignCompletions).then((result) => {
      if (!active) return
      if (result.failedLeaderboards) setNotice('Your campaign solve is saved, but one or more times could not be added to the campaign leaderboard. The app will retry when you return.')
      else if (result.markerSyncFailed) setNotice('Your campaign progress is saved, but your public profile stats could not be updated yet.')
    }).catch(() => {
      if (active) setNotice('Your campaign solve is saved, but leaderboard sync could not be completed. The app will retry when you return.')
    })
    return () => { active = false }
  }, [campaignCompletions, isDemo, profile?.username, user])

  useEffect(() => {
    if (tab !== 'player' || !selectedPlayerUid) return
    let active = true
    setSelectedPlayerLoading(true)
    setSelectedPlayerError('')
    readPublicPlayerProfile(selectedPlayerUid, selectedPlayerFallbackUsername).then((player) => {
      if (active) setSelectedPlayer(player)
    }).catch((error) => {
      const detail = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
      const message = error instanceof Error ? error.message : ''
      if (active) setSelectedPlayerError(`${detail} ${message}`.toLowerCase().includes('permission')
        ? 'Publish the updated database.rules.json to enable public profiles.'
        : 'This player profile could not be loaded right now.')
    }).finally(() => {
      if (active) setSelectedPlayerLoading(false)
    })
    return () => { active = false }
  }, [selectedPlayerFallbackUsername, selectedPlayerUid, tab])

  useEffect(() => {
    if (isDemo || !user || !isAdmin) return
    const stopPuzzles = watchAdminPuzzles((rows) => setAdminPuzzles(rows), (error) => setNotice(`Admin records unavailable: ${displayError(error)}`))
    const stopCampaign = watchAdminCampaignPuzzles((rows) => setAdminCampaignPuzzles(rows), (error) => setNotice(`Campaign admin records unavailable: ${displayError(error)}`))
    return () => { stopPuzzles(); stopCampaign() }
  }, [isAdmin, isDemo, user])

  useEffect(() => {
    if (isDemo) {
      setCampaignPuzzles(demo.campaignPuzzles)
      return
    }
    return watchCampaignPuzzles(setCampaignPuzzles, (error) => {
      const reason = error.message.includes('PERMISSION_DENIED') || error.message.includes('permission_denied')
        ? 'publish the updated database.rules.json in Firebase Console.'
        : displayError(error)
      setNotice(`Campaign puzzles unavailable: ${reason}`)
    })
  }, [demo.campaignPuzzles, isDemo])

  const currentKey = periodKey(activePeriod)
  const currentPuzzle = useMemo(() => {
    const items = puzzles.filter((puzzle) => puzzle.period === activePeriod && puzzle.published)
    return items.find((puzzle) => puzzle.periodKey === currentKey) ?? items.sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null
  }, [activePeriod, currentKey, puzzles])
  const completion = currentPuzzle ? completions.find((row) => row.period === activePeriod && row.key === currentPuzzle.periodKey)?.completion : undefined
  const timerScope = user ? `user:${user.uid}` : isDemo ? 'demo' : 'guest'
  const { remainingMs: cooldownRemainingMs, getRemainingMs: getCooldownRemainingMs, recordWrongAnswer } = useAnswerCooldown(timerScope)
  const cooldownMessage = cooldownRemainingMs > 0 ? formatCooldownMessage(cooldownRemainingMs) : ''
  const timerKey = currentPuzzle ? `classic:${timerScope}:${activePeriod}:${currentPuzzle.periodKey}` : null
  const { checkpoint: checkpointPuzzleTimer, elapsedMs: timerElapsedMs, clear: clearPuzzleTimer } = usePersistedPuzzleTimer(timerKey, tab === 'play' && !completion && !showAuth)

  useEffect(() => {
    if (timerKey && completion) clearPuzzleTimer()
  }, [clearPuzzleTimer, completion, timerKey])

  const completionCount = completions.length
  const accountStats = summarizeAccountCompletions(completions, campaignCompletions)
  const solvedTypes = [accountStats.daily, accountStats.weekly, accountStats.monthly, accountStats.easy, accountStats.medium, accountStats.hard].filter((count) => count > 0).length
  const allRecordedTimes = [...completions.map((row) => row.completion.elapsedMs), ...Object.values(campaignCompletions).flatMap((levels) => Object.values(levels ?? {}).map((item) => item.elapsedMs))]
  const username = profile?.username || user?.displayName || user?.email?.split('@')[0] || (isDemo ? 'guest' : 'player')

  useEffect(() => {
    setAnswer('')
  }, [activePeriod, currentPuzzle?.periodKey])

  useEffect(() => {
    if (isDemo) {
      const own = completions
        .filter((item) => item.period === activePeriod && item.key === currentKey)
        .map((item) => ({ uid: 'demo-guest', username: 'guest', ...item.completion }))
      setLeaderboard(own.sort((a, b) => a.elapsedMs - b.elapsedMs))
      return
    }
    if (!currentPuzzle) {
      setLeaderboard([])
      return
    }
    return watchLeaderboard(activePeriod, currentPuzzle.periodKey, setLeaderboard, (error) => setNotice(`Leaderboard unavailable: ${displayError(error)}`))
  }, [activePeriod, currentKey, currentPuzzle?.periodKey, completions, isDemo, currentPuzzle])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!currentPuzzle || !answer.trim()) return
    const cooldownMs = getCooldownRemainingMs()
    if (cooldownMs > 0) {
      setNotice(formatCooldownMessage(cooldownMs))
      return
    }
    if (!isDemo && !user) {
      setShowAuth(true)
      setNotice('Create an account or sign in to save a solve.')
      return
    }
    if (!isDemo && !profile?.username) {
      setNotice('Your account profile is still loading. Please try again in a moment.')
      return
    }
    setBusy(true)
    setNotice('')
    const elapsedMs = Math.max(0, Math.round(checkpointPuzzleTimer()))
    let shouldRestoreFocus = false
    try {
      if (isDemo) {
        const stored = demo.puzzles.find((puzzle) => puzzle.period === activePeriod && puzzle.periodKey === currentPuzzle.periodKey)
        if (!stored || normalizeAnswer(answer) !== normalizeAnswer(stored.answer)) throw new IncorrectAnswerError()
        const next = { ...demo, completions: { ...demo.completions, [`${activePeriod}/${currentPuzzle.periodKey}`]: { answer: normalizeAnswer(answer), elapsedMs, completedAt: Date.now() } } }
        setDemo(next)
        clearPuzzleTimer()
        setNotice('Clean solve. You’re on the board.')
      } else {
        const result = await submitCorrectAnswer(user!.uid, profile!.username, activePeriod, currentPuzzle.periodKey, answer, elapsedMs)
        clearPuzzleTimer()
        setNotice(result.leaderboardPublished
          ? 'Clean solve. Your result is on the board.'
          : 'Clean solve. Your time is saved, but it could not be added to the leaderboard yet.')
      }
      setAnswer('')
    } catch (error) {
      shouldRestoreFocus = true
      if (error instanceof IncorrectAnswerError) {
        recordWrongAnswer()
        setNotice('Not quite — your timer is still running. Try another answer.')
      } else setNotice(displayError(error))
    } finally {
      setBusy(false)
      if (shouldRestoreFocus) restoreAnswerInputFocus(() => document.getElementById('answer') as HTMLInputElement | null)
    }
  }

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isDemo) {
      setNotice('This is a local preview. Add your Firebase web app settings to enable real accounts and shared scores.')
      return
    }
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') || '').trim()
    const password = String(form.get('password') || '')
    const name = String(form.get('username') || '').trim()
    setBusy(true)
    setNotice('')
    try {
      if (authMode === 'register') {
        signupPendingRef.current = true
        try {
          try {
            await register(email, password, name)
            setProfile({ username: name.replace(/^@/, ''), createdAt: Date.now() })
          } catch (error) {
            if (!errorText(error).includes('auth/email-already-in-use')) throw error
            const credential = await signIn(email, password)
            setShowAuth(false)
            const existingProfile = await readProfile(credential.user.uid)
            if (existingProfile) {
              setProfile(existingProfile)
              setNotice('That account already existed, so you’re signed in.')
            } else {
              const recoveredUsername = await claimUsername(credential.user.uid, name)
              setProfile({ username: recoveredUsername, createdAt: Date.now() })
              setNotice('Your account is ready. Your first solve is waiting.')
            }
            return
          }
        } finally {
          signupPendingRef.current = false
        }
      } else await signIn(email, password)
      setShowAuth(false)
      setNotice(authMode === 'register' ? 'Account created. Your first solve is waiting.' : 'You’re signed in. Welcome back.')
    } catch (error) {
      setNotice(displayError(error))
    } finally {
      setBusy(false)
    }
  }

  async function handleSavePuzzle(puzzle: AdminPuzzle) {
    if (isDemo) {
      const nextPuzzles = [...demo.puzzles.filter((item) => !(item.period === puzzle.period && item.periodKey === puzzle.periodKey)), puzzle]
      setDemo({ ...demo, puzzles: nextPuzzles })
      setNotice(puzzle.published ? 'Puzzle published in this browser’s demo data.' : 'Draft saved in this browser’s demo data.')
    } else if (user) {
      try {
        await saveAdminPuzzle(puzzle, user.uid)
        setNotice(puzzle.published ? 'Puzzle published.' : 'Draft saved.')
      } catch (error) {
        setNotice(displayError(error))
        throw error
      }
    }
  }

  async function handleSaveCampaignPuzzle(puzzle: AdminCampaignPuzzle) {
    if (isDemo) {
      const nextPuzzles = [...demo.campaignPuzzles.filter((item) => !(item.difficulty === puzzle.difficulty && item.id === puzzle.id)), puzzle]
      setDemo({ ...demo, campaignPuzzles: nextPuzzles })
      setNotice(puzzle.published ? 'Campaign level published in this browser’s demo data.' : 'Campaign draft saved in this browser’s demo data.')
    } else if (user) {
      try {
        await saveAdminCampaignPuzzle(puzzle, user.uid)
        setNotice(puzzle.published ? 'Campaign level published.' : 'Campaign draft saved.')
      } catch (error) {
        setNotice(displayError(error))
        throw error
      }
    }
  }

  async function handleCampaignSubmit(puzzle: CampaignPuzzle, submittedAnswer: string, elapsedMs: number): Promise<CampaignCompletion> {
    const cooldownMs = getCooldownRemainingMs()
    if (cooldownMs > 0) throw new Error(formatCooldownMessage(cooldownMs))
    try {
      if (isDemo) {
        const stored = demo.campaignPuzzles.find((item) => item.difficulty === puzzle.difficulty && item.id === puzzle.id)
        if (!stored || normalizeAnswer(submittedAnswer) !== normalizeAnswer(stored.answer)) throw new IncorrectAnswerError()
        const completion: CampaignCompletion = { answer: normalizeAnswer(submittedAnswer), elapsedMs, completedAt: Date.now() }
        setDemo({
          ...demo,
          campaignCompletions: {
            ...demo.campaignCompletions,
            [puzzle.difficulty]: { ...(demo.campaignCompletions[puzzle.difficulty] ?? {}), [puzzle.id]: completion },
          },
        })
        return completion
      }
      if (!user) throw new Error('Sign in to save campaign progress.')
      if (!profile?.username) throw new Error('Your account profile is still loading. Please try again in a moment.')
      return await submitCampaignAnswer(user.uid, puzzle.difficulty, puzzle.id, submittedAnswer, elapsedMs)
    } catch (error) {
      if (error instanceof IncorrectAnswerError) recordWrongAnswer()
      throw error
    }
  }

  async function signOutUser() {
    await logOut()
    setTab('play')
    setNotice('Signed out.')
  }

  function openPlayer(uid: string, fallbackUsername = '') {
    if (isDemo || uid === 'demo-guest') {
      setTab('account')
      return
    }
    if (uid === user?.uid) {
      setTab('account')
      return
    }
    setProfileReturnTab(tab === 'player' ? 'leaderboard' : tab)
    setSelectedPlayerUid(uid)
    setSelectedPlayerFallbackUsername(fallbackUsername)
    setSelectedPlayer(null)
    setTab('player')
  }

  const navItems: Array<{ key: Tab; label: string }> = [
    { key: 'play', label: 'Play' },
    { key: 'campaign', label: 'Campaign' },
    { key: 'leaderboard', label: 'Leaderboards' },
    { key: 'account', label: 'My stats' },
    ...(isAdmin ? [{ key: 'admin' as const, label: 'Admin' }] : []),
  ]

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Logo />
        <div className="side-caption">YOUR DAILY BRAIN BREAK</div>
        <nav className="main-nav" aria-label="Main navigation">
          {navItems.map((item) => <button key={item.key} className={`nav-item ${tab === item.key ? 'active' : ''}`} aria-current={tab === item.key ? 'page' : undefined} onClick={() => setTab(item.key)}>
            <NavMark kind={item.key} /><span>{item.label}</span>{item.key === 'admin' && <b className="admin-tag">{isDemo ? 'DEMO' : 'LIVE'}</b>}
          </button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="weekly-goal"><div className="goal-top"><span>YOUR MOMENTUM</span><span>{completionCount}/7</span></div><div className="goal-track"><span style={{ width: `${Math.min(100, completionCount / 7 * 100)}%` }} /></div><p>Every solve sharpens the streak.</p></div>
          <button className="profile-mini" onClick={() => setTab('account')}><span className="avatar">{username.slice(0, 1).toUpperCase()}</span><span className="profile-mini-copy"><b>{username}</b><small>{isDemo ? 'Preview player' : user?.email || 'Player'}</small></span><span className="profile-dots">•••</span></button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div className="mobile-brand"><Logo /></div><div className="topbar-left"><span className="today-dot" /> <span>{isDemo ? 'LOCAL PREVIEW' : user ? 'ACCOUNT SYNCED' : 'PUZZLE CLUB'}</span></div><div className="topbar-actions">{isDemo && <span className="demo-pill">DEMO MODE</span>}{!isDemo && !user ? <button className="button button-dark button-small" onClick={() => { setAuthMode('signin'); setShowAuth(true) }}>Sign in <span>↗</span></button> : !isDemo && user ? <button className="button button-quiet button-small" onClick={signOutUser}>Sign out</button> : <button className="button button-quiet button-small" onClick={() => setShowAuth(true)}>Connect Firebase</button>}<button className="avatar top-avatar" aria-label="Open account" onClick={() => setTab('account')}>{username.slice(0, 1).toUpperCase()}</button></div></header>

        <div className="page-content">
          {tab === 'play' && <>
            <section className="page-heading"><div><div className="eyebrow">{formatDate()} <span className="eyebrow-separator">/</span> PICK YOUR PACE</div><h1>A little puzzle.<br /><em>A sharper day.</em></h1><p className="heading-copy">Small challenge, big brain energy. Choose your cadence and get into it.</p></div><div className="heading-number"><span>PUZZEL NO.</span><strong>{String(completionCount + 1).padStart(2, '0')}</strong><i /></div></section>
            <section className="period-switch" aria-label="Puzzle cadence">{PERIODS.map((period, index) => <button key={period} className={`period-option ${activePeriod === period ? 'selected' : ''}`} onClick={() => setActivePeriod(period)}><span className="period-num">0{index + 1}</span><span>{PERIOD_LABELS[period]}</span><span className="period-key">{periodKey(period)}</span></button>)}</section>
            {currentPuzzle ? <section className="play-layout">
              <article className="puzzle-panel"><div className="puzzle-topline"><span className="puzzle-category"><i /> {activePeriod.toUpperCase()} PUZZLE</span><span className="puzzle-id">#{currentPuzzle.periodKey}</span></div><div className="puzzle-content"><div className="puzzle-number">01<span> / 01</span></div><h2>{currentPuzzle.title}</h2><div className="quiz-html" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(currentPuzzle.html, { USE_PROFILES: { html: true } }) }} />
            {completion ? <div className="solved-banner"><span className="solved-check">✓</span><div><b>Solved. Nice work.</b><small>Your time: {formatElapsed(completion.elapsedMs)} · {isDemo ? 'saved on this device' : 'saved to your account'}</small></div><span className="solved-stamp">ON THE BOARD</span></div> : <form className="answer-form" onSubmit={handleSubmit}><div className="answer-form-top"><label htmlFor="answer">YOUR ANSWER <span>TYPE IT, THEN HIT ENTER</span></label><span className="live-timer" role="timer" aria-live="off"><small>TIME</small>{formatElapsed(timerElapsedMs)}</span></div><div className="answer-field"><input id="answer" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="What’s your answer?" autoComplete="off" disabled={busy || cooldownRemainingMs > 0} /><button className="button button-lime" type="submit" disabled={busy || !answer.trim() || cooldownRemainingMs > 0}>{busy ? 'Checking…' : cooldownRemainingMs > 0 ? 'Wait to answer' : 'Submit answer'} <b>↗</b></button></div><p className="inline-hint">Unsolved puzzle time is saved on this device and resumes when you return.</p>{cooldownRemainingMs > 0 && <p className="cooldown-message" role="status">{cooldownMessage}</p>}{!isDemo && !user && <p className="inline-hint">Sign in to save your solve and appear on the leaderboard.</p>}</form>}</div><div className="puzzle-footer"><span>NO HINTS. NO PRESSURE.</span><span>JUST YOU & THE PATTERN <b>↗</b></span></div></article>
              <aside className="play-aside"><div className="aside-card aside-score"><div className="aside-card-head"><span>THIS PUZZLE’S BOARD</span><button onClick={() => setTab('leaderboard')}>FULL BOARD ↗</button></div>{leaderboard.length ? <div className="mini-board">{leaderboard.slice(0, 3).map((entry, index) => <div className="mini-row" key={entry.uid}><span className={`rank rank-${index + 1}`}>{String(index + 1).padStart(2, '0')}</span><span className="mini-player"><b><button className="player-link" onClick={() => openPlayer(entry.uid, entry.username)}>{entry.username}</button></b><small>{index === 0 ? 'QUICK THINKER' : 'PUZZLE PLAYER'}</small></span><strong>{formatElapsed(entry.elapsedMs)}</strong></div>)}</div> : <div className="empty-board"><div className="empty-mark">↗</div><b>First solve takes the top spot.</b><span>Make your move and claim it.</span></div>}<button className="text-link" onClick={() => setTab('leaderboard')}>SEE ALL SCORES <span>→</span></button></div><div className="aside-card aside-note"><span className="note-stamp">THE PUZZEL RULE</span><p>“A good puzzle doesn’t ask for more time. Just a different angle.”</p><div className="note-footer"><span>PUZZEL CLUB</span><span>EST. TODAY</span></div></div><div className="stats-strip"><div><span>PUZZLES DONE</span><b>{String(accountStats.total).padStart(2, '0')}</b></div><div><span>PUZZLE TYPES</span><b>{String(solvedTypes).padStart(2, '0')}<i> / 06</i></b></div></div></aside>
            </section> : <div className="empty-puzzle"><div className="empty-puzzle-mark">✳</div><div><h2>No {PERIOD_LABELS[activePeriod].toLowerCase()} puzzle just yet.</h2><p>Check back soon. The next challenge is being set.</p>{isAdmin && <button className="button button-dark" onClick={() => setTab('admin')}>Create this puzzle ↗</button>}</div></div>}
            <section className="play-campaign-promo"><div><span className="note-stamp">THE LONG GAME</span><h2>Ready for more than one puzzle?</h2><p>Choose an Easy, Medium or Hard path. Solve each level to unlock the next, then check your time against other players.</p></div><button className="button button-lime" onClick={() => setTab('campaign')}>Explore Campaign & level boards ↗</button></section>
          </>}

          {tab === 'player' && <PublicPlayerPage player={selectedPlayer} loading={selectedPlayerLoading} error={selectedPlayerError} onBack={() => setTab(profileReturnTab)} />}

          {tab === 'campaign' && <CampaignPage
            puzzles={campaignPuzzles}
            completions={campaignCompletions}
            isDemo={isDemo}
            isAdmin={isAdmin}
            user={user}
            username={username}
            timerScope={timerScope}
            cooldownRemainingMs={cooldownRemainingMs}
            cooldownMessage={cooldownMessage}
            timerPaused={showAuth}
            onRequireAuth={() => { setAuthMode('signin'); setShowAuth(true); setNotice('Sign in to save campaign progress.') }}
            onOpenAdmin={() => setTab('admin')}
            onOpenPlayer={openPlayer}
            onWatchLeaderboard={watchCampaignLeaderboard}
            onSubmit={handleCampaignSubmit}
          />}

          {tab === 'leaderboard' && <LeaderboardPage activePeriod={activePeriod} setActivePeriod={setActivePeriod} currentPuzzle={currentPuzzle} currentKey={currentKey} entries={leaderboard} isDemo={isDemo} ownUid={user?.uid} onOpenPlayer={openPlayer} onBackToPlay={() => setTab('play')} />}

          {tab === 'account' && <section className="subpage account-page"><div className="eyebrow">YOUR PERSONAL PUZZLE LOG</div><h1>Your stats<span className="brand-dot">.</span></h1><p className="heading-copy">Every finished puzzle is a small win worth keeping.</p><div className="account-hero"><div className="account-avatar">{username.slice(0, 1).toUpperCase()}</div><div><span className="account-label">PLAYER PROFILE</span><h2>{username}</h2><p>{isDemo ? 'Local preview account · this browser only' : user?.email}</p></div><div className="account-hero-score"><span>COMPLETED</span><b>{String(accountStats.total).padStart(2, '0')}</b></div></div><div className="stats-grid"><div className="stat-card"><span>TOTAL SOLVES</span><b>{accountStats.total}</b><small>Classic puzzles and campaign levels</small></div><div className="stat-card"><span>PUZZLE TYPES SOLVED</span><b>{solvedTypes}<i> / 6</i></b><small>Daily, weekly, monthly and campaigns</small></div><div className="stat-card"><span>BEST RECORDED TIME</span><b>{allRecordedTimes.length ? formatElapsed(Math.min(...allRecordedTimes)) : '—'}</b><small>Your quickest solve, any mode</small></div></div><div className="stats-grid completion-breakdown">{([['DAILY', accountStats.daily], ['WEEKLY', accountStats.weekly], ['MONTHLY', accountStats.monthly], ['CAMPAIGN · EASY', accountStats.easy], ['CAMPAIGN · MEDIUM', accountStats.medium], ['CAMPAIGN · HARD', accountStats.hard]] as const).map(([label, count]) => <div className="stat-card" key={label}><span>{label}</span><b>{count}</b><small>Completed</small></div>)}</div><div className="history-panel"><div className="history-head"><span>CLASSIC COMPLETION HISTORY</span><b>{completionCount} RECORDS</b></div>{completions.length ? [...completions].sort((a, b) => b.completion.completedAt - a.completion.completedAt).map((row) => <div className="history-row" key={`${row.period}/${row.key}`}><span className="history-check">✓</span><span><b>{PERIOD_LABELS[row.period]} puzzle</b><small>{row.key}</small></span><strong>{formatElapsed(row.completion.elapsedMs)}</strong></div>) : <div className="history-empty"><span>NO CLASSIC SOLVES YET</span><p>Your daily, weekly and monthly completions will show up here.</p><button className="button button-dark" onClick={() => setTab('play')}>Find a puzzle ↗</button></div>}</div>{!isDemo && user && <button className="button button-quiet account-signout" onClick={signOutUser}>Sign out of Puzzel</button>}</section>}

          {tab === 'account' && <section className="campaign-account-history" aria-label="Campaign completion history">
            <div className="history-panel">
              <div className="history-head"><span>CAMPAIGN COMPLETION HISTORY</span><b>{accountStats.campaign} RECORDS</b></div>
              {Object.entries(campaignCompletions).flatMap(([difficulty, levels]) => Object.entries(levels ?? {}).map(([key, completion]) => ({ difficulty, key, completion }))).sort((a, b) => b.completion.completedAt - a.completion.completedAt).map(({ difficulty, key, completion }) => {
                const puzzle = campaignPuzzles.find((item) => item.difficulty === difficulty && item.id === key)
                return <div className="history-row" key={`campaign/${difficulty}/${key}`}><span className="history-check">✓</span><span><b>{difficulty.toUpperCase()} · {puzzle?.title || `Level ${key}`}</b><small>CAMPAIGN LEVEL {key}</small></span><strong>{formatElapsed(completion.elapsedMs)}</strong></div>
              })}
              {!Object.values(campaignCompletions).some((levels) => Object.keys(levels ?? {}).length > 0) && <div className="history-empty"><span>NO CAMPAIGN LEVELS YET</span><p>Completed levels in each difficulty will be recorded here.</p><button className="button button-dark" onClick={() => setTab('campaign')}>Open campaign ↗</button></div>}
            </div>
          </section>}

          {tab === 'admin' && <AdminPanel puzzles={adminPuzzles} onSave={handleSavePuzzle} campaigns={adminCampaignPuzzles} onSaveCampaign={handleSaveCampaignPuzzle} onNotice={setNotice} isDemo={isDemo} user={user} />}
        </div>
        <footer className="main-footer"><span>PUZZEL <i>©</i> 2026</span><span>ONE PUZZLE. ONE CLEAN SOLVE.</span><span>{isDemo ? 'LOCAL DEMO' : 'FIREBASE CONNECTED'}</span><a href="/brain-puzzles/">Brain puzzles &amp; quizzes</a></footer>
      </main>

      {notice && <div className="toast" role="status"><span className="toast-dot" />{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
      {showAuth && <div className="modal-backdrop" onClick={() => setShowAuth(false)}><div className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title" onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={() => setShowAuth(false)} aria-label="Close">×</button><Logo /><span className="eyebrow">{isDemo ? 'LOCAL PREVIEW' : 'YOUR PUZZEL ACCOUNT'}</span><h2 id="auth-title">{authMode === 'signin' ? 'Pick up where you left off.' : 'Make room for a new ritual.'}</h2><p>{isDemo ? 'Firebase is not connected yet. Preview the app locally, then add your Firebase settings to enable synced accounts.' : 'Your solves, your stats, your place on the board.'}</p><form onSubmit={handleAuth}>{authMode === 'register' && <label>USERNAME<input name="username" required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" placeholder="e.g. patternpro" /></label>}<label>EMAIL<input name="email" type="email" required placeholder="you@example.com" /></label><label>PASSWORD<input name="password" type="password" required minLength={6} placeholder="At least 6 characters" /></label><button className="button button-lime auth-submit" disabled={busy}>{busy ? 'One moment…' : authMode === 'signin' ? 'Sign in ↗' : 'Create account ↗'}</button></form><button className="auth-switch" onClick={() => setAuthMode(authMode === 'signin' ? 'register' : 'signin')}>{authMode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}</button>{isDemo && <div className="demo-only-note">No password is stored in this preview.</div>}</div></div>}
    </div>
  )
}

function AdminPanel({ puzzles, onSave, campaigns, onSaveCampaign, onNotice, isDemo, user }: {
  puzzles: AdminPuzzle[]
  onSave: (puzzle: AdminPuzzle) => Promise<void>
  campaigns: AdminCampaignPuzzle[]
  onSaveCampaign: (puzzle: AdminCampaignPuzzle) => Promise<void>
  onNotice: (message: string) => void
  isDemo: boolean
  user: User | null
}) {
  const [section, setSection] = useState<'classic' | 'campaign'>('classic')
  if (!isDemo && !user) return <section className="subpage admin-lock"><div className="lock-icon">⌑</div><div className="eyebrow">ADMINISTRATION LOCKED</div><h1>Sign in first<span className="brand-dot">.</span></h1><p>Sign in with an account that has been granted admin access in Firebase.</p></section>
  return <div className="admin-workspace">
    <div className="admin-mode-switch" role="tablist" aria-label="Admin tools">
      <button type="button" role="tab" aria-selected={section === 'classic'} className={section === 'classic' ? 'selected' : ''} onClick={() => setSection('classic')}>Daily / weekly / monthly</button>
      <button type="button" role="tab" aria-selected={section === 'campaign'} className={section === 'campaign' ? 'selected' : ''} onClick={() => setSection('campaign')}>Campaign levels</button>
    </div>
    {section === 'classic' ? <>
      <div className="admin-summary" aria-label="Puzzle publishing overview"><div><span>PUZZLES MANAGED</span><b>{puzzles.length}</b></div><div><span>PUBLISHED</span><b>{puzzles.filter((puzzle) => puzzle.published).length}</b></div><div><span>DRAFTS</span><b>{puzzles.filter((puzzle) => !puzzle.published).length}</b></div><div><span>CADENCES COVERED</span><b>{new Set(puzzles.map((puzzle) => puzzle.period)).size}<i> / 03</i></b></div></div>
      <ClassicAdminPanel puzzles={puzzles} onSave={onSave} onNotice={onNotice} isDemo={isDemo} user={user} />
    </> : <CampaignAdminPanel puzzles={campaigns} onSave={onSaveCampaign} onNotice={onNotice} isDemo={isDemo} />}
  </div>
}

function ClassicAdminPanel({ puzzles, onSave, onNotice, isDemo, user }: { puzzles: AdminPuzzle[]; onSave: (puzzle: AdminPuzzle) => Promise<void>; onNotice: (message: string) => void; isDemo: boolean; user: User | null }) {
  const initialForm = (): AdminPuzzle => ({
    id: periodKey('daily'), period: 'daily', periodKey: periodKey('daily'), title: '', html: '<p class="prompt-kicker">YOUR CATEGORY</p><h2>Write the puzzle prompt.</h2><p>Add the question text that players will see.</p>', answer: '', published: false, updatedAt: Date.now(),
  })
  const [form, setForm] = useState<AdminPuzzle>(initialForm)
  const [saving, setSaving] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const active = puzzles.find((puzzle) => puzzle.period === form.period && puzzle.periodKey === form.periodKey)

  function changePeriod(period: Period) {
    setForm({ ...form, period, periodKey: periodKey(period), id: periodKey(period) })
  }

  function loadPuzzle(puzzle: AdminPuzzle) {
    setForm({ ...puzzle })
    setSelectedId(`${puzzle.period}/${puzzle.periodKey}`)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!form.title.trim() || !form.answer.trim() || !form.periodKey.trim()) {
      onNotice('Add a title, a period key, and an answer before saving.')
      return
    }
    if (!isValidPeriodKey(form.period, form.periodKey)) {
      onNotice(`Use a ${form.period === 'daily' ? 'YYYY-MM-DD' : form.period === 'weekly' ? 'YYYY-Www' : 'YYYY-MM'} period key.`)
      return
    }
    setSaving(true)
    try {
      await onSave({ ...form, id: form.periodKey, title: form.title.trim(), answer: normalizeAnswer(form.answer) })
      setSelectedId(`${form.period}/${form.periodKey}`)
    } catch {
      // Parent presents the Firebase error.
    } finally {
      setSaving(false)
    }
  }

  if (!isDemo && !user) return <section className="subpage admin-lock"><div className="lock-icon">⌑</div><div className="eyebrow">ADMINISTRATION LOCKED</div><h1>Sign in first<span className="brand-dot">.</span></h1><p>Sign in with an account that has been granted admin access in Firebase.</p></section>
  return <section className="subpage admin-page"><div className="eyebrow">PUZZEL CONTROL ROOM <span className="admin-live-badge">{isDemo ? 'DEMO ONLY' : 'ADMIN'}</span></div><h1>Admin desk<span className="brand-dot">.</span></h1><p className="heading-copy">Write the question. Set the answer. Put it out into the world.</p>{isDemo && <div className="admin-demo-warning"><b>Local preview admin</b><span>These drafts and publishes are saved only in this browser. Connect Firebase and grant your account admin access to publish for everyone.</span></div>}<div className="admin-layout"><form className="admin-editor" onSubmit={submit}><div className="editor-head"><span>{selectedId ? 'EDIT PUZZLE' : 'NEW PUZZLE'}</span><button type="button" className="clear-editor" onClick={() => { setForm(initialForm()); setSelectedId('') }}>+ START FRESH</button></div><label>PUZZLE TITLE<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Give this puzzle a name" /></label><div className="form-row"><label>CADENCE<select value={form.period} onChange={(event) => changePeriod(event.target.value as Period)}>{PERIODS.map((period) => <option value={period} key={period}>{PERIOD_LABELS[period]}</option>)}</select></label><label>PERIOD KEY<input value={form.periodKey} onChange={(event) => setForm({ ...form, periodKey: event.target.value, id: event.target.value })} placeholder="YYYY-MM-DD" /></label></div><label>QUESTION HTML <span className="label-note">SCRIPTS AND EMBEDDED FRAMES ARE REMOVED</span><textarea className="code-editor" value={form.html} onChange={(event) => setForm({ ...form, html: event.target.value })} rows={9} spellCheck={false} /></label><div className="html-preview"><div className="preview-head"><span>PLAYER PREVIEW</span><span>SAFE HTML</span></div><div className="quiz-html" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(form.html, { USE_PROFILES: { html: true } }) }} /></div><label>ANSWER KEY <span className="label-note">ONLY STORED IN THE PROTECTED ANSWERS PATH</span><input value={form.answer} onChange={(event) => setForm({ ...form, answer: event.target.value })} placeholder="The accepted answer" /></label><label className="publish-toggle"><input type="checkbox" checked={form.published} onChange={(event) => setForm({ ...form, published: event.target.checked })} /><span><b>Publish this puzzle</b><small>Published questions are visible to players. The answer remains protected.</small></span><i /></label><div className="editor-actions"><button className="button button-dark" disabled={saving}>{saving ? 'Saving…' : form.published ? 'Save & publish ↗' : 'Save as draft ↗'}</button><span>LAST SAVED {active ? new Date(active.updatedAt).toLocaleDateString() : 'NOT YET'}</span></div></form><aside className="admin-list"><div className="list-head"><span>PUZZLES</span><b>{puzzles.length}</b></div>{puzzles.length ? [...puzzles].sort((a, b) => b.updatedAt - a.updatedAt).map((puzzle) => <button key={`${puzzle.period}/${puzzle.periodKey}`} className={`admin-list-item ${selectedId === `${puzzle.period}/${puzzle.periodKey}` ? 'chosen' : ''}`} onClick={() => loadPuzzle(puzzle)}><span className="list-period">{puzzle.period.toUpperCase()} <i className={puzzle.published ? 'published-dot' : ''} /></span><b>{puzzle.title || 'Untitled puzzle'}</b><small>{puzzle.periodKey} · {puzzle.published ? 'PUBLISHED' : 'DRAFT'}</small></button>) : <div className="admin-list-empty">Your first puzzle is one good question away.</div>}<div className="admin-list-hint"><b>REMEMBER</b><p>Answer keys are not part of the public puzzle record. Firebase rules check the answer securely when a solve is submitted.</p></div></aside></div></section>
}

export default App
