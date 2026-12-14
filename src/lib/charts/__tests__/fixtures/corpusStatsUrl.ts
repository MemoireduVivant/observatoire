// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Corpus `?stats=` (story `backlog-sommaire-6-ordonner-pour-affichage`, AC9).
 *
 * Une suite de gestes par scénario, et la valeur de `new URL(lien).search` qu'elle produisait sur le
 * code d'AVANT la série sommaire (store qui replie au clic, rendu qui ne replie pas). Jamais l'URL
 * entière : `generateTerritoireShareLink` y met l'origine jsdom. Encodage tel que `URLSearchParams`
 * le produit (`%2C` pour la virgule).
 *
 * ⛔ **Les `search` sont des LITTÉRAUX, capturés une fois et recopiés à la main.** Un corpus que le
 * test recalculerait depuis le code qu'il garde serait vert par construction.
 *
 * Deux usages :
 * - ligne de base (story 6) : le code d'avant reproduisait chaque `search` ; puis, pour chaque lien,
 *   `ordonnerPourAffichage` en mode sommaire, sans section, rend l'ordre du lien lui-même, sauf les
 *   écarts listés dans `ECARTS_ACCEPTES` (tous comblés par le repli). `search` reste l'**ancien
 *   lien** : la propriété (2) vérifie qu'il rouvre le même affichage ;
 * - propriété (1), story 11b : une même suite de gestes donne la même URL dans tous les modes.
 *
 * **Après la bascule du store (story 11b, C3)**, le store garde l'ordre de clic brut et ne replie
 * plus : `searchApresBascule` est l'URL que la même suite de gestes produit désormais, écrite à la
 * main depuis les gestes. Absente, l'URL n'a pas changé : aucun repli du store n'intervenait dans
 * le scénario (gestes sans `half` à apparier, graine, restauration). Trois scénarios changent : deux
 * clics de territoire que le store appariait, et un ajout de fiche que le repli remontait devant les
 * `full` de l'ordre admin.
 *
 * Données seules : aucun import, l'exécution des gestes vit dans le test.
 */

// ─── Territoire ──────────────────────────────────────────────────────────────

export type GesteTerritoire =
  /** `toggleStatVisibility` */
  | { readonly geste: 'toggle'; readonly cle: string }
  /** `setStatVisibility` */
  | { readonly geste: 'set'; readonly cle: string; readonly visible: boolean }
  /** `setStatsFromURL` (restauration d'un `?stats=`) */
  | { readonly geste: 'url'; readonly cles: readonly string[] }
  /** `clearAllStats` */
  | { readonly geste: 'effacer' }
  /**
   * `initFromAdminConfig` avec un `stats_config` qui liste tout le registre : `visibles` dans cet
   * ordre (`visible_by_default`), `desactivees` à `enabled: false`, le reste activé et éteint.
   */
  | { readonly geste: 'admin'; readonly visibles: readonly string[]; readonly desactivees?: readonly string[] }

export interface ScenarioTerritoire {
  readonly nom: string
  /** Partant de l'état initial de `useAppStore` (graine du registre). */
  readonly gestes: readonly GesteTerritoire[]
  /** `new URL(generateTerritoireShareLink('com', '80021', {}, statsOrder)).search`, code d'avant la série */
  readonly search: string
  /** La même URL après la bascule du store (story 11b) ; absente : inchangée. */
  readonly searchApresBascule?: string
}

