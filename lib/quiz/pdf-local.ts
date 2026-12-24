import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist"

export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface LocalQuestion {
  number: number
  page: number
  text: string
  options: string[]
  band: { top: number; bottom: number }
  figures: Box[]
  /** Riquadro del QR code del quesito, se presente. */
  qrBox?: Box
  warnings: string[]
}

export interface LocalPageResult {
  page: number
  questions: LocalQuestion[]
  textItems: number
  scanned: boolean
}

interface Item {
  str: string
  x: number
  y: number
  w: number
  h: number
}

const NUMBER_RE = /^\s*(\d{1,3})\s*[).]\s*([\s\S]*)$/
const OPTION_RE = /^\s*([a-eA-E])\s*\)\s*([\s\S]*)$/
const INLINE_OPTION_SPLIT = /\s+(?=[a-eA-E]\)\s)/
const HEADER_RE = /LIBRETTO\s+TIPO|^Pagina\s+\d+\s+di\s+\d+$|^\d+\s*\/\s*\d+$/i
/**
 * Quesiti che non si possono svolgere senza vedere il libretto: figure,
 * tabelle, cubi, frammenti, proporzioni tra figure, gruppi di elementi,
 * serie di simboli, diagrammi insiemistici, ecc. (es. libretto2U n. 74,
 * 77, 79, 80, 82, 90-100). In questi casi la figura va copiata dal PDF.
 */
const FIGURE_HINT_RE =
  /\b(figur[ae]|tabell[ae]|grafic[oi]|immagin[ei]|schema|disegn[oi]|diagramm[ai]|osservand[oa]|cubo|framment[oi]|proporzione|a lato|gruppo [ab]\b|elementi mancano|insiemistic\w*|clessidre|sveglie|teste (bianche|nere)|nuvolette|cuore e della stella|punti interrogativi|completa la proporzione|integra la serie|elemento mancante|abbinate|analogia|matrice|simbol[oi]|sequenza di (figure|simboli|elementi)|serie di (figure|simboli|elementi))\b/i

export function needsVisual(text: string, options: string[] = []): boolean {
  if (FIGURE_HINT_RE.test(text)) return true
  // Risposte vuote o ridotte alla sola lettera: le opzioni sono figure.
  const meaningful = options.filter((o) => o.trim().length > 2)
  return options.length >= 2 && meaningful.length < options.length
}

export async function loadPdf(data: ArrayBuffer | Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist")
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"
  const bytes = data instanceof Uint8Array ? data.slice() : new Uint8Array(data.slice(0))
  return pdfjs.getDocument({ data: bytes }).promise
}

function joinText(items: Item[]) {
  const sorted = [...items].sort((a, b) => (Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x))
  let out = ""
  for (const it of sorted) {
    const s = it.str.replace(/\s+/g, " ").trim()
    if (!s) continue
    if (!out) out = s
    else if (/[-‐]$/.test(out) && /^[a-zàèéìòù]/.test(s)) out = out.slice(0, -1) + s
    else if (/[-‐/(]$/.test(out)) out += s
    else out += ` ${s}`
  }
  return out.replace(/\s+([,.;:?!)])/g, "$1").trim()
}

/** Splits items holding several "a) ... b) ..." chunks into separate virtual items. */
function expandItems(raw: Item[]): Item[] {
  const out: Item[] = []
  for (const it of raw) {
    const parts = it.str.split(INLINE_OPTION_SPLIT)
    if (parts.length < 2) {
      out.push(it)
      continue
    }
    let offset = 0
    const charW = it.w / Math.max(1, it.str.length)
    for (const p of parts) {
      const idx = it.str.indexOf(p, offset)
      out.push({ ...it, str: p, x: it.x + idx * charW, w: p.length * charW })
      offset = idx + p.length
    }
  }
  return out
}

