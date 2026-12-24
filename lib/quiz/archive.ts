import { codePrefix } from "./codes"
import { questionImages, type Question, type Simulation } from "./types"

/**
 * Data di aggiunta di un quesito, anche per gli archivi creati prima che
 * esistesse `createdAt`: si ricava dal timestamp nel batchId
 * ("batch-1735689600000", "batch-import-1735689600000"), dalla prova/PDF di
 * origine o dall'ultima modifica. Null = nessuna data nota (predefinite).
 */
export function questionDate(q: Question, simById?: Map<string, Simulation>): number | null {
  if (q.createdAt && Number.isFinite(q.createdAt)) return q.createdAt
  const batchTs = q.batchId?.match(/(\d{12,})/)?.[1]
  if (batchTs) {
    const ts = Number(batchTs)
    if (Number.isFinite(ts) && ts > 0) return ts
  }
  if (q.simulationId && simById?.get(q.simulationId)?.createdAt) {
    return simById.get(q.simulationId)!.createdAt
  }
  if (q.updatedAt && Number.isFinite(q.updatedAt)) return q.updatedAt
  return null
}

export type DatePreset = "oggi" | "7-giorni" | "30-giorni" | "senza-data"

export const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: "oggi", label: "Aggiunte oggi" },
  { id: "7-giorni", label: "Ultimi 7 giorni" },
  { id: "30-giorni", label: "Ultimi 30 giorni" },
  { id: "senza-data", label: "Senza data (predefinite)" },
]

function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function matchesDatePreset(date: number | null, preset: DatePreset, now = Date.now()): boolean {
  if (preset === "senza-data") return date === null
  if (date === null) return false
  if (preset === "oggi") return date >= startOfDay(now)
  const days = preset === "7-giorni" ? 7 : 30
  return date >= startOfDay(now) - (days - 1) * 24 * 60 * 60 * 1000
}

/** Intervallo da input <input type="date"> (YYYY-MM-DD), estremi inclusi. */
export function matchesDateRange(date: number | null, from: string, to: string): boolean {
  if (!from && !to) return true
  if (date === null) return false
  if (from) {
    const fromTs = new Date(`${from}T00:00:00`).getTime()
    if (Number.isFinite(fromTs) && date < fromTs) return false
  }
  if (to) {
    const toTs = new Date(`${to}T23:59:59.999`).getTime()
    if (Number.isFinite(toTs) && date > toTs) return false
  }
  return true
}

export function formatQuestionDate(date: number | null): string {
  if (date === null) return "senza data"
  return new Date(date).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" })
}

export interface ArchiveGroup {
  key: string
  label: string
  count: number
  ids: string[]
}

function groupBy(questions: Question[], keyOf: (q: Question) => string | null, labelOf = (k: string) => k): ArchiveGroup[] {
  const map = new Map<string, string[]>()
  for (const q of questions) {
    const key = keyOf(q)
    if (!key) continue
    const ids = map.get(key) ?? []
    ids.push(q.id)
    map.set(key, ids)
  }
  return [...map.entries()]
    .map(([key, ids]) => ({ key, label: labelOf(key), count: ids.length, ids }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

/** Gruppi selezionabili/eliminabili in blocco: per codice PDF, PDF, data, blocco. */
export function archiveGroups(questions: Question[], simById?: Map<string, Simulation>) {
  return {
    byCode: groupBy(questions, (q) => codePrefix(q.code)),
    byPdf: groupBy(questions, (q) => q.sourcePdf ?? null),
    byBatch: groupBy(
      questions,
      (q) => q.batchId ?? null,
      (batchId) => {
        const ts = batchId.match(/(\d{12,})/)?.[1]
        return ts ? `Importazione del ${formatQuestionDate(Number(ts))}` : "Blocco di importazione"
      },
    ).sort((a, b) => b.key.localeCompare(a.key)),
    byDate: groupBy(questions, (q) => {
      const date = questionDate(q, simById)
      return date === null ? "senza-data" : formatQuestionDate(date)
    }).sort((a, b) => {
      if (a.key === "senza-data") return 1
      if (b.key === "senza-data") return -1
      const [da, ma, ya] = a.key.split("/").map(Number)
      const [db, mb, yb] = b.key.split("/").map(Number)
      return new Date(yb, mb - 1, db).getTime() - new Date(ya, ma - 1, da).getTime()
    }),
  }
}

export function hasImage(q: Question): boolean {
  return questionImages(q).length > 0 || !!q.optionImages?.some(Boolean)
}

/** Le domande predefinite vanno ricordate come eliminate, altrimenti ricompaiono. */
export function isSeedQuestion(q: Pick<Question, "id">): boolean {
  return q.id.startsWith("seed-") || q.id.startsWith("gen-")
}
