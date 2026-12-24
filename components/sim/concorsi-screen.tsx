"use client"

import { useState } from "react"
import { Play } from "lucide-react"
import { BANDI, type Bando } from "@/lib/quiz/bandi"
import { categoryOfAttempt } from "@/lib/quiz/thresholds"
import type { Attempt } from "@/lib/quiz/types"
import { formatScore } from "./results-screen"

export function ConcorsiScreen({
  attempts,
  onPreset,
  onCategory,
}: {
  attempts: Attempt[]
  onPreset: (b: Bando) => void
  onCategory: (letter: "A" | "M" | "U") => void
}) {
  const [openBando, setOpenBando] = useState<string | null>(null)
  const avgFor = (letter: string) => {
    const mine = attempts.filter((a) => categoryOfAttempt(a.name) === letter)
    if (!mine.length) return null
    const score = mine.reduce((s, a) => s + a.score, 0) / mine.length
    const max = mine.reduce((s, a) => s + a.maxScore, 0) / mine.length
    return { score: Math.round(score * 10) / 10, max: Math.round(max), count: mine.length }
  }
  return (
    <div className="min-h-dvh pb-28">
      <header className="px-4 pb-2 pt-[max(env(safe-area-inset-top),1rem)]">
        <h1 className="mx-auto max-w-lg text-center text-lg font-extrabold">Concorsi e bandi</h1>
      </header>
      <main className="mx-auto flex max-w-lg flex-col gap-4 px-3 pt-2">
        {BANDI.map((b) => {
          const a = avgFor(b.letter)
          return (
            <section key={b.id} className="rounded-3xl bg-card p-5">
              <p className="text-xs font-extrabold uppercase tracking-widest text-accent-foreground">
                {b.categoria} · {b.posti} posti
              </p>
              <h2 className="text-lg font-extrabold">{b.titolo}</h2>
              <p className="text-sm text-muted-foreground">
                Bando: {b.pubblicato}
                {b.scadenza ? ` · ${b.scadenza}` : ""}
              </p>
              <button
                type="button"
                onClick={() => onCategory(b.letter)}
                className="mt-3 flex w-full items-center justify-between rounded-2xl bg-secondary px-4 py-3 text-left font-bold"
              >
                <span>Storico e soglia</span>
                <span className="tabular-nums text-muted-foreground">
                  {a ? `media ${formatScore(a.score)}/${a.max} · ${a.count} prove` : "nessuna prova"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setOpenBando(openBando === b.id ? null : b.id)}
                aria-expanded={openBando === b.id}
                className="mt-2 w-full rounded-2xl bg-secondary px-4 py-3 text-left font-bold"
              >
                Dettagli del bando
              </button>
              {openBando === b.id && (
                <div className="mt-3 flex flex-col gap-2 text-sm">
                  <p className="text-secondary-foreground">{b.preselezione}</p>
                  <ul className="flex flex-wrap gap-1.5">
                    {b.composizione.map((c) => (
                      <li key={c.materia} className="rounded-full bg-muted px-2.5 py-1 text-xs font-bold">
                        {c.materia}: {c.quesiti}
                      </li>
                    ))}
                  </ul>
                  <p className="text-muted-foreground">{b.note}</p>
                </div>
              )}
              <button
                type="button"
                onClick={() => onPreset(b)}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3 font-black text-primary-foreground"
              >
                <Play className="size-4" fill="currentColor" aria-hidden /> Avvia preselezione
              </button>
              <p className="mt-1 text-center text-xs text-muted-foreground">{b.scoringNote}</p>
            </section>
          )
        })}
      </main>
    </div>
  )
}
