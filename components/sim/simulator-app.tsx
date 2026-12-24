"use client"

import { useEffect, useMemo, useState } from "react"
import { applyAttemptToProgress, buildSession, gradeSession, shuffle } from "@/lib/quiz/engine"
import { loadDefaultQuestions } from "@/lib/quiz/default-questions"
import { OFFICIAL_CONFIG } from "@/lib/quiz/subjects"
import { BANDI, bandoConfig, type Bando } from "@/lib/quiz/bandi"
import {
  upsertQuestions,
  useAttempts,
  useDeletedSeedIds,
  useImportedQuestions,
  useLastConfig,
  useProgress,
} from "@/lib/quiz/storage"
import { isSolved, type AnswerState, type Attempt, type Question, type QuizConfig, type QuizMode, type QuizSession, type Simulation } from "@/lib/quiz/types"
import { ArchiveScreen } from "./archive-screen"
import { CustomBuilder } from "./custom-builder"
import { HomeScreen } from "./home-screen"
import { ImportScreen } from "./import-screen"
import { LibrettoScreen, groupByLibretto, type LibrettoGroup } from "./libretto-screen"
import { CategoryScreen } from "./category-screen"
import { ConcorsiScreen } from "./concorsi-screen"
import { BarChart3, BookOpen, FileUp, Home, Landmark, Library } from "lucide-react"
import { cn } from "@/lib/utils"
import { categoryOfAttempt, loadThresholds, type CategoryLetter } from "@/lib/quiz/thresholds"
import { QuizRunner } from "./quiz-runner"
import { ResultsScreen } from "./results-screen"
import { StatsScreen } from "./stats-screen"

type View =
  | { name: "home" }
  | { name: "custom" }
  | { name: "quiz"; session: QuizSession }
  | { name: "results"; attempt: Attempt }
  | { name: "stats" }
  | { name: "import" }
  | { name: "archive" }
  | { name: "libretti" }
  | { name: "category"; letter: CategoryLetter }
  | { name: "concorsi" }

