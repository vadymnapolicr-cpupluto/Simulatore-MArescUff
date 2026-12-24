export type CategoryLetter = "A" | "M" | "U"

const KEY = "gdf-thresholds"
export const DEFAULT_THRESHOLDS: Record<CategoryLetter, number> = { A: 100, M: 130, U: 130 }

export function loadThresholds(): Record<CategoryLetter, number> {
  try {
    return { ...DEFAULT_THRESHOLDS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }
  } catch {
    return { ...DEFAULT_THRESHOLDS }
  }
}

export function saveThreshold(letter: CategoryLetter, value: number) {
  const next = { ...loadThresholds(), [letter]: value }
  localStorage.setItem(KEY, JSON.stringify(next))
  return next
}

export function categoryOfAttempt(name: string): CategoryLetter | null {
  const lib = name.match(/Libretto ([AMU])\d/)
  if (lib) return lib[1] as CategoryLetter
  if (name.includes("Allievi")) return "A"
  if (name.includes("Marescialli")) return "M"
  if (name.includes("Ufficiali")) return "U"
  return null
}