type Matrix = [number, number, number, number, number, number]
const mul = (m: Matrix, c: Matrix): Matrix => [
  m[0] * c[0] + m[1] * c[2],
  m[0] * c[1] + m[1] * c[3],
  m[2] * c[0] + m[3] * c[2],
  m[2] * c[1] + m[3] * c[3],
  m[4] * c[0] + m[5] * c[2] + c[4],
  m[4] * c[1] + m[5] * c[3] + c[5],
]

/**
 * Geometria logica della pagina (come la si vede): alcuni libretti sono
 * file verticali con contenuto ruotato di 90°. Tutte le coordinate interne
 * (testo, figure, bande) sono in questo sistema, con y verso l'alto.
 */
export function pageGeometry(page: PDFPageProxy) {
  const vp = page.getViewport({ scale: 1 })
  const toLogical = (x: number, y: number): [number, number] => {
    const t = vp.transform
    const vx = x * t[0] + y * t[2] + t[4]
    const vy = x * t[1] + y * t[3] + t[5]
    return [vx, vp.height - vy]
  }
  return { width: vp.width, height: vp.height, toLogical }
}

async function findImages(page: PDFPageProxy): Promise<Box[]> {
  const pdfjs = await import("pdfjs-dist")
  const OPS = pdfjs.OPS
  const ops = await page.getOperatorList()
  const boxes: Box[] = []
  let ctm: Matrix = [1, 0, 0, 1, 0, 0]
  const stack: Matrix[] = []
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i]
    const args = ops.argsArray[i] as unknown[]
    if (fn === OPS.save) stack.push(ctm)
    else if (fn === OPS.restore) ctm = stack.pop() ?? ctm
    else if (fn === OPS.transform) ctm = mul(args as Matrix, ctm)
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm)
      const m = args?.[0]
      if (Array.isArray(m) && m.length === 6) ctm = mul(m as Matrix, ctm)
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm
    else if (
      fn === OPS.paintImageXObject ||
      fn === OPS.paintInlineImageXObject ||
      fn === OPS.paintImageMaskXObject ||
      fn === OPS.paintImageXObjectRepeat
    ) {
      const geo = pageGeometry(page)
      const pts = [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ].map(([x, y]) => geo.toLogical(x * ctm[0] + y * ctm[2] + ctm[4], x * ctm[1] + y * ctm[3] + ctm[5]))
      const xs = pts.map((p) => p[0])
      const ys = pts.map((p) => p[1])
      boxes.push({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) })
    }
  }
  return boxes
}

