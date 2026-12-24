import type { Difficulty, Question, SubjectId } from "./types"

type Row = [string, SubjectId, Difficulty, string, string, string[], number, string, number, number | null, string | null]

let cache: Promise<Question[]> | null = null

export function loadDefaultQuestions(): Promise<Question[]> {
  if (!cache) {
    cache = fetch("/data/default-questions.json")
      .then((r) => r.json() as Promise<Row[]>)
      .then((rows) =>
        rows.map(([code, subject, difficulty, topic, text, options, correctIndex, explanation, number, page, sourcePdf]) => ({
          id: `q-${code.toLowerCase()}`,
          code,
          subject,
          difficulty,
          topic,
          text,
          options,
          correctIndex,
          explanation,
          number,
          page: page ?? undefined,
          sourcePdf: sourcePdf ?? undefined,
          sourceName: `Libretto ${code.slice(0, 3)}`,
        })),
      )
      .catch(() => [])
  }
  return cache
}

const figureCache = new Map<string, Promise<{ images: string[]; optionImages: (string | null)[] } | null>>()

export function loadFigure(code?: string) {
  if (!code || !/^[AMU]\d{2}N\d{2,3}$/.test(code)) return Promise.resolve(null)
  if (!figureCache.has(code)) {
    figureCache.set(
      code,
      fetch(`/figures/${code}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    )
  }
  return figureCache.get(code)!
}
