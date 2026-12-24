"use client"

import type { PDFDocumentProxy } from "pdfjs-dist"
import { classifySequence, subjectByOfficialBlock } from "./classify"
import { applyKnownSolution } from "./known-solutions"
import {
  formatQuestionCode,
  inferPdfFileCode,
  inferPdfNumber,
  normalizeQuestionCode,
  parseQuestionCode,
} from "./codes"
import { uid } from "./engine"
import { appendLog, createJob, getJob, patchJob, upsertStep } from "./jobs"
import {
  bandBox,
  decodeQr,
  loadPdf,
  needsVisual,
  normalizedToBox,
  parsePage,
  renderRegion,
  unionBox,
  type Box,
  type LocalQuestion,
} from "./pdf-local"
import { parseExcludedPages, splitPdf } from "./pdf-split"
import { getPdf, savePdf, updateQuestions, updateSimulations, upsertQuestions } from "./storage"
import { questionImages, type AiSettings, type Question, type Simulation, type SubjectId } from "./types"

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
export const questionId = (simId: string, n: number) => `${simId}-q${n}`
const letterToIndex = (l: string) => {
  const m = /[A-Fa-f]/.exec(l ?? "")
  return m ? m[0].toUpperCase().charCodeAt(0) - 65 : -1
}

const LETTERS = "ABCDEFGH"

/** Dal QR "libretto#numero#uuid" estrae l'UUID del quesito. */
async function qrIdOf(doc: PDFDocumentProxy, lq: LocalQuestion): Promise<string | undefined> {
  if (!lq.qrBox) return undefined
  const raw = await decodeQr(doc, lq.page, lq.qrBox)
  const uuid = raw?.split("#")[2]?.trim()
  return uuid && /^[0-9a-f-]{36}$/i.test(uuid) ? uuid.toLowerCase() : undefined
}

/** Opzioni fatte di sole figure: nel testo restano "Figura A", "Figura B"... */
export function normalizeOptions(options: string[]): string[] {
  return options.map((o, i) => {
    const clean = o.replace(/^\s*[a-fA-F]\s*[).]\s*/, "").trim()
    return clean || `Figura ${LETTERS[i] ?? i + 1}`
  })
}

export interface CapturedImage {
  image?: string
  images?: string[]
  /** Figura della singola risposta, allineata alle opzioni. */
  optionImages?: (string | null)[]
  imageMissing: boolean
  /** Come è stata ottenuta la figura, per il log di importazione. */
  via?: "pdf" | "ai" | "riga"
}


/** Sotto-riquadro di una figura: frazioni 0-1, y misurata dall'alto. */
function subBox(box: Box, x0f: number, yTopF: number, x1f: number, yBottomF: number): Box {
  const w = box.x1 - box.x0
  const h = box.y1 - box.y0
  return {
    x0: box.x0 + w * x0f,
    x1: box.x0 + w * x1f,
    y1: box.y1 - h * yTopF,
    y0: box.y1 - h * yBottomF,
  }
}

/** Affianca più ritagli in un'unica immagine (es. "Figura A e Figura D"). */
async function stitchImages(srcs: string[]): Promise<string | null> {
  if (!srcs.length) return null
  if (srcs.length === 1) return srcs[0]
  const imgs = await Promise.all(
    srcs.map(
      (src) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image()
          img.onload = () => resolve(img)
          img.onerror = reject
          img.src = src
        }),
    ),
  )
  const gap = 12
  const height = Math.max(...imgs.map((i) => i.naturalHeight))
  const width = imgs.reduce((sum, i) => sum + i.naturalWidth, 0) + gap * (imgs.length - 1)
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")!
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, width, height)
  let x = 0
  for (const img of imgs) {
    ctx.drawImage(img, x, Math.round((height - img.naturalHeight) / 2))
    x += img.naturalWidth + gap
  }
  return canvas.toDataURL("image/jpeg", 0.85)
}

/**
 * Nei libretti GdF le figure candidate stanno spesso dentro l'unica immagine
 * del quesito, etichettate A-D / 1-4, e le risposte le citano ("Figura C",
 * "Il cubo 2", "Diagramma 4", "Frammento W e frammento V"). Qui ricaviamo il
 * ritaglio di ogni candidata dalla disposizione tipica di questi libretti,
 * così ogni singola risposta ha la sua immagine. La figura intera resta
 * comunque mostrata sopra il quesito.
 */