export async function parsePage(doc: PDFDocumentProxy, pageNum: number): Promise<LocalPageResult> {
  const page = await doc.getPage(pageNum)
  const geo = pageGeometry(page)
  const vx0 = 0
  const vy0 = 0
  const vy1 = geo.height
  const W = geo.width
  const H = geo.height
  const tc = await page.getTextContent()

  const rawItems: Item[] = []
  for (const it of tc.items) {
    if (!("str" in it) || !it.str.trim()) continue
    const [lx, ly] = geo.toLogical(it.transform[4], it.transform[5])
    const item = { str: it.str, x: lx, y: ly, w: it.width, h: it.height || 8 }
    if (HEADER_RE.test(item.str.trim())) continue
    if (item.y > vy1 - H * 0.04 || item.y < vy0 + H * 0.03) continue
    rawItems.push(item)
  }

  const images = await findImages(page).catch(() => [] as Box[])
  const scanned = rawItems.length < 5 || images.some((b) => b.x1 - b.x0 > W * 0.85 && b.y1 - b.y0 > H * 0.85)

  // Question markers: "N)" either alone or followed by text, in the left part of the page.
  const markers: (Item & { num: number })[] = []
  const items: Item[] = []
  for (const it of expandItems(rawItems)) {
    const m = it.x < vx0 + W * 0.4 ? NUMBER_RE.exec(it.str) : null
    if (m && Number(m[1]) > 0) {
      markers.push({ ...it, num: Number(m[1]) })
      if (m[2].trim()) {
        const charW = it.w / Math.max(1, it.str.length)
        const cut = it.str.length - m[2].length
        items.push({ ...it, str: m[2], x: it.x + cut * charW, w: m[2].length * charW })
      }
    } else items.push(it)
  }

  // Keep only markers aligned on the dominant left column (ignores "1)" inside text).
  const xs = markers.map((m) => Math.round(m.x / 10) * 10)
  const freq = new Map<number, number>()
  for (const x of xs) freq.set(x, (freq.get(x) ?? 0) + 1)
  const colX = [...freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  const qMarkers = markers
    .filter((m) => colX === undefined || Math.abs(m.x - colX) <= 15)
    .sort((a, b) => b.y - a.y)
  for (const m of markers) if (!qMarkers.includes(m)) items.push(m)

  const marginX = qMarkers.length ? Math.min(...qMarkers.map((m) => m.x)) : vx0 + W * 0.05
  // QR code: immagini quadrate nella colonna di sinistra.
  const qrBoxes = images.filter((b) => {
    const w = b.x1 - b.x0
    const h = b.y1 - b.y0
    return b.x0 < vx0 + W * 0.12 && Math.abs(w - h) < w * 0.15 && w >= 12 && w < W * 0.09
  })
  const figures = images.filter((b) => {
    const w = b.x1 - b.x0
    const h = b.y1 - b.y0
    if (w < 12 || h < 12) return false
    if (w > W * 0.85 && h > H * 0.85) return false
    // I QR code stanno nella colonna di sinistra, prima del numero del
    // quesito: non sono figure e non vanno mai copiati nel quesito.
    if (b.x1 <= marginX + 5) return false
    if (b.x0 < vx0 + W * 0.12 && Math.abs(w - h) < w * 0.15 && w < W * 0.09) return false
    return true
  })

  const questions: LocalQuestion[] = qMarkers.map((mk, i) => {
    const next = qMarkers[i + 1]
    const top = mk.y + mk.h * 1.3
    const bottom = next ? next.y + next.h * 1.1 : vy0 + H * 0.03
    const inBand = items.filter((it) => it.y <= top && it.y > bottom - 0.01)

    const starts: (Item & { letter: number; rest: string })[] = []
    const plain: Item[] = []
    for (const it of inBand) {
      const m = OPTION_RE.exec(it.str)
      if (m) {
        const letter = m[1].toLowerCase().charCodeAt(0) - 97
        const charW = it.w / Math.max(1, it.str.length)
        const cut = it.str.length - m[2].length
        starts.push({ ...it, letter, rest: m[2], x: it.x })
        if (m[2].trim()) {
          plain.push({ ...it, str: m[2], x: it.x + cut * charW + 0.01, w: m[2].length * charW })
          ;(plain[plain.length - 1] as Item & { owner?: number }).owner = starts.length - 1
        }
      } else plain.push(it)
    }

    // One start per letter, first in reading order.
    const seen = new Set<number>()
    const optStarts = starts
      .sort((a, b) => (Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x))
      .filter((s) => (seen.has(s.letter) ? false : (seen.add(s.letter), true)))

    const groups: Item[][] = optStarts.map(() => [])
    const qText: Item[] = []
    for (const it of plain) {
      const cands = optStarts
        .map((s, idx) => ({ s, idx }))
        .filter(({ s }) => s.y >= it.y - 1.5 && s.x <= it.x + 2)
      if (!cands.length) {
        qText.push(it)
        continue
      }
      const maxX = Math.max(...cands.map((c) => c.s.x))
      const best = cands.filter((c) => Math.abs(c.s.x - maxX) <= 3).sort((a, b) => a.s.y - b.s.y)[0]
      groups[best.idx].push(it)
    }

    const order = optStarts.map((s, idx) => ({ letter: s.letter, idx })).sort((a, b) => a.letter - b.letter)
    const options = order.map((o) => joinText(groups[o.idx]))
    const text = joinText(qText)

    const qFigures = figures
      .filter((f) => {
        // Assegna la figura alla riga con cui si sovrappone di più in
        // verticale: le figure alte (tabelle, cubi) possono superare il
        // centro della riga senza appartenere al quesito successivo.
        const overlap = Math.min(f.y1, top) - Math.max(f.y0, bottom)
        return overlap > Math.min(f.y1 - f.y0, top - bottom) * 0.35
      })
      .sort((a, b) => a.x0 - b.x0 || b.y1 - a.y1)

    const warnings: string[] = []
    if (options.length < 2) warnings.push("Risposte non trovate")
    else if (order.some((o, k) => o.letter !== k)) warnings.push("Lettere delle risposte non consecutive")
    if (options.some((o) => !o)) warnings.push("Una risposta è vuota")
    if (!text) warnings.push("Testo domanda vuoto")
    if (!qFigures.length && needsVisual(text, options))
      warnings.push("Cita una figura/tabella ma nessuna immagine trovata")

    const qrBox = qrBoxes
      .filter((b) => Math.min(b.y1, top) - Math.max(b.y0, bottom) > (b.y1 - b.y0) * 0.4)
      .sort((a, b) => b.y1 - a.y1)[0]
    return { number: mk.num, page: pageNum, text, options, band: { top, bottom }, figures: qFigures, qrBox, warnings }
  })

  page.cleanup()
  return { page: pageNum, questions, textItems: rawItems.length, scanned }
}

/** Renders a region of a page (PDF points) to a JPEG data URL. Browser only. */
export async function renderRegion(
  doc: PDFDocumentProxy,
  pageNum: number,
  regions: Box[],
  { scale = 2.5, pad = 4, maxWidth = 1100, trim = false } = {},
): Promise<string[]> {
  const page = await doc.getPage(pageNum)
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement("canvas")
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  const ctx = canvas.getContext("2d")!
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvasContext: ctx, viewport, canvas }).promise
  const geo = pageGeometry(page)
  const vx0 = 0
  const vy1 = geo.height
  const out = regions.map((r) => {
    const x = Math.max(0, (r.x0 - pad - vx0) * scale)
    const y = Math.max(0, (vy1 - r.y1 - pad) * scale)
    const w = Math.min(canvas.width - x, (r.x1 - r.x0 + pad * 2) * scale)
    const h = Math.min(canvas.height - y, (r.y1 - r.y0 + pad * 2) * scale)
    const ratio = Math.min(1, maxWidth / w)
    const crop = document.createElement("canvas")
    crop.width = Math.max(1, Math.round(w * ratio))
    crop.height = Math.max(1, Math.round(h * ratio))
    const cropCtx = crop.getContext("2d")!
    cropCtx.fillStyle = "#fff"
    cropCtx.fillRect(0, 0, crop.width, crop.height)
    cropCtx.drawImage(canvas, x, y, w, h, 0, 0, crop.width, crop.height)
    if (!trim) return crop.toDataURL("image/jpeg", 0.85)
    // Ritaglio dei bordi bianchi: nelle celle delle risposte la figura sta
    // spesso solo in alto e il resto è vuoto (es. libretto2U n. 74).
    const data = cropCtx.getImageData(0, 0, crop.width, crop.height).data
    let minX = crop.width
    let minY = crop.height
    let maxX = -1
    let maxY = -1
    // Ignora la cornice esterna: sono i bordi della tabella, non la figura.
    const frameX = Math.max(2, Math.round(crop.width * 0.035))
    const frameY = Math.max(2, Math.round(crop.height * 0.035))
    for (let py = frameY; py < crop.height - frameY; py++) {
      for (let px = frameX; px < crop.width - frameX; px++) {
        const i = (py * crop.width + px) * 4
        if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) {
          if (px < minX) minX = px
          if (px > maxX) maxX = px
          if (py < minY) minY = py
          if (py > maxY) maxY = py
        }
      }
    }
    if (maxX < 0) return crop.toDataURL("image/jpeg", 0.85)
    const margin = 8
    const tx = Math.max(0, minX - margin)
    const ty = Math.max(0, minY - margin)
    const tw = Math.min(crop.width - tx, maxX - minX + 1 + margin * 2)
    const th = Math.min(crop.height - ty, maxY - minY + 1 + margin * 2)
    const trimmed = document.createElement("canvas")
    trimmed.width = tw
    trimmed.height = th
    const trimmedCtx = trimmed.getContext("2d")!
    trimmedCtx.fillStyle = "#fff"
    trimmedCtx.fillRect(0, 0, tw, th)
    trimmedCtx.drawImage(crop, tx, ty, tw, th, 0, 0, tw, th)
    return trimmed.toDataURL("image/jpeg", 0.88)
  })
  page.cleanup()
  return out
}

