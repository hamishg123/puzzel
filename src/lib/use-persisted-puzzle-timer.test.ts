// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSavedPuzzleTime, readSavedPuzzleTime, savePuzzleTime, transferSavedPuzzleTime, usePersistedPuzzleTimer } from './use-persisted-puzzle-timer'

type TimerResult = ReturnType<typeof usePersistedPuzzleTimer>
let now = 0
let currentTimer: TimerResult | null = null
let container: HTMLDivElement
let root: Root

const testClock = () => now

function TimerHarness({ puzzleKey, running = true }: { puzzleKey: string | null; running?: boolean }) {
  currentTimer = usePersistedPuzzleTimer(puzzleKey, running, testClock)
  return null
}

function renderTimer(puzzleKey: string | null, running = true) {
  act(() => root.render(createElement(TimerHarness, { puzzleKey, running })))
}

function createMount() {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
}

function remount() {
  act(() => root.unmount())
  container.remove()
  createMount()
}

beforeEach(() => {
  now = 0
  currentTimer = null
  localStorage.clear()
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  createMount()
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  currentTimer = null
  vi.useRealTimers()
})

describe('persisted puzzle timer storage', () => {
  it('stores separate elapsed times for each puzzle and rounds to milliseconds', () => {
    savePuzzleTime('classic:daily:2026-12-16', 1250.6)
    savePuzzleTime('campaign:easy:001', 4200)

    expect(readSavedPuzzleTime('classic:daily:2026-12-16')).toBe(1251)
    expect(readSavedPuzzleTime('campaign:easy:001')).toBe(4200)
    expect(readSavedPuzzleTime('classic:weekly:2026-W51')).toBe(0)
  })

  it('clears only the completed puzzle timer', () => {
    savePuzzleTime('classic:daily:2026-12-16', 1200)
    savePuzzleTime('classic:weekly:2026-W51', 2400)
    clearSavedPuzzleTime('classic:daily:2026-12-16')

    expect(readSavedPuzzleTime('classic:daily:2026-12-16')).toBe(0)
    expect(readSavedPuzzleTime('classic:weekly:2026-W51')).toBe(2400)
  })

  it('transfers a guest draft to a signed-in account and removes the guest copy', () => {
    savePuzzleTime('classic:guest:daily:2026-12-16', 4200)
    transferSavedPuzzleTime('classic:guest:daily:2026-12-16', 'classic:user:player-1:daily:2026-12-16')

    expect(readSavedPuzzleTime('classic:guest:daily:2026-12-16')).toBe(0)
    expect(readSavedPuzzleTime('classic:user:player-1:daily:2026-12-16')).toBe(4200)
  })

  it('treats malformed storage as empty and ignores invalid elapsed values', () => {
    localStorage.setItem('puzzel-puzzle-times-v1', '{bad json')
    expect(readSavedPuzzleTime('classic:daily:2026-12-16')).toBe(0)
    savePuzzleTime('classic:daily:2026-12-16', Number.NaN)
    expect(readSavedPuzzleTime('classic:daily:2026-12-16')).toBe(0)
  })
})

describe('persisted puzzle timer lifecycle', () => {
  it('refreshes the visible stopwatch while the puzzle is active', () => {
    vi.useFakeTimers()
    renderTimer('classic:daily:2026-12-16')
    now = 12_345
    act(() => vi.advanceTimersByTime(100))

    expect(currentTimer?.elapsedMs).toBe(12_345)
    expect(currentTimer?.getElapsedMs()).toBe(12_345)
  })

  it('keeps a guest timer after sign-in while switching future drafts to the account scope', () => {
    renderTimer('classic:guest:daily:2026-12-16')
    now = 3100
    renderTimer('classic:user:player-1:daily:2026-12-16')

    expect(currentTimer?.getElapsedMs()).toBe(3100)
    expect(readSavedPuzzleTime('classic:guest:daily:2026-12-16')).toBe(0)
    expect(readSavedPuzzleTime('classic:user:player-1:daily:2026-12-16')).toBe(3100)
  })

  it('restores elapsed time after an unmount/remount refresh cycle and continues counting', () => {
    const key = 'classic:daily:2026-12-16'
    renderTimer(key)
    now = 2500
    expect(currentTimer?.getElapsedMs()).toBe(2500)

    remount()
    expect(readSavedPuzzleTime(key)).toBe(2500)
    renderTimer(key)
    expect(currentTimer?.getElapsedMs()).toBe(2500)
    now = 4000
    expect(currentTimer?.getElapsedMs()).toBe(4000)
  })

  it('saves one puzzle when switching away and resumes it without counting while away', () => {
    const dailyKey = 'classic:daily:2026-12-16'
    const weeklyKey = 'classic:weekly:2026-W51'
    renderTimer(dailyKey)
    now = 1500
    renderTimer(weeklyKey)
    expect(readSavedPuzzleTime(dailyKey)).toBe(1500)

    now = 3500
    renderTimer(dailyKey)
    expect(currentTimer?.getElapsedMs()).toBe(1500)
    now = 5000
    expect(currentTimer?.getElapsedMs()).toBe(3000)
  })

  it('pauses on navigation and resumes from the saved duration when returning', () => {
    const key = 'campaign:easy:001'
    renderTimer(key)
    now = 1800
    renderTimer(key, false)
    expect(readSavedPuzzleTime(key)).toBe(1800)

    now = 12_000
    expect(currentTimer?.getElapsedMs()).toBe(1800)
    renderTimer(key, true)
    now = 13_000
    expect(currentTimer?.getElapsedMs()).toBe(2800)
  })

  it('retains time after a failed attempt and clears it only after a successful solve', () => {
    const key = 'campaign:medium:003'
    renderTimer(key)
    now = 2200
    act(() => expect(currentTimer?.checkpoint()).toBe(2200))
    expect(readSavedPuzzleTime(key)).toBe(2200)

    // A failed answer leaves the checkpoint in storage and the live timer running.
    now = 2700
    expect(currentTimer?.getElapsedMs()).toBe(2700)
    act(() => expect(currentTimer?.checkpoint()).toBe(2700))
    expect(readSavedPuzzleTime(key)).toBe(2700)

    // Only a successful solve clears the active puzzle draft.
    now = 3000
    expect(currentTimer?.getElapsedMs()).toBe(3000)
    act(() => currentTimer?.clear())
    expect(readSavedPuzzleTime(key)).toBe(0)
    now = 4000
    expect(currentTimer?.getElapsedMs()).toBe(0)
  })
})