function candidateBoxes(box: Box, options: string[]): Map<string, Box> | null {
  const joined = options.join(" ").toLowerCase()
  const ratio = (box.y1 - box.y0) / Math.max(1, box.x1 - box.x0)
  const map = new Map<string, Box>()

  if (/framment/.test(joined)) {
    // Griglia dei frammenti a destra del disegno: K V / W X / Y Z.
    const labels = [
      ["K", "V"],
      ["W", "X"],
      ["Y", "Z"],
    ]
    labels.forEach((row, r) =>
      row.forEach((label, c) => map.set(label, subBox(box, 0.48 + c * 0.26, r / 3, 0.48 + (c + 1) * 0.26, (r + 1) / 3))),
    )
    return map
  }

  if (/(figura|disegno)\s+[a-d]\b/.test(joined)) {
    // Candidate A-D in fila nella parte bassa della figura.
    const bottom = ratio > 0.8 ? 0.34 : ratio > 0.65 ? 0.37 : 0.48
    "ABCD".split("").forEach((label, i) => map.set(label, subBox(box, i / 4, 1 - bottom, (i + 1) / 4, 1)))
    return map
  }

  if (/(diagramma|cubo|numero)\s+[1-4]\b/.test(joined)) {
    if (/diagramma/.test(joined)) {
      // Diagrammi 1-4 in un'unica fila: tutta la figura è divisa in quattro.
      "1234".split("").forEach((label, i) => map.set(label, subBox(box, i / 4, 0, (i + 1) / 4, 1)))
    } else if (/cubo/.test(joined)) {
      // Cubi 1-2-3 in fila sotto la figura piana, cubo 4 sotto il primo.
      map.set("1", subBox(box, 0, 0.5, 1 / 3, 0.78))
      map.set("2", subBox(box, 1 / 3, 0.5, 2 / 3, 0.78))
      map.set("3", subBox(box, 2 / 3, 0.5, 1, 0.78))
      map.set("4", subBox(box, 0, 0.78, 1 / 3, 1))
    } else if (ratio < 0.45) {
      // Serie bassa con candidate 1-2 sopra e 3-4 sotto.
      map.set("1", subBox(box, 0, 0.55, 0.5, 0.78))
      map.set("2", subBox(box, 0.5, 0.55, 1, 0.78))
      map.set("3", subBox(box, 0, 0.78, 0.5, 1))
      map.set("4", subBox(box, 0.5, 0.78, 1, 1))
    } else {
      // Candidate 1-4 in fila nella parte bassa.
      "1234".split("").forEach((label, i) => map.set(label, subBox(box, i / 4, 0.54, (i + 1) / 4, 1)))
    }
    return map
  }

  return null
}

/** Etichette candidate citate da una risposta (una, o due per le coppie). */
function optionLabels(option: string): string[] {
  const text = option.toLowerCase()
  const labels: string[] = []
  for (const m of text.matchAll(/framment[oi]\s+([kvwxyz])\b/g)) labels.push(m[1].toUpperCase())
  if (labels.length) return labels
  for (const m of text.matchAll(/(?:figura|disegno)\s+([a-d])\b/g)) labels.push(m[1].toUpperCase())
  if (labels.length) return labels
  for (const m of text.matchAll(/(?:diagramma|cubo|numero)\s+([1-4])\b/g)) labels.push(m[1])
  return labels
}

async function captureOptionImages(
  doc: PDFDocumentProxy,
  page: number,
  box: Box,
  options: string[],
): Promise<(string | null)[] | undefined> {
  const boxes = candidateBoxes(box, options)
  if (!boxes) return undefined
  const perOption = options.map(optionLabels)
  if (perOption.some((labels) => !labels.length || labels.some((l) => !boxes.has(l)))) return undefined
  const labels = [...boxes.keys()]
  const crops = await renderRegion(
    doc,
    page,
    labels.map((l) => boxes.get(l)!),
    { pad: 2, maxWidth: 700, trim: true },
  )
  const byLabel = new Map(labels.map((l, i) => [l, crops[i]]))
  const out: (string | null)[] = []
  for (const optionLabelList of perOption) {
    out.push(await stitchImages(optionLabelList.map((l) => byLabel.get(l)!).filter(Boolean)))
  }
  return out.some(Boolean) ? out : undefined
}

/**
 * Copia la figura di un quesito dal PDF.
 * Priorità: 1) immagini incorporate nella riga del quesito (deterministico,
 * include le figure delle opzioni e mantiene la disposizione originale);
 * 2) riquadro indicato dall'AI; 3) ritaglio dell'intera riga (figure
 * vettoriali o tabelle disegnate, che non sono immagini incorporate).
 * Il QR code nella colonna di sinistra non viene mai incluso.
 */
