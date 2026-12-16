import type { PublicPlayerProfile } from './types'

function dateLabel(timestamp: number) {
  return Number.isFinite(timestamp) && timestamp > 0
    ? new Intl.DateTimeFormat('en', { year: 'numeric', month: 'short' }).format(new Date(timestamp))
    : '—'
}

export default function PublicPlayerPage({ player, loading, error, onBack }: {
  player: PublicPlayerProfile | null
  loading: boolean
  error: string
  onBack: () => void
}) {
  if (loading) return <section className="subpage public-player-page"><div className="eyebrow">PUZZEL PLAYER CARD</div><h1>Loading profile<span className="brand-dot">.</span></h1><p className="heading-copy">Fetching public puzzle stats.</p></section>
  if (error || !player) return <section className="subpage public-player-page"><div className="eyebrow">PUZZEL PLAYER CARD</div><h1>Profile unavailable<span className="brand-dot">.</span></h1><p className="heading-copy">{error || 'This player profile could not be found.'}</p><button className="button button-dark profile-back" onClick={onBack}>Back to scores ↗</button></section>

  const cards = [
    ['CLASSIC PUZZLES', player.stats.classic, 'Daily, weekly and monthly'],
    ['CAMPAIGN LEVELS', player.stats.campaign, 'Across all difficulties'],
    ['DAILY', player.stats.daily, 'Puzzles completed'],
    ['WEEKLY', player.stats.weekly, 'Puzzles completed'],
    ['MONTHLY', player.stats.monthly, 'Puzzles completed'],
    ['MEMBER SINCE', dateLabel(player.createdAt), 'Puzzel player'],
  ] as const

  return <section className="subpage public-player-page">
    <div className="eyebrow">PUZZEL PLAYER CARD</div>
    <h1>Player profile<span className="brand-dot">.</span></h1>
    <p className="heading-copy">A peek at their public puzzle progress.</p>
    <div className="account-hero public-profile-hero">
      <div className="account-avatar">{player.username.slice(0, 1).toUpperCase()}</div>
      <div><span className="account-label">PUBLIC PLAYER</span><h2>{player.username}</h2><p>Answers and email address are private.</p></div>
      <div className="account-hero-score"><span>PUZZLES SOLVED</span><b>{player.stats.total}</b></div>
    </div>
    <div className="stats-grid public-profile-stats">
      {cards.map(([label, value, note]) => <div className="stat-card" key={label}><span>{label}</span><b>{value}</b><small>{note}</small></div>)}
    </div>
    <div className="public-campaign-progress">
      <div className="history-head"><span>CAMPAIGN PATHS</span><b>{player.stats.campaign} LEVELS SOLVED</b></div>
      {(['easy', 'medium', 'hard'] as const).map((difficulty) => {
        const count = player.stats[difficulty]
        return <div className="public-progress-row" key={difficulty}><span>{difficulty}</span><b>{count} {count === 1 ? 'level' : 'levels'} solved</b></div>
      })}
    </div>
    <button className="button button-quiet profile-back" onClick={onBack}>Back to scores ↗</button>
  </section>
}
