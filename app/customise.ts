export const widgets = {
  feature: 'Continue reading',
  today: 'Today & last 7 days',
  shelf: 'Recently read',
  review: 'Flashcards',
} as const
export type Widget = keyof typeof widgets
export const defaultWidgets = Object.keys(widgets) as Widget[]
export const tabs = ['Home', 'Library', 'Reader', 'Vocabulary', 'Flashcards', 'Statistics'] as const
export type Tab = (typeof tabs)[number]
export const tabLabels: Record<Tab, string> = {
  Home: 'Home',
  Library: 'Library',
  Reader: 'Reader',
  Vocabulary: 'Words',
  Flashcards: 'Cards',
  Statistics: 'Stats',
}

export function validOrder<T extends string>(
  value: unknown,
  keys: readonly T[],
  subset = false,
): value is T[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    (subset || value.length === keys.length) &&
    value.every((k) => keys.includes(k)) &&
    new Set(value).size === value.length
  )
}
export function homeOrder(value: unknown) {
  return validOrder(value, defaultWidgets, true) ? value : defaultWidgets
}
export function tabOrder(value: unknown) {
  return validOrder(value, tabs) ? value : [...tabs]
}
export function move<T>(items: T[], index: number, step: number) {
  if (index < 0 || index >= items.length || index + step < 0 || index + step >= items.length)
    return items
  const next = [...items]
  next.splice(index + step, 0, ...next.splice(index, 1))
  return next
}
