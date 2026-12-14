// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * MOTEUR DE RE-DÉRIVATION GRAIN-LIGNE GÉNÉRALISÉ (story 18-33, AC1).
 *
 * Cœur PUR unique de la re-dérivation des surfaces de fiche. Au lieu de proliférer un
 * `grainXxxOverride` dédié par carte (anti-pattern — la phéno avait le sien,
 * `grainPhenoOverride`, 17-5), TOUTE carte filtrable re-dérive sa surface via CE moteur :
 *
 *     selecteur( filterRows( ficheBaseUniverse(rows, filters), filters, grainOpts ) )
 *
 * (ou `filterRowsExcludingAxis` quand l'ABSCISSE de la carte EST un axe filtré — la phéno
 * exclut `mois` pour garder les 12 mois visibles, le mois cliqué étant SURLIGNÉ).
 *
 * Clients (story 18-33) :
 *  - **phéno** (`FicheCrossFilterBindingBase`) = 1ᵉʳ client (iso-comportement, AC4 — filet TDD) ;
 *  - **`fiche.especes`** (`especesFromRows`) = 1ᵉʳ client MÉTIER (bug P0 « liste qui ment », AC2).
 *
 * `ficheBaseUniverse` AVANT le filtrage = le SÉLECTEUR DE SOURCE des comptes d'observations
 * (story `backlog-comptage-obs-distinctes-3-fiches-filtrees`, D2) : sans lieu posé, la matière
 * DISTINCTE (`opts.distinct`, une ligne par observation), avec lieu les lignes de zone. NE JAMAIS
 * filtrer `rows` brut. Pur, zéro I/O, zéro React.
 */
import {
  filterRows,
  filterRowsExcludingAxis,
  filterRowsExcludingYearSelection,
  ficheBaseUniverse,
  type FicheFilterableRow,
  type FicheGrainPredicateOpts,
  type FicheFilterAxisName,
} from './selectors'
import type { FicheFilterState } from './types'

/** Options du moteur — toutes optionnelles SAUF `distinct`, que chaque carte doit nommer. */
export interface RedriveOpts<R> {
  /**
   * Matière DISTINCTE (sans dimension zone) de la fiche, ou `null` si elle manque (VM absente,
   * flux en échec) — repli sur les lignes de commune, comportement d'avant la story comptage 3.
   * ⛔ OBLIGATOIRE, et c'est voulu : un `redriveSurface` qui l'oublierait sommerait des
   * rattachements de zone sans rien casser de visible. Le compilateur désigne chaque oubli.
   */
  distinct: R[] | null
  /** Accesseurs des axes grain-ligne (taxo/groupe/LR/réglementaire) — injectés, jamais structurels. */
  grainOpts?: FicheGrainPredicateOpts<R>
  /** Année de référence INJECTÉE (jamais `new Date()` dans le pur) — pilote l'exclusion « année en cours ». */
  currentYear?: number
  /**
   * Axe à NEUTRALISER du filtrage (`filterRowsExcludingAxis`) quand l'ABSCISSE de la carte
   * EST cet axe (phéno → `'mois'`). Absent ⇒ `filterRows` COMPLET (intersection de TOUS les
   * axes) — c'est le mode des cartes dont l'abscisse n'est pas un axe (KPI, statuts, especes).
   */
  excludeAxis?: FicheFilterAxisName
  /**
   * Mode P14, 2ᵉ étage (story 18-34) — pour les cartes dont l'ABSCISSE EST l'ANNÉE
   * (`observationsAnnuelles`/`richesseAnnuelle`/`fiche.accumulationObs`) : EXCLURE le seul SET
   * d'années cliqué (`selectedAnnees`) tout en GARDANT la BORNE `annee` (route vers
   * `filterRowsExcludingYearSelection`). La borne CLIPPE l'axe X (« Depuis 2000 ») = filtre ; le
   * set est NEUTRALISÉ (sinon 1 barre — anti-effondrement) et seulement SURLIGNÉ au call-site
   * (`anneeHighlightValue`). DISTINCT de `excludeAxis:'annee'` (qui jetterait AUSSI la borne).
   *
   * ⚠️ MUTUELLEMENT EXCLUSIF avec `excludeAxis` : poser les deux est une erreur de programmation
   * (une carte a UNE abscisse) → garde explicite (throw). Absent/`false` ⇒ comportement inchangé
   * (non-régression des clients 18-33 phéno/especes).
   */
  excludeYearSelection?: boolean
}

