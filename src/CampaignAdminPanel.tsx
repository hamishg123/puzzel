import { useEffect, useState, type FormEvent } from 'react'
import DOMPurify from 'dompurify'
import { campaignPreviousId, campaignPuzzleId, nextCampaignOrder } from './lib/campaign-utils'
import { normalizeAnswer } from './lib/puzzle-utils'
import { CAMPAIGN_DIFFICULTIES, CAMPAIGN_DIFFICULTY_LABELS, type AdminCampaignPuzzle, type CampaignDifficulty } from './types'

const initialHtml = '<p class="prompt-kicker">CAMPAIGN LEVEL</p><h2>Write the puzzle prompt.</h2><p>Add the question text that players will see.</p>'

type CampaignAdminPanelProps = {
  puzzles: AdminCampaignPuzzle[]
  onSave: (puzzle: AdminCampaignPuzzle) => Promise<void>
  onNotice: (message: string) => void
  isDemo: boolean
}

function makeBlankPuzzle(puzzles: AdminCampaignPuzzle[], difficulty: CampaignDifficulty): AdminCampaignPuzzle {
  const order = nextCampaignOrder(puzzles, difficulty)
  return {
    id: campaignPuzzleId(order), difficulty, order, previousId: campaignPreviousId(order),
    title: '', html: initialHtml, answer: '', published: false, updatedAt: Date.now(),
  }
}

