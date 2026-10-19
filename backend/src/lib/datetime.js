export const DAY_MS = 24 * 60 * 60 * 1000

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

export function jakartaDateKey(date = new Date()) {
  return dayFormatter.format(date)
}

function timeZoneOffsetMinutes(date) {
  const parts = Object.fromEntries(
    timeFormatter
      .formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  )

  const asJakartaWallClock = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    parts.hour % 24,
    parts.minute,
    parts.second,
  )

  return (asJakartaWallClock - date.getTime()) / 60000
}

export function jakartaTimeToUtc(dateKey, time = '00:00') {
  const [year, month, day] = dateKey.split('-').map(Number)
  const [hour = 0, minute = 0, second = 0] = time.split(':').map(Number)

  const naive = new Date(Date.UTC(year, month - 1, day, hour, minute, second))
  const offset = timeZoneOffsetMinutes(naive)

  return new Date(naive.getTime() - offset * 60000)
}

export function dayRangeToUtc(dateKey) {
  return {
    start: jakartaTimeToUtc(dateKey, '00:00'),
    end: jakartaTimeToUtc(addDaysToKey(dateKey, 1), '00:00'),
  }
}

export function addDaysToKey(dateKey, days) {
  const [year, month, day] = dateKey.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function isValidDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

export function enumerateDateKeys(fromKey, toKey) {
  const keys = []
  let cursor = fromKey
  let guard = 0

  while (cursor <= toKey && guard < 1000) {
    keys.push(cursor)
    cursor = addDaysToKey(cursor, 1)
    guard += 1
  }

  return keys
}