export function unionBox(boxes: Box[]): Box {
  return {
    x0: Math.min(...boxes.map((b) => b.x0)),
    y0: Math.min(...boxes.map((b) => b.y0)),
    x1: Math.max(...boxes.map((b) => b.x1)),
    y1: Math.max(...boxes.map((b) => b.y1)),
  }
}

/**
 * Ritaglio dell'intera riga del quesito, dal numero alle risposte, senza la
 * colonna dei QR code. Serve per le figure vettoriali/disegnate che non sono
 * immagini incorporate nel PDF e per le opzioni fatte di sole figure.
 */
export async function bandBox(doc: PDFDocumentProxy, pageNum: number, band: { top: number; bottom: number }) {
  const page = await doc.getPage(pageNum)
  const geo = pageGeometry(page)
  const W = geo.width
  return { x0: W * 0.095, x1: W - W * 0.02, y0: band.bottom, y1: band.top } satisfies Box
}

/** Converts a Gemini [ymin, xmin, ymax, xmax] 0-1000 box to PDF points. */
export async function normalizedToBox(doc: PDFDocumentProxy, pageNum: number, b: number[]): Promise<Box | null> {
  if (b.length !== 4 || b.some((n) => !Number.isFinite(n))) return null
  const page = await doc.getPage(pageNum)
  const geo = pageGeometry(page)
  const vx0 = 0
  const vy0 = 0
  const vy1 = geo.height
  const W = geo.width
  const H = geo.height
  const [ymin, xmin, ymax, xmax] = b.map((n) => Math.min(1000, Math.max(0, n)) / 1000)
  if (xmax <= xmin || ymax <= ymin) return null
  return { x0: vx0 + xmin * W, x1: vx0 + xmax * W, y0: vy1 - ymax * H, y1: vy1 - ymin * H }
}

