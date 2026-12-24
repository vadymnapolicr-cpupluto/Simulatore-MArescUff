import type { QuizConfig, SubjectId } from "./types"
import { OFFICIAL_CONFIG } from "./subjects"

export interface Bando {
  id: string
  categoria: string
  titolo: string
  posti: number
  pubblicato: string
  scadenza?: string
  preselezione: string
  composizione: { materia: string; quesiti: number }[]
  note: string
  presetName: string
  subjects: Record<SubjectId, number>
  totalMinutes: number
  passThreshold: number
  scoringNote: string
  letter: "A" | "M" | "U"
}

const M100: Record<SubjectId, number> = { logica: 35, italiano: 25, storia: 10, civica: 10, inglese: 10, informatica: 10, geografia: 0 }
const COMP100 = [
  { materia: "Logica e matematica", quesiti: 35 },
  { materia: "Italiano", quesiti: 25 },
  { materia: "Storia", quesiti: 10 },
  { materia: "Educazione civica", quesiti: 10 },
  { materia: "Inglese", quesiti: 10 },
  { materia: "Informatica", quesiti: 10 },
]

export const BANDI: Bando[] = [
  {
    id: "allievi-2026",
    categoria: "Allievi Finanzieri",
    titolo: "1.640 allievi finanzieri – anno 2026 (26° corso)",
    posti: 1640,
    pubblicato: "3 dicembre 2026",
    scadenza: "Domande entro le 12:00 del 2 gennaio 2027",
    preselezione: "Prova scritta di preselezione dal 21 gennaio 2027: 90 quesiti. Punteggio di merito 0–60. Banca dati non pubblicata (due questionari-tipo sul portale).",
    composizione: [
      { materia: "Logica e matematica", quesiti: 35 },
      { materia: "Italiano", quesiti: 25 },
      { materia: "Storia", quesiti: 10 },
      { materia: "Educazione civica", quesiti: 10 },
      { materia: "Geografia", quesiti: 10 },
    ],
    note: "Diversa da ufficiali/marescialli: niente inglese e informatica, al loro posto geografia. ",
    presetName: "Preselezione Allievi Finanzieri 2026",
    subjects: { logica: 35, italiano: 25, storia: 10, civica: 10, inglese: 0, informatica: 0, geografia: 10 },
    totalMinutes: 90,
    passThreshold: 0,
    letter: "A",
    scoringNote: "90 quesiti · 90 min · facili 1 pt, difficili 3 pt",
  },
  {
    id: "marescialli-2026",
    categoria: "Marescialli",
    titolo: "983 allievi marescialli – 98° corso (2026)",
    posti: 983,
    pubblicato: "20 febbraio 2026",
    preselezione: "Prova preliminare: 100 quesiti in 100 minuti. 50 facili da 1 punto, 50 difficili da 3 punti, massimo 200; errate/omesse 0. Soglia 2026 contingente ordinario: 130/200.",
    composizione: COMP100,
    note: "Stessa struttura della preselezione ufficiali. Esiste anche il concorso straordinario per 170 marescialli specialisti laureati (bando 1 ottobre 2026), con preliminare diversa: 76 italiano + 24 ragionamento, massimo 192 punti.",
    presetName: "Preselezione Marescialli 2026",
    subjects: M100,
    totalMinutes: 100,
    passThreshold: 130,
    letter: "M",
    scoringNote: "100 quesiti · 100 min · facili 1 pt, difficili 3 pt · soglia 130",
  },
  {
    id: "ufficiali-2026",
    categoria: "Ufficiali",
    titolo: "69 allievi ufficiali Accademia – a.a. 2026/2027",
    posti: 69,
    pubblicato: "gennaio 2026",
    scadenza: "Domande entro il 14 febbraio 2026 (chiuse)",
    preselezione: "Prova scritta di preselezione dal 1° marzo 2026: 100 quesiti. Seguono tema di cultura generale (6 ore), prove fisiche, accertamenti e orali. Banca dati non pubblicata.",
    composizione: COMP100,
    note: "Stessa composizione per materia della preselezione marescialli: la prova preimpostata è identica nella struttura, cambia il livello dei quesiti in archivio (libretti U).",
    presetName: "Preselezione Ufficiali 2026",
    subjects: M100,
    totalMinutes: 100,
    passThreshold: 130,
    letter: "U",
    scoringNote: "100 quesiti · 100 min · facili 1 pt, difficili 3 pt",
  },
]

export function bandoConfig(b: Bando): QuizConfig {
  return {
    ...OFFICIAL_CONFIG,
    name: b.presetName,
    official: false,
    subjects: b.subjects,
    totalMinutes: b.totalMinutes,
    passThreshold: b.passThreshold,
  }
}