export const CORPUS_TERRITOIRE: readonly ScenarioTerritoire[] = [
  {
    nom: 'graine du registre, aucun geste',
    gestes: [],
    search: '?stats=groupes%2Cphenologie%2ClistesRouges%2CstatutsReglementaires%2CfunnelFraicheur%2CaccumulationCurve%2CeffortRichesse%2CtopEspeces%2CkpiCards%2ClistePatrimoniale%2CheatmapGroupe%2CsunburstTaxo%2CwaffleStatuts%2CrichesseAnnuelle%2ClisteEspeces',
  },
  {
    nom: 'retrait d’un half qui laisse un orphelin',
    gestes: [
      { geste: 'effacer' },
      { geste: 'toggle', cle: 'groupes' },
      { geste: 'toggle', cle: 'accumulationCurve' },
      { geste: 'toggle', cle: 'topEspeces' },
      { geste: 'toggle', cle: 'phenologie' },
      { geste: 'toggle', cle: 'topEspeces' },
      { geste: 'toggle', cle: 'listesRouges' },
    ],
    search: '?stats=groupes%2CaccumulationCurve%2Cphenologie%2ClistesRouges',
  },
  {
    nom: 'clics appariés par le store',
    gestes: [
      { geste: 'effacer' },
      { geste: 'toggle', cle: 'groupes' },
      { geste: 'toggle', cle: 'accumulationCurve' },
      { geste: 'toggle', cle: 'topEspeces' },
    ],
    search: '?stats=groupes%2CtopEspeces%2CaccumulationCurve',
    // Ordre de clic : `topEspeces` ne remonte plus à côté de `groupes`, c'est l'affichage qui l'y met.
    searchApresBascule: '?stats=groupes%2CaccumulationCurve%2CtopEspeces',
  },
  {
    nom: 'setStatVisibility, activation sans effet puis retrait',
    gestes: [
      { geste: 'effacer' },
      { geste: 'set', cle: 'groupes', visible: true },
      { geste: 'set', cle: 'effortRichesse', visible: true },
      { geste: 'set', cle: 'phenologie', visible: true },
      { geste: 'set', cle: 'groupes', visible: true },
      { geste: 'set', cle: 'effortRichesse', visible: false },
    ],
    search: '?stats=groupes%2Cphenologie',
  },
  {
    nom: '?stats= restauré, half non appariés',
    gestes: [{ geste: 'url', cles: ['groupes', 'accumulationCurve', 'phenologie', 'richesseAnnuelle'] }],
    search: '?stats=groupes%2CaccumulationCurve%2Cphenologie%2CrichesseAnnuelle',
  },
  {
    nom: '?stats= restauré avec une clé inconnue, puis un clic',
    gestes: [
      { geste: 'url', cles: ['groupes', 'cleInconnue', 'phenologie'] },
      { geste: 'toggle', cle: 'topEspeces' },
    ],
    search: '?stats=groupes%2Cphenologie%2CtopEspeces',
  },
  {
    nom: 'graine admin, half non appariés',
    gestes: [{ geste: 'admin', visibles: ['groupes', 'accumulationCurve', 'phenologie', 'heatmapGroupe'] }],
    search: '?stats=groupes%2CaccumulationCurve%2Cphenologie%2CheatmapGroupe',
  },
  {
    nom: 'clé hors adminEnabledStats écartée à la restauration',
    gestes: [
      { geste: 'admin', visibles: ['groupes', 'topEspeces'], desactivees: ['phenologie'] },
      { geste: 'url', cles: ['groupes', 'phenologie', 'topEspeces'] },
    ],
    search: '?stats=groupes%2CtopEspeces',
  },
  {
    nom: 'tout effacer',
    gestes: [{ geste: 'effacer' }],
    search: '',
  },
  {
    nom: 'un half éteint puis rallumé',
    gestes: [
      { geste: 'effacer' },
      { geste: 'toggle', cle: 'groupes' },
      { geste: 'toggle', cle: 'topEspeces' },
      { geste: 'toggle', cle: 'phenologie' },
      { geste: 'toggle', cle: 'listesRouges' },
      { geste: 'toggle', cle: 'groupes' },
      { geste: 'toggle', cle: 'groupes' },
    ],
    search: '?stats=topEspeces%2Cphenologie%2ClistesRouges%2Cgroupes',
  },
  {
    nom: 'clés rendues hors grille (full, component null)',
    gestes: [
      { geste: 'effacer' },
      { geste: 'toggle', cle: 'kpiCards' },
      { geste: 'toggle', cle: 'groupes' },
      { geste: 'toggle', cle: 'listeEspeces' },
      { geste: 'toggle', cle: 'cartePointages' },
      { geste: 'toggle', cle: 'phenologie' },
    ],
    search: '?stats=kpiCards%2Cgroupes%2Cphenologie%2ClisteEspeces%2CcartePointages',
    // Ordre de clic : `phenologie`, cliquée en dernier, reste en dernier dans le lien.
    searchApresBascule: '?stats=kpiCards%2Cgroupes%2ClisteEspeces%2CcartePointages%2Cphenologie',
  },
  {
    nom: 'graine admin, un clic, un retrait qui laisse un trou',
    gestes: [
      { geste: 'admin', visibles: ['phenologie', 'listesRouges', 'effortRichesse'] },
      { geste: 'toggle', cle: 'sunburstTaxo' },
      { geste: 'toggle', cle: 'listesRouges' },
    ],
    search: '?stats=phenologie%2CeffortRichesse%2CsunburstTaxo',
  },
  {
    nom: '?stats= restauré puis un half apparié au clic',
    gestes: [
      { geste: 'url', cles: ['accumulationCurve', 'groupes'] },
      { geste: 'toggle', cle: 'phenologie' },
    ],
    search: '?stats=accumulationCurve%2Cgroupes%2Cphenologie',
  },
]

