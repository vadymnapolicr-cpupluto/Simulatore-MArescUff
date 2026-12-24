"use client"

import { Archive, FileJson, FileText, FileUp, History, ScanText, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"
import { inferPdfFileCode, formatQuestionCode } from "@/lib/quiz/codes"
import { parseQuestions } from "@/lib/quiz/import"
import { createSimulation, runLocalExtraction } from "@/lib/quiz/pipeline"
import { SUBJECTS } from "@/lib/quiz/subjects"
import type { Question } from "@/lib/quiz/types"
import { PrimaryButton, Section, TopBar } from "./primitives"

interface ImportLogEntry {
  at: string
  type: "file" | "pdf" | "zip"
  name: string
  ok: boolean
  detail: string
}

const LOG_KEY = "gdf-import-log"

function loadLog(): ImportLogEntry[] {
  try {
    return JSON.parse(localStorage.getItem(LOG_KEY) ?? "[]") as ImportLogEntry[]
  } catch {
    return []
  }
}

export function ImportScreen({
  imported,
  onImport,
  onClear,
  onBack,
}: {
  imported: Question[]
  onImport: (qs: Question[]) => void
  onClear: () => void
  onBack: () => void
}) {
  const [message, setMessage] = useState<{ ok: boolean; text: string; errors: string[] } | null>(null)
  const [log, setLog] = useState<ImportLogEntry[]>([])
  const [localPdf, setLocalPdf] = useState<File | null>(null)
  const [localDedicated, setLocalDedicated] = useState(true)
  const [skipStart, setSkipStart] = useState(2)
  const [skipEnd, setSkipEnd] = useState(2)
  const [localBusy, setLocalBusy] = useState(false)
  const localCode = localPdf ? inferPdfFileCode(localPdf.name) : null
  const [zipFile, setZipFile] = useState<File | null>(null)
  const [zipBusy, setZipBusy] = useState(false)
  const [zipProgress, setZipProgress] = useState("")

  useEffect(() => setLog(loadLog()), [])

  const addLog = (entry: Omit<ImportLogEntry, "at">) => {
    const next = [{ ...entry, at: new Date().toISOString() }, ...loadLog()].slice(0, 100)
    localStorage.setItem(LOG_KEY, JSON.stringify(next))
    setLog(next)
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    const { questions, errors } = parseQuestions(await file.text())
    if (questions.length) onImport(questions)
    const text = questions.length
      ? `${questions.length} domande importate da ${file.name}.`
      : `Nessuna domanda valida in ${file.name}.`
    setMessage({ ok: questions.length > 0, text, errors: errors.slice(0, 5) })
    addLog({ type: "file", name: file.name, ok: questions.length > 0, detail: text })
  }

  const runLocalConvert = async () => {
    if (!localPdf || localBusy) return
    setLocalBusy(true)
    try {
      const fromName = inferPdfFileCode(localPdf.name)
      const { sim, doc } = await createSimulation(
        localPdf,
        localPdf.name.replace(/\.pdf$/i, ""),
        "locale",
        localDedicated,
        fromName.role,
        fromName.pdfNumber,
        skipStart,
        skipEnd,
        "",
      )
      const found = await runLocalExtraction(sim, doc)
      const withFigure = found.filter((q) => q.image || q.optionImages?.some(Boolean)).length
      const optionFigures = found.reduce((sum, q) => sum + (q.optionImages?.filter(Boolean).length ?? 0), 0)
      const solved = found.filter((q) => q.correctIndex >= 0).length
      const numbers = new Set(found.map((q) => q.number))
      const max = Math.max(0, ...found.map((q) => q.number ?? 0))
      const missing = Array.from({ length: max }, (_, i) => i + 1).filter((n) => !numbers.has(n))
      const text = `${found.length} quesiti convertiti dal PDF senza AI · ${solved} con risposta corretta già nel simulatore · ${withFigure} con figura · ${optionFigures} immagini delle singole risposte.`
      setMessage({
        ok: found.length > 0,
        text,
        errors: missing.length ? [`Numeri non trovati: ${missing.slice(0, 20).join(", ")}`] : [],
      })
      addLog({ type: "pdf", name: localPdf.name, ok: found.length > 0, detail: text })
      setLocalPdf(null)
    } catch (e) {
      const text = "Conversione locale del PDF fallita."
      setMessage({ ok: false, text, errors: [e instanceof Error ? e.message : String(e)] })
      addLog({ type: "pdf", name: localPdf.name, ok: false, detail: text })
    } finally {
      setLocalBusy(false)
    }
  }

  const runZipImport = async () => {
    if (!zipFile || zipBusy) return
    setZipBusy(true)
    try {
      const { unzipSync } = await import("fflate")
      const entries = unzipSync(new Uint8Array(await zipFile.arrayBuffer()))
      const pdfs = Object.entries(entries)
        .filter(([name]) => name.toLowerCase().endsWith(".pdf") && !name.includes("__MACOSX") && !name.split("/").pop()?.startsWith("._"))
        .map(([name, data]) => ({ name: name.split("/").pop()!, data }))
        .sort((a, b) => a.name.localeCompare(b.name, "it", { numeric: true }))
      if (!pdfs.length) {
        setMessage({ ok: false, text: "Nessun PDF trovato nello ZIP.", errors: [] })
        addLog({ type: "zip", name: zipFile.name, ok: false, detail: "Nessun PDF trovato nello ZIP." })
        return
      }
      let total = 0
      let solved = 0
      let figures = 0
      const lines: string[] = []
      for (let i = 0; i < pdfs.length; i++) {
        const { name, data } = pdfs[i]
        setZipProgress(`Importo ${i + 1}/${pdfs.length}: ${name}`)
        try {
          const file = new File([data as BlobPart], name, { type: "application/pdf" })
          const fromName = inferPdfFileCode(name)
          const { sim, doc } = await createSimulation(file, name.replace(/\.pdf$/i, ""), "locale", true, fromName.role, fromName.pdfNumber, 2, 2, "")
          const found = await runLocalExtraction(sim, doc)
          const s2 = found.filter((q) => q.correctIndex >= 0).length
          total += found.length
          solved += s2
          figures += found.filter((q) => q.image || q.optionImages?.some(Boolean)).length
          lines.push(`${name}: ${found.length} quesiti, ${s2} con soluzione`)
        } catch (e) {
          lines.push(`${name}: ERRORE ${e instanceof Error ? e.message : String(e)}`)
        }
      }
      const text = `${pdfs.length} libretti importati dallo ZIP · ${total} quesiti · ${solved} con risposta corretta · ${figures} con figura.`
      setMessage({ ok: total > 0, text, errors: lines })
      addLog({ type: "zip", name: zipFile.name, ok: total > 0, detail: text })
      setZipFile(null)
    } catch (e) {
      const text = "Importazione ZIP fallita."
      setMessage({ ok: false, text, errors: [e instanceof Error ? e.message : String(e)] })
      addLog({ type: "zip", name: zipFile.name, ok: false, detail: text })
    } finally {
      setZipBusy(false)
      setZipProgress("")
    }
  }

  return (
    <div className="min-h-dvh pb-28">
      <TopBar title="Importa domande" onBack={onBack} />
      <main className="mx-auto flex max-w-lg flex-col gap-4 px-3 pt-4">
        {message && (
          <div role="status" className="rounded-2xl bg-secondary p-3 text-sm">
            <p className={message.ok ? "font-bold text-success" : "font-bold text-destructive"}>{message.text}</p>
            {message.errors.map((e) => (
              <p key={e} className="text-xs text-muted-foreground">{e}</p>
            ))}
          </div>
        )}

        <Section icon={FileUp} title="Importa da file (JSON / Backup)">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border py-5 text-center font-bold text-muted-foreground transition hover:border-primary">
            <div className="flex items-center gap-2 text-primary">
              <FileJson className="size-6" />
              <span className="text-sm font-black">Carica file JSON</span>
            </div>
            <span className="text-xs text-muted-foreground">File .json con quesiti, risposte e spiegazioni</span>
            <input
              type="file"
              accept=".json,.txt,application/json,text/plain"
              className="sr-only"
              onChange={(e) => {
                void onFile(e.target.files?.[0])
                e.target.value = ""
              }}
            />
          </label>
        </Section>

        <Section
          icon={ScanText}
          title="Importa PDF senza AI (automatico)"
          description="Testo, risposte, figure e soluzioni incorporate vengono letti dal PDF sul dispositivo, in pochi secondi."
        >
          <div className="flex flex-col gap-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-2xl border-2 border-dashed border-border px-3 py-4 font-bold text-muted-foreground">
              <FileText className="size-5 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0 truncate text-sm">{localPdf ? localPdf.name : "Scegli il PDF del libretto"}</span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                onChange={(e) => {
                  setLocalPdf(e.target.files?.[0] ?? null)
                  e.target.value = ""
                }}
              />
            </label>
            {localPdf && localCode?.role && localCode.pdfNumber && (
              <p className="rounded-xl bg-secondary px-3 py-2 text-xs font-bold">
                Codice dal nome del PDF:{" "}
                <span className="font-mono font-black">{formatQuestionCode(localCode.role, localCode.pdfNumber, 1)}</span> ...{" "}
                <span className="font-mono font-black">{formatQuestionCode(localCode.role, localCode.pdfNumber, 100)}</span>
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs font-bold">
                Pagine da saltare all&apos;inizio
                <input type="number" min={0} max={30} value={skipStart} onChange={(e) => setSkipStart(Math.max(0, Number(e.target.value) || 0))} className="rounded-xl border border-border bg-secondary px-3 py-2 text-sm outline-none focus:border-primary" />
              </label>
              <label className="flex flex-col gap-1 text-xs font-bold">
                Pagine da saltare alla fine
                <input type="number" min={0} max={30} value={skipEnd} onChange={(e) => setSkipEnd(Math.max(0, Number(e.target.value) || 0))} className="rounded-xl border border-border bg-secondary px-3 py-2 text-sm outline-none focus:border-primary" />
              </label>
            </div>
            <label className="flex items-start gap-3 rounded-2xl bg-secondary p-3 text-sm">
              <input type="checkbox" checked={localDedicated} onChange={(e) => setLocalDedicated(e.target.checked)} className="mt-0.5 size-5 accent-primary" />
              <span>
                <span className="block font-bold">Crea anche uno spazio dedicato</span>
                <span className="text-muted-foreground">Il libretto sarà giocabile come prova a sé, oltre che in archivio.</span>
              </span>
            </label>
            <PrimaryButton className="w-full" disabled={!localPdf || localBusy} onClick={runLocalConvert}>
              {localBusy ? "Converto i riquadri del PDF..." : "Converti PDF senza AI"}
            </PrimaryButton>
          </div>
        </Section>

        <Section
          icon={Archive}
          title="Importa ZIP con più libretti"
          description="Carica uno ZIP con i PDF dei libretti: vengono convertiti tutti senza AI, uno spazio dedicato per libretto."
        >
          <div className="flex flex-col gap-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-2xl border-2 border-dashed border-border px-3 py-4 font-bold text-muted-foreground">
              <Archive className="size-5 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0 truncate text-sm">{zipFile ? zipFile.name : "Scegli il file ZIP"}</span>
              <input
                type="file"
                accept=".zip,application/zip"
                className="sr-only"
                onChange={(e) => {
                  setZipFile(e.target.files?.[0] ?? null)
                  e.target.value = ""
                }}
              />
            </label>
            {zipProgress && <p className="rounded-xl bg-secondary px-3 py-2 text-xs font-bold">{zipProgress}</p>}
            <PrimaryButton className="w-full" disabled={!zipFile || zipBusy} onClick={runZipImport}>
              {zipBusy ? "Importo i libretti..." : "Importa tutti i PDF dello ZIP"}
            </PrimaryButton>
          </div>
        </Section>

        <Section icon={History} title="Log degli import">
          {log.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nessun import registrato su questo dispositivo.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {log.map((entry, i) => (
                <div key={`${entry.at}-${i}`} className="rounded-2xl bg-secondary p-3 text-sm">
                  <p className="font-extrabold">
                    {new Date(entry.at).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}{" "}
                    · {entry.type === "file" ? "File" : entry.type === "pdf" ? "PDF senza AI" : "ZIP"}{" "}
                    · <span className={entry.ok ? "text-success" : "text-destructive"}>{entry.ok ? "OK" : "Errore"}</span>
                  </p>
                  <p className="truncate font-bold text-muted-foreground">{entry.name}</p>
                  <p className="text-xs text-muted-foreground">{entry.detail}</p>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem(LOG_KEY)
                  setLog([])
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-secondary py-3 font-bold text-destructive"
              >
                <Trash2 className="size-4" aria-hidden /> Svuota log
              </button>
            </div>
          )}
        </Section>

        <Section title="Riepilogo domande caricate">
          <ul className="grid grid-cols-2 gap-2 text-sm">
            {SUBJECTS.map((s) => (
              <li key={s.id} className="flex justify-between rounded-xl bg-secondary px-3 py-2">
                <span className="font-bold">{s.short}</span>
                <span className="tabular-nums text-muted-foreground">{imported.filter((q) => q.subject === s.id).length}</span>
              </li>
            ))}
          </ul>
          {imported.length > 0 && (
            <button type="button" onClick={onClear} className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-secondary py-3 font-bold text-destructive">
              <Trash2 className="size-4" aria-hidden /> Rimuovi {imported.length} domande importate
            </button>
          )}
        </Section>
      </main>
    </div>
  )
}
