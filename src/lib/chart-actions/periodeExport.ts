// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `periodeExport` : la ligne « Période » d'un PNG exporté dit les années que le graphique peut
 * montrer (story `backlog-export-png-1-filtres-et-periode`, D3/D4).
 *
 * Avant cette story, les deux mondes écrivaient l'étendue des données COMPLÈTES (« 1817 — 2026 »)
 * sous un graphique filtré 2000 à 2020 : l'image mentait sur sa propre période. Noyau pur unique,
 * deux adaptateurs (un par forme d'état de filtres), aucun store lu.
 *
 * Règles (D3) :
 *  - début = le plus grand de `donneesMin` et `borneMin` ; fin = le plus petit de `donneesMax` et
 *    `borneMax` ;
 *  - set d'années non vide : début et fin = min et max des années du set comprises dans ce qui
 *    précède (la borne et le set sont des filtres ORTHOGONAUX, `filterUtils.ts` comme `selectors.ts`) ;
 *  - `exclureAnneeEnCours` et fin ≥ année courante : fin = année courante − 1 ;
 *  - intersection vide (filtre hors des données) : les bornes du filtre telles quelles. Le
 *    graphique est vide, la période dit ce qui a été demandé.
 */
import type { FilterState } from '@/types'
import type { FicheFilterState } from '@/lib/fiches/types'

export interface PeriodeExportEntree {
  /** Première et dernière année des données complètes du sujet. */
  donneesMin: number
  donneesMax: number
  /** Bornes de plage posées par l'utilisateur (`null` = ouverte). */
  borneMin: number | null
  borneMax: number | null
  /** Set d'années cliquées (vide = aucun). */
  anneesChoisies: readonly number[]
  /** Contrainte de cadrage admin : l'année en cours, incomplète, est retirée. */
  exclureAnneeEnCours: boolean
  /** Injectée (jamais `new Date()` dans le noyau). */
  anneeCourante: number
}

export interface Periode {
  debut: number
  fin: number
}

export function periodeExport(e: PeriodeExportEntree): Periode {
  let debut = e.borneMin != null ? Math.max(e.donneesMin, e.borneMin) : e.donneesMin
  let fin = e.borneMax != null ? Math.min(e.donneesMax, e.borneMax) : e.donneesMax
  if (e.exclureAnneeEnCours && fin >= e.anneeCourante) fin = e.anneeCourante - 1

  if (e.anneesChoisies.length > 0) {
    const dansLaPlage = e.anneesChoisies.filter((a) => a >= debut && a <= fin)
    if (dansLaPlage.length > 0) {
      debut = Math.min(...dansLaPlage)
      fin = Math.max(...dansLaPlage)
    } else {
      fin = debut - 1 // intersection vide
    }
  }

  if (debut <= fin) return { debut, fin }

  // Intersection vide : ce qui a été demandé. Une borne ouverte se referme sur le set, sinon sur
  // les données ; une seule borne posée hors des données se lit seule.
  const demandeDebut = e.borneMin ?? (e.anneesChoisies.length > 0 ? Math.min(...e.anneesChoisies) : e.donneesMin)
  const demandeFin = e.borneMax ?? (e.anneesChoisies.length > 0 ? Math.max(...e.anneesChoisies) : e.donneesMax)
  return { debut: demandeDebut, fin: Math.max(demandeDebut, demandeFin) }
}

/** D4 : `2000–2020` (tiret demi-cadratin, sans espace), une seule année si début = fin. Même écriture que le pied de page PDF. */
export function formatPeriode(debut: number, fin: number): string {
  return debut === fin ? `${debut}` : `${debut}–${fin}`
}

/** Bornes des données complètes, telles que les producteurs les calculaient déjà. */
export interface PeriodeDonnees {
  periodeDebut: number
  periodeFin: number
}

const versSortie = ({ debut, fin }: Periode): PeriodeDonnees => ({ periodeDebut: debut, periodeFin: fin })

/** Adaptateur TERRITOIRE (`FilterState` du store singleton). */
export function periodeExportTerritoire(
  donnees: PeriodeDonnees,
  filters: Pick<FilterState, 'anneeDebut' | 'anneeFin' | 'selectedAnnee' | 'selectedDate' | 'excludeIncompleteYear'>,
  anneeCourante: number,
): PeriodeDonnees {
  let choisies: number[] = filters.selectedAnnee == null
    ? []
    : Array.isArray(filters.selectedAnnee) ? filters.selectedAnnee : [filters.selectedAnnee]
  // `selectedDate` (ISO « YYYY-MM-DD ») filtre aussi l'année (`filterUtils.ts`) : filtre orthogonal au set.
  if (filters.selectedDate) {
    const dates = Array.isArray(filters.selectedDate) ? filters.selectedDate : [filters.selectedDate]
    const anneesDates = dates.map((d) => parseInt(d.substring(0, 4), 10)).filter((a) => !Number.isNaN(a))
    choisies = choisies.length > 0 ? choisies.filter((a) => anneesDates.includes(a)) : anneesDates
  }
  return versSortie(periodeExport({
    donneesMin: donnees.periodeDebut,
    donneesMax: donnees.periodeFin,
    // `filterUtils.ts` teste les bornes en vérité (`if (filters.anneeDebut && …)`) : 0 n'y borne rien.
    borneMin: filters.anneeDebut || null,
    borneMax: filters.anneeFin || null,
    anneesChoisies: choisies,
    exclureAnneeEnCours: filters.excludeIncompleteYear === true,
    anneeCourante,
  }))
}

/** Adaptateur FICHE (`FicheFilterState` du store factory). */
export function periodeExportFiche(
  donnees: PeriodeDonnees,
  filters: FicheFilterState,
  anneeCourante: number,
): PeriodeDonnees {
  return versSortie(periodeExport({
    donneesMin: donnees.periodeDebut,
    donneesMax: donnees.periodeFin,
    borneMin: filters.annee?.min ?? null,
    borneMax: filters.annee?.max ?? null,
    anneesChoisies: filters.selectedAnnees ?? [],
    // `ficheBaseUniverse` n'exclut que sur `=== true` : même lecture ici.
    exclureAnneeEnCours: filters.excludeIncompleteYear === true,
    anneeCourante,
  }))
}