// ─── Fiches ──────────────────────────────────────────────────────────────────

export type GesteFiche =
  /** `toggleStat` */
  | { readonly geste: 'toggle'; readonly cle: string }
  /** `clearStats` */
  | { readonly geste: 'effacer' }
  /** `composeStats` (composition du flux taxon à l'arrivée des cubes) */
  | { readonly geste: 'composer'; readonly cles: readonly string[] }

export interface ScenarioFiche {
  readonly nom: string
  readonly contexte: 'espece' | 'taxon'
  /**
   * Store construit comme `FicheStoreProvider` : graine `seedFicheVisibilityAdmin(contexte)`,
   * `getStatWidth: ficheStatWidth`, `reorderStats` sur `ficheOrderVisibleStats`, puis, si présente,
   * la restauration `buildFicheRestoreOptions(restauration, contexte)`.
   */
  readonly restauration?: string
  readonly gestes: readonly GesteFiche[]
  /** `serializeFicheShareState(EMPTY_FICHE_FILTERS, statsDirty ? statsOrder : undefined)`, en `search`, code d'avant la série. */
  readonly search: string
  /** La même URL après la bascule du store (story 11b) ; absente : inchangée. */
  readonly searchApresBascule?: string
}

export const CORPUS_FICHE: readonly ScenarioFiche[] = [
  { nom: 'espèce fraîche, lien sans ordre', contexte: 'espece', gestes: [], search: '' },
  {
    nom: 'espèce, retrait d’une clé',
    contexte: 'espece',
    gestes: [{ geste: 'toggle', cle: 'calendarObs' }],
    search: '?stats=fiche.kpi%2Cphenologie%2Cfiche.map%2Cfiche.statutsDetail',
  },
  {
    nom: 'espèce, ajout d’un half rangé à sa place admin',
    contexte: 'espece',
    gestes: [{ geste: 'toggle', cle: 'radialBarPheno' }],
    search: '?stats=fiche.kpi%2Cphenologie%2CradialBarPheno%2CcalendarObs%2Cfiche.map%2Cfiche.statutsDetail',
  },
  { nom: 'espèce, tout effacer', contexte: 'espece', gestes: [{ geste: 'effacer' }], search: '' },
  {
    nom: 'espèce, tout effacer puis trois clics',
    contexte: 'espece',
    gestes: [
      { geste: 'effacer' },
      { geste: 'toggle', cle: 'fiche.map' },
      { geste: 'toggle', cle: 'radialBarPheno' },
      { geste: 'toggle', cle: 'phenologie' },
    ],
    search: '?stats=phenologie%2CradialBarPheno%2Cfiche.map',
  },
  {
    nom: 'espèce, retrait d’un half d’une paire',
    contexte: 'espece',
    gestes: [
      { geste: 'toggle', cle: 'radialBarPheno' },
      { geste: 'toggle', cle: 'phenologie' },
    ],
    search: '?stats=fiche.kpi%2CradialBarPheno%2CcalendarObs%2Cfiche.map%2Cfiche.statutsDetail',
  },
  {
    nom: 'taxon composé, lien sans ordre',
    contexte: 'taxon',
    gestes: [{ geste: 'composer', cles: ['fiche.kpi', 'groupes', 'fiche.map', 'phenologie'] }],
    search: '',
  },
  {
    nom: 'taxon frais, ajout d’un half',
    contexte: 'taxon',
    gestes: [{ geste: 'toggle', cle: 'topEspeces' }],
    search: '?stats=fiche.kpi%2Cphenologie%2CradialBarPheno%2CobservationsAnnuelles%2CrichesseAnnuelle%2CtopEspeces%2Cfiche.map%2Cfiche.especes',
  },
  {
    nom: 'taxon, retrait d’un half puis ajout d’un autre',
    contexte: 'taxon',
    gestes: [
      { geste: 'toggle', cle: 'phenologie' },
      { geste: 'toggle', cle: 'groupes' },
    ],
    search: '?stats=fiche.kpi%2CradialBarPheno%2Cgroupes%2CobservationsAnnuelles%2CrichesseAnnuelle%2Cfiche.map%2Cfiche.especes',
    // Ordre admin non replié : `groupes` (rang 17) reste après `fiche.map` (rang 16) au lieu de
    // remonter à côté de `radialBarPheno`, l'orphelin que le retrait de `phenologie` a laissé.
    searchApresBascule: '?stats=fiche.kpi%2CradialBarPheno%2CobservationsAnnuelles%2CrichesseAnnuelle%2Cfiche.map%2Cgroupes%2Cfiche.especes',
  },
  {
    nom: 'espèce restaurée, half non appariés',
    contexte: 'espece',
    restauration: '?stats=phenologie,calendarObs,radialBarPheno',
    gestes: [],
    search: '?stats=phenologie%2CcalendarObs%2CradialBarPheno',
  },
  {
    nom: 'espèce restaurée, clé hors contexte écartée',
    contexte: 'espece',
    restauration: '?stats=fiche.map,sunburstTaxo,phenologie',
    gestes: [],
    search: '?stats=fiche.map%2Cphenologie',
  },
  {
    nom: 'espèce restaurée puis un clic',
    contexte: 'espece',
    restauration: '?stats=calendarObs,phenologie',
    gestes: [{ geste: 'toggle', cle: 'radialBarPheno' }],
    search: '?stats=phenologie%2CradialBarPheno%2CcalendarObs',
  },
  {
    nom: 'taxon composé puis un retrait',
    contexte: 'taxon',
    gestes: [
      { geste: 'composer', cles: ['fiche.kpi', 'groupes', 'fiche.map', 'phenologie'] },
      { geste: 'toggle', cle: 'fiche.map' },
    ],
    search: '?stats=fiche.kpi%2Cgroupes%2Cphenologie',
  },
]

