import { useEffect, useMemo, useState, type FormEvent } from 'react'
import DOMPurify from 'dompurify'
import type { User } from 'firebase/auth'
import { campaignLevelState } from './lib/campaign-utils'
import { formatElapsed } from './lib/puzzle-utils'
import { usePersistedPuzzleTimer } from './lib/use-persisted-puzzle-timer'
import { restoreAnswerInputFocus } from './lib/answer-input'
import { CAMPAIGN_DIFFICULTIES, CAMPAIGN_DIFFICULTY_LABELS, type CampaignCompletion, type CampaignDifficulty, type CampaignLeaderboardEntry, type CampaignPuzzle } from './types'

const difficultyDescriptions: Record<CampaignDifficulty, string> = {
  easy: 'Warm-up puzzles to get you into the flow.',
  medium: 'A little more pattern-spotting and patience.',
  hard: 'The toughest problems in the Puzzel room.',
}

const difficultyNumbers: Record<CampaignDifficulty, string> = { easy: '01', medium: '02', hard: '03' }

type CampaignPageProps = {
  puzzles: CampaignPuzzle[]
  completions: Record<string, Record<string, CampaignCompletion>>
  isDemo: boolean
  isAdmin: boolean
  user: User | null
  username: string
  timerScope: string
  cooldownRemainingMs: number
  cooldownMessage: string
  timerPaused: boolean
  onRequireAuth: () => void
  onOpenAdmin: () => void
  onOpenPlayer: (uid: string, fallbackUsername: string) => void
  onWatchLeaderboard: (difficulty: CampaignDifficulty, id: string, callback: (items: CampaignLeaderboardEntry[]) => void, onError?: (error: Error) => void) => () => void
  onSubmit: (puzzle: CampaignPuzzle, answer: string, elapsedMs: number) => Promise<CampaignCompletion>
}