export async function captureQuestionImage(
  doc: PDFDocumentProxy,
  page: number,
  opts: { local?: LocalQuestion; aiFigura?: number[] | null; text: string; options: string[] },
): Promise<CapturedImage> {
  const local = opts.local
  const visual = needsVisual(opts.text, opts.options) || !!opts.aiFigura || !!local?.figures.length

  if (local?.figures.length) {
    const pdfPage = await doc.getPage(local.page)
    const [vx0, , vx1] = pdfPage.view
    const pageW = vx1 - vx0
    // Le colonne delle risposte stanno a destra della colonna del quesito:
    // una figura separata in ogni colonna è l'immagine di quella risposta.
    const stemFigures = local.figures.filter((f) => (f.x0 + f.x1) / 2 < vx0 + pageW * 0.395)
    const optionFigures = local.figures
      .filter((f) => (f.x0 + f.x1) / 2 >= vx0 + pageW * 0.395)
      .sort((a, b) => a.x0 - b.x0)

    if (optionFigures.length === opts.options.length && optionFigures.length >= 2) {
      const image = stemFigures.length
        ? (await renderRegion(doc, local.page, [unionBox(stemFigures)], { pad: 6, maxWidth: 900 }))[0]
        : undefined
      const optionImages = (await renderRegion(doc, local.page, optionFigures, { pad: 6, maxWidth: 900, trim: true })).map(
        (src) => src ?? null,
      )
      return {
        image,
        images: image ? [image] : undefined,
        optionImages,
        imageMissing: false,
        via: "pdf",
      }
    }

    const box = unionBox(local.figures)
    const [image] = await renderRegion(doc, local.page, [box], { pad: 6 })
    // Figura unica con candidate etichettate: ritaglia anche la singola risposta.
    const optionImages =
      local.figures.length === 1 ? await captureOptionImages(doc, local.page, box, opts.options) : undefined
    return { image, images: image ? [image] : undefined, optionImages, imageMissing: false, via: "pdf" }
  }

  if (opts.aiFigura) {
    try {
      const box = await normalizedToBox(doc, page, opts.aiFigura)
      if (box) {
        // Mai includere la colonna dei QR code, anche se l'AI la inquadra.
        const pdfPage = await doc.getPage(page)
        const [vx0, , vx1] = pdfPage.view
        box.x0 = Math.max(box.x0, vx0 + (vx1 - vx0) * 0.095)
        if (box.x1 > box.x0 && box.y1 > box.y0) {
          const [image] = await renderRegion(doc, page, [box], { pad: 6 })
          if (image) return { image, images: [image], imageMissing: false, via: "ai" }
        }
      }
    } catch {
      // Si ripiega sul ritaglio della riga qui sotto.
    }
  }

  if (visual && local?.band) {
    const [image] = await renderRegion(doc, local.page, [await bandBox(doc, local.page, local.band)], {
      pad: 2,
      maxWidth: 1400,
    })
    return { image, images: image ? [image] : undefined, imageMissing: !image, via: "riga" }
  }

  return { imageMissing: visual }
}

export interface AttachPdfImagesResult {
  questions: Question[]
  /** Quesiti a cui è stata copiata una figura dal PDF. */
  withFigure: number
  /** Immagini di singole risposte copiate/ritagliate dal PDF. */
  optionFigureCount: number
  /** Codici dei quesiti visivi senza figura trovata. */
  missingFigure: string[]
  /** Numeri del JSON non trovati nel PDF. */
  unmatched: number[]
  warnings: string[]
}

/**
 * Flusso veloce senza Gemini: il JSON arriva da un'AI esterna (testo,
 * risposte, soluzione) e le figure vengono copiate localmente dal PDF
 * originale, abbinando ogni quesito al suo numero/codice (es. U02N74 -> 74).
 * Il codice viene ricavato dal nome del PDF se il JSON non lo contiene.
 */
export async function attachPdfImages(
  questions: Question[],
  file: File,
  existingDoc?: PDFDocumentProxy,
): Promise<AttachPdfImagesResult> {
  const doc = existingDoc ?? (await loadPdf(await file.arrayBuffer()))
  const fromFileName = inferPdfFileCode(file.name)
  const role = fromFileName.role ?? "M"
  const pdfNum = fromFileName.pdfNumber ?? 1

  const localByNumber = new Map<number, LocalQuestion>()
  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    try {
      const res = await parsePage(doc, pageNum)
      for (const lq of res.questions) {
        if (!localByNumber.has(lq.number)) localByNumber.set(lq.number, lq)
      }
    } catch {
      // Pagina non leggibile in locale: i suoi quesiti risulteranno senza figura.
    }
  }

  const warnings: string[] = []
  const missingFigure: string[] = []
  const unmatched: number[] = []
  let withFigure = 0
  let optionFigureCount = 0

  const out: Question[] = []
  for (const q of questions) {
    const parsed = q.code ? parseQuestionCode(q.code) : null
    const number = q.number ?? parsed?.questionNumber
    const code = q.code ?? (number ? formatQuestionCode(role, pdfNum, number) : undefined)
    if (parsed && fromFileName.role && (parsed.role !== role || parsed.pdfNumber !== pdfNum)) {
      warnings.push(
        `${q.code}: il codice non corrisponde al nome del PDF (${file.name} -> ${role}${String(pdfNum).padStart(2, "0")}); abbino comunque per numero.`,
      )
    }
    const local = number ? localByNumber.get(number) : undefined
    if (number && !local) unmatched.push(number)

    const options = normalizeOptions(q.options)
    let captured: CapturedImage = { imageMissing: false }
    if (local) {
      try {
        captured = await captureQuestionImage(doc, local.page, { local, text: q.text, options })
      } catch (e) {
        warnings.push(`${code ?? number}: copia figura fallita (${e instanceof Error ? e.message : String(e)})`)
        captured = { imageMissing: needsVisual(q.text, options) }
      }
    } else if (needsVisual(q.text, options)) {
      captured = { imageMissing: true }
    }

    const image = captured.image ?? q.image
    const images = captured.images?.length ? captured.images : q.images
    const optionImages = captured.optionImages?.some(Boolean) ? captured.optionImages : q.optionImages
    optionFigureCount += optionImages?.filter(Boolean).length ?? 0
    if (image || optionImages?.some(Boolean)) withFigure++
    else if (captured.imageMissing) missingFigure.push(code ?? String(number ?? "?"))

    const qrId = q.qrId ?? (local ? await qrIdOf(doc, local) : undefined)
    const withQr: Question = { ...q, code, number, qrId }
    out.push({
      ...(withQr.correctIndex >= 0 ? withQr : applyKnownSolution(withQr)),
      id: code ? `q-${code.toLowerCase()}` : q.id,
      options,
      image,
      images,
      optionImages,
      imageMissing: image || optionImages?.some(Boolean) ? false : captured.imageMissing,
      page: local?.page ?? q.page,
      band: local?.band ?? q.band,
      sourcePdf: file.name,
      sourceName: q.sourceName ?? file.name.replace(/\.pdf$/i, ""),
    })
  }

  return { questions: out, withFigure, optionFigureCount, missingFigure, unmatched, warnings }
}

