// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * ORDRE CANONIQUE d'affichage des filtres dans le popover « Filtres : » — les DEUX mondes.
 * Story hors-Epic `backlog-popover-filtres-ordre-libelles-tout-effacer`, décisions D2/D3.
 *
 * NOYAU PUR (aucun React, aucun store). Second symbole du dossier `src/lib/filters/` :
 * `filterLabels.ts` NOMME, celui-ci ORDONNE. Deux responsabilités, deux modules (D2).
 *
 * ⚠️ POURQUOI un ordre à part, et pas `BASE_FILTERS` réordonné (décision D4) :
 * `src/lib/statsRegistry/baseFilters.ts` est consommé par ~tout `src/lib/statsRegistry/*.ts`
 * comme ENSEMBLE D'APPARTENANCE (`affectedByFilters` décide *si* un chart est affecté), et
 * `TEMPORAL_FILTERS` / `PHENO_FILTERS` en sont des alias. Lui faire porter une responsabilité
 * de PRÉSENTATION le casserait silencieusement au premier registry qui passe un
 * `affectedByFilters` custom. `baseFilters.ts` est un fichier INTERDIT au diff de cette story.
 *
 * ⚠️ AVANT cette story, l'ordre du popover territoire était l'ordre de `BASE_FILTERS` —
 * `selectedGroup2` (« Groupe INPN », granularité ≈ classe) y arrivait APRÈS `selectedFamille`,
 * d'où un entonnoir qui se rouvrait au milieu (`Groupe → Ordre → Famille → Groupe INPN`).
 * Côté fiche, l'ordre était celui d'insertion de `FICHE_STAT_AXIS_NATURE` — le TEMPS avant la
 * TAXONOMIE, l'inverse du territoire. Deux mécanismes, deux fichiers, aucun lien.
 */
import type { FilterLabelKey } from './filterLabels'

/**
 * QUOI → STATUT → OÙ → QUAND (arbitrage du porteur). Le temps FERME la liste :
 * on dit « les rapaces, depuis 2000 », pas « depuis 2000, les rapaces ». La taxonomie descend
 * du large au fin, les paires miroir territoire/fiche se suivent.
 *
 * Typé `readonly FilterLabelKey[]` : une clé mal orthographiée casse le build, et le test
 * `filterDisplayOrder.test.ts` verrouille la COUVERTURE (toute clé libellée est ordonnée).
 */
export const FILTER_DISPLAY_ORDER: readonly FilterLabelKey[] = [
  // ── QUOI (taxonomie, du large au fin) ──────────────────────────
  'selectedRegne',              // Règne
  'selectedPhylum',             // Phylum
  'selectedGroupe',             // Groupe        (group1_inpn — « Chordés », ≈ embranchement)
  'selectedClasse',             // Classe
  'selectedGroup2',             // Groupe INPN   (group2_inpn — « Oiseaux », ≈ classe)  ⬅ REMONTE
  'selectedOrdre',              // Ordre
  'selectedFamille',            // Famille
  'selectedEspece',             // Espèce
  'taxo',                       // Taxon         (fiche : agrège les rangs ci-dessus)
  'groupe',                     // Groupe        (fiche : miroir de selectedGroup2)
  'perimetreEspece',            // Périmètre     (fiche espèce : avec ses sous-espèces)
  // ── STATUT ─────────────────────────────────────────────────────
  'selectedRedListCategory', 'listeRouge',
  'selectedStatutReglementaire', 'statutReglementaire',
  // ── OÙ ─────────────────────────────────────────────────────────
  'geographic',                 // Lieu          (fiche uniquement)
  // ── QUAND (cadre, puis pointe) ─────────────────────────────────
  'anneeDebut',                 // Depuis
  'anneeFin',                   // Jusqu'à
  'annee',                      // Période       (fiche : borne fusionnée — D5)
  'selectedAnnee', 'anneeSelect', // Année
  'selectedMois', 'temporal',   // Mois
  'selectedDate',               // Date
  // ── DIFFUSION (story backlog-sensibilite-7) ────────────────────
  'selectedDiffusion',          // Afficher : observées ici seulement
]

/** Rang de chaque clé, pré-calculé une fois (lookup O(1) au tri). */
const RANK: ReadonlyMap<string, number> = new Map(
  FILTER_DISPLAY_ORDER.map((key, index) => [key as string, index]),
)

/**
 * Trie des lignes de popover selon `FILTER_DISPLAY_ORDER`.
 *
 * ⚠️ TRI STABLE, clés INCONNUES en FIN, ordre d'entrée préservé entre ex æquo. Sans cette
 * règle, un futur filtre absent de la liste partirait EN TÊTE (rang `-1` d'un `indexOf` naïf)
 * sans que personne ne le voie.
 *
 * ⚠️ S'applique dans le CŒUR partagé `FilterCountBadgeView`, UNE SEULE FOIS — jamais chez les
 * appelants. C'est ce qui fait que le call-site direct du badge KPI (`ZoneDashboards`), qui ne
 * passe pas par le wrapper territoire, en hérite sans qu'on y pense.
 */
export function sortFilterDetails<T extends { filterKey: string }>(details: readonly T[]): T[] {
  return details
    .map((detail, inputIndex) => ({
      detail,
      inputIndex,
      rank: RANK.get(detail.filterKey) ?? Number.POSITIVE_INFINITY,
    }))
    // ⚠️ Comparaison, PAS de soustraction : `Infinity - Infinity === NaN` ⇒ deux clés
    // inconnues rendraient le comparateur incohérent et l'ordre non déterministe.
    .sort((a, b) => (a.rank !== b.rank ? (a.rank < b.rank ? -1 : 1) : a.inputIndex - b.inputIndex))
    .map(({ detail }) => detail)
}
