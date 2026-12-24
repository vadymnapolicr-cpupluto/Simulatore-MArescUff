"use client"

import { useEffect, useState } from "react"
import { BANDI } from "@/lib/quiz/bandi"
import { categoryOfAttempt, loadThresholds, saveThreshold, type CategoryLetter } from "@/lib/quiz/thresholds"
import type { Attempt } from "@/lib/quiz/types"
import { cn } from "@/lib/utils"
import { Section, TopBar } from "./primitives"
import { formatScore } from "./results-screen"

export function CategoryScreen({
  letter,
  attempts,
  onBack,
}: {
  letter: CategoryLetter
  attempts: Attempt[]
  onBack: () => void
}) {
  const bando = BANDI.find((b) => b.letter === letter)!
  const mine = attempts.filter((a) => categoryOfAttempt(a.name) === letter).sort((a, b) => b.date - a.date)
  const [threshold, setThreshold] = useState(0)
  useEffect(() => setThreshold(loadThresholds()[letter]), [letter])

  const scores = mine.map((a) => a.score)
  const best = scores.length ? Math.max(...scores) : null
  const worst = scores.length ? Math.min(...scores) : null
  const avg = scores.length ? scores.reduce((s, x) => s + x, 0) / scores.length : null

  return (
    <div className="min-h-dvh pb-28">
      <TopBar title={bando.categoria} onBack={onBack} />
      <main className="mx-auto flex max-w-lg flex-col gap-4 px-3 pt-4">
        <section className="rounded-3xl bg-primary p-5 text-primary-foreground">
          <h2 className="text-xl font-black">{bando.titolo}</h2>
          <p className="mt-1 text-sm opacity-90">{bando.scoringNote}</p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              ["Migliore", best],
              ["Medio", avg === null ? null : Math.round(avg * 10) / 10],
              ["Peggiore", worst],
            ].map(([label, value]) => (
              <div key={label as string} className="rounded-2xl bg-white/15 p-3">
                <p className="text-xs font-extrabold uppercase tracking-widest opacity-90">{label}</p>
                <p className="text-2xl font-black tabular-nums">{value === null ? "—" : formatScore(value as number)}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm font-bold opacity-90">{mine.length} prove svolte per questo concorso</p>
        </section>

        <Section title="Impostazioni soglia">
          <label className="flex items-center justify-between gap-3 text-sm font-bold">
            Soglia minima per superare la prova (punti)
            <input
              type="number"
              min={0}
              max={300}
              value={threshold}
              onChange={(e) => {
                const v = Math.max(0, Number(e.target.value) || 0)
                setThreshold(v)
                saveThreshold(letter, v)
              }}
              className="w-24 rounded-xl border border-border bg-secondary px-3 py-2 text-right text-base font-black outline-none focus:border-primary"
            />
          </label>
          <p className="mt-2 text-xs text-muted-foreground">
            A fine prova l&apos;esito sarà “Prova superata” se il punteggio raggiunge questa soglia, altrimenti “Sotto la soglia”.
          </p>
        </Section>

        <Section title="Storico prove">
          {mine.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nessuna prova ancora per questo concorso.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {mine.map((a) => {
                const passed = a.score >= threshold
                return (
                  <li key={a.id} className="flex items-center justify-between gap-3 rounded-2xl bg-secondary px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold">{a.name}</p>
                      <p className="text-xs text-muted-foreground">{new Date(a.date).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
                    </div>
                    <div className="text-right">
                      <p className={cn("font-black tabular-nums", passed ? "text-success" : "text-warning")}>
                        {formatScore(a.score)}/{a.maxScore}
                      </p>
                      <p className="text-xs font-bold text-muted-foreground">{passed ? "Superata" : "Sotto soglia"}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Section>
      </main>
    </div>
  )
}