export interface ApiFailure {
  error: string
  raw?: unknown
  status: number
  retryAfterSec?: number
}

async function callApi<T>(url: string, init: RequestInit): Promise<{ ok: true; data: T } | { ok: false; fail: ApiFailure }> {
  let res: Response
  try {
    res = await fetch(url, init)
  } catch (e) {
    return { ok: false, fail: { error: "Rete non raggiungibile.", raw: String(e), status: 0 } }
  }
  const text = await res.text()
  let body: unknown = text
  try {
    body = JSON.parse(text)
  } catch {}
  if (res.ok && body && typeof body === "object") return { ok: true, data: body as T }
  const b = (typeof body === "object" && body ? body : {}) as Partial<ApiFailure>
  return {
    ok: false,
    fail: {
      error: b.error ?? `Errore HTTP ${res.status}${res.status === 504 ? " (timeout del server: riduci le pagine per blocco)" : ""}`,
      raw: b.raw ?? body,
      status: res.status,
      retryAfterSec: b.retryAfterSec,
    },
  }
}

async function withRetry<T>(
  jobId: string,
  stepId: string,
  label: string,
  settings: AiSettings,
  fn: () => ReturnType<typeof callApi<T>>,
) {
  for (let attempt = 0; ; attempt++) {
    const r = await fn()
    if (r.ok) return r
    const retryable =
      (r.fail.status === 429 && !/GIORNALIERA/.test(r.fail.error)) || r.fail.status === 503 || r.fail.status === 0
    if (!retryable || attempt >= settings.maxRetries || getJob(jobId)?.cancelled) return r
    const wait = Math.min(90, r.fail.retryAfterSec ?? 10 * (attempt + 1))
    appendLog(jobId, "warn", `${label}: ${r.fail.error} (HTTP ${r.fail.status}). Nuovo tentativo tra ${wait}s`, r.fail.raw)
    upsertStep(jobId, {
      id: stepId,
      label,
      status: "in-corso",
      message: `${r.fail.error} Nuovo tentativo tra ${wait}s (${attempt + 1}/${settings.maxRetries})`,
      raw: r.fail.raw,
    })
    await sleep(wait * 1000)
  }
}

export async function createSimulation(
  file: File,
  name: string,
  method: Simulation["method"],
  dedicated = false,
  role?: Simulation["role"],
  pdfIndex?: number,
  skipStart = 2,
  skipEnd = 2,
  skipCustom = "",
) {
  const data = await file.arrayBuffer()
  const doc = await loadPdf(data)
  const fromFileName = inferPdfFileCode(file.name)
  const inferredNum = pdfIndex ?? fromFileName.pdfNumber ?? inferPdfNumber(name.trim() || file.name)
  const sim: Simulation = {
    id: `sim-${uid()}`,
    name: name.trim() || file.name.replace(/\.pdf$/i, ""),
    fileName: file.name,
    role: role ?? fromFileName.role ?? "M",
    pdfIndex: inferredNum,
    pageCount: doc.numPages,
    skipStart,
    skipEnd,
    skipCustom,
    createdAt: Date.now(),
    method,
    dedicated,
  }
  await savePdf(sim.id, file)
  await updateSimulations((prev) => [sim, ...prev])
  return { sim, doc, data }
}

async function openSimPdf(simId: string) {
  const blob = await getPdf(simId)
  if (!blob) throw new Error("PDF della simulazione non trovato sul dispositivo.")
  const data = await blob.arrayBuffer()
  return { data, doc: await loadPdf(data) }
}

