export function getLocalDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getLocalDayRange(date = new Date()) {
  const start = new Date(date)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return { start, end }
}

export function getLastSevenLocalDays() {
  const { start: today } = getLocalDayRange()
  const firstDay = new Date(today)
  firstDay.setDate(firstDay.getDate() - 6)
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(firstDay)
    date.setDate(firstDay.getDate() + index)
    return {
      date,
      key: getLocalDateKey(date),
      label: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date),
    }
  })
  const end = new Date(today)
  end.setDate(end.getDate() + 1)
  return { start: firstDay, end, days }
}