/**
 * Re-dérive UNE surface depuis la matière (grain-ligne `ObservationFiltrableRow[]` côté taxon,
 * UNION `TerritoireBreakdownRow[]` côté phéno espèce) filtrée. `selector` est le réducteur PUR
 * de la carte (`phenoFromRows`, `especesFromRows`, …) — il reçoit les lignes DÉJÀ filtrées.
 *
 * Générique sur la matière (`R extends FicheFilterableRow`) ET la surface (`S`) → un seul moteur
 * sert toutes les cartes. L'appelant garde la décision « re-dériver vs servir le payload verbatim »
 * (court-circuit `!filterable`/aucun axe/override serveur) — le moteur ne fait QUE la composition.
 */
export function redriveSurface<R extends FicheFilterableRow, S>(
  rows: R[],
  state: FicheFilterState,
  selector: (rows: R[]) => S,
  opts: RedriveOpts<R>,
): S {
  // Appel non typé (test historique) sans options : même repli qu'un `distinct: null` explicite.
  const o: RedriveOpts<R> = opts ?? { distinct: null }
  // story 18-34 (AC1) — `excludeAxis` (abscisse = un axe quelconque) et `excludeYearSelection`
  // (abscisse = l'année, P14 2ᵉ étage) ciblent la MÊME notion (« neutraliser l'axe d'abscisse »)
  // par deux routes incompatibles. Une carte n'a qu'UNE abscisse : poser les deux est un bug.
  if (o.excludeAxis != null && o.excludeYearSelection) {
    throw new Error(
      'redriveSurface: `excludeAxis` et `excludeYearSelection` sont mutuellement exclusifs (une carte a UNE abscisse)',
    )
  }
  const base = ficheBaseUniverse(rows, state, o.currentYear, o.distinct ?? null)
  let filtered: R[]
  if (o.excludeAxis != null) {
    filtered = filterRowsExcludingAxis(base, state, o.excludeAxis, o.grainOpts)
  } else if (o.excludeYearSelection) {
    // P14 — garde la borne `annee` (clippe l'axe X), exclut le seul SET cliqué (surlignage).
    filtered = filterRowsExcludingYearSelection(base, state, o.grainOpts)
  } else {
    filtered = filterRows(base, state, o.grainOpts)
  }
  return selector(filtered)
}

/**
 * `grainSkipped` (story 18-33, AC5) — la matière grain-ligne a-t-elle été SAUTÉE (volume trop
 * important : `observationsFiltrablesService` skip-fetch quand `nb_obs ≥ DONNEES_TROP_VOLUMINEUSES_THRESHOLD`) ?
 * Quand `true`, `rows`/`statutsParEspece` N'EXISTENT PAS → la re-dérivation grain-ligne est
 * STRUCTURELLEMENT impossible (découverte spike 18-32 : le dégradé est la NORME sur supra dense,
 * Columbidae 107 k y bascule). Les cartes filtrables consultent ce flag pour GRISER honnêtement
 * leurs filtres user — jamais « actifs-mais-inertes ».
 *
 * PROJECTION PURE de l'état existant (`donneesVolumineuses` KPI 17-2 + matière vide) — JAMAIS une
 * nouvelle détection ni un nouveau seuil. `serverBacked` (override serveur 17-7 résolu) ⇒ `false` :
 * la matière re-fetchée DÉJÀ FILTRÉE côté serveur RÉTABLIT la re-dérivation, donc pas de grisage.
 */
export function isGrainSkipped(opts: {
  donneesVolumineuses: boolean
  grainRowsLength: number
  serverBacked?: boolean
}): boolean {
  if (opts.serverBacked) return false
  return opts.donneesVolumineuses && opts.grainRowsLength === 0
}
