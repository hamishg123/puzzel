// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { restoreAnswerInputFocus } from './answer-input'

describe('answer input focus restoration', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    document.body.replaceChildren()
  })

  it('refocuses an enabled input after the submission state has rendered', () => {
    vi.useFakeTimers()
    const input = document.createElement('input')
    input.disabled = true
    document.body.append(input)
    const ref = { current: input as HTMLInputElement | null }

    restoreAnswerInputFocus(() => ref.current)
    expect(document.activeElement).not.toBe(input)

    input.disabled = false
    vi.runOnlyPendingTimers()
    expect(document.activeElement).toBe(input)
  })

  it('does not focus an input that is disabled or has been removed', () => {
    vi.useFakeTimers()
    const input = document.createElement('input')
    input.disabled = true
    document.body.append(input)
    restoreAnswerInputFocus(() => input)
    vi.runOnlyPendingTimers()
    expect(document.activeElement).not.toBe(input)

    input.disabled = false
    restoreAnswerInputFocus(() => input)
    input.remove()
    vi.runOnlyPendingTimers()
    expect(document.activeElement).not.toBe(input)
  })
})
