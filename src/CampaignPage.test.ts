// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CampaignPage from './CampaignPage'
import type { CampaignCompletion, CampaignDifficulty, CampaignLeaderboardEntry, CampaignPuzzle } from './types'

const puzzle: CampaignPuzzle = {
  id: '001',
  difficulty: 'easy',
  order: 1,
  previousId: '',
  title: 'Test puzzle',
  html: '<p>Find the test answer.</p>',
  published: true,
  updatedAt: 1,
}

function readElapsedMs(text: string) {
  const [minutesText, secondsText = '0.00'] = text.trim().replace(/^TIME/, '').trim().split(':')
  const [seconds, centiseconds = '0'] = secondsText.split('.')
  return (Number(minutesText) * 60 + Number(seconds)) * 1000 + Number(centiseconds) * 10
}

let container: HTMLDivElement
let root: Root

function renderPage(onSubmit: (puzzle: CampaignPuzzle, answer: string, elapsedMs: number) => Promise<CampaignCompletion>) {
  const onWatchLeaderboard = (
    _difficulty: CampaignDifficulty,
    _id: string,
    _callback: (items: CampaignLeaderboardEntry[]) => void,
  ) => () => undefined

  act(() => root.render(createElement(CampaignPage, {
    puzzles: [puzzle],
    completions: {},
    isDemo: true,
    isAdmin: false,
    user: null,
    username: 'guest',
    timerScope: 'demo',
    cooldownRemainingMs: 0,
    cooldownMessage: '',
    timerPaused: false,
    onRequireAuth: () => undefined,
    onOpenAdmin: () => undefined,
    onOpenPlayer: () => undefined,
    onWatchLeaderboard,
    onSubmit,
  })))
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
})

describe('campaign incorrect-answer behavior', () => {
  it('keeps the measured time, explains the wrong answer, and returns focus to the input', async () => {
    let rejectSubmission!: (error: Error) => void
    const pendingSubmission = new Promise<CampaignCompletion>((_resolve, reject) => {
      rejectSubmission = reject
    })
    const onSubmit = vi.fn((_submittedPuzzle: CampaignPuzzle, _answer: string, _elapsedMs: number) => pendingSubmission)
    renderPage(onSubmit)

    const input = container.querySelector<HTMLInputElement>('#campaign-answer')!
    const form = container.querySelector<HTMLFormElement>('form.answer-form')!
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    act(() => {
      setInputValue?.call(input, 'wrong')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { vi.advanceTimersByTime(1500) })
    const beforeSubmitMs = readElapsedMs(container.querySelector('[role="timer"]')?.textContent ?? '')
    expect(beforeSubmitMs).toBeGreaterThanOrEqual(1500)
    input.focus()
    input.blur()

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]?.[2]).toBeGreaterThanOrEqual(1500)
    expect(input.disabled).toBe(true)

    await act(async () => {
      rejectSubmission(new Error('You got the answer wrong.'))
      await pendingSubmission.catch(() => undefined)
    })
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('your timer is still running')
    expect(input.disabled).toBe(false)
    const afterSubmitMs = readElapsedMs(container.querySelector('[role="timer"]')?.textContent ?? '')
    expect(afterSubmitMs).toBeGreaterThanOrEqual(beforeSubmitMs)

    await act(async () => { vi.advanceTimersByTime(0) })
    expect(document.activeElement).toBe(input)
    await act(async () => { vi.advanceTimersByTime(1000) })
    const afterWrongAnswerMs = readElapsedMs(container.querySelector('[role="timer"]')?.textContent ?? '')
    expect(afterWrongAnswerMs).toBeGreaterThan(afterSubmitMs)
    expect(JSON.parse(localStorage.getItem('puzzel-puzzle-times-v1') ?? '{}')['campaign:demo:easy:001']).toBeGreaterThanOrEqual(beforeSubmitMs)
  })
})
