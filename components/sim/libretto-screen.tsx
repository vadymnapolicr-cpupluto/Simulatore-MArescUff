"use client"

import { useMemo, useState } from "react"
import { ArrowLeft, CheckCircle2, ChevronDown, Circle, Play } from "lucide-react"
import { isSolved, type Attempt, type Question, type QuestionProgress, type QuizMode } from "@/lib/quiz/types"
import { cn } from "@/lib/utils"
import { formatScore } from "./results-screen"

export interface LibrettoGroup {
  key: string
  name: string
  questions: Question[]
}

/** Raggruppa i quesiti per singolo PDF/libretto: prefisso codice (M01, A03, U02...), altrimenti PDF di origine. */
export function groupByLibretto(bank: Question[]): LibrettoGroup[] {
  const map = new Map<string, Question[]>()
  for (const q of bank) {
    const prefix = q.code?.slice(0, 3).toUpperCase()
    const key = prefix && /^[MAU]\d{2}$/.test(prefix) ? prefix : (q.sourcePdf ?? q.sourceName ?? q.simulationId ?? "altro")
    const list = map.get(key) ?? []
    list.push(q)
    map.set(key, list)
  }
  return [...map.entries()]
    .map(([key, questions]) => ({
      key,
      name: /^[MAU]\d{2}$/.test(key) ? `Libretto ${key}` : key,
      questions: [...questions].sort((a, b) => (a.number ?? 0) - (b.number ?? 0)),
    }))
    .sort((a, b) => a.key.localeCompare(b.key))
}

export function LibrettoScreen({
  bank,
  attempts,
  progress,
  onPlay,
  onBack,
}: {
  bank: Question[]
  attempts: Attempt[]
  progress: Record<string, QuestionProgress>
  onPlay: (group: LibrettoGroup, mode: QuizMode) => void
  onBack: () => void
}) {
  const [filter, setFilter] = useState<"tutti" | "da-fare" | "fatti">("tutti")
  const [mode, setMode] = useState<QuizMode>("esame")
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({})
  const groups = useMemo(() => groupByLibretto(bank), [bank])

  const info = groups.map((g) => {
    const solved = g.questions.filter(isSolved).length
    const seen = g.questions.filter((q) => progress[q.id]).length
    const mine = attempts.filter((a) => a.name === g.name)
    const best = mine.length ? Math.max(...mine.map((a) => a.score)) : null
    const maxScore = mine[0]?.maxScore ?? g.questions.reduce((s, q) => s + (q.difficulty === "difficile" ? 3 : 1), 0)
    const last = mine.length ? Math.max(...mine.map((a) => a.date)) : null
    return { g, solved, seen, done: mine.length > 0, times: mine.length, best, maxScore, last }
  })
  const doneCount = info.filter((i) => i.done).length
  const visible = info.filter((i) => filter === "tutti" || (filter === "fatti" ? i.done : !i.done))

  return (
    <div className="min-h-dvh pb-28">
      <header className="px-4 pb-2 pt-[max(env(safe-area-inset-top),1rem)]">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <button type="button" onClick={onBack} aria-label="Indietro" className="flex size-10 items-center justify-center rounded-full bg-card">
            <ArrowLeft className="size-5" aria-hidden />
          </button>
          <h1 className="text-lg font-extrabold">Quiz per libretto (PDF)</h1>
        </div>
      </header>
      <main className="mx-auto flex max-w-lg flex-col gap-3 px-3 pt-2">
        <p className="px-1 text-sm text-muted-foreground">
          Un libretto alla volta, in ordine di numero, senza mescolare i PDF. {doneCount} di {groups.length} libretti già fatti:
          il risultato resta salvato qui e nelle statistiche.
        </p>
        <div className="flex gap-2" role="tablist" aria-label="Modalità">
          {(
            [
              ["esame", "Esame", "Tempo ufficiale, correzione alla consegna"],
              ["esercizio", "Esercitazione", "Senza tempo, risposta e spiegazione subito"],
            ] as const
          ).map(([value, label, hint]) => (
            <button
              key={value}
              type="button"
              onClick={() => setMode(value)}
              className={cn(
                "flex-1 rounded-2xl px-3 py-2.5 text-left",
                mode === value ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
              )}
            >
              <span className="block text-sm font-extrabold">{label}</span>
              <span className="block text-xs opacity-80">{hint}</span>
            </button>
          ))}
        </div>
        <div className="flex gap-2" role="tablist" aria-label="Filtro libretti">
          {(
            [
              ["tutti", "Tutti"],
              ["da-fare", "Da fare"],
              ["fatti", "Fatti"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={cn(
                "flex-1 rounded-2xl px-3 py-2.5 text-sm font-extrabold",
                filter === value ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {visible.length === 0 && (
          <p className="rounded-3xl bg-card p-5 text-center text-sm text-muted-foreground">
            {groups.length === 0
              ? "Nessun libretto in archivio: importa prima un PDF o un JSON da “Importa domande”."
              : "Nessun libretto in questa lista."}
          </p>
        )}
        {(
          [
            ["U", "Ufficiali"],
            ["M", "Marescialli"],
            ["A", "Allievi"],
            ["altro", "Altri PDF"],
          ] as const
        ).map(([letter, label]) => {
          const items = visible.filter((i) =>
            letter === "altro" ? !/^[MAU]\d{2}$/.test(i.g.key) : i.g.key.startsWith(letter),
          )
          if (items.length === 0) return null
          const open = openSections[letter] ?? false
          const doneInSection = items.filter((i) => i.done).length
          return (
            <section key={letter} className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setOpenSections((prev) => ({ ...prev, [letter]: !open }))}
                aria-expanded={open}
                className="flex items-center gap-2 rounded-3xl bg-card px-4 py-3 text-left"
              >
                <span className="flex-1 font-extrabold">
                  {label} <span className="text-sm font-bold text-muted-foreground">· {doneInSection}/{items.length} fatti</span>
                </span>
                <ChevronDown className={cn("size-5 transition-transform", !open && "-rotate-90")} aria-hidden />
              </button>
              {open &&
                items.map(({ g, solved, seen, done, times, best, maxScore, last }) => (
          <section key={g.key} className="flex items-center gap-3 rounded-3xl bg-card p-4">
            {done ? (
              <CheckCircle2 className="size-7 shrink-0 text-success" aria-hidden />
            ) : (
              <Circle className="size-7 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-extrabold">{g.name}</p>
              <p className="text-xs text-muted-foreground">
                {g.questions.length} quesiti · {solved} con risposta · {seen} già visti
              </p>
              {done && best !== null && (
                <p className="text-xs font-bold text-success">
                  Fatto {times} {times === 1 ? "volta" : "volte"} · miglior punteggio {formatScore(best)}/{maxScore}
                  {last ? ` · ultimo ${new Date(last).toLocaleDateString("it-IT")}` : ""}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={solved === 0}
              onClick={() => onPlay(g, mode)}
              className="flex shrink-0 items-center gap-1.5 rounded-2xl bg-primary px-4 py-2.5 font-extrabold text-primary-foreground disabled:opacity-50"
            >
              <Play className="size-4" fill="currentColor" aria-hidden />
              {done ? "Rifai" : "Inizia"}
            </button>
          </section>
                ))}
            </section>
          )
        })}
      </main>
    </div>
  )
}
