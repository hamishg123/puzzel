import { useCallback, useEffect, useRef } from 'react'

const STORAGE_KEY = 'puzzel-puzzle-times-v1'
const monotonicNow = () => performance.now()

type TimerStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type TimerMap = Record<string, number>

function browserStorage(): TimerStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function readAll(storage: TimerStorage | null): TimerMap {
  if (!storage) return {}
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === 'number' && Number.isFinite(value) && value >= 0))
  } catch {
    return {}
  }
}

export function readSavedPuzzleTime(key: string, storage: TimerStorage | null = browserStorage()): number {
  return readAll(storage)[key] ?? 0
}

export function savePuzzleTime(key: string, elapsedMs: number, storage: TimerStorage | null = browserStorage()) {
  if (!storage || !Number.isFinite(elapsedMs) || elapsedMs < 0) return
  const timers = readAll(storage)
  timers[key] = Math.round(elapsedMs)
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(timers))
  } catch {
    // A full or unavailable browser storage should not prevent solving a puzzle.
  }
}

export function clearSavedPuzzleTime(key: string, storage: TimerStorage | null = browserStorage()) {
  if (!storage) return
  const timers = readAll(storage)
  if (!(key in timers)) return
  delete timers[key]
  try {
    if (Object.keys(timers).length) storage.setItem(STORAGE_KEY, JSON.stringify(timers))
    else storage.removeItem(STORAGE_KEY)
  } catch {
    // Ignore storage failures; the in-memory timer still works for this page.
  }
}

export function usePersistedPuzzleTimer(key: string | null, running = true, now: () => number = monotonicNow) {
  const elapsedMs = useRef(0)
  const segmentStartedAt = useRef<number | null>(null)
  const activeKey = useRef<string | null>(null)

  useEffect(() => {
    if (!key) {
      activeKey.current = null
      elapsedMs.current = 0
      segmentStartedAt.current = null
      return
    }

    activeKey.current = key
    if (!running) {
      elapsedMs.current = readSavedPuzzleTime(key)
      segmentStartedAt.current = null
      return
    }

    elapsedMs.current = readSavedPuzzleTime(key)
    segmentStartedAt.current = document.visibilityState === 'hidden' ? null : now()

    const persist = () => {
      if (activeKey.current !== key || segmentStartedAt.current === null) return
      elapsedMs.current += Math.max(0, now() - segmentStartedAt.current)
      segmentStartedAt.current = null
      savePuzzleTime(key, elapsedMs.current)
    }
    const resume = () => {
      if (activeKey.current === key && segmentStartedAt.current === null && document.visibilityState !== 'hidden') {
        segmentStartedAt.current = now()
      }
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') persist()
      else resume()
    }
    const interval = window.setInterval(() => {
      if (segmentStartedAt.current === null || activeKey.current !== key) return
      elapsedMs.current += Math.max(0, now() - segmentStartedAt.current)
      segmentStartedAt.current = now()
      savePuzzleTime(key, elapsedMs.current)
    }, 1000)

    window.addEventListener('pagehide', persist)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      persist()
      window.clearInterval(interval)
      window.removeEventListener('pagehide', persist)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (activeKey.current === key) {
        activeKey.current = null
        segmentStartedAt.current = null
      }
    }
  }, [key, now, running])

  const getElapsedMs = useCallback(() => {
    if (!key || activeKey.current !== key) return key ? readSavedPuzzleTime(key) : 0
    return elapsedMs.current + (segmentStartedAt.current !== null ? Math.max(0, now() - segmentStartedAt.current) : 0)
  }, [key, now])

  const clear = useCallback(() => {
    if (!key) return
    clearSavedPuzzleTime(key)
    if (activeKey.current === key) {
      elapsedMs.current = 0
      segmentStartedAt.current = null
      activeKey.current = null
    }
  }, [key])

  return { getElapsedMs, clear }
}
