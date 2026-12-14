// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Dérivation PURE des flags de fetch lazy des cubes fiche (story 18-30, AC1).
 *
 * Extrait la logique des trois ensembles consommateurs jusqu'alors INLINE dans
 * `FicheTaxonSupraContent.tsx` (gate statique 16-7) vers un helper pur, testable
 * sans DB ni layout. Chaque flag = « au moins une stat consommatrice ∈ `statsOrder` ».
 *
 * INVARIANT 18-30 (cœur du fix) : la présence vient EXCLUSIVEMENT du `statsOrder`
 * passé — AUCUNE lecture de `FICHE_DEFAULT_VISIBLE` / `ficheRenderableDefaultOrder`
 * ici. Le call-site décide QUEL `statsOrder` passer :
 *  - le DÉFAUT résolu admin (plancher : statuts/structure rendus par défaut, exclus du
 *    seed mais bien intentionnés au rendu — sinon deadlock car le seed les diffère) ;
 *  - le `statsOrder` LIVE du store (sous `FicheStoreProvider`) — capte les toggles
 *    chipset + la restauration URL `?stats=`, donc `calendarObs` activé hors-défaut.
 * Le call-site fusionne les deux par OR monotone (plancher défaut ∪ live) — le OR fait
 * AUSSI office de latch anti-waterfall (AC3 : un cube demandé ne se re-fetch pas).
 */
import type { FicheContext } from '@/lib/fiches/types'

/** Stats consommatrices du cube STATUTS (16-2 ; +chordStatuts 18-52 — DONNÉE group2×LR + repli verbatim
 * du cube `/statuts` portant `group2_inpn` en dégradé volume). */
const STATUTS_CONSUMERS = [
  // story `backlog-statuts-s4` — `fiche.repartitionLr` sert le cube `/statuts` VERBATIM comme repli
  // (mode dégradé volume et état non filtré). ⚠️ L'oublier ici est MUET et n'apparaît que sur un
  // tenant : tant qu'une des six autres clés statuts est visible, le cube arrive quand même et le
  // bloc s'affiche. C'est l'admin qui les masque toutes en gardant celle-ci qui découvre un bloc
  // définitivement vide — sans erreur, sans requête, sans rien à voir dans les logs.
  'fiche.repartitionLr',
  'listesRouges',
  'statutsReglementaires',
  'waffleStatuts',
  'sankeyGroupesStatuts',
  'bumpStatutsLR',
  'chordStatuts',
] as const

/** Stats consommatrices du cube STRUCTURE + saisonnalité (16-3 ; +bumpFamilles 18-45 — repli
 * verbatim en dégradé volume + maille `famille`/`annees` du cube ; +groupes 18-47 — repli
 * verbatim de `saisonnaliteGroupe` + fetch lazy quand la carte est togglée seule ; +scatterRichesse
 * 18-49 — repli verbatim de `especes` (famille/annees) + fetch lazy + gate cardinalité famille ;
 * +swarmplotEspeces 18-50 — repli verbatim de `especes` (group2/annees, SANS borne année) + fetch lazy ;
 * +chordStatuts 18-52 — la `saisonnaliteGroupe` alimente le gate `passesGroupCardinalityGate` réutilisé
 * (la DONNÉE du chord vient du cube `/statuts` + grain, ≠ structure ; double-cube, Décision E) ;
 * +evolutionGroupes 18-53 — repli verbatim de `especes` (group2/annees, AVEC borne année) + fetch lazy
 * + gate cardinalité group2 (`saisonnaliteGroupe`, aligné groupes/heatmapGroupe) ;
 * +pieGroupes 18-55 — JUMEAU de `groupes` : repli verbatim de `saisonnaliteGroupe` (SANS borne année,
 * camembert sans axe X) + fetch lazy + gate cardinalité group2 (aligné groupes/heatmapGroupe) ;
 * +topEspeces 18-56 — top 15 espèces (barres) : repli verbatim de `especes` (cd_ref/nom/group2/annees,
 * AVEC borne année) + fetch lazy + gate cardinalité espèce ≥ 2 (`cd_ref` distincts du cube). */
const STRUCTURE_CONSUMERS = ['heatmapGroupe', 'sunburstTaxo', 'treemapTaxo', 'bumpFamilles', 'areaBumpFamilles', 'groupes', 'pieGroupes', 'evolutionGroupes', 'scatterRichesse', 'swarmplotEspeces', 'chordStatuts', 'topEspeces'] as const

/** Stat consommatrice du journalier (16-1) — alimente `calendarObs`. */
const JOURNALIER_CONSUMERS = ['calendarObs'] as const

export interface FicheLoadFlags {
  /** Déclenche le fetch lazy du cube statuts (16-2). */
  loadStatuts: boolean
  /** Déclenche le fetch lazy du cube structure + saisonnalité (16-3). */
  loadStructure: boolean
  /** Déclenche le fetch lazy du journalier (16-1). */
  loadJournalier: boolean
}

/**
 * Dérive les flags de fetch lazy à partir d'un `statsOrder` (story 18-30).
 *
 * `context` est porté dans la signature pour la symétrie d'API espèce/taxon et un
 * éventuel besoin futur ; la dérivation NE dépend QUE de l'appartenance au `statsOrder`
 * passé (les clés statuts/structure n'existent jamais dans un `statsOrder` espèce →
 * `loadStatuts`/`loadStructure` y sont naturellement faux, sans gate explicite).
 */
export function deriveFicheLoadFlags(
  context: FicheContext,
  statsOrder: readonly string[],
): FicheLoadFlags {
  void context
  const present = new Set(statsOrder)
  const anyPresent = (keys: readonly string[]) => keys.some((k) => present.has(k))
  return {
    loadStatuts: anyPresent(STATUTS_CONSUMERS),
    loadStructure: anyPresent(STRUCTURE_CONSUMERS),
    loadJournalier: anyPresent(JOURNALIER_CONSUMERS),
  }
}