// ─── Écarts acceptés (propriété (2)) ─────────────────────────────────────────

/**
 * Les liens dont l'affichage replié diffère de l'ordre du lien. Tous sont des orphelins que le code
 * d'avant laissait au milieu de la grille, et que le repli de l'affichage comble :
 * - `trou-retrait` : un retrait a laissé un `half` seul entre deux `full` ;
 * - `graine-non-repliee` : la graine (registre ou admin) n'est pas repliée par le store ;
 * - `lien-non-replie` : `setStatsFromURL` et la restauration fiche ne replient pas.
 *
 * `affiche` est écrit à la main, en littéral, depuis la règle face-à-face. Tout lien du corpus
 * absent de cette liste doit s'afficher dans l'ordre du lien lui-même.
 */
export interface EcartAccepte {
  readonly monde: 'territoire' | 'fiche'
  readonly scenario: string
  readonly raison: 'trou-retrait' | 'graine-non-repliee' | 'lien-non-replie'
  readonly affiche: readonly string[]
}

export const ECARTS_ACCEPTES: readonly EcartAccepte[] = [
  {
    monde: 'territoire',
    scenario: 'graine du registre, aucun geste',
    raison: 'graine-non-repliee',
    // `topEspeces` rejoint `funnelFraicheur`, `waffleStatuts` rejoint `sunburstTaxo`.
    affiche: [
      'groupes', 'phenologie', 'listesRouges', 'statutsReglementaires', 'funnelFraicheur', 'topEspeces',
      'accumulationCurve', 'effortRichesse', 'kpiCards', 'listePatrimoniale', 'heatmapGroupe', 'sunburstTaxo',
      'waffleStatuts', 'richesseAnnuelle', 'listeEspeces',
    ],
  },
  {
    monde: 'territoire',
    scenario: 'retrait d’un half qui laisse un orphelin',
    raison: 'trou-retrait',
    affiche: ['groupes', 'phenologie', 'accumulationCurve', 'listesRouges'],
  },
  {
    monde: 'territoire',
    scenario: '?stats= restauré, half non appariés',
    raison: 'lien-non-replie',
    affiche: ['groupes', 'phenologie', 'accumulationCurve', 'richesseAnnuelle'],
  },
  {
    monde: 'territoire',
    scenario: 'graine admin, half non appariés',
    raison: 'graine-non-repliee',
    affiche: ['groupes', 'phenologie', 'accumulationCurve', 'heatmapGroupe'],
  },
  {
    monde: 'territoire',
    scenario: 'graine admin, un clic, un retrait qui laisse un trou',
    raison: 'trou-retrait',
    affiche: ['phenologie', 'sunburstTaxo', 'effortRichesse'],
  },
  {
    monde: 'fiche',
    scenario: 'espèce restaurée, half non appariés',
    raison: 'lien-non-replie',
    affiche: ['phenologie', 'radialBarPheno', 'calendarObs'],
  },
]
