// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./lib/firebase', () => ({ firebaseConfigured: true }))

vi.mock('./lib/firebase-data', () => {
  const key = new Date().toISOString().slice(0, 10)
  const user = { uid: 'timer-test-user', displayName: 'timer tester', email: 'timer@example.test' }
  const puzzle = {
    id: key,
    period: 'daily',
    periodKey: key,
    title: 'Timer test puzzle',
    published: true,
    updatedAt: 1,
    html: '<p>Test puzzle content.</p>',
  }
  const noop = () => undefined
  class IncorrectAnswerError extends Error {
    constructor() {
      super('You got the answer wrong.')
      this.name = 'IncorrectAnswerError'
    }
  }

  return {
    IncorrectAnswerError,
    watchAuth: (callback: (value: typeof user) => void) => { callback(user); return noop },
    watchPuzzles: (callback: (items: typeof puzzle[]) => void) => { callback([puzzle]); return noop },
    watchCampaignPuzzles: (callback: (items: never[]) => void) => { callback([]); return noop },
    readProfile: async () => ({ username: 'timer_tester', createdAt: 1 }),
    watchAdminRole: (_uid: string, callback: (allowed: boolean) => void) => { callback(false); return noop },
    watchCompletions: (_uid: string, callback: (items: Record<string, never>) => void) => { callback({}); return noop },
    watchCampaignCompletions: (_uid: string, callback: (items: Record<string, never>) => void) => { callback({}); return noop },
    watchLeaderboard: (_period: string, _key: string, callback: (items: never[]) => void) => { callback([]); return noop },
    publishClassicCompletionMarkers: async () => undefined,
    submitCorrectAnswer: async () => { throw new IncorrectAnswerError() },
  }
})

import App from './App'

let container: HTMLDivElement
let root: Root

function readElapsedMs(text: string) {
  const [minutesText, secondsText = '0.00'] = text.trim().replace(/^TIME/, '').trim().split(':')
  const [seconds, centiseconds = '0'] = secondsText.split('.')
  return (Number(minutesText) * 60 + Number(seconds)) * 1000 + Number(centiseconds) * 10
}

beforeEach(async () => {
  vi.useFakeTimers()
  localStorage.clear()
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(createElement(App))
    await Promise.resolve()
    await Promise.resolve()
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
})

describe('Firebase-backed classic wrong-answer behavior', () => {
  it('does not clear the logged-in puzzle timer when Firebase rejects an incorrect answer', async () => {
    const input = container.querySelector<HTMLInputElement>('#answer')!
    const form = container.querySelector<HTMLFormElement>('form.answer-form')!
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set

    act(() => { vi.advanceTimersByTime(2500) })
    const beforeSubmitMs = readElapsedMs(container.querySelector('[role="timer"]')?.textContent ?? '')
    expect(beforeSubmitMs).toBeGreaterThanOrEqual(2400)

    act(() => {
      setInputValue?.call(input, 'definitely wrong')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.focus()
      input.blur()
    })
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
      await Promise.resolve()
    })
    await act(async () => { vi.advanceTimersByTime(0) })

    const afterSubmitMs = readElapsedMs(container.querySelector('[role="timer"]')?.textContent ?? '')
    expect(afterSubmitMs).toBeGreaterThanOrEqual(beforeSubmitMs)
    expect(container.textContent).toContain('Not quite — your timer is still running. Try another answer.')
    expect(document.activeElement).toBe(input)
    expect(Object.entries(JSON.parse(localStorage.getItem('puzzel-puzzle-times-v1') ?? '{}') as Record<string, number>)
      .some(([key, value]) => key.startsWith('classic:user:timer-test-user:daily:') && value >= beforeSubmitMs)).toBe(true)

    await act(async () => { vi.advanceTimersByTime(1000) })
    const afterWrongAnswerMs = readElapsedMs(container.querySelector('[role="timer"]')?.textContent ?? '')
    expect(afterWrongAnswerMs).toBeGreaterThan(afterSubmitMs)
  })
})
