export type GameSettings = {
  timeLimit: number
  sound: boolean
}

const KEY = 'rush-cab-settings'

export const TIME_LIMITS = [30, 60, 90, 120, 180] as const

export const DEFAULT_SETTINGS: GameSettings = {
  timeLimit: 60,
  sound: true,
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<GameSettings>
    const timeLimit = TIME_LIMITS.includes(parsed.timeLimit as (typeof TIME_LIMITS)[number])
      ? (parsed.timeLimit as number)
      : DEFAULT_SETTINGS.timeLimit
    return {
      timeLimit,
      sound: parsed.sound !== false,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: GameSettings): void {
  localStorage.setItem(KEY, JSON.stringify(settings))
}