export default function CampaignAdminPanel({ puzzles, onSave, onNotice, isDemo }: CampaignAdminPanelProps) {
  const [form, setForm] = useState<AdminCampaignPuzzle>(() => makeBlankPuzzle(puzzles, 'easy'))
  const [saving, setSaving] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const active = puzzles.find((puzzle) => puzzle.difficulty === form.difficulty && puzzle.id === form.id)

  useEffect(() => {
    if (selectedId || form.title || form.answer) return
    setForm(makeBlankPuzzle(puzzles, form.difficulty))
  }, [puzzles, selectedId])

  function startFresh(difficulty: CampaignDifficulty = form.difficulty) {
    setForm(makeBlankPuzzle(puzzles, difficulty))
    setSelectedId('')
  }

  function changeDifficulty(difficulty: CampaignDifficulty) {
    const order = nextCampaignOrder(puzzles, difficulty)
    setForm({ ...form, difficulty, order, id: campaignPuzzleId(order), previousId: campaignPreviousId(order) })
  }

  function loadPuzzle(puzzle: AdminCampaignPuzzle) {
    setForm({ ...puzzle })
    setSelectedId(`${puzzle.difficulty}/${puzzle.id}`)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!form.title.trim() || !form.answer.trim()) {
      onNotice('Add a title and answer before saving this campaign level.')
      return
    }
    if (!Number.isSafeInteger(form.order) || form.order < 1) {
      onNotice('Campaign level order must be a positive whole number.')
      return
    }
    setSaving(true)
    try {
      const id = campaignPuzzleId(form.order)
      const puzzle = {
        ...form,
        id,
        previousId: campaignPreviousId(form.order),
        title: form.title.trim(),
        answer: normalizeAnswer(form.answer),
      }
      await onSave(puzzle)
      setSelectedId(`${form.difficulty}/${id}`)
    } catch {
      // The parent displays Firebase errors in the shared notice area.
    } finally {
      setSaving(false)
    }
  }

  const grouped = CAMPAIGN_DIFFICULTIES.map((difficulty) => ({
    difficulty,
    puzzles: puzzles.filter((puzzle) => puzzle.difficulty === difficulty).sort((a, b) => a.order - b.order),
  }))

  return <section className="subpage admin-page campaign-admin-page">
    <div className="eyebrow">CAMPAIGN CONTROL ROOM <span className="admin-live-badge">{isDemo ? 'DEMO ONLY' : 'ADMIN'}</span></div>
    <h1>Campaign levels<span className="brand-dot">.</span></h1>
    <p className="heading-copy">Choose a difficulty, write a level, and publish it. New levels are numbered automatically in that path.</p>
    {isDemo && <div className="admin-demo-warning"><b>Local preview admin</b><span>Campaign drafts and publishes are saved only in this browser. Connect Firebase and grant your account admin access to publish for everyone.</span></div>}
    <div className="campaign-admin-tip"><b>HOW THE PATH WORKS</b><span>Each difficulty has its own sequence. Level 1 is the starting point; a player must solve each published level before the next one unlocks.</span></div>
    <div className="admin-layout campaign-admin-layout">
      <form className="admin-editor" onSubmit={submit}>
        <div className="editor-head"><span>{selectedId ? 'EDIT CAMPAIGN LEVEL' : 'NEW CAMPAIGN LEVEL'}</span><button type="button" className="clear-editor" onClick={() => startFresh()}>+ ADD NEXT LEVEL</button></div>
        <div className="form-row campaign-form-row">
          <label>DIFFICULTY<select value={form.difficulty} disabled={Boolean(selectedId)} onChange={(event) => changeDifficulty(event.target.value as CampaignDifficulty)}>{CAMPAIGN_DIFFICULTIES.map((item) => <option value={item} key={item}>{CAMPAIGN_DIFFICULTY_LABELS[item]}</option>)}</select></label>
          <label>LEVEL ORDER<input value={`${String(form.order).padStart(2, '0')} · ${form.id}`} readOnly aria-label="Automatically assigned level order and ID" /></label>
        </div>
        <label>LEVEL TITLE<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Give this level a name" /></label>
        <label>QUESTION HTML <span className="label-note">SCRIPTS AND EMBEDDED FRAMES ARE REMOVED</span><textarea className="code-editor" value={form.html} onChange={(event) => setForm({ ...form, html: event.target.value })} rows={9} spellCheck={false} /></label>
        <div className="html-preview"><div className="preview-head"><span>PLAYER PREVIEW</span><span>SAFE HTML</span></div><div className="quiz-html" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(form.html, { USE_PROFILES: { html: true } }) }} /></div>
        <label>ANSWER KEY <span className="label-note">ONLY STORED IN THE PROTECTED CAMPAIGN ANSWERS PATH</span><input value={form.answer} onChange={(event) => setForm({ ...form, answer: event.target.value })} placeholder="The accepted answer" /></label>
        <label className="publish-toggle"><input type="checkbox" checked={form.published} onChange={(event) => setForm({ ...form, published: event.target.checked })} /><span><b>Publish this level</b><small>Players can see it; later levels stay locked until it is solved.</small></span><i /></label>
        <div className="editor-actions"><button className="button button-dark" disabled={saving}>{saving ? 'Saving…' : form.published ? 'Save & publish ↗' : 'Save as draft ↗'}</button><span>LAST SAVED {active ? new Date(active.updatedAt).toLocaleDateString() : 'NOT YET'}</span></div>
      </form>
      <aside className="admin-list campaign-admin-list">
        <div className="list-head"><span>CAMPAIGN LEVELS</span><b>{puzzles.length}</b></div>
        {puzzles.length ? grouped.map(({ difficulty, puzzles: items }) => items.length > 0 && <div className="campaign-admin-group" key={difficulty}>
          <div className={`campaign-admin-group-title difficulty-${difficulty}`}>{CAMPAIGN_DIFFICULTY_LABELS[difficulty]} <span>{items.length}</span></div>
          {items.map((puzzle) => <button type="button" key={`${difficulty}/${puzzle.id}`} className={`admin-list-item ${selectedId === `${difficulty}/${puzzle.id}` ? 'chosen' : ''}`} onClick={() => loadPuzzle(puzzle)}>
            <span className="list-period">LEVEL {String(puzzle.order).padStart(2, '0')} <i className={puzzle.published ? 'published-dot' : ''} /></span>
            <b>{puzzle.title || 'Untitled level'}</b>
            <small>{puzzle.published ? 'PUBLISHED' : 'DRAFT'} · {puzzle.id}</small>
          </button>)}
        </div>) : <div className="admin-list-empty">Your first campaign level is one good question away.</div>}
        <div className="admin-list-hint"><b>REMEMBER</b><p>The answer key is not included in the public puzzle. Firebase rules validate it and require the prior level to be completed.</p></div>
      </aside>
    </div>
  </section>
}
