// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./lib/firebase', () => ({ firebaseConfigured: false, auth: null, database: null }))

import App from './App'

let container: HTMLDivElement
let root: Root

function readElapsedMs(text: string) {
  const [minutesText, secondsText = '0.00'] = text.trim().replace(/^TIME/, '').trim().split(':')
  const [seconds, centiseconds = '0'] = secondsText.split('.')
  return (Number(minutesText) * 60 + Number(seconds)) * 1000 + Number(centiseconds) * 10
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(createElement(App)))
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
})

describe('classic wrong-answer behavior', () => {
  it('keeps the elapsed timer advancing and returns focus to the answer field', async () => {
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
    })
    await act(async () => { vi.advanceTimersByTime(0) })

    const afterSubmitMs = readElapsedMs(container.querySelector('[role="timer"]')?.textContent ?? '')
    expect(afterSubmitMs).toBeGreaterThanOrEqual(beforeSubmitMs)
    expect(container.textContent).toContain('Not quite — your timer is still running. Try another answer.')
    expect(document.activeElement).toBe(input)
    await act(async () => { vi.advanceTimersByTime(1000) })
    const afterWrongAnswerMs = readElapsedMs(container.querySelector('[role="timer"]')?.textContent ?? '')
    expect(afterWrongAnswerMs).toBeGreaterThan(afterSubmitMs)
    const savedTimes = JSON.parse(localStorage.getItem('puzzel-puzzle-times-v1') ?? '{}') as Record<string, number>
    expect(Object.entries(savedTimes).some(([key, value]) => key.startsWith('classic:demo:daily:') && value >= beforeSubmitMs)).toBe(true)
  })
})
