import { useCallback, useEffect, useState } from 'react'
import { readAnswerCooldown, recordIncorrectAnswer } from './answer-cooldown'

export function useAnswerCooldown(scope: string) {
  const [clock, setClock] = useState(() => Date.now())
  const cooldownUntil = readAnswerCooldown(scope, clock).cooldownUntil
  const remainingMs = Math.max(0, cooldownUntil - clock)

  useEffect(() => {
    const refresh = () => setClock(Date.now())
    const interval = window.setInterval(refresh, 250)
    window.addEventListener('storage', refresh)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('storage', refresh)
    }
  }, [scope])

  const getRemainingMs = useCallback(() => {
    return Math.max(0, readAnswerCooldown(scope).cooldownUntil - Date.now())
  }, [scope])

  const recordWrongAnswer = useCallback(() => {
    const next = recordIncorrectAnswer(scope)
    setClock(Date.now())
    return Math.max(0, next.cooldownUntil - Date.now())
  }, [scope])

  return { remainingMs, getRemainingMs, recordWrongAnswer }
}
