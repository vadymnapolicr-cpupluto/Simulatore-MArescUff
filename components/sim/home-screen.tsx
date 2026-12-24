"use client"

import { useState } from "react"

import {
  BarChart3,
  Check,
  ChevronRight,
  ClipboardList,
  FileUp,
  Landmark,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Timer,
  X,
  Library,
  BookOpen,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import type { Attempt, QuestionProgress } from "@/lib/quiz/types"
import { cn } from "@/lib/utils"
import { formatScore } from "./results-screen"
import { CHANGES, LAST_CHANGE } from "@/lib/quiz/version"
import { BANDI, type Bando } from "@/lib/quiz/bandi"
import { categoryOfAttempt, loadThresholds } from "@/lib/quiz/thresholds"

export function HomeScreen({
  attempts,
  progress,
  bankSize,
  onOfficial,
  onCustom,
  onReview,
  onStats,
  onImport,
  onArchive,
  onLibretti,
  librettiDone,
  librettiTotal,
  onPreset,
  onCategory,
  onOpenAttempt,
}: {
  attempts: Attempt[]
  progress: Record<string, QuestionProgress>
  bankSize: number
  onOfficial: (letter: "A" | "M" | "U") => void
  onCustom: () => void
  onReview: () => void
  onStats: () => void
  onImport: () => void
  onArchive: () => void
  onLibretti: () => void
  librettiDone: number
  librettiTotal: number
  onPreset: (b: Bando) => void
  onCategory: (letter: "A" | "M" | "U") => void
  onOpenAttempt?: (a: Attempt) => void
}) {
  const [changesOpen, setChangesOpen] = useState(false)
  const [quickLetter, setQuickLetter] = useState<"A" | "M" | "U">("M")
  const [openBando, setOpenBando] = useState<string | null>(null)
  const [chartOpen, setChartOpen] = useState(false)
  const mine = attempts.filter((a) => categoryOfAttempt(a.name) === quickLetter)
  const recent = [...mine].sort((a, b) => b.date - a.date).slice(0, 5)
  const avgFor = (letter: string, label: string) => {
    const mine = attempts.filter(
      (a) => a.name.includes(label) || new RegExp(`Libretto ${letter}\\d`).test(a.name),
    )
    if (!mine.length) return null
    const score = mine.reduce((sum, a) => sum + a.score, 0) / mine.length
    const max = mine.reduce((sum, a) => sum + a.maxScore, 0) / mine.length
    return { score: Math.round(score * 10) / 10, max: Math.round(max), count: mine.length }
  }
  const norm = (a: Attempt) => (a.maxScore ? (a.score / a.maxScore) * 200 : 0)
  const avg = recent.length ? recent.reduce((s, a) => s + norm(a), 0) / recent.length : null
  const prev5 = [...mine].sort((a, b) => b.date - a.date).slice(5, 10)
  const prevAvg = prev5.length ? prev5.reduce((s, a) => s + norm(a), 0) / prev5.length : null
  const trend = avg !== null && prevAvg !== null ? Math.round((avg - prevAvg) * 10) / 10 : null
  const best = mine.length ? Math.max(...mine.map(norm)) : null
  const values = Object.values(progress)
  const correct = values.filter((p) => p.status === "corretta").length
  const wrong = values.filter((p) => p.status === "errata").length
  const skipped = values.filter((p) => p.status === "saltata").length
  const toReview = values.filter((p) => p.status !== "corretta" || p.doubt).length
  const completion = bankSize ? Math.round((values.length / bankSize) * 100) : 0

  return (
    <div className="min-h-dvh pb-28">
      <header className="px-4 pb-2 pt-[max(env(safe-area-inset-top),1rem)]">
        <div className="relative mx-auto max-w-lg">
          <h1 className="text-center text-lg font-extrabold">Simulatore GdF</h1>
          <button
            type="button"
            onClick={() => setChangesOpen((v) => !v)}
            aria-expanded={changesOpen}
            className="absolute right-0 top-0 rounded-full bg-card px-2.5 py-1 text-right text-[11px] font-extrabold leading-tight text-muted-foreground"
          >
            <span className="block text-foreground">#{LAST_CHANGE.counter}</span>
            <span className="block">{LAST_CHANGE.date.slice(5).replace("-", "/")}</span>
          </button>
        </div>
        {changesOpen && (
          <section className="mx-auto mt-3 flex max-w-lg flex-col gap-2 rounded-3xl bg-card p-4">
            <h2 className="text-sm font-extrabold">Ultime modifiche</h2>
            {CHANGES.map((c) => (
              <div key={c.counter} className="border-t border-border pt-2 text-sm first:border-t-0 first:pt-0">
                <p className="font-extrabold">
                  #{c.counter} · {c.date} ·{" "}
                  <span className="text-primary">
                    {c.scope === "entrambi" ? "Simulatore + JSON" : c.scope === "json" ? "File JSON" : "Simulatore"}
                  </span>
                </p>
                <p className="text-muted-foreground">{c.description}</p>
              </div>
            ))}
          </section>
        )}
      </header>
      <main className="mx-auto flex max-w-lg flex-col gap-4 px-3 pt-2">
        <section className="relative overflow-hidden rounded-3xl bg-primary p-5 text-primary-foreground shadow-[0_0_40px_-10px] shadow-primary/60">
          <div className="flex gap-4">
            <div className="min-w-0 flex-1">
              <ul className="flex flex-col gap-2 text-[13px] font-bold">
                {BANDI.map((b) => {
                  const a = avgFor(b.letter, b.categoria.split(" ")[0] === "Allievi" ? "Allievi" : b.categoria)
                  return (
                    <li key={b.id} className="flex">
                      <button type="button" onClick={() => (quickLetter === b.letter ? onCategory(b.letter) : setQuickLetter(b.letter))} className={cn("flex w-full items-center justify-between gap-2 rounded-2xl border-2 px-2.5 py-2 text-left", quickLetter === b.letter ? "border-white bg-white/30" : "border-white/70 bg-white/15")}>
                      <span>{b.categoria}</span>
                      <span className="tabular-nums opacity-90">
                        {a ? `${b.posti} · media ${formatScore(a.score)}/${a.max}` : `${b.posti}`}
                      </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
            <div className="flex w-40 shrink-0 flex-col self-start rounded-2xl bg-[#dbe7f5] p-3 text-[#14213a]">
              <button type="button" onClick={onStats} className="text-left" aria-label="Apri statistiche">
              <p className="text-sm font-black leading-tight text-[#2e6db4]">Punteggio medio</p>
              <p className="text-xs font-bold text-[#5b7295]">ultime 5 prove · su 200</p>
              <p className="mt-2 text-4xl font-black tabular-nums leading-none">
                {avg === null ? "—" : formatScore(Math.round(avg * 10) / 10)}
              </p>
              </button>
              {trend !== null && (
                <p className={cn("mt-1 text-xs font-black tabular-nums", trend >= 0 ? "text-[#1d7a4f]" : "text-[#b3402e]")}>
                  {trend >= 0 ? "▲" : "▼"} {formatScore(Math.abs(trend))} vs prima
                </p>
              )}
              {(() => {
                const pts = [...recent].reverse()
                const th = loadThresholds()
                const W = 136, H = 64, pad = 6, labelW = 24
                const x = (i: number) => pad + (pts.length === 1 ? (W - labelW) / 2 : (i * (W - labelW - pad * 2)) / (pts.length - 1))
                const y = (v: number) => H - pad - (Math.min(200, Math.max(0, v)) / 200) * (H - pad * 2)
                const line = pts.map((a, i) => `${x(i)},${y(norm(a))}`).join(" ")
                const thVal = th[quickLetter]
                return (
                  <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full cursor-pointer" role="img" aria-label="Grafico ultime prove con soglia e media" onClick={() => setChartOpen(true)}>
                    <line x1={pad} x2={pad} y1={pad} y2={H - pad} stroke="#8aa3c2" strokeWidth="1" />
                    <line x1={pad} x2={W - labelW} y1={H - pad} y2={H - pad} stroke="#8aa3c2" strokeWidth="1" />
                    <text x={pad + 1} y={pad + 6} fontSize="7" fontWeight="700" fill="#5b7295">200</text>
                    <text x={W - labelW - 16} y={H - 1} fontSize="7" fontWeight="700" fill="#5b7295">prove</text>
                    {avg !== null && mine.length > 3 && <>
                      <line x1={pad} x2={W - labelW} y1={y(avg)} y2={y(avg)} stroke="#1d9e6c" strokeWidth="1.5" strokeDasharray="2 2" />
                      <text x={W - labelW + 3} y={y(avg) + 3} fontSize="8" fontWeight="800" fill="#1d9e6c">{formatScore(Math.round(avg))}</text>
                    </>}
                    <line x1={pad} x2={W - labelW} y1={y(thVal)} y2={y(thVal)} stroke="#b3402e" strokeWidth="1.5" strokeDasharray="4 3" />
                    {pts.map((a, i) => (
                      <circle key={`t${a.id}`} cx={x(i)} cy={y(thVal)} r="2" fill="#b3402e" />
                    ))}
                    <text x={W - labelW + 3} y={y(thVal) + 3} fontSize="8" fontWeight="800" fill="#b3402e">{thVal}</text>
                    <polyline points={line} fill="none" stroke="#2e6db4" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                    {pts.map((a, i) => (
                      <circle key={a.id} cx={x(i)} cy={y(norm(a))} r="3.5" fill="#2e6db4" stroke="#fff" strokeWidth="1.2"
                        className="cursor-pointer" onClick={() => onOpenAttempt?.(a)}>
                        <title>{a.name}</title>
                      </circle>
                    ))}
                  </svg>
                )
              })()}
              {best !== null && (
                <p className="mt-2 text-xs font-bold text-[#5b7295]">migliore {formatScore(Math.round(best * 10) / 10)}/200</p>
              )}
              {recent.length > 0 && (
                <ul className="mt-2 flex flex-col gap-1 border-t border-[#2e6db4]/20 pt-2">
                  {recent.map((a) => (
                    <li key={a.id} onClick={() => onOpenAttempt?.(a)}
                      className="flex cursor-pointer items-center justify-between gap-1 text-[11px] font-bold">
                      <span className="truncate">{a.name}</span>
                      <span className="shrink-0 tabular-nums">{formatScore(a.score)}/{a.maxScore}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        <div className="flex gap-2" role="group" aria-label="Concorso test veloce">
          {BANDI.map((b) => (
            <button key={b.id} type="button" aria-pressed={quickLetter === b.letter}
              onClick={() => setQuickLetter(b.letter)}
              className={cn("flex-1 rounded-full py-2.5 text-sm font-black", quickLetter === b.letter ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground")}>
              {b.categoria.split(" ")[0]}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => onOfficial(quickLetter)}
          className="flex items-center justify-center gap-3 rounded-3xl bg-primary py-5 text-xl font-black text-primary-foreground shadow-[0_0_30px_-8px] shadow-primary/70 transition active:scale-[0.98]"
        >
          <span className="flex size-10 items-center justify-center rounded-full bg-white/25">
            <Play className="size-5" fill="currentColor" aria-hidden />
          </span>
          Test veloce casuale
        </button>

        <section className="rounded-3xl bg-card p-5">
          <div className="grid grid-cols-2 divide-x divide-border">
            <InfoCell icon={ClipboardList} label="Domande" value="20" />
            <InfoCell icon={Timer} label="Tempo" value="20m" />
          </div>
          <div className="mt-4 flex items-center justify-center gap-6 border-t border-border pt-4 text-lg font-black">
            <span className="flex items-center gap-2 text-success">
              <Check className="size-5" aria-hidden />
              <span className="sr-only">Esatte facili</span>+1 / +3
            </span>
            <span className="flex items-center gap-2 text-warning">
              <span className="size-4 rounded-full border-2 border-warning" aria-hidden />
              <span className="sr-only">Non date</span>0
            </span>
            <span className="flex items-center gap-2 text-destructive">
              <X className="size-5" aria-hidden />
              <span className="sr-only">Errate</span>0
            </span>
          </div>
        </section>


        <nav aria-label="Azioni rapide" className="flex flex-col gap-3">
          <MenuRow icon={BookOpen} title="Quiz per libretto (PDF)" subtitle={`Un PDF alla volta · ${librettiDone}/${librettiTotal} fatti`} onClick={onLibretti} highlight />
          <MenuRow icon={SlidersHorizontal} title="Prova personalizzata" subtitle="Scegli domande, difficoltà, punteggio e tempo" onClick={onCustom} />
          <MenuRow icon={RotateCcw} title="Ripasso errori e dubbi" subtitle={toReview ? `${toReview} domande da ripassare` : "Nessuna domanda da ripassare"} onClick={onReview} disabled={toReview === 0} />
        </nav>

        <section className="rounded-3xl bg-card p-5">
          <div className="flex items-center gap-4">
            <div
              className="relative flex size-16 shrink-0 items-center justify-center rounded-full"
              style={{ background: `conic-gradient(var(--primary) ${completion}%, var(--secondary) 0)` }}
              aria-hidden
            >
              <span className="flex size-12 items-center justify-center rounded-full bg-card text-sm font-black text-accent-foreground">
                {completion}%
              </span>
            </div>
            <div>
              <h2 className="text-lg font-extrabold">Completamento archivio</h2>
              <p className="text-sm text-muted-foreground">
                {values.length} di {bankSize} domande viste
              </p>
            </div>
          </div>
          <ul className="mt-4 flex flex-col gap-2 text-sm">
            <Level dot="bg-success" label="Le sai" value={correct} />
            <Level dot="bg-destructive" label="Non le sai" value={wrong} />
            <Level dot="bg-warning" label="Saltate" value={skipped} />
            <Level dot="bg-foreground" label="Mai viste" value={bankSize - values.length} />
          </ul>
        </section>

        {chartOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" onClick={() => setChartOpen(false)}>
            <div className="w-full max-w-lg rounded-3xl bg-[#dbe7f5] p-5 text-[#14213a]" onClick={(e) => e.stopPropagation()}>
              <p className="text-lg font-black">Punteggio medio · {BANDI.find((b) => b.letter === quickLetter)?.categoria}</p>
              <p className="text-sm font-bold text-[#5b7295]">soglia {loadThresholds()[quickLetter]} · media {avg === null ? "—" : formatScore(Math.round(avg * 10) / 10)}/200</p>
              {recent.length > 0 && (() => {
                const pts = [...recent].reverse(); const W = 320, H = 180, pad = 28
                const x = (i: number) => pad + (pts.length === 1 ? (W - pad * 2) / 2 : (i * (W - pad * 2)) / (pts.length - 1))
                const y = (v: number) => H - pad - (Math.min(200, Math.max(0, v)) / 200) * (H - pad * 2)
                const thVal = loadThresholds()[quickLetter]
                return (
                  <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label="Grafico espanso">
                    {[0, 50, 100, 150, 200].map((v) => (
                      <g key={v}>
                        <line x1={pad} x2={W - 8} y1={y(v)} y2={y(v)} stroke="#b9cbe2" strokeWidth="0.7" />
                        <text x={2} y={y(v) + 3} fontSize="9" fontWeight="700" fill="#5b7295">{v}</text>
                      </g>
                    ))}
                    <line x1={pad} x2={pad} y1={pad} y2={H - pad} stroke="#8aa3c2" />
                    <line x1={pad} x2={W - 8} y1={H - pad} y2={H - pad} stroke="#8aa3c2" />
                    <line x1={pad} x2={W - 8} y1={y(thVal)} y2={y(thVal)} stroke="#b3402e" strokeWidth="2" strokeDasharray="6 4" />
                    <text x={W - 34} y={y(thVal) - 5} fontSize="11" fontWeight="800" fill="#b3402e">{thVal}</text>
                    {avg !== null && mine.length > 3 && <>
                      <line x1={pad} x2={W - 8} y1={y(avg)} y2={y(avg)} stroke="#1d9e6c" strokeWidth="2" strokeDasharray="3 3" />
                      <text x={W - 34} y={y(avg) - 5} fontSize="11" fontWeight="800" fill="#1d9e6c">{formatScore(Math.round(avg))}</text>
                    </>}
                    <polyline points={pts.map((a, i) => `${x(i)},${y(norm(a))}`).join(" ")} fill="none" stroke="#2e6db4" strokeWidth="2.5" strokeLinejoin="round" />
                    {pts.map((a, i) => (
                      <g key={a.id}>
                        <circle cx={x(i)} cy={y(norm(a))} r="5" fill="#2e6db4" stroke="#fff" strokeWidth="1.5" className="cursor-pointer" onClick={() => { setChartOpen(false); onOpenAttempt?.(a) }} />
                        <text x={x(i) - 8} y={H - 8} fontSize="9" fontWeight="700" fill="#5b7295">{new Date(a.date).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" })}</text>
                      </g>
                    ))}
                  </svg>
                )
              })()}
              <button type="button" onClick={() => setChartOpen(false)} className="mt-4 w-full rounded-full bg-primary py-3 font-black text-primary-foreground">Chiudi</button>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

function InfoCell({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-accent-foreground">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="font-bold text-muted-foreground">{label}</span>
      <span className="text-3xl font-black">{value}</span>
    </div>
  )
}

function MenuRow({
  icon: Icon,
  title,
  subtitle,
  onClick,
  disabled,
  highlight,
}: {
  icon: LucideIcon
  title: string
  subtitle: string
  onClick: () => void
  disabled?: boolean
  highlight?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex items-center gap-4 rounded-3xl bg-card p-4 text-left transition active:scale-[0.99] disabled:opacity-50",
        highlight && "ring-2 ring-primary/60",
      )}
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-extrabold">{title}</span>
        <span className="block text-sm text-muted-foreground">{subtitle}</span>
      </span>
      <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
    </button>
  )
}

function Level({ dot, label, value }: { dot: string; label: string; value: number }) {
  return (
    <li className="flex items-center gap-3">
      <span className={cn("size-2.5 rounded-full", dot)} aria-hidden />
      <span className="flex-1 font-semibold text-secondary-foreground">{label}</span>
      <span className="font-black tabular-nums">{value}</span>
    </li>
  )
}
