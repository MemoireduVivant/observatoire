// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `presentationKind` — ENSEMBLE FERMÉ des familles de présentation Nivo projetables en table
 * + map `component → presentationKind` (Epic 19, story 19-3, ADR-19-03 / Q5 §9 TRANCHÉ).
 *
 * Module PUR et TRANSVERSE (`src/lib/charts/`) : il ne contient que de la DONNÉE littérale
 * (chaînes), aucun import de `StatDefinition`/`FicheVisuEntry`/store/DB/React. Les noms de
 * `component` ci-dessous sont les valeurs `StatDefinition.component` du registre territoire —
 * de la **donnée** (clés de lookup), jamais un import de type (garde #3 préservée).
 *
 * SOURCE UNIQUE DE VÉRITÉ de la liste des familles (AC4) — TROIS consommateurs s'y alignent et
 * un test de cohérence (AC16) le verrouille :
 *   1. `deriveCapabilities.ts` peuple `TABLE_PROJECTABLE_PRESENTATION_KINDS` depuis
 *      {@link FICHE_TABLE_PRESENTATION_KINDS} (la branche `chart + table` s'allume) ;
 *   2. le résolveur `resolveFichePresentationKind` (ficheChartHost.ts) ne produit QUE des
 *      valeurs ∈ cet ensemble via {@link COMPONENT_TO_PRESENTATION_KIND} (+ entrées natives) ;
 *   3. le projecteur `buildFicheTableData` (lib/fiches) a UN `case` par valeur de l'ensemble.
 *
 * Q5 TRANCHÉ (AC1/AC2) — **toutes** les familles atteignables depuis le registre fiche sont
 * projetables DEPUIS LEURS PROPS (la même source que le graphique, ADR-19-03). L'échappatoire
 * heavy (`obsFiltrables`, cap ≤2) reste **VIDE** : `heatmap` porte `rawY` (counts bruts) et
 * `calendar` porte `journalier {date_iso,nb_obs}` — leurs props suffisent à une table FIDÈLE,
 * aucun n'a besoin d'un extracteur lourd. Voir Dev Notes 19-3 « buildFicheTableData ».
 */

/**
 * Map `StatDefinition.component` → `presentationKind` (famille de prop-shape projetable).
 *
 * Plusieurs composants partagent une famille quand leurs props se projettent à l'IDENTIQUE
 * (consolidation documentée AC1) : les 3 barres annuelles + le streamgraph d'évolution → `bar`
 * (tous `data/points {index, …keys}` + `keys`) ; `GroupBubble` (circle-packing) → `pie` ;
 * `AreaBumpFamilles`/`BumpStatutsLR` → `bump` ; `StatusTreemap` → `treemap` (même arbre
 * `{id, value?, children?}`). Un composant non listé ⇒ `undefined` ⇒ pas de table (honnête).
 */
export const COMPONENT_TO_PRESENTATION_KIND: Record<string, string> = {
  // — barres indexées / empilées (`data|points: {index, …keys}[]` + `keys?`) —
  ObservationsAnnuellesBar: 'bar',
  RichesseAnnuelleBar: 'bar',
  DecouvertesAnnuellesBar: 'bar',
  GroupsEvolutionStream: 'bar', // streamgraph (X = année, séries = groupes) ≡ barres empilées tabulaires
  // — barre catégorielle (`data: {id, category, value}[]`) —
  RedListBar: 'redListBar',
  // — barres « top espèces » (`bars: {cdRef, nomVern, nomValide, groupe, nbObs}[]`) —
  TopEspecesBar: 'topEspeces',
  // — séries x/y (line / accumulation flat / effort-richesse) —
  PhenoLine: 'line',
  AccumulationCurve: 'line',
  EffortRichesseLine: 'line',
  // — barres radiales (séries x/y, mois en abscisse) —
  RadialBarPhenologie: 'radialBar',
  // — secteurs / bulles (`{id, value, label?}`) —
  PieGroupes: 'pie',
  GroupBubble: 'pie',
  // — waffle (`{id, label, value}` + total) —
  WaffleStatutsConservation: 'waffle',
  // — entonnoir (4 cohortes) —
  FunnelFraicheur: 'funnel',
  // — radar (axes × familles, valeurs brutes par tooltip) —
  RadarComparaison: 'radar',
  // — coordonnées parallèles (1 ligne / famille, axes normalisés, valeurs brutes `_raw` ;
  //   story backlog-vue-tableau-7, D7-3) —
  ParallelCoordinatesFamilles: 'parallel',
  // — marimekko (colonnes de largeur variable, cellules par catégorie ; présentation extraite,
  //   story backlog-vue-tableau-7, D7-3) —
  MarimekkoGroupesStatuts: 'marimekko',
  // — heatmap (lignes × colonnes, `rawY` = count brut) —
  HeatmapMoisGroupe: 'heatmap',
  // — swarm (1 point / espèce) —
  SwarmplotEspeces: 'swarm',
  // — scatter (1 point / famille, richesse × abondance) —
  ScatterRichesseAbondance: 'scatter',
  // — bump (séries temporelles de rang/valeur) —
  BumpFamilles: 'bump',
  AreaBumpFamilles: 'bump',
  BumpStatutsLR: 'bump',
  // — sankey (liens source→cible) —
  SankeyGroupesStatuts: 'sankey',
  // — chord (matrice symétrique) —
  ChordGroupesStatuts: 'chord',
  // — réseau (nœuds + liens ; la Galaxie : groupe → famille, story backlog-vue-tableau-4, D4-4) —
  NetworkGalaxie: 'network',
  // — arbres hiérarchiques (`{id, value?, children?}`) —
  TreemapTaxonomique: 'treemap',
  StatusTreemap: 'treemap',
  SunburstTaxonomique: 'sunburst',
  // — arbre du vivant (dendrogramme `{name, level, value?, children?}`, story backlog-vue-tableau-6) —
  TreeTaxonomique: 'tree',
  // — calendrier (jours `{date_iso, nb_obs}` côté fiche) —
  CalendarObservations: 'calendar',
}

/**
 * ENSEMBLE FERMÉ des `presentationKind` projetables en table — dérivé (sans doublon) des valeurs
 * de {@link COMPONENT_TO_PRESENTATION_KIND}. Les clés FICHE-NATIVES (résolues hors registre, ex.
 * `fiche.accumulationObs → 'line'`) n'ajoutent AUCUNE famille neuve (leur kind est déjà couvert).
 * C'est l'ensemble que `deriveCapabilities` charge dans `TABLE_PROJECTABLE_PRESENTATION_KINDS`.
 */
export const FICHE_TABLE_PRESENTATION_KINDS: readonly string[] = Array.from(
  new Set(Object.values(COMPONENT_TO_PRESENTATION_KIND)),
)
