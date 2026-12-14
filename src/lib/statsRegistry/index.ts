// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Registre central des visualisations (`StatDefinition[]`) — entrypoint agrégé.
 *
 * Le registre était à l'origine un fichier monolithique `src/lib/statsRegistry.ts`
 * (~995 LOC, pré-R3-bis). Il a été splitté en 6 sous-modules par catégorie :
 * - `taxonomie.ts` : graphiques liés au regroupement taxonomique (groupes, ordre, famille)
 * - `phenologie.ts` : graphiques calendaires / saisonniers
 * - `conservation.ts` : listes rouges, statuts réglementaires, BDC
 * - `temporel.ts` : évolution annuelle, courbes d'accumulation
 * - `cartographie.ts` : pointages géographiques, mailles, choroplèthes
 * - `liste.ts` : tableaux d'espèces et listes patrimoniales
 *
 * Cet `index.ts` agrège les 6 sources, vérifie l'absence de clés dupliquées entre
 * modules, et expose `STATS_REGISTRY` ordonné selon `ORIGINAL_ORDER` — l'ordre
 * historique du fichier monolithique pré-R3-bis, **figé** pour préserver le rendu
 * DOM par défaut, l'ordre `defaultVisible`, le parsing de l'URL `?stats=key1,...`
 * et les snapshots tests. Toute évolution de cet ordre = rupture de comportement
 * (story dédiée requise).
 *
 * Voir `docs/checklists/add-visualization.md` pour la
 * procédure d'ajout d'une stat (déclaration dans le bon sous-module + propagation
 * dans `ORIGINAL_ORDER` + propriété `kind` obligatoire).
 */

import type { StatDefinition, DescripteurTable } from './types'
import { TAXONOMIE_STATS } from './taxonomie'
import { PHENOLOGIE_STATS } from './phenologie'
import { CONSERVATION_STATS } from './conservation'
import { TEMPOREL_STATS } from './temporel'
import { CARTOGRAPHIE_STATS } from './cartographie'
import { LISTE_STATS } from './liste'

export type { StatDefinition, StatInfo, ExportProfile, DataExtractorFn, EtatVue, MobilePalier, DescripteurTable } from './types'

// Ordre original des entrées tel qu'il apparaissait dans src/lib/statsRegistry.ts pré-R3-bis (995 LOC).
// Préservé STRICTEMENT pour ne pas modifier le rendu DOM par défaut (defaultVisible suit cet ordre,
// initial statsOrder, URL `?stats=key1,...` parsing, snapshot tests). Toute modification d'ordre
// ici doit être considérée comme une rupture de comportement et nécessiter une story dédiée.
const ORIGINAL_ORDER: readonly string[] = [
  'groupes',
  'phenologie',
  'listesRouges',
  'statutsReglementaires',
  'evolutionGroupes',
  'observationsAnnuelles',
  'bumpFamilles',
  'areaBumpFamilles',
  'calendarObs',
  'funnelFraicheur',
  'sankeyGroupesStatuts',
  'marimekkoGroupesStatuts',
  'radialBarPheno',
  'pieGroupes',
  'treeTaxo',
  'accumulationCurve',
  'effortRichesse',
  'topEspeces',
  'decouvertesAnnuelles',
  'kpiCards',
  'listePatrimoniale',
  'scatterRichesse',
  'networkGalaxie',
  'heatmapGroupe',
  'sunburstTaxo',
  'chordStatuts',
  'parallelCoordFamilles',
  'waffleStatuts',
  'treemapTaxo',
  'richesseAnnuelle',
  'bumpStatutsLR',
  'radarComparaison',
  'swarmplotEspeces',
  'listeEspeces',
  'cartePointages',
]

const ALL_STATS_BY_KEY: Record<string, StatDefinition> = (() => {
  const map: Record<string, StatDefinition> = {}
  for (const stat of [
    ...TAXONOMIE_STATS,
    ...PHENOLOGIE_STATS,
    ...CONSERVATION_STATS,
    ...TEMPOREL_STATS,
    ...CARTOGRAPHIE_STATS,
    ...LISTE_STATS,
  ]) {
    if (map[stat.key]) {
      throw new Error(`statsRegistry: duplicate key "${stat.key}" — defined in multiple category modules`)
    }
    map[stat.key] = stat
  }
  return map
})()

/**
 * Registre ordonné des visualisations consommé par tous les call-sites
 * (`ZoneDashboards`, `ComparisonStatsGrid`, dérivation `visibleStats` /
 * `statsOrder`, parsing URL `?stats=`). L'ordre suit `ORIGINAL_ORDER`.
 */
export const STATS_REGISTRY: StatDefinition[] = ORIGINAL_ORDER.map(key => {
  const stat = ALL_STATS_BY_KEY[key]
  if (!stat) {
    throw new Error(`statsRegistry: stat "${key}" listed in ORIGINAL_ORDER is missing from category modules`)
  }
  return stat
})

// Garde-fou symétrique : dev-warn si une entrée présente dans un module catégorie est absente d'ORIGINAL_ORDER
// (ajout de stat sans propagation dans l'ordre maître = stat invisible côté UI par défaut).
// Note : on utilise `console.error` plutôt que `console.warn` car `scripts/remove-debug-logs.js`
// strippe les warn/log/debug en `npm run build:prod`, mais préserve `console.error`. Ces invariants
// sont des erreurs de configuration dev-time (clé orpheline) — error-level est sémantiquement adapté.
if (process.env.NODE_ENV !== 'production') {
  const orderSet = new Set(ORIGINAL_ORDER)
  for (const key of Object.keys(ALL_STATS_BY_KEY)) {
    if (!orderSet.has(key)) {
      console.error(
        `[statsRegistry] entry "${key}" present in category module but missing from ORIGINAL_ORDER — will be invisible by default. Add it to ORIGINAL_ORDER in src/lib/statsRegistry/index.ts.`
      )
    }
  }
}

/**
 * Story `backlog-embed-sites-autorises` (D8, AC17) : la stat a-t-elle un rendu intégré ?
 * Vrai si et seulement si elle existe au registre et que son `component` n'est pas `null`.
 *
 * ⛔ Prédicat UNIQUE : les producteurs de code d'intégration (« Code embed ») ne passent
 * `onEmbed` que s'il est vrai. Sans lui, `cartePointages` et `listeEspeces` distribuaient un
 * code qui affiche « Graphique introuvable » (`EmbedChartClient`).
 */
export function statEstIntegrable(statKey: string): boolean {
  const stat = ALL_STATS_BY_KEY[statKey]
  return stat !== undefined && stat.component !== null
}

/**
 * Story `backlog-vue-tableau-2` (D2-2) : la stat offre-t-elle une Vue tableau ? La disponibilité du
 * bouton vient du DESCRIPTEUR, jamais d'un calcul de table : `projetee` et `extraite` en ont une ;
 * `liste` (la liste est le tableau), `exemptee` et `absente`, non.
 */
export function tableOuvrable(table: DescripteurTable): boolean {
  return table.mode === 'projetee' || table.mode === 'extraite'
}

/** Union des clés de visualisations disponibles, dérivée du registre ordonné. */
export type StatsKeys = typeof STATS_REGISTRY[number]['key']