export async function runLocalExtraction(sim: Simulation, existingDoc?: PDFDocumentProxy) {
  const job = createJob({ kind: "locale", title: `Scansione locale · ${sim.name}`, simulationId: sim.id, total: sim.pageCount })
  const doc = existingDoc ?? (await openSimPdf(sim.id)).doc
  const found: Question[] = []
  let scannedPages = 0
  const batchTs = Date.now()
  const batchId = `batch-${batchTs}`
  const pdfNum = sim.pdfIndex ?? inferPdfNumber(sim.fileName || sim.name)

  const excluded = parseExcludedPages(doc.numPages, sim.skipStart ?? 2, sim.skipEnd ?? 2, sim.skipCustom ?? "")

  for (let p = 1; p <= doc.numPages; p++) {
    if (getJob(job.id)?.cancelled) break
    if (excluded.has(p)) {
      appendLog(job.id, "info", `Pagina ${p} saltata (esclusa da configurazione)`)
      patchJob(job.id, { done: p })
      continue
    }

    const stepId = `p${p}`
    upsertStep(job.id, { id: stepId, label: `Pagina ${p}`, status: "in-corso" })
    try {
      const res = await parsePage(doc, p)
      if (res.scanned) scannedPages++
      for (const lq of res.questions) {
        const options = normalizeOptions(lq.options)
        // Una figura problematica non deve far perdere gli altri quesiti della pagina.
        const captured: CapturedImage = await captureQuestionImage(doc, p, { local: lq, text: lq.text, options }).catch(() => ({
          imageMissing: needsVisual(lq.text, options),
        }))
        const qrId = await qrIdOf(doc, lq).catch(() => undefined)
        const code = formatQuestionCode(sim.role ?? "M", pdfNum, lq.number)
        found.push({
          id: `q-${code.toLowerCase()}`,
          code,
          qrId,
          batchId,
          subject: "logica",
          difficulty: "facile",
          text: lq.text,
          options,
          correctIndex: -1,
          image: captured.image,
          images: captured.images,
          optionImages: captured.optionImages,
          imageMissing: captured.imageMissing,
          simulationId: sim.id,
          number: lq.number,
          page: p,
          band: lq.band,
          source: "locale",
          sourcePdf: sim.fileName,
          sourceName: sim.name,
          createdAt: batchTs,
          updatedAt: Date.now(),
        })
      }
      const warn = res.questions.filter((q) => q.warnings.length)
      upsertStep(job.id, {
        id: stepId,
        label: `Pagina ${p}`,
        status: res.scanned ? "avviso" : warn.length ? "avviso" : "fatto",
        count: res.questions.length,
        message: res.scanned
          ? "Pagina scansionata (senza testo): usa l'estrazione AI"
          : warn.length
            ? `${warn.length} domande da controllare`
            : undefined,
        raw: res.questions.map((q) => ({ n: q.number, testo: q.text, risposte: q.options, avvisi: q.warnings })),
      })
    } catch (e) {
      upsertStep(job.id, { id: stepId, label: `Pagina ${p}`, status: "errore", message: "Lettura pagina fallita", raw: String(e) })
    }
    patchJob(job.id, { done: p })
  }

  const byNumber = new Map<number, Question>()
  for (const q of found) if (q.number && !byNumber.has(q.number)) byNumber.set(q.number, q)
  const unique = [...byNumber.values()].sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
  const subjects = classifySequence(unique)
  unique.forEach((q, i) => {
    // Libretto completo da 100: materie a blocchi ufficiali, non a parole chiave.
    const byBlock = unique.length >= 90 && q.number ? subjectByOfficialBlock(q.number, q.code?.[0]) : null
    q.subject = byBlock ?? subjects[i]
    // Soluzione incorporata nel simulatore (se il libretto è già stato risolto):
    // risposta corretta, difficoltà, argomento e spiegazione senza JSON.
    Object.assign(q, applyKnownSolution(q))
  })
  found.length = 0
  found.push(...unique)
  await mergeIntoSimulation(sim.id, found)
  addSummary(job.id, found, scannedPages)
  patchJob(job.id, { running: false })
  return found
}

