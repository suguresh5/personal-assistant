import { useEffect, useState } from 'react'
import { getLocalDateKey } from './dates'

export function useLocalDateKey() {
  const [dateKey, setDateKey] = useState(() => getLocalDateKey(new Date()))

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>

    function scheduleNextDay() {
      const now = new Date()
      const nextDay = new Date(now)
      nextDay.setHours(24, 0, 0, 0)
      timer = setTimeout(() => {
        setDateKey(getLocalDateKey(new Date()))
        scheduleNextDay()
      }, nextDay.getTime() - now.getTime() + 50)
    }

    scheduleNextDay()
    return () => clearTimeout(timer)
  }, [])

  return dateKey
}
