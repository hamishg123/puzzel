import { formatElapsed, periodKey } from './lib/puzzle-utils'
import { PERIOD_LABELS, PERIODS, type LeaderboardEntry, type Period, type Puzzle } from './types'

export default function LeaderboardPage({
  activePeriod,
  setActivePeriod,
  currentPuzzle,
  currentKey,
  entries,
  isDemo,
  ownUid,
  onOpenPlayer,
  onBackToPlay,
}: {
  activePeriod: Period
  setActivePeriod: (period: Period) => void
  currentPuzzle: Puzzle | null
  currentKey: string
  entries: LeaderboardEntry[]
  isDemo: boolean
  ownUid?: string
  onOpenPlayer: (uid: string, fallbackUsername: string) => void
  onBackToPlay: () => void
}) {
  return <section className="subpage">
    <div className="eyebrow">THE PEOPLE WHO GOT THERE FIRST</div>
    <h1>Scoreboard<span className="brand-dot">.</span></h1>
    <p className="heading-copy">Three clocks. Three ways to climb.</p>
    <div className="period-switch board-switch">{PERIODS.map((period, index) => <button key={period} className={`period-option ${activePeriod === period ? 'selected' : ''}`} onClick={() => setActivePeriod(period)}><span className="period-num">0{index + 1}</span><span>{PERIOD_LABELS[period]}</span><span className="period-key">{periodKey(period)}</span></button>)}</div>
    <div className="board-panel">
      <div className="board-title"><span>{activePeriod.toUpperCase()} / {currentPuzzle?.periodKey || currentKey}</span><b>{entries.length} {entries.length === 1 ? 'SOLVE' : 'SOLVES'}</b></div>
      <div className="board-header"><span>RANK</span><span>PLAYER</span><span>TIME</span></div>
      {entries.length ? entries.map((entry, index) => <div className={`board-row ${entry.uid === ownUid || (isDemo && entry.uid === 'demo-guest') ? 'mine' : ''}`} key={entry.uid}>
        <span className={`board-rank rank-${index + 1}`}>{String(index + 1).padStart(2, '0')}</span>
        <span className="board-person"><i>{entry.username.slice(0, 1).toUpperCase()}</i><b><button className="player-link" onClick={() => onOpenPlayer(entry.uid, entry.username)}>{entry.username}</button>{entry.uid === ownUid || (isDemo && entry.uid === 'demo-guest') ? <small>YOU</small> : null}</b></span>
        <strong>{formatElapsed(entry.elapsedMs)}</strong>
      </div>) : <div className="board-empty"><span>↗</span><b>It’s a clean slate.</b><p>Solve the puzzle to set the first time.</p><button className="button button-lime" onClick={onBackToPlay}>Back to the puzzle ↗</button></div>}
      <div className="board-footnote">TIMES ARE SHOWN AS MINUTES : SECONDS.HUNDREDTHS <span>KEEP IT FUN. PLAY FAIR.</span></div>
    </div>
  </section>
}