function addSummary(jobId: string, qs: Question[], scannedPages = 0) {
  const nums = qs.map((q) => q.number ?? 0).filter(Boolean).sort((a, b) => a - b)
  const missing: number[] = []
  for (let n = 1; n <= (nums.at(-1) ?? 0); n++) if (!nums.includes(n)) missing.push(n)
  upsertStep(jobId, {
    id: "summary",
    label: "Riepilogo",
    status: missing.length || scannedPages ? "avviso" : "fatto",
    count: qs.length,
    message: [
      `${qs.length} domande`,
      missing.length ? `numeri mancanti: ${missing.slice(0, 15).join(", ")}${missing.length > 15 ? "..." : ""}` : "",
      scannedPages ? `${scannedPages} pagine senza testo` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  })
}

async function mergeIntoSimulation(simId: string, incoming: Question[]) {
  await updateQuestions((prev) => {
    const map = new Map(prev.map((q) => [q.id, q]))
    for (const q of incoming) {
      const old = map.get(q.id)
      if (!old) map.set(q.id, q)
      else if (old.source === "manuale" || old.edited) {
        // Testo/soluzione già importati o corretti a mano non si toccano,
        // ma figure e immagini delle singole risposte vanno aggiornate.
        map.set(q.id, {
          ...old,
          image: q.image ?? old.image,
          images: q.images?.length ? q.images : old.images,
          optionImages: q.optionImages?.some(Boolean) ? q.optionImages : old.optionImages,
          imageMissing: q.image || q.optionImages?.some(Boolean) ? false : old.imageMissing,
          page: old.page ?? q.page,
          band: old.band ?? q.band,
          sourcePdf: old.sourcePdf ?? q.sourcePdf,
          simulationId: old.simulationId ?? q.simulationId,
          correctIndex: old.correctIndex >= 0 ? old.correctIndex : q.correctIndex,
          subject: q.correctIndex >= 0 ? q.subject : old.subject,
          difficulty: q.correctIndex >= 0 ? q.difficulty : old.difficulty,
          topic: old.topic ?? q.topic,
          explanation: old.explanation ?? q.explanation,
        })
      }
      else
        map.set(q.id, {
          ...old,
          ...q,
          code: q.code ?? old.code,
          correctIndex: q.correctIndex >= 0 ? q.correctIndex : old.correctIndex,
          explanation: q.explanation ?? old.explanation,
          image: q.image ?? old.image,
          images: q.images?.length ? q.images : old.images,
          optionImages: q.optionImages?.some(Boolean) ? q.optionImages : old.optionImages,
          imageMissing: q.image || q.images?.length ? false : (q.imageMissing ?? old.imageMissing),
          createdAt: old.createdAt ?? q.createdAt,
          topic: q.topic ?? old.topic,
        })
    }
    return [...map.values()]
  })
}

interface ExtractedRaw {
  numero: number
  pagina: number
  domanda: string
  risposte: string[]
  corretta: string
  materia: SubjectId
  difficolta: "facile" | "difficile"
  argomento?: string | null
  spiegazione?: string | null
  figura: number[] | null
  /** Quesito non convertibile o da controllare: mai inventare, segnalare. */
  avvisi?: string[] | null
}

export async function runAiExtraction(sim: Simulation, settings: AiSettings, onlyChunks?: number[]) {
  const job = createJob({ kind: "ai-estrai", title: `Estrazione AI · ${sim.name}`, simulationId: sim.id, total: 0 })
  appendLog(job.id, "info", `PDF "${sim.fileName}" · ${sim.pageCount} pagine · modello ${settings.model}`)
  let data: ArrayBuffer, doc: PDFDocumentProxy, chunks: Awaited<ReturnType<typeof splitPdf>>["chunks"], activePages: number[]
  try {
    ;({ data, doc } = await openSimPdf(sim.id))
    ;({ chunks, activePages } = await splitPdf(data, {
      size: settings.pagesPerChunk,
      skipStart: sim.skipStart ?? settings.skipStart ?? 2,
      skipEnd: sim.skipEnd ?? settings.skipEnd ?? 2,
      skipCustom: sim.skipCustom ?? settings.skipCustom ?? "",
    }))
  } catch (e) {
    appendLog(job.id, "error", "Impossibile aprire o dividere il PDF", e instanceof Error ? { message: e.message, stack: e.stack } : String(e))
    patchJob(job.id, { running: false })
    return
  }

  appendLog(job.id, "info", `Pagine totali: ${sim.pageCount} · Pagine attive estratte: ${activePages.length}`)
  const targets = onlyChunks ? chunks.filter((c) => onlyChunks.includes(c.index)) : chunks
  patchJob(job.id, { total: targets.length })
  const all: Question[] = []
  const batchTs = Date.now()
  const batchId = `batch-${batchTs}`
  const fromFileName = inferPdfFileCode(sim.fileName)
  const pdfNum = sim.pdfIndex ?? fromFileName.pdfNumber ?? settings.pdfNumber ?? inferPdfNumber(sim.name)
  const role = sim.role ?? fromFileName.role ?? settings.role ?? "M"

  // Lettura locale delle pagine attive: serve a copiare le figure dal PDF in
  // modo deterministico (immagini incorporate nella riga del quesito), senza
  // dipendere dal riquadro stimato dall'AI.
  const localByPageNumber = new Map<string, LocalQuestion>()
  const localByNumber = new Map<number, LocalQuestion>()
  let localFigures = 0
  for (const pageNum of activePages) {
    try {
      const res = await parsePage(doc, pageNum)
      for (const lq of res.questions) {
        localByPageNumber.set(`${pageNum}:${lq.number}`, lq)
        if (!localByNumber.has(lq.number)) localByNumber.set(lq.number, lq)
        if (lq.figures.length) localFigures++
      }
    } catch {
      // Pagina non leggibile in locale: resta il riquadro AI / ritaglio riga.
    }
  }
  appendLog(
    job.id,
    "info",
    `Codice quesiti: ${role}${String(pdfNum).padStart(2, "0")}N01... · figure trovate nel PDF: ${localFigures} quesiti con immagine incorporata`,
  )

  for (const [i, chunk] of targets.entries()) {
    if (getJob(job.id)?.cancelled) break
    const stepId = `c${chunk.index}`
    const label = `Pagine ${chunk.fromPage}${chunk.toPage !== chunk.fromPage ? `–${chunk.toPage}` : ""}`
    upsertStep(job.id, { id: stepId, label, status: "in-corso" })
    appendLog(job.id, "info", `${label}: invio blocco (${(chunk.bytes.byteLength / 1024).toFixed(0)} KB)...`)
    const t0 = Date.now()

    const r = await withRetry<{ questions: ExtractedRaw[]; meta: unknown }>(job.id, stepId, label, settings, () => {
      const form = new FormData()
      form.append("file", new Blob([chunk.bytes as BlobPart], { type: "application/pdf" }), `p${chunk.fromPage}.pdf`)
      form.append("fromPage", String(chunk.fromPage))
      form.append("toPage", String(chunk.toPage))
      form.append("apiKey", settings.apiKey)
      form.append("model", settings.model)
      form.append("prompt", settings.extractPrompt)
      return callApi("/api/ai/extract", { method: "POST", body: form })
    })

    if (!r.ok) {
      upsertStep(job.id, { id: stepId, label, status: "errore", message: r.fail.error, raw: { status: r.fail.status, ...asObj(r.fail.raw) } })
      appendLog(job.id, "error", `${label}: ${r.fail.error} (HTTP ${r.fail.status})`, { status: r.fail.status, ...asObj(r.fail.raw) })
      if (r.fail.status === 401 || /GIORNALIERA|non valida|Modello non trovato/.test(r.fail.error)) {
        appendLog(job.id, "error", "Errore non recuperabile: importazione interrotta.")
        break
      }
    } else {
      appendLog(job.id, "ok", `${label}: risposta in ${((Date.now() - t0) / 1000).toFixed(1)}s, ${r.data.questions.length} domande`, r.data)
      const qs: Question[] = []
      for (const x of r.data.questions) {
        if (!x.domanda?.trim() || x.risposte.length < 2) continue
        const localPageIdx = (Number(x.pagina) || 1) - 1
        const page =
          chunk.pageNumbers && chunk.pageNumbers[localPageIdx] !== undefined
            ? chunk.pageNumbers[localPageIdx]
            : Math.min(chunk.toPage, Math.max(chunk.fromPage, chunk.fromPage + localPageIdx))

        const n = Number(x.numero) || all.length + qs.length + 1
        const code = formatQuestionCode(role, pdfNum, n)
        const options = normalizeOptions(x.risposte)
        const local = localByPageNumber.get(`${page}:${n}`) ?? localByNumber.get(n)
        let captured: CapturedImage = { imageMissing: false }
        try {
          captured = await captureQuestionImage(doc, page, {
            local,
            aiFigura: x.figura,
            text: x.domanda,
            options,
          })
        } catch (e) {
          appendLog(job.id, "warn", `Domanda ${code}: copia figura dal PDF fallita`, String(e))
          captured = { imageMissing: needsVisual(x.domanda, options) }
        }
        if (captured.image) {
          appendLog(job.id, "info", `${code}: figura copiata dal PDF (${captured.via === "pdf" ? "immagine incorporata" : captured.via === "ai" ? "riquadro AI" : "ritaglio riga"})${captured.optionImages?.some(Boolean) ? ` + ${captured.optionImages.filter(Boolean).length} immagini delle singole risposte` : ""}`)
        } else if (captured.imageMissing) {
          appendLog(job.id, "warn", `${code}: cita una figura ma non è stata trovata nel PDF, da controllare a mano`)
        }
        for (const avviso of x.avvisi ?? []) {
          if (avviso?.trim()) appendLog(job.id, "warn", `${code}: ${avviso.trim()}`)
        }

        qs.push({
          id: questionId(sim.id, n),
          code,
          batchId,
          subject: x.materia,
          difficulty: x.difficolta,
          topic: x.argomento?.trim() || undefined,
          text: x.domanda.trim(),
          options,
          correctIndex: letterToIndex(x.corretta),
          explanation: x.spiegazione?.trim() || undefined,
          image: captured.image,
          images: captured.images,
          optionImages: captured.optionImages,
          imageMissing: captured.imageMissing,
          simulationId: sim.id,
          number: n,
          page: local?.page ?? page,
          band: local?.band,
          source: "ai",
          sourcePdf: sim.fileName,
          sourceName: sim.name,
          createdAt: batchTs,
          updatedAt: Date.now(),
        })
      }
      all.push(...qs)
      await mergeIntoSimulation(sim.id, qs)
      upsertStep(job.id, { id: stepId, label, status: qs.length ? "fatto" : "avviso", count: qs.length, message: qs.length ? undefined : "Nessuna domanda trovata", raw: r.data })
    }
    patchJob(job.id, { done: i + 1 })
    if (i < targets.length - 1) await sleep(settings.delayMs)
  }

  addSummary(job.id, all)
  appendLog(
    job.id,
    getJob(job.id)?.cancelled ? "warn" : "ok",
    `${getJob(job.id)?.cancelled ? "Annullato" : "Completato"}: ${all.length} domande salvate.`,
  )
  patchJob(job.id, { running: false })
}

const asObj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : { body: v })