/**
 * Legge il QR code di un quesito (formato "libretto#numero#uuid").
 * L'UUID è la chiave del quesito nella banca dati: nel simulatore serve
 * ad agganciare la soluzione incorporata, anche se il quesito cambia
 * posizione o libretto.
 */
export async function decodeQr(doc: PDFDocumentProxy, pageNum: number, box: Box): Promise<string | null> {
  try {
    const jsQR = (await import("jsqr")).default
    const page = await doc.getPage(pageNum)
    const scale = 6
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement("canvas")
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext("2d")!
    ctx.fillStyle = "#fff"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport, canvas }).promise
    const geo = pageGeometry(page)
    const vx0 = 0
    const vy1 = geo.height
    const pad = 6
    const x = Math.max(0, Math.floor((box.x0 - pad - vx0) * scale))
    const y = Math.max(0, Math.floor((vy1 - box.y1 - pad) * scale))
    const w = Math.min(canvas.width - x, Math.ceil((box.x1 - box.x0 + pad * 2) * scale))
    const h = Math.min(canvas.height - y, Math.ceil((box.y1 - box.y0 + pad * 2) * scale))
    const img = ctx.getImageData(x, y, w, h)
    const code = jsQR(img.data, w, h)
    page.cleanup()
    return code?.data ?? null
  } catch {
    return null
  }
}
