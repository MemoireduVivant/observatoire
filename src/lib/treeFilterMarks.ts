// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Helper pur — ensemble des nœuds de l'arbre du vivant `/especes` à MARQUER comme
 * « filtrés » (story prep-postepic10-13, T4 / V4 / D2=B). Un nœud est marqué quand
 * son (rang, nom) appartient aux filtres taxo actifs du `filtersSlice` (chip posé par
 * un clic-nœud OU par l'overlay « Filtres »). Le marquage est VISUELLEMENT DISTINCT de
 * l'illumination du nœud actif (10-9/10-10) : ici « ce qui filtre », là « où je suis ».
 *
 * Clé de sortie = `${level}:${name}` — même convention `level` que les nœuds Nivo
 * (`TaxonDatum.level` : 1=Règne … 5=Famille), pour un lookup O(1) côté composant.
 * `selectedGroup2` (Groupe INPN) n'a PAS de niveau d'arbre (colonne hors hiérarchie
 * Nivo) → toléré en entrée mais jamais marqué. Fonction pure (aucune dépendance
 * React/store) → assignable depuis `FilterState` (sous-ensemble structurel).
 */

/** Valeur d'un filtre taxo : string unique, tableau (multi-sélection), ou vide. */
type FilterValue = string | string[] | null | undefined

/** Sous-ensemble du `filtersSlice` lu pour le marquage (FilterState y est assignable). */
export interface TaxoFilterMarkInput {
  selectedRegne?: FilterValue
  selectedPhylum?: FilterValue
  selectedClasse?: FilterValue
  selectedOrdre?: FilterValue
  selectedFamille?: FilterValue
  /** Toléré (Groupe INPN) mais sans niveau d'arbre → jamais marqué. */
  selectedGroup2?: FilterValue
}

/** Niveau Nivo de chaque rang taxo hiérarchique (miroir de `LEVEL_TO_FILTER`). */
const FILTER_KEY_TO_LEVEL = [
  ['selectedRegne', 1],
  ['selectedPhylum', 2],
  ['selectedClasse', 3],
  ['selectedOrdre', 4],
  ['selectedFamille', 5],
] as const

/**
 * Dérive l'ensemble des clés `${level}:${name}` des nœuds marqués par les filtres
 * taxo hiérarchiques actifs. Tolère les valeurs `string` (focus unique) ET `string[]`
 * (multi-sélection via les dropdowns) ; ignore null/undefined/tableau vide.
 */
export function filteredTreeNodeKeys(filters: TaxoFilterMarkInput): Set<string> {
  const out = new Set<string>()
  for (const [key, level] of FILTER_KEY_TO_LEVEL) {
    const v = filters[key]
    if (v === null || v === undefined) continue
    const names = Array.isArray(v) ? v : [v]
    for (const name of names) {
      if (typeof name === 'string' && name) out.add(`${level}:${name}`)
    }
  }
  return out
}