interface SolutionRaw {
  id: string
  corretta: string
  materia: SubjectId
  difficolta: "facile" | "difficile"
  argomento: string
  spiegazione: string
}

export async function runAiSolve(questions: Question[], settings: AiSettings, title: string, simulationId?: string) {
  const size = Math.max(1, settings.solveBlockSize)
  const blocks: Question[][] = []
  for (let i = 0; i < questions.length; i += size) blocks.push(questions.slice(i, i + size))
  const job = createJob({ kind: "ai-risolvi", title, simulationId, total: blocks.length })
  let solved = 0

  for (const [i, block] of blocks.entries()) {
    if (getJob(job.id)?.cancelled) break
    const stepId = `b${i}`
    const nums = block.map((q) => q.code ?? q.number ?? "?")
    const label = `Domande ${nums[0]}–${nums.at(-1)}`
    upsertStep(job.id, { id: stepId, label, status: "in-corso" })

    const r = await withRetry<{ solutions: SolutionRaw[]; meta: unknown }>(job.id, stepId, label, settings, () =>
      callApi("/api/ai/solve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: settings.apiKey,
          model: settings.model,
          prompt: settings.solvePrompt,
          questions: block.map((q) => ({ id: q.id, text: q.text, options: q.options, image: questionImages(q)[0] })),
        }),
      }),
    )

    if (!r.ok) {
      upsertStep(job.id, { id: stepId, label, status: "errore", message: r.fail.error, raw: { status: r.fail.status, ...asObj(r.fail.raw) } })
      if (r.fail.status === 401 || /GIORNALIERA|non valida|Modello non trovato/.test(r.fail.error)) break
    } else {
      const byId = new Map(block.map((q) => [q.id, q]))
      const updates: Question[] = []
      for (const s of r.data.solutions) {
        const q = byId.get(s.id)
        const idx = letterToIndex(s.corretta)
        if (!q || idx < 0 || idx >= q.options.length) continue
        updates.push({
          ...q,
          correctIndex: idx,
          subject: s.materia,
          difficulty: s.difficolta,
          topic: s.argomento,
          explanation: s.spiegazione,
          updatedAt: Date.now(),
        })
      }
      solved += updates.length
      await upsertQuestions(updates)
      const missing = block.length - updates.length
      upsertStep(job.id, {
        id: stepId,
        label,
        status: missing ? "avviso" : "fatto",
        count: updates.length,
        message: missing ? `${missing} senza soluzione valida` : undefined,
        raw: r.data,
      })
    }
    patchJob(job.id, { done: i + 1 })
    if (i < blocks.length - 1) await sleep(settings.delayMs)
  }

  upsertStep(job.id, { id: "summary", label: "Riepilogo", status: solved === questions.length ? "fatto" : "avviso", count: solved, message: `${solved}/${questions.length} risolte` })
  patchJob(job.id, { running: false })
}