export default function CampaignPage({ puzzles, completions, isDemo, isAdmin, user, username, timerScope, cooldownRemainingMs, cooldownMessage, timerPaused, onRequireAuth, onOpenAdmin, onOpenPlayer, onWatchLeaderboard, onSubmit }: CampaignPageProps) {
  const [difficulty, setDifficulty] = useState<CampaignDifficulty>('easy')
  const [selectedId, setSelectedId] = useState('')
  const [answer, setAnswer] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [busy, setBusy] = useState(false)
  const [localCompletions, setLocalCompletions] = useState<Record<string, Record<string, CampaignCompletion>>>({})
  const [levelLeaderboard, setLevelLeaderboard] = useState<CampaignLeaderboardEntry[]>([])
  const [leaderboardError, setLeaderboardError] = useState('')

  const levels = useMemo(() => puzzles
    .filter((puzzle) => puzzle.difficulty === difficulty && puzzle.published)
    .sort((a, b) => a.order - b.order), [difficulty, puzzles])
  const completedForDifficulty = { ...(completions[difficulty] ?? {}), ...(localCompletions[difficulty] ?? {}) }
  const completedIds = new Set(Object.keys(completedForDifficulty))
  const levelsWithState = levels.map((puzzle) => ({ puzzle, state: campaignLevelState(puzzle, completedIds) }))
  const selected = levelsWithState.find(({ puzzle, state }) => puzzle.id === selectedId && state !== 'locked')?.puzzle
    ?? levelsWithState.find(({ state }) => state === 'available')?.puzzle
    ?? [...levelsWithState].reverse().find(({ state }) => state === 'completed')?.puzzle
    ?? null
  const selectedState = selected ? campaignLevelState(selected, completedIds) : null
  const completedCount = levelsWithState.filter(({ state }) => state === 'completed').length
  const selectedCompletion = selected ? completedForDifficulty[selected.id] : undefined
  const timerKey = selected ? `campaign:${timerScope}:${difficulty}:${selected.id}` : null
  const { checkpoint: checkpointPuzzleTimer, elapsedMs: timerElapsedMs, clear: clearPuzzleTimer } = usePersistedPuzzleTimer(timerKey, selectedState === 'available' && !timerPaused)

  useEffect(() => {
    if (timerKey && selectedCompletion) clearPuzzleTimer()
  }, [clearPuzzleTimer, selectedCompletion, timerKey])

  useEffect(() => {
    setAnswer('')
    setSubmitError('')
  }, [difficulty, selected?.id])

  useEffect(() => {
    setLeaderboardError('')
    if (!selected) {
      setLevelLeaderboard([])
      return
    }
    if (isDemo) {
      setLevelLeaderboard(selectedCompletion ? [{ uid: 'demo-guest', username, elapsedMs: selectedCompletion.elapsedMs, completedAt: selectedCompletion.completedAt }] : [])
      return
    }
    return onWatchLeaderboard(difficulty, selected.id, setLevelLeaderboard, (error) => {
      setLeaderboardError(error.message.includes('PERMISSION_DENIED') || error.message.includes('permission_denied')
        ? 'Publish the updated database.rules.json to enable campaign leaderboards.'
        : 'Campaign leaderboard is temporarily unavailable.')
    })
  }, [difficulty, isDemo, onWatchLeaderboard, selected?.id, selectedCompletion])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || selectedState !== 'available' || !answer.trim()) return
    if (!isDemo && !user) {
      onRequireAuth()
      return
    }
    setBusy(true)
    setSubmitError('')
    const elapsedMs = Math.max(0, Math.round(checkpointPuzzleTimer()))
    let shouldRestoreFocus = false
    try {
      const completion = await onSubmit(selected, answer, elapsedMs)
      clearPuzzleTimer()
      setLocalCompletions((current) => ({
        ...current,
        [difficulty]: { ...(current[difficulty] ?? {}), [selected.id]: completion },
      }))
      setAnswer('')
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      shouldRestoreFocus = true
      setSubmitError(message === 'You got the answer wrong.'
        ? 'Not quite — your timer is still running. Try another answer.'
        : message.toLowerCase().includes('permission_denied')
          ? 'Your answer could not be checked right now. Your time has been kept; please try again.'
          : message || 'Your answer could not be checked right now. Your time has been kept; please try again.')
    } finally {
      setBusy(false)
      if (shouldRestoreFocus) restoreAnswerInputFocus(() => document.getElementById('campaign-answer') as HTMLInputElement | null)
    }
  }

  return <section className="subpage campaign-page">
    <div className="eyebrow">THREE PATHS. ONE LEVEL AT A TIME.</div>
    <h1>Campaign<span className="brand-dot">.</span></h1>
    <p className="heading-copy">Choose a difficulty and work through its levels in order. Solving a level opens the next one.</p>

    <div className="campaign-difficulties" aria-label="Campaign difficulty">
      {CAMPAIGN_DIFFICULTIES.map((item) => {
        const count = puzzles.filter((puzzle) => puzzle.difficulty === item && puzzle.published).length
        const done = Object.keys({ ...(completions[item] ?? {}), ...(localCompletions[item] ?? {}) }).length
        return <button key={item} className={`campaign-difficulty ${difficulty === item ? 'selected' : ''} difficulty-${item}`} onClick={() => { setDifficulty(item); setSelectedId('') }} aria-pressed={difficulty === item}>
          <span className="difficulty-index">{difficultyNumbers[item]}</span>
          <b>{CAMPAIGN_DIFFICULTY_LABELS[item]}</b>
          <small>{difficultyDescriptions[item]}</small>
          <span className="difficulty-progress">{done} / {count} SOLVED</span>
        </button>
      })}
    </div>

    <div className="campaign-workspace">
      <aside className="campaign-path" aria-label={`${CAMPAIGN_DIFFICULTY_LABELS[difficulty]} campaign levels`}>
        <div className="campaign-path-head"><div><span className="eyebrow">YOUR ROUTE</span><b>{CAMPAIGN_DIFFICULTY_LABELS[difficulty]} path</b></div><span>{completedCount}/{levels.length}</span></div>
        <div className="campaign-progress-track"><span style={{ width: `${levels.length ? completedCount / levels.length * 100 : 0}%` }} /></div>
        {levels.length ? <div className="campaign-level-list">
          {levelsWithState.map(({ puzzle, state }) => <button key={puzzle.id} className={`campaign-level ${state} ${selected?.id === puzzle.id ? 'current' : ''}`} disabled={state === 'locked'} onClick={() => { setSelectedId(puzzle.id); setSubmitError('') }} aria-label={`Level ${puzzle.order}: ${puzzle.title}, ${state}`}>
            <span className="campaign-level-number">{String(puzzle.order).padStart(2, '0')}</span>
            <span className="campaign-level-copy"><b>{puzzle.title}</b><small>{state === 'completed' ? `SOLVED · ${formatElapsed(completedForDifficulty[puzzle.id].elapsedMs)}` : state === 'available' ? 'READY TO PLAY' : 'LOCKED · SOLVE THE LEVEL BEFORE'}</small></span>
            <span className="campaign-level-mark" aria-hidden="true">{state === 'completed' ? '✓' : state === 'locked' ? '⌑' : '↗'}</span>
          </button>)}
        </div> : <div className="campaign-empty-path"><b>No {CAMPAIGN_DIFFICULTY_LABELS[difficulty].toLowerCase()} levels yet.</b><p>New levels will appear here as soon as they’re published.</p>{isAdmin && <button className="button button-dark" onClick={onOpenAdmin}>Add campaign levels ↗</button>}</div>}
        {levels.length > 0 && completedCount === levels.length && <div className="campaign-finished-note">All published levels complete. More are on the way.</div>}
      </aside>

      <article className="campaign-challenge">
        {selected ? <>
          <div className="puzzle-topline"><span className="puzzle-category"><i /> {CAMPAIGN_DIFFICULTY_LABELS[difficulty].toUpperCase()} CAMPAIGN</span><span className="puzzle-id">LEVEL {String(selected.order).padStart(2, '0')}</span></div>
          <div className="puzzle-content">
            <div className="puzzle-number">{String(selected.order).padStart(2, '0')}<span> / {String(levels.length).padStart(2, '0')}</span></div>
            <h2>{selected.title}</h2>
            <div className="quiz-html" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(selected.html, { USE_PROFILES: { html: true } }) }} />
            {selectedState === 'completed' ? <div className="solved-banner"><span className="solved-check">✓</span><div><b>Level complete.</b><small>Your time: {formatElapsed(completedForDifficulty[selected.id].elapsedMs)}{isDemo ? ' · saved on this device' : ' · saved to your account'}</small></div><span className="solved-stamp">NEXT LEVEL OPEN</span></div> : <form className="answer-form" onSubmit={handleSubmit}>
              <div className="answer-form-top"><label htmlFor="campaign-answer">YOUR ANSWER <span>TYPE IT, THEN HIT ENTER</span></label><span className="live-timer" role="timer" aria-live="off"><small>TIME</small>{formatElapsed(timerElapsedMs)}</span></div>
              <div className="answer-field"><input id="campaign-answer" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="What’s your answer?" autoComplete="off" disabled={busy || cooldownRemainingMs > 0} /><button className="button button-lime" type="submit" disabled={busy || !answer.trim() || cooldownRemainingMs > 0}>{busy ? 'Checking…' : cooldownRemainingMs > 0 ? 'Wait to answer' : 'Complete level'} <b>↗</b></button></div>
              <p className="inline-hint">Unsolved level time is saved on this device and resumes when you return.</p>
              {!isDemo && !user && <p className="inline-hint">Sign in to save campaign progress and unlock levels across devices.</p>}
              {cooldownRemainingMs > 0 && <p className="cooldown-message" role="status">{cooldownMessage}</p>}
              {submitError && <p className="campaign-error" role="alert">{submitError}</p>}
            </form>}
          </div>
          <div className="puzzle-footer"><span>ONE LEVEL AT A TIME</span><span>THE NEXT STEP IS EARNED <b>↗</b></span></div>
        </> : <div className="campaign-no-puzzle"><span className="empty-puzzle-mark">✳</span><h2>{levels.length ? 'You’ve cleared this path.' : 'Your first level is on its way.'}</h2><p>{levels.length ? 'Every published level in this difficulty is complete.' : 'Once a level is published, your campaign will begin here.'}</p>{isAdmin && <button className="button button-dark" onClick={onOpenAdmin}>Manage campaign levels ↗</button>}</div>}
      </article>
    </div>
    <section className="campaign-board-panel" aria-label="Campaign level leaderboard">
      <div className="campaign-board-heading"><div><span className="eyebrow">FASTEST SOLVES</span><h2>{selected ? `${CAMPAIGN_DIFFICULTY_LABELS[difficulty]} · Level ${String(selected.order).padStart(2, '0')}` : 'Level leaderboard'}</h2></div><span>{levelLeaderboard.length} {levelLeaderboard.length === 1 ? 'SOLVE' : 'SOLVES'}</span></div>
      {leaderboardError ? <p className="campaign-board-message" role="status">{leaderboardError}</p> : levelLeaderboard.length ? <div className="campaign-board-list">{levelLeaderboard.map((entry, index) => <div className="campaign-board-row" key={entry.uid}><span className={`rank rank-${index + 1}`}>{String(index + 1).padStart(2, '0')}</span><button className="player-link campaign-player-link" onClick={() => onOpenPlayer(entry.uid, entry.username)}><i>{entry.username.slice(0, 1).toUpperCase()}</i><b>{entry.username}{entry.uid === user?.uid ? <small>YOU</small> : null}</b></button><strong>{formatElapsed(entry.elapsedMs)}</strong></div>)}</div> : <p className="campaign-board-message">{selected ? 'No recorded times for this level yet. Be the first on the board.' : 'Choose a campaign level to see its leaderboard.'}</p>}
      <div className="campaign-board-footnote">RANKED BY FASTEST LEVEL TIME <span>ONE BOARD PER LEVEL</span></div>
    </section>
  </section>
}
