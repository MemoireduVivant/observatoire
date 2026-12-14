// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Filtre TEMPOREL pur du grain journalier du calendrier fiche (story 18-59, décision B).
 *
 * Le calendrier `calendarObs` reçoit `journalier: { date_iso, nb_obs }[]` déjà en mémoire
 * (route lazy GET ou re-query supra POST). Le filtre temporel (mois / set d'années) est une
 * fonction PURE appliquée côté client à ce tableau — AUCUNE touche VM/route/SQL. Appliquée
 * UNIFORMÉMENT aux trois segments (espèce / taxon supra / le filtre temporel est le seul
 * commun). Décodage direct depuis `date_iso` (`YYYY-MM-DD`) :
 *   - mois  = `Number(date_iso.slice(5, 7))`  (01→1 … 12→12)
 *   - année = `Number(date_iso.slice(0, 4))`
 *
 * Sémantique : listes vides ⇒ IDENTITÉ (aucune contrainte) ; combinaison mois × années =
 * INTERSECTION (ET) ; OR intra-axe (n'importe quel mois/année sélectionné matche). Aligné sur
 * `filterRows` (axes grain-ligne) : un axe vide ne contraint pas. Pur, ne mute pas l'entrée.
 *
 * Testé HORS-React (Vitest, pas de DOM) — AC1.
 */

/** Point journalier accepté par le calendrier (forme partagée espèce/taxon, contrat 16-1). */
export interface JournalierPoint {
  date_iso: string
  nb_obs: number
}

/** Borne d'années (cadrage admin « Depuis N » + plafond). Bornes ouvertes par `null`. */
export interface JournalierAnneeBorne {
  min: number | null
  max: number | null
}

export interface FilterJournalierTemporalOpts {
  /** Mois sélectionnés (1–12). Vide ⇒ aucune contrainte mois. */
  selectedMois: number[]
  /** Années sélectionnées (SET cliqué). Vide ⇒ aucune contrainte set année. */
  selectedAnnees: number[]
  /**
   * BORNE d'années (axe `annee` du store fiche — cadrage admin « Depuis 2000 » + plafond). Optionnelle
   * (AC1 : la fonction reste utilisable avec le seul `{selectedMois, selectedAnnees}`). Appliquée pour
   * que le calendrier respecte la même fenêtre temporelle que les autres charts (verrou « année atomique »
   * du chip : borne ET set laissent une trace). `null`/absente ⇒ aucune contrainte borne.
   */
  annee?: JournalierAnneeBorne | null
}

export function filterJournalierTemporal<P extends JournalierPoint>(
  journalier: ReadonlyArray<P>,
  { selectedMois, selectedAnnees, annee }: FilterJournalierTemporalOpts,
): P[] {
  const moisActif = selectedMois.length > 0
  const anneesActif = selectedAnnees.length > 0
  const borneActive = annee != null && (annee.min !== null || annee.max !== null)
  // Court-circuit identité : aucune contrainte temporelle ⇒ tableau renvoyé tel quel (copie).
  if (!moisActif && !anneesActif && !borneActive) return [...journalier]

  return journalier.filter((p) => {
    const an = Number(p.date_iso.slice(0, 4))
    if (moisActif && !selectedMois.includes(Number(p.date_iso.slice(5, 7)))) return false
    if (anneesActif && !selectedAnnees.includes(an)) return false
    if (borneActive) {
      if (annee!.min !== null && an < annee!.min) return false
      if (annee!.max !== null && an > annee!.max) return false
    }
    return true
  })
}

/**
 * Normalise l'axe `mois` du store fiche (`filters.temporal: number | number[] | null`) en set
 * d'entiers, pour alimenter {@link filterJournalierTemporal}. `null` ⇒ `[]` (identité).
 */
export function moisSetFromTemporal(temporal: number | number[] | null | undefined): number[] {
  if (temporal == null) return []
  return Array.isArray(temporal) ? temporal : [temporal]
}