export async function deleteSimulation(simId: string, removeQuestions: boolean) {
  await updateSimulations((prev) => prev.filter((s) => s.id !== simId))
  if (removeQuestions) await updateQuestions((prev) => prev.filter((q) => q.simulationId !== simId))
  const { deletePdf } = await import("./storage")
  await deletePdf(simId)
}

export async function downloadSimPdf(sim: Simulation) {
  const blob = await getPdf(sim.id)
  if (!blob) return false
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = sim.fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return true
}

export async function openSimPdfInTab(sim: Simulation, page?: number) {
  const blob = await getPdf(sim.id)
  if (!blob) return false
  const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }))
  window.open(page ? `${url}#page=${page}` : url, "_blank", "noopener")
  return true
}

/**
 * Esporta in JSON con la sintassi concordata (id "q-u02n74", codice/code,
 * materia/subject, difficolta/difficulty, argomento/topic, domanda/text,
 * risposte/options, corretta/correctIndex, spiegazione/explanation,
 * batchId), seguita dai campi extra per figura e provenienza, così il file
 * è ri-importabile senza perdere immagini, pagina e data di aggiunta.
 */
export function exportJson(qs: Question[], fileName: string) {
  const payload = {
    app: "Simulatore GdF",
    exportedAt: new Date().toISOString(),
    count: qs.length,
    questions: qs.map((q) => {
      const code = q.code ? (normalizeQuestionCode(q.code) ?? q.code) : null
      const images = questionImages(q)
      return {
        id: code ? `q-${code.toLowerCase()}` : q.id,
        codice: code,
        code,
        materia: q.subject,
        subject: q.subject,
        difficolta: q.difficulty,
        difficulty: q.difficulty,
        argomento: q.topic ?? null,
        topic: q.topic ?? null,
        domanda: q.text,
        text: q.text,
        risposte: q.options,
        options: q.options,
        corretta:
          q.correctIndex >= 0 && q.correctIndex < q.options.length
            ? String.fromCharCode(65 + q.correctIndex)
            : null,
        correctIndex: q.correctIndex,
        spiegazione: q.explanation ?? null,
        explanation: q.explanation ?? null,
        batchId: q.batchId ?? null,
        immagine: images[0] ?? null,
        image: images[0] ?? null,
        immagini: images,
        images,
        immaginiRisposte: q.options.map((_, i) => q.optionImages?.[i] ?? null),
        optionImages: q.options.map((_, i) => q.optionImages?.[i] ?? null),
        numero: q.number ?? null,
        number: q.number ?? null,
        pagina: q.page ?? null,
        page: q.page ?? null,
        qrId: q.qrId ?? null,
        sourcePdf: q.sourcePdf ?? null,
        sourceName: q.sourceName ?? null,
        createdAt: q.createdAt ? new Date(q.createdAt).toISOString() : null,
      }
    }),
  }
  const jsonStr = JSON.stringify(payload, null, 2)
  const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  const safeName = fileName.replace(/[^\w.-]+/g, "_")
  a.download = safeName.endsWith(".json") ? safeName : `${safeName}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}