import type { RolePrefix } from "./types"

/**
 * Codice quesito: <lettera><numero PDF a 2 cifre>N<numero quesito a 2 cifre>
 * Esempi: libretto2U.pdf -> U02N01, U02N02, ... U02N100
 *         libretto10A.pdf -> A10N01
 * La lettera è l'ultima lettera del nome del PDF (U, A oppure M) e il numero
 * è quello immediatamente prima di quella lettera, riportato per intero
 * (1 -> 01, 7 -> 07, 10 -> 10). Anche il numero del quesito usa il formato
 * 00 (1 -> 01), senza troncare i numeri da 100 in su.
 */
export function formatQuestionCode(role: RolePrefix = "M", pdfNumber = 1, questionNumber = 1): string {
  const r: RolePrefix = role === "A" || role === "U" ? role : "M"
  const p = Math.max(1, Math.min(99, Math.floor(pdfNumber) || 1))
  const q = Math.max(1, Math.floor(questionNumber) || 1)
  return `${r}${String(p).padStart(2, "0")}N${String(q).padStart(2, "0")}`
}

export function parseQuestionCode(
  code: string,
): { role: RolePrefix; pdfNumber: number; questionNumber: number } | null {
  const match = /^([MAU])(\d{1,2})N(\d+)$/i.exec(code.trim())
  if (!match) return null
  return {
    role: match[1].toUpperCase() as RolePrefix,
    pdfNumber: Number(match[2]),
    questionNumber: Number(match[3]),
  }
}

/** Normalizza un codice esistente (es. "u2n1" -> "U02N01"); null se non valido. */
export function normalizeQuestionCode(code: string | null | undefined): string | null {
  if (!code) return null
  const parsed = parseQuestionCode(code)
  return parsed ? formatQuestionCode(parsed.role, parsed.pdfNumber, parsed.questionNumber) : null
}

/** Prefisso PDF di un codice (es. "U02N74" -> "U02"); null se non valido. */
export function codePrefix(code: string | null | undefined): string | null {
  const parsed = code ? parseQuestionCode(code) : null
  return parsed ? `${parsed.role}${String(parsed.pdfNumber).padStart(2, "0")}` : null
}

export interface PdfFileCode {
  role?: RolePrefix
  pdfNumber?: number
}

/**
 * Ricava lettera e numero dal nome del file.
 * - "libretto2U.pdf"   -> { role: "U", pdfNumber: 2 }
 * - "libretto10A.pdf"  -> { role: "A", pdfNumber: 10 }
 * - "libretto 7 M.pdf" -> { role: "M", pdfNumber: 7 }
 * - "U02 - libretto.pdf" / "libretto U02.pdf" -> { role: "U", pdfNumber: 2 }
 * - "Libretto tipo 2.pdf" -> { pdfNumber: 2 } (nessuna lettera finale)
 */
export function inferPdfFileCode(name: string): PdfFileCode {
  const base = name.replace(/\.[a-z0-9]+$/i, "").trim()

  // Numero immediatamente prima dell'ultima lettera: "...2U", "...10A", "...7 M"
  const trailing = /(\d{1,2})\s*[-_ ]?\s*([MAU])$/i.exec(base)
  if (trailing) {
    return { role: trailing[2].toUpperCase() as RolePrefix, pdfNumber: Number(trailing[1]) }
  }

  // Codice già scritto come prefisso: "U02", "A10", "M05" (non seguito da N<numero>)
  const prefix = /(?:^|[^a-z0-9])([MAU])\s*0*(\d{1,2})(?![\dN])/i.exec(base)
  if (prefix) {
    return { role: prefix[1].toUpperCase() as RolePrefix, pdfNumber: Number(prefix[2]) }
  }

  // Solo numero: "libretto tipo 2", "tipo 10", "libretto 7"
  const numbered = /(?:tipo|libretto|pdf|vol\.?|n\.?|numero)\s*0*(\d{1,2})\b/i.exec(base)
  if (numbered) return { pdfNumber: Number(numbered[1]) }

  // Ultimo numero presente nel nome, se è l'unica informazione disponibile.
  const numbers = base.match(/\d{1,2}/g)
  if (numbers?.length) return { pdfNumber: Number(numbers[numbers.length - 1]) }

  return {}
}

export function inferPdfNumber(name: string): number {
  return inferPdfFileCode(name).pdfNumber ?? 1
}

export function inferRole(name: string): RolePrefix | undefined {
  return inferPdfFileCode(name).role
}