export function SimulatorApp() {
  const [view, setView] = useState<View>({ name: "home" })
  const [imported, setImported] = useImportedQuestions()
  const [deletedSeedIds] = useDeletedSeedIds()
  const [attempts, setAttempts] = useAttempts()
  const [progress, setProgress] = useProgress()
  const [lastConfig, setLastConfig] = useLastConfig()
  const [defaults, setDefaults] = useState<Question[]>([])
  useEffect(() => { void loadDefaultQuestions().then(setDefaults) }, [])

  useEffect(() => { window.scrollTo(0, 0) }, [view.name])

  const bank = useMemo(() => {
    const deletedSet = new Set(deletedSeedIds)
    const map = new Map<string, Question>()
    for (const q of defaults) {
      if (!deletedSet.has(q.id)) {
        map.set(q.id, q)
      }
    }
    for (const q of imported) {
      map.set(q.id, q)
    }
    return [...map.values()].map((q) => {
      // Allievi: materie reali dei libretti A (anche per i quesiti già importati sul telefono).
      const m = q.code?.match(/^A\d{2}N(\d+)$/)
      if (!m) return q
      const n = Number(m[1])
      const alt = ["A03", "A08", "A09", "A10"].includes(q.code!.slice(0, 3))
      const subject: Question["subject"] =
        n <= 10 ? "civica" : n <= 20 ? "geografia" : n > 55 ? "logica"
        : alt ? (n <= 45 ? "italiano" : "storia")
        : n <= 30 ? "storia" : "italiano"
      return q.subject === subject ? q : { ...q, subject }
    })
  }, [imported, deletedSeedIds, defaults])

  const bankById = useMemo(() => new Map(bank.map((q) => [q.id, q])), [bank])
  const playable = useMemo(() => bank.filter(isSolved), [bank])
  const importedIds = useMemo(() => new Set(imported.map((q) => q.id)), [imported])

  const start = (config: QuizConfig) => {
    if (!config.official) setLastConfig(config)
    const { session } = buildSession(config, playable, progress)
    window.scrollTo(0, 0)
    setView({ name: "quiz", session })
  }


  // Pesca per materia con esattamente metà difficili sul totale (50/50 da bando):
  // l'arrotondamento materia per materia darebbe 51/49 nelle preselezioni M/U
  // (massimo 202 invece di 200) e 11/9 nel test veloce M/U (massimo 42 invece di 40).
  const pickBySubject = (pool: Question[], subjects: Record<string, number>) => {
    const entries = Object.entries(subjects).filter(([, n]) => n > 0)
    const total = entries.reduce((a, [, n]) => a + n, 0)
    const hardTarget = Math.round(total / 2)
    const hardCount: Record<string, number> = {}
    const remainders: [string, number][] = []
    let assignedHard = 0
    for (const [subject, n] of entries) {
      hardCount[subject] = Math.floor(n / 2)
      assignedHard += hardCount[subject]
      remainders.push([subject, n / 2 - Math.floor(n / 2)])
    }
    remainders.sort((a, c) => c[1] - a[1])
    for (let i = 0; assignedHard < hardTarget; i++, assignedHard++) {
      hardCount[remainders[i % remainders.length][0]]++
    }
    const ids: string[] = []
    for (const [subject, n] of entries) {
      const inSubject = pool.filter((q) => q.subject === subject)
      const hard = shuffle(inSubject.filter((q) => q.difficulty === "difficile"))
      const easy = shuffle(inSubject.filter((q) => q.difficulty === "facile"))
      const wantHard = hardCount[subject]
      const chosen = [...hard.slice(0, wantHard), ...easy.slice(0, n - wantHard)]
      if (chosen.length < n) {
        chosen.push(...shuffle(inSubject.filter((q) => !chosen.includes(q))).slice(0, n - chosen.length))
      }
      ids.push(...chosen.map((q) => q.id))
    }
    return ids
  }

  const startPreset = (b: Bando) => {
    const pool = playable.filter((q) => q.code?.startsWith(b.letter))
    const ids = pickBySubject(pool, b.subjects)
    start({ ...bandoConfig(b), questionIds: shuffle(ids) })
  }

  const startQuick = (letter: "A" | "M" | "U") => {
    const b = BANDI.find((x) => x.letter === letter)!
    const totalBando = Object.values(b.subjects).reduce((a, n) => a + n, 0)
    const subjects = { logica: 0, italiano: 0, storia: 0, civica: 0, inglese: 0, informatica: 0, geografia: 0 } as Record<string, number>
    const remainders: [string, number][] = []
    let assigned = 0
    for (const [subject, n] of Object.entries(b.subjects)) {
      const exact = (n / totalBando) * 20
      subjects[subject] = Math.floor(exact)
      assigned += subjects[subject]
      remainders.push([subject, exact - Math.floor(exact)])
    }
    remainders.sort((a, c) => c[1] - a[1])
    for (let i = 0; assigned < 20; i++, assigned++) subjects[remainders[i % remainders.length][0]]++
    const pool = playable.filter((q) => q.code?.startsWith(letter))
    const ids = pickBySubject(pool, subjects)
    start({
      ...OFFICIAL_CONFIG,
      name: `Test veloce ${b.categoria}`,
      official: false,
      subjects: subjects as typeof OFFICIAL_CONFIG.subjects,
      questionIds: shuffle(ids),
      totalMinutes: 20,
      passThreshold: 130,
    })
  }

  const startReview = () => {
    const counts = { logica: 0, italiano: 0, storia: 0, civica: 0, inglese: 0, informatica: 0, geografia: 0 }
    for (const q of bank) {
      const p = progress[q.id]
      if (p && (p.status !== "corretta" || p.doubt)) counts[q.subject]++
    }
    const reviewPool = { ...progress }
    for (const [id, p] of Object.entries(reviewPool)) {
      if (p.status !== "corretta" || p.doubt) reviewPool[id] = { ...p, doubt: true }
    }
    const config: QuizConfig = {
      ...OFFICIAL_CONFIG,
      name: "Ripasso errori",
      official: false,
      subjects: counts,
      pool: "dubbi",
      timeMode: "illimitato",
      mode: "esercizio",
      passThreshold: 0,
    }
    const { session } = buildSession(config, playable, reviewPool)
    window.scrollTo(0, 0)
    setView({ name: "quiz", session })
  }

  const playSpace = (sim: Simulation, qs: Question[]) => {
    const counts = { logica: 0, italiano: 0, storia: 0, civica: 0, inglese: 0, informatica: 0, geografia: 0 }
    for (const q of qs) counts[q.subject]++
    start({
      ...OFFICIAL_CONFIG,
      name: sim.name,
      official: false,
      subjects: counts,
      questionIds: qs.map((q) => q.id),
      questionOrder: "materia",
      answerOrder: "ufficiale",
    })
  }

  const playLibretto = (group: LibrettoGroup, mode: QuizMode) => {
    const qs = group.questions.filter(isSolved)
    const counts = { logica: 0, italiano: 0, storia: 0, civica: 0, inglese: 0, informatica: 0, geografia: 0 }
    for (const q of qs) counts[q.subject]++
    start({
      ...OFFICIAL_CONFIG,
      name: group.name,
      official: false,
      subjects: counts,
      questionIds: qs.map((q) => q.id),
      questionOrder: "materia",
      answerOrder: "ufficiale",
      mode,
      timeMode: mode === "esercizio" ? "illimitato" : "ufficiale",
      totalMinutes: qs.length,
    })
  }

  const finish = (session: QuizSession, answers: Record<string, AnswerState>, durationMs: number, fixedCorrect?: Record<string, number>) => {
    const effectiveBank = new Map(bankById)
    for (const [id, correctIndex] of Object.entries(fixedCorrect ?? {})) {
      const q = effectiveBank.get(id)
      if (q) effectiveBank.set(id, { ...q, correctIndex })
    }
    const graded = gradeSession(session, answers, effectiveBank, durationMs)
    const scaled = graded.name.startsWith("Test veloce") && graded.maxScore > 0
      ? { ...graded, score: Math.round((graded.score / graded.maxScore) * 2000) / 10, maxScore: 200 }
      : graded
    const cat = categoryOfAttempt(scaled.name)
    const attempt = cat ? { ...scaled, passThreshold: loadThresholds()[cat] } : scaled
    setAttempts((prev) => [...prev, attempt])
    setProgress((prev) => applyAttemptToProgress(prev, attempt))
    window.scrollTo(0, 0)
    setView({ name: "results", attempt })
  }

  const home = () => {
    window.scrollTo(0, 0)
    setView({ name: "home" })
  }

  const content = (() => {
  switch (view.name) {
    case "custom":
      return (
        <CustomBuilder
          bank={playable}
          progress={progress}
          initialConfig={lastConfig ?? { ...OFFICIAL_CONFIG, name: "Prova personalizzata", official: false }}
          onStart={start}
          onBack={home}
        />
      )
    case "quiz":
      return (
        <QuizRunner
          key={view.session.id}
          session={view.session}
          bankById={bankById}
          onFinish={(answers, ms, fixed) => finish(view.session, answers, ms, fixed)}
          onCancel={home}
          onFixAnswer={(q, correctIndex) => void upsertQuestions([{ ...q, correctIndex }])}
        />
      )
    case "results":
      return <ResultsScreen attempt={view.attempt} bankById={bankById} onHome={home} onRetryWrong={startReview} />
    case "stats":
      return (
        <StatsScreen
          attempts={attempts}
          onBack={home}
          onOpenAttempt={(a) => setView({ name: "results", attempt: a })}
          onReset={() => {
            setAttempts([])
            setProgress({})
          }}
        />
      )
    case "import":
      return (
        <ImportScreen
          imported={imported}
          onImport={(qs) => void upsertQuestions(qs)}
          onClear={() => setImported([])}
          onBack={home}
        />
      )
    case "concorsi":
      return <ConcorsiScreen attempts={attempts} onPreset={startPreset} onCategory={(letter) => setView({ name: "category", letter })} />
    case "category":
      return <CategoryScreen letter={view.letter} attempts={attempts} onBack={home} />
    case "libretti":
      return <LibrettoScreen bank={bank} attempts={attempts} progress={progress} onPlay={playLibretto} onBack={home} />
    case "archive":
      return <ArchiveScreen bank={bank} importedIds={importedIds} onPlay={playSpace} onBack={home} />
    default:
      return (
        <HomeScreen
          attempts={attempts}
          progress={progress}
          bankSize={bank.length}
          onOfficial={startQuick}
          onCustom={() => setView({ name: "custom" })}
          onReview={startReview}
          onStats={() => setView({ name: "stats" })}
          onImport={() => setView({ name: "import" })}
          onLibretti={() => {
            window.scrollTo(0, 0)
            setView({ name: "libretti" })
          }}
          librettiDone={groupByLibretto(bank).filter((g) => attempts.some((a) => a.name === g.name)).length}
          librettiTotal={groupByLibretto(bank).length}
          onPreset={startPreset}
          onCategory={(letter) => setView({ name: "category", letter })}
          onOpenAttempt={(a) => setView({ name: "results", attempt: a })}
          onArchive={() => {
            window.scrollTo(0, 0)
            setView({ name: "archive" })
          }}
        />
      )
  }
  })()

  if (view.name === "quiz") return content
  const tabs = [
    { id: "home", label: "Home", icon: Home },
    { id: "concorsi", label: "Concorsi", icon: Landmark },
    { id: "libretti", label: "Libretti", icon: BookOpen },
    { id: "archive", label: "Archivio", icon: Library },
    { id: "import", label: "Importa", icon: FileUp },
    { id: "stats", label: "Statistiche", icon: BarChart3 },
  ] as const
  return (
    <>
      {content}
      <nav aria-label="Navigazione principale" className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <div className="mx-auto flex max-w-lg items-stretch justify-between gap-1 rounded-[2rem] border border-border bg-secondary/95 p-1.5 backdrop-blur">
          {tabs.map((t) => {
            const active = view.name === t.id || (t.id === "concorsi" && view.name === "category")
            return (
              <button
                key={t.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setView({ name: t.id } as View)}
                className={cn(
                  "flex flex-1 flex-col items-center gap-0.5 rounded-3xl px-1 py-2 text-[10px] font-extrabold",
                  active ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                )}
              >
                <t.icon className="size-5" aria-hidden />
                {t.label}
              </button>
            )
          })}
        </div>
      </nav>
    </>
  )
}
