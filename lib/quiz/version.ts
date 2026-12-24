/**
 * Contatore modifiche: aumenta di 1 a ogni modifica pubblicata.
 * Ogni voce dice dove è la modifica: "simulatore", "json" o "entrambi".
 */
export interface ChangeEntry {
  counter: number
  date: string // "2026-12-22 20:37"
  scope: "simulatore" | "json" | "entrambi"
  description: string
}

export const CHANGES: ChangeEntry[] = [
  {
    counter: 52,
    date: "2026-12-24 13:50",
    scope: "simulatore",
    description: "Log prove con PDF/concorso; codice quesito nel recap errori",
  },
  {
    counter: 51,
    date: "2026-12-24 13:47",
    scope: "simulatore",
    description: "Grafico sempre visibile con assi e soglia anche senza prove del concorso",
  },
  {
    counter: 50,
    date: "2026-12-24 13:46",
    scope: "simulatore",
    description: "Grafico home ripulito: assi singoli",
  },
  {
    counter: 49,
    date: "2026-12-24 13:45",
    scope: "simulatore",
    description: "Grafico con assi X/Y, soglia e risultati del concorso selezionato in home, espandibile al tocco",
  },
  {
    counter: 48,
    date: "2026-12-24 13:41",
    scope: "simulatore",
    description: "Home: via parola posti, box equilibrati",
  },
  {
    counter: 47,
    date: "2026-12-24 13:40",
    scope: "simulatore",
    description: "Box concorsi separati con spacing e bordi bianchi",
  },
  {
    counter: 46,
    date: "2026-12-24 13:40",
    scope: "simulatore",
    description: "Grafico: linea media verde solo con più di 3 prove",
  },
  {
    counter: 45,
    date: "2026-12-24 13:39",
    scope: "simulatore",
    description: "Box concorsi più piccolo, attaccato in alto allineato al box punteggio",
  },
  {
    counter: 44,
    date: "2026-12-24 13:38",
    scope: "simulatore",
    description: "Grafico: numeri di riferimento accanto a soglia e media",
  },
  {
    counter: 43,
    date: "2026-12-24 13:37",
    scope: "simulatore",
    description: "Grafico punteggio a linea: punti collegati, soglia tratteggiata per concorso, linea media",
  },
  {
    counter: 42,
    date: "2026-12-24 13:35",
    scope: "simulatore",
    description: "Home: tre concorsi in un unico box",
  },
  {
    counter: 41,
    date: "2026-12-24 13:34",
    scope: "simulatore",
    description: "Home: concorsi senza spacing; box punteggio interattivo (media apre Statistiche, barre aprono la prova)",
  },
  {
    counter: 40,
    date: "2026-12-24 13:33",
    scope: "simulatore",
    description: "Home: punteggio medio e ultime 5 prove uniti in un unico box",
  },
  {
    counter: 39,
    date: "2026-12-24 13:32",
    scope: "simulatore",
    description: "Home: via titolo hero, solo concorsi con posti affiancati al box punteggio medio",
  },
  {
    counter: 38,
    date: "2026-12-24 11:43",
    scope: "entrambi",
    description: "Allievi A03/A08/A09/A10: Italiano 21-45 e Storia 46-55 (blocchi diversi)",
  },
  {
    counter: 37,
    date: "2026-12-24 09:40",
    scope: "simulatore",
    description: "Box punteggio medio più quadrato",
  },
  {
    counter: 36,
    date: "2026-12-24 09:39",
    scope: "simulatore",
    description: "Box punteggio medio home: su 200, tendenza, grafico ultime 5, migliore",
  },
  {
    counter: 35,
    date: "2026-12-24 09:36",
    scope: "entrambi",
    description: "Aggiunta Geografia: libretti Allievi A01-A10 rimappati (1-10 Civica, 11-20 Geografia, 56-90 Logica)",
  },
  {
    counter: 34,
    date: "2026-12-24 09:35",
    scope: "simulatore",
    description: "Filtri archivio: Difficoltà e Figure con etichette corte",
  },
  {
    counter: 33,
    date: "2026-12-24 09:33",
    scope: "simulatore",
    description: "Etichette filtri più corte, entrano nei tasti",
  },
  {
    counter: 32,
    date: "2026-12-24 09:29",
    scope: "simulatore",
    description: "Prove precedenti apribili per i dettagli da Home e Statistiche",
  },
  {
    counter: 31,
    date: "2026-12-24 09:14",
    scope: "simulatore",
    description: "Aggiornamento interfaccia",
  },
  {
    counter: 30,
    date: "2026-12-24 09:11",
    scope: "simulatore",
    description: "X di chiusura figura ingrandita più in basso",
  },
  {
    counter: 29,
    date: "2026-12-24 09:10",
    scope: "simulatore",
    description: "Zoom figure con le dita: pinch per ingrandire, trascina per spostare, doppio tocco",
  },
  {
    counter: 28,
    date: "2026-12-24 09:06",
    scope: "simulatore",
    description: "Aggiornamento interfaccia",
  },
  {
    counter: 27,
    date: "2026-12-24 09:05",
    scope: "simulatore",
    description: "Aggiornamento interfaccia",
  },
  {
    counter: 26,
    date: "2026-12-24 09:04",
    scope: "simulatore",
    description: "Aggiornamento interfaccia",
  },
  {
    counter: 25,
    date: "2026-12-24 09:01",
    scope: "simulatore",
    description: "Aggiornamento interfaccia",
  },
  {
    counter: 23,
    date: "2026-12-24 07:36",
    scope: "simulatore",
    description: "Test veloce: selezione concorso, materie in percentuale da bando, risultato su base 200",
  },
  {
    counter: 22,
    date: "2026-12-24 07:34",
    scope: "simulatore",
    description: "Aggiornamento interfaccia",
  },
  {
    counter: 20,
    date: "2026-12-22 23:06",
    scope: "simulatore",
    description: "Tasto principale in home: Test veloce casuale, 20 quesiti misti da tutti i libretti in 20 minuti, al posto della simulazione ufficiale senza scelta del concorso.",
  },
  {
    counter: 19,
    date: "2026-12-22 23:03",
    scope: "simulatore",
    description: "I 2.900 quesiti sono ora di default nel simulatore: una pagina fresca li ha già tutti, figure incluse, senza importare niente.",
  },
  {
    counter: 18,
    date: "2026-12-22 23:00",
    scope: "simulatore",
    description: "Nuova navigazione a pagine con barra in basso: Home, Concorsi, Libretti, Archivio, Importa, Statistiche. Bandi spostati nella pagina Concorsi, home più leggera.",
  },
  {
    counter: 17,
    date: "2026-12-22 22:57",
    scope: "simulatore",
    description: "Tocca un concorso nel box in home per storico con migliore, medio e peggiore. Soglia minima impostabile per ogni concorso: esito superata/sotto soglia a fine prova.",
  },
  {
    counter: 16,
    date: "2026-12-22 22:55",
    scope: "simulatore",
    description: "Box in home: punteggio medio per ogni concorso (Allievi, Marescialli, Ufficiali).",
  },
  {
    counter: 15,
    date: "2026-12-22 22:54",
    scope: "simulatore",
    description: "Box in alto in home adattato ai 3 concorsi: Allievi Finanzieri, Marescialli e Ufficiali con i posti a bando.",
  },
  {
    counter: 14,
    date: "2026-12-22 22:53",
    scope: "simulatore",
    description: "Sistemata la barra del test: il tasto Consegna non è più tagliato a destra.",
  },
  {
    counter: 13,
    date: "2026-12-22 22:52",
    scope: "simulatore",
    description: "Preselezioni corrette per categoria: Allievi solo quesiti A, Marescialli solo M, Ufficiali solo U.",
  },
  {
    counter: 12,
    date: "2026-12-22 22:50",
    scope: "simulatore",
    description: "Bloccato lo spostamento laterale: niente scroll orizzontale né zoom, la pagina resta ferma in larghezza.",
  },
  {
    counter: 11,
    date: "2026-12-22 22:48",
    scope: "simulatore",
    description: "Tasti preselezione accorciati e uguali per tutti i bandi: Avvia preselezione.",
  },
  {
    counter: 10,
    date: "2026-12-22 22:45",
    scope: "simulatore",
    description: "Bandi recenti (Allievi Finanzieri 1640, Marescialli 983, Ufficiali 69) con prove preimpostate di preselezione. UI blu elegante. Ogni schermata parte dall'alto. Modalità sviluppatore (Dev) per cambiare la risposta corretta durante il test.",
  },
  {
    counter: 9,
    date: "2026-12-22 20:50",
    scope: "simulatore",
    description: "Importa semplificato: restano solo import da file, PDF senza AI e ZIP. Aggiunto log degli import con data, tipo, file ed esito.",
  },
  {
    counter: 8,
    date: "2026-12-22 20:42",
    scope: "simulatore",
    description: "Importa: opzione file JSON come prima. Quiz per libretto: sezioni Ufficiali/Marescialli/Allievi chiuse in partenza, si espandono col tasto.",
  },
  {
    counter: 7,
    date: "2026-12-22 20:37",
    scope: "simulatore",
    description: "Aggiunto in home, in alto a destra, contatore modifiche con data/ora dell'ultima modifica, espandibile con l'elenco.",
  },
  {
    counter: 6,
    date: "2026-12-22 20:31",
    scope: "entrambi",
    description: "Corrette 22 risposte dopo ricontrollo indipendente di tutti i 2.900 quesiti (18 risposte + 4 quesiti di prova U02 sostituiti con quelli veri).",
  },
  {
    counter: 5,
    date: "2026-12-22 20:05",
    scope: "simulatore",
    description: "Quiz per libretto ordinati Ufficiali, Marescialli, Allievi, con sezioni comprimibili.",
  },
  {
    counter: 4,
    date: "2026-12-22 20:00",
    scope: "simulatore",
    description: "Quiz per libretto in modalità Esame (tempo ufficiale) o Esercitazione (senza tempo, correzione immediata).",
  },
  {
    counter: 3,
    date: "2026-12-22 19:52",
    scope: "simulatore",
    description: "Aggiunta modalità Quiz per libretto (PDF): un libretto alla volta, libretti fatti salvati con miglior punteggio.",
  },
  {
    counter: 2,
    date: "2026-12-22 09:27",
    scope: "entrambi",
    description: "Difficoltà riclassificata 50/50 per libretto: facili 1 punto, difficili 3 punti, totale 200 su 100 quesiti.",
  },
  {
    counter: 1,
    date: "2026-12-20 11:23",
    scope: "entrambi",
    description: "Tutti i 2.900 quesiti risolti e incorporati nel simulatore; simulatore utilizzabile offline (PWA).",
  },
]

export const LAST_CHANGE = CHANGES[0]
