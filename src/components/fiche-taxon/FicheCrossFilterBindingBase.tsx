// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * MOTEUR DE CÂBLAGE CROSS-FILTER UNIQUE des fiches (story prep-postepic16-8 — anti-dérive).
 *
 * « Pure en bas, branché en haut, prouvé par un clic ». Au lieu de DEUX renderers
 * quasi-jumeaux (`FicheCrossFilterBinding` espèce / `FicheTaxonCrossFilterBinding` taxon) qui
 * dérivent à chaque évolution d'un case commun, ce composant porte le **squelette partagé** une
 * seule fois :
 *   - hooks store/filtres (`useFicheStore` rows/statsOrder + `useFicheFilters`),
 *   - re-dérivation phéno sous contrainte géo/année (`phenoData`),
 *   - surlignage du mois courant (`moisSelection`),
 *   - geste promu → `FicheFilterEvent` (`promotedSelect` → `applyFilterEvent`, JAMAIS `setFilter`),
 *   - garde « chipset vidé » (D4) + grille demi-écran (parité territoire `ZoneDashboards`),
 *   - les 3 cases STRICTEMENT identiques entre rangs : `phenologie`, `radialBarPheno`, `calendarObs`.
 *
 * Les cases SPÉCIFIQUES AU RANG (espèce : `fiche.kpi`/`fiche.map`/`observationsAnnuelles`/
 * `fiche.statutsDetail` ; taxon : idem + `richesseAnnuelle`/`listesRouges`/… statuts/taxo/funnel)
 * sont injectées par COMPOSITION via la prop `renderRangStat(key, ctx)` — jamais recopiées ici.
 * Aucune case commune n'est dupliquée entre les deux entrées (AC1/AC2).
 *
 * Isolation préservée (AC4) : ce moteur n'importe JAMAIS `useAppStore` ni une slice du store
 * territoire — il ne dépend que du store fiche factory (`useFicheStore`/`useFicheFilters`) et des
 * réducteurs/adaptateurs purs (15-6/16-5/16-6). Provider-scoped. `'use client'`.
 */

import React, { useMemo, useRef, useState } from 'react'
import FichePromotedChartCard from './sections/FichePromotedChartCard'
import ChartExportButton from '@/components/export/ChartExportButton'
import ChartDataTable from '@/components/export/ChartDataTable'
import ChartFullscreenDialog from '@/components/export/ChartFullscreenDialog'
import FicheCalendarObservations from './FicheCalendarObservations'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import {
  ficheChartTarget,
  ficheContexteTable,
  type FicheChartSubject,
  type FicheExportIdentity,
} from '@/lib/fiches/ficheChartHost'
import { resolveStatInfo } from '@/lib/statInfoResolver'
import StatInfoBox from '@/components/visu/StatInfoBox'
import { createFicheChartActionsHost } from '@/lib/chart-actions/createFicheChartActionsHost'
import { periodeExportFiche } from '@/lib/chart-actions/periodeExport'
import { pastillesFiltresFiche, resumeFiltresFiche, jetonsFiltresFiche } from '@/lib/fiches/pastillesFiltresFiche'
import { ChartActionsHostProvider } from '@/lib/chart-actions/ChartActionsHostContext'
import { ChartRenderProvider, type ChartRenderContextValue } from '@/contexts/ChartRenderContext'
import { MultipliciteFiltreProvider } from '@/contexts/MultipliciteFiltreContext'
import { RenduStatFicheProvider } from '@/contexts/RenduStatFicheContext'
import { dimensionEstMultipleFiche } from '@/components/dashboards/presentation/translators'
import type { ChartRenderMode } from '@/lib/chartMargins'
import { projeterTable } from '@/lib/charts/projeterTable'
import { exportChartToCSV, type ChartTableData } from '@/utils/chartDataExport'
import { GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import type { StatDefinition } from '@/lib/statsRegistry'
import { flagFicheDataExport, type FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import {
  filterRowsExcludingYearSelection,
  ficheBaseUniverse,
  availableYears as selectAvailableYears,
  showPartialYearPill,
} from '@/lib/fiches/selectors'
import { redriveSurface } from '@/lib/fiches/redriveEngine'
import { isFicheFilterUserEmpty } from '@/lib/fiches/filterEngine'
import { pilulesEtat, type EtatPilule } from '@/lib/fiches/pilulesEtat'
import { phenoFromRows } from '@/lib/fiches/crossFilterDerive'
import { filterJournalierTemporal, moisSetFromTemporal } from '@/lib/fiches/journalierFilter'
import { ficheGetColSpan } from '@/lib/visu/ficheVisibility'
import type { AffichageFiche } from '@/hooks/groupesAffiches'
import { AUCUNE_CLE_ECARTEE } from '@/hooks/groupesAffiches'
import { useGroupesAffichesDeLaFiche } from '@/hooks/useGroupesAffichesFiche'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import PhenoLinePresentation from '@/components/dashboards/presentation/PhenoLinePresentation'
import RadialBarPhenologiePresentation from '@/components/dashboards/presentation/RadialBarPhenologiePresentation'
import {
  fichePhenoToLineProps,
  fichePhenoToRadialProps,
  chartSelectionToFicheFilterEvent,
  taxoNodeSelectionToFicheFilterEvent,
} from '@/lib/fiches/ficheChartAdapters'
import { heavyChartSelectionToFicheFilterEvent } from '@/lib/fiches/ficheHeavyChartAdapters'
import type { ChartSelection, ChartActiveSelection } from '@/components/dashboards/presentation/types'
import type { TaxoNodeSelection } from '@/components/dashboards/presentation/TreemapTaxonomiquePresentation'
import type { StatInfoOverride } from '@/lib/statInfoTypes'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'

/**
 * Le nom AFFICHÉ du sujet de la fiche (titre plein écran d'un graphique), série `backlog-noms-fr`
 * (D-N1) : le nom français, le latin seul sans nom. Calculé au point de LECTURE depuis l'identité
 * d'export (rang, latin, nom de l'espèce déjà passé par `nomFrancaisEspece` au binding), parce que
 * `subject.primaire` est le `lb_nom` latin et qu'il nomme aussi le FICHIER du CSV d'un graphique
 * (`exportChartToCSV`) : lui ne change pas (D-N2). Sans identité (tests), `subject.primaire`.
 */
function nomSujetAffiche(subject: FicheChartSubject, identite: FicheExportIdentity | undefined): string {
  const latin = identite?.nomScientifique
  if (!identite || !latin || latin === '—') return subject.primaire
  if (identite.rang) return nomAffichableTaxon({ rang: identite.rang, latin }).principal
  return identite.nomVernaculaire || latin
}

/** Série phéno mensuelle brute (`stats.pheno`) — forme partagée espèce/taxon. */
type FichePhenoSerie = ReadonlyArray<{ mois_obs: number; nb_obs: number }>
/** Journalier (16-1) accepté par le calendrier — forme partagée espèce/taxon. */
type FicheJournalierSerie = ReadonlyArray<{ date_iso: string; nb_obs: number }>

/**
 * Contexte de câblage injecté aux renderers de cases SPÉCIFIQUES AU RANG. Expose ce dont les
 * cases rang ont besoin sans qu'elles re-souscrivent le store : l'état `filterable`, les
 * `filters` courants, la phéno re-dérivée, le surlignage mois et le fabricant de geste promu.
 */
export interface FicheBindingContext {
  filterable: boolean
  /**
   * Interactivité PAR CARTE (story opt-in #4) — `filterable` global (servi, grain client présent)
   * OU carte SERVER-BACKED en opt-in dégradé (`optInInteractiveKeys`). Suit la re-filtrabilité
   * RÉELLE par carte (le `redrivable`/`serverBacked` déjà calculé), JAMAIS le seul gate global
   * `filterable` (qui resterait faux en dégradé et re-créerait le bug P0 sur les cartes verbatim).
   * Les cases de rang l'utilisent pour le badge (`filterable` de `FichePromotedChartCard`) et
   * l'affordance de clic suit automatiquement (`promotedSelect` consulte le même signal).
   */
  interactiveFor: (key: string) => boolean
  filters: ReturnType<typeof useFicheFilters>['filters']
  /** Phéno re-dérivée (lieu/année) OU `stats.pheno` verbatim à l'état non filtré. */
  phenoData: FichePhenoSerie
  /** Surlignage du mois courant (axe temporal du filtre fiche). */
  moisSelection: ChartActiveSelection
  /** Fabrique le handler `onSelect` d'un chart promu (ssi filtrable) ; sinon `undefined`. */
  promotedSelect: (key: string, heavy?: boolean) => ((sel: ChartSelection) => void) | undefined
  /**
   * Fabrique le handler `onNodeSelect` du treemap taxo (geste STRUCTUREL `{level,id}`, story
   * 18-11) ssi filtrable ; sinon `undefined`. Miroir de {@link promotedSelect} mais pour le
   * geste structurel (≠ `ChartSelection`) — délègue à `taxoNodeSelectionToFicheFilterEvent`.
   */
  promotedNodeSelect: (key: string) => ((sel: TaxoNodeSelection) => void) | undefined
  /**
   * Pastille « année partielle » (story 18-29, P16) — `currentYear` si la rep `key` doit afficher
   * la pastille (`showPartialYearPill` : whitelist `YEAR_AXIS_REPS` + flag admin coché + année en
   * cours affichée), sinon `null`. Calculée UNE FOIS dans le moteur commun (case STRICTEMENT commun
   * espèce ≡ taxon) → les bindings de rang ne font que la PASSER en prop à `FichePromotedChartCard`,
   * jamais re-dériver (piège #13 du contrat de portage).
   */
  partialYearFor: (key: string) => number | null
  /**
   * Fabrique les slots de carte d'une visu (story 19-10) : `actions` (menu `ChartExportButton`
   * partagé Info/Plein écran/Tableau/PNG, en-tête), `overlay` (la Vue tableau `ChartDataTable`, zone
   * graphe `relative`) ET `chartZoneRef` (handle DOM live, slot 19-7). (a) projette `key → ChartActionTarget`
   * (`ficheChartTarget`), (b) résout le texte d'info, (c) projette `tableData` (19-3) depuis
   * `element.props`, (d) construit le host, (e) retourne `{ actions, overlay }`. `element` = le MÊME
   * élément graphique passé en `children` de la carte (parité territoire : l'élément re-rendu).
   * L'état `open` (ouverture du tableau) est porté UNE FOIS par le binding (`openTableKey`) → partagé
   * entre le déclencheur (qui toggle) et l'overlay (rendu ssi `open` ET `tableData !== null`).
   * Anti-duplication 30+ sites : chaque carte fait `{...ctx.chartActions(key, el)}` (spread des deux
   * slots, miroir l'un de l'autre — zéro threading par-site, ADR-19-11).
   */
  chartActions: (key: string, element: React.ReactElement) => { actions: React.ReactNode; overlay: React.ReactNode; chartZoneRef: React.Ref<HTMLDivElement> }
}

export interface FicheCrossFilterBindingBaseProps {
  /** `false` quand la matière territoriale est absente/tooLarge → charts non interactifs. */
  filterable: boolean
  /**
   * Flags admin par-surface (story 19-2, AC22) — threadés depuis la page (miroir `showIncompleteYear`
   * 18-29 : prop React, JAMAIS `useAppStore`, isolation du store factory préservée). Relayés à
   * `ficheChartHost` au render (intersection « dérivée ∩ flag fiche » côté host). Défaut `{}` ⇒
   * cascade `DEFAULT_FICHE` (info/fullscreen ON).
   */
  features?: FicheFlagFeatures
  /**
   * Sujet (taxon) — `{ primaire, secondaire }` construit depuis l'identité SSR-hint déjà reçue par
   * le binding de rang (espèce : nom valide / nom vern ; taxon : lb_nom / rang). Alimente le libellé
   * de la modale d'info + le titre plein écran (story 19-2, AC24). Défaut neutre si absent (tests).
   */
  subject?: FicheChartSubject
  /**
   * Identité d'export PNG (story 19-4, AC11/AC17) — threadée depuis le binding de rang (miroir
   * EXACT de `features`/`subject` 19-2), relayée dans `ctx.chartActions` → host fiche → `ChartExportButton`.
   * Prop React PURE, JAMAIS `useAppStore`. Absente ⇒ pas d'option PNG (jamais d'option morte ;
   * défaut toléré pour les tests / surfaces sans png).
   */
  exportIdentity?: FicheExportIdentity
  /**
   * Overrides DB du cadre info monde 'fiche' (story 19-15/19-17, réparation 19-18) — slice
   * `getStatInfoOverrides().fiche` threadée SSR depuis la page jusqu'ici. Passée à
   * `resolveStatInfo(key, 'fiche', statInfoOverrides)` dans `chartActions` : sans ce paramètre,
   * un texte Méthode/Intérêt saisi par l'admin pour le monde fiche (`?monde=especes`) ne
   * remontait JAMAIS jusqu'au rendu réel (résolution registry-only avant ce correctif).
   * Absent/vide ⇒ comportement inchangé (fallback registre + D4, AC1 de 19-18 déjà couvert).
   */
  statInfoOverrides?: Record<string, StatInfoOverride>
  /** Phéno vérité-terrain `/stats` (fallback à l'état non filtré + densification 12 mois). */
  statsPheno: FichePhenoSerie
  /**
   * Matière DISTINCTE de la fiche (story `backlog-comptage-obs-distinctes-3-fiches-filtrees`, D3) —
   * espèce : `stats.anMois` froid ; taxon : le flux `/obs-distinctes`. `null` ⇒ repli sur les
   * communes (comportement d'avant la story). ⛔ Obligatoire : la phéno re-dérivée SOMME `nb_obs`,
   * et sans elle un filtre « depuis 2000 » additionnait les rattachements de toutes les communes.
   */
  rowsDistinctes: TerritoireBreakdownRow[] | null
  /** Journalier (16-1, lazy) — alimente le case commun `calendarObs`. */
  journalier?: FicheJournalierSerie | null
  /**
   * Renderer des cases SPÉCIFIQUES AU RANG (composition, AC2). Reçoit la clé + le contexte de
   * câblage partagé. Retourne `null` pour une clé inconnue (parité avec l'ancien `default`).
   */
  renderRangStat: (key: string, ctx: FicheBindingContext) => React.ReactNode
  /**
   * Phéno RE-DÉRIVÉE de la matière GRAIN-LIGNE quand un axe taxo/LR/réglementaire est
   * actif (story 17-5) — EFFET VISIBLE des axes grain-ligne (la phéno se restreint au
   * sous-groupe / aux espèces statut-filtrées). Calculée par l'entrée TAXON (seule à
   * connaître `rang`/`statutsParEspece`) et injectée ici. `null`/absent ⇒ chemin Phase 1
   * inchangé (BYTE-IDENTIQUE — l'entrée ESPÈCE ne la passe jamais, AC-9).
   */
  grainPhenoOverride?: FichePhenoSerie | null
  /**
   * GATE DE RENDU par-données (story 18-17) — clés à RETIRER du `statsOrder` réellement
   * consommé par la grille, quel que soit le chemin par lequel elles y sont entrées
   * (compose gaté, toggle chipset, restore `?stats=`). Sert à faire respecter un gate de
   * dégénérescence (ex. `heatmapGroupe` mono-groupe, 18-7) au RENDU et pas seulement au
   * compose — le défaut de 18-7 était que le toggle/restore réintroduisait la visu dégénérée
   * hors compose. Filtré AVANT le mapping (jamais un `return null` tardif qui laisserait une
   * demi-case orpheline comptée par `getColSpan`). Absent/vide ⇒ aucun retrait (l'entrée
   * ESPÈCE ne le passe jamais ⇒ chemin BYTE-IDENTIQUE).
   */
  gatedOutStatKeys?: ReadonlySet<string>
  /**
   * Mode dégradé volume « lecture seule stricte » (story 18-42, Phase 0) — `'tooLarge'` ⇒ badge
   * « Lecture seule » (`LectureSeulePill`) sur les cartes communes phéno/cadran/calendrier, parité
   * EXACTE avec les cubes/KPI/carte du binding de rang. `null`/absent ⇒ aucun badge (défaut ;
   * l'entrée espèce peut le passer pour parité `tooLarge`).
   */
  readOnlyReason?: 'tooLarge' | null
  /**
   * Clés de cartes INTERACTIVES MALGRÉ `!filterable` (story opt-in #4) — en mode DÉGRADÉ volume +
   * opt-in, les cartes SERVER-BACKED (re-fetch serveur 17-7 résolu : phéno/annuels/statuts)
   * redeviennent cliquables/badgées bien que le cross-filtering CLIENT (`filterable`) reste coupé.
   * `promotedSelect`/`promotedNodeSelect` produisent un handler pour ces clés ; `ctx.interactiveFor`
   * les reflète. Absent/vide ⇒ comportement BYTE-IDENTIQUE (l'entrée ESPÈCE ne le passe jamais).
   */
  optInInteractiveKeys?: ReadonlySet<string>
  /**
   * Résolveur PAR CARTE de la raison de lecture seule (story opt-in #4) — en opt-in dégradé, la
   * lecture seule devient par carte (les cartes VERBATIM — composition/sankey/bump/calendrier/
   * funnel/heatmap — restent honnêtement en lecture seule, pilule « Lecture seule », tandis que les
   * server-backed redeviennent interactives). Calculé UNE FOIS dans le binding de rang et passé ici
   * pour les cases STRICTEMENT communs (calendrier/phéno). Absent ⇒ fallback sur `readOnlyReason`
   * global (l'entrée ESPÈCE ne le passe jamais ⇒ chemin BYTE-IDENTIQUE).
   */
  readOnlyReasonFor?: (key: string) => 'tooLarge' | null
  /**
   * Nombre de sous-espèces observées (fiche ESPÈCE seule) : libellé de la pastille du périmètre
   * dans la ligne « Filtres actifs » du PNG (story `backlog-export-png-1`, AC2). Absent ⇒ 0.
   */
  nbSousEspeces?: number
  /**
   * Story `backlog-sommaire-11b` (AC4) : l'affichage de la fiche (monde `espece` stabilisé, dispositif,
   * contexte, clés rendables), construit une fois par le Content et relayé par l'explorable. La grille
   * en lit ses groupes (le store ne replie plus, l'affichage replie) et ses ancres `data-section`
   * (`affichage.dispositif.sectionDe`, vide sans section dans le layout). Requise.
   */
  affichage: AffichageFiche
  /**
   * Story `backlog-sommaire-13a` (AC14, R13-6) : en mode « titres dans la page », le flux de
   * l'explorable (ses groupes, `GroupesFichePage`). Présent, le binding ne rend plus la grille : il
   * FOURNIT le rendu (`RenduStatFicheProvider`, `renderStat` et les clés écartées) et les providers
   * des cartes, une seule fois autour du flux. Absent : la grille historique, inchangée.
   */
  children?: React.ReactNode
  /**
   * Story `backlog-sommaire-13a` (AC14) : faux, le fournisseur reste monté (sa position dans l'arbre
   * ne dépend pas de l'état de la fiche, sinon un filtre qui vide le résultat remonterait les
   * éditoriaux) mais il est inerte : aucun `renderStat` n'est fourni. Lu seulement avec `children`.
   */
  actif?: boolean
}

const TABLE_VIDE: ChartTableData = { headers: [], rows: [] }

/**
 * Story `backlog-vue-tableau-2` (D2-2) : la Vue tableau fiche, projetée QUAND ELLE EST MONTÉE (slot
 * `overlay` ouvert, ou calque sous 1024) et à chacun de ses rendus, donc à chaque changement de
 * filtre table ouverte. Une carte dont la table est fermée ne projette rien. `null` (props vides)
 * ⇒ une table vide qui le dit, jamais un bouton qui n'ouvre rien.
 */
function TableauFiche({ calculer, ...props }: {
  calculer: () => ChartTableData | null
  title: string
  contexte?: string
  onClose: () => void
  variante?: 'boite' | 'calque'
}) {
  return <ChartDataTable data={calculer() ?? TABLE_VIDE} {...props} />
}

export default function FicheCrossFilterBindingBase({
  filterable,
  statsPheno,
  rowsDistinctes,
  journalier,
  renderRangStat,
  grainPhenoOverride,
  gatedOutStatKeys,
  readOnlyReason = null,
  optInInteractiveKeys,
  readOnlyReasonFor,
  features = {},
  subject = { primaire: '' },
  exportIdentity,
  statInfoOverrides,
  nbSousEspeces = 0,
  affichage,
  children,
  actif = true,
}: FicheCrossFilterBindingBaseProps) {
  const rows = useFicheStore((s) => s.rows)
  // story backlog-pilule-etat-unique (D5) — moitié « filtre UTILISATEUR actif » de la règle de
  // pilule : le défaut admin de borne année n'est PAS une demande de l'utilisateur.
  const adminDefaultAnneeDebut = useFicheStore((s) => s.adminDefaultAnneeDebut)
  const { filters, applyFilterEvent } = useFicheFilters()

  // story 19-8 — état d'ouverture de la Vue tableau REMONTÉ au binding (source de vérité UNIQUE,
  // au-dessus du déclencheur ∈ en-tête ET de l'overlay ∈ zone graphe `relative`) : la clé de la
  // carte dont le tableau est ouvert, ou `null`. Un clic « Tableau » toggle ; le `X`/backdrop de
  // `ChartDataTable` ferme. Une seule table ouverte à la fois (la grille re-rend déjà en bloc sur
  // chaque filtre — coût cohérent). Local au binding (pas de store global, isolation préservée).
  const [openTableKey, setOpenTableKey] = useState<string | null>(null)
  // story 19-10 — état par-carte des modales Info / Plein écran (jadis internes à l'ancien menu fiche,
  // supprimé). `ChartExportButton` (partagé) n'émet QUE des callbacks ; le binding porte l'état + rend
  // les modales (parité territoire `ZoneDashboards`). Une seule ouverte à la fois (clé de carte).
  const [openInfoKey, setOpenInfoKey] = useState<string | null>(null)
  const [openFullscreenKey, setOpenFullscreenKey] = useState<string | null>(null)
  // story 19-10 — mode de rendu LOCAL de la fiche (ADR-19-02) : `ChartRenderProvider` enveloppe la
  // grille ci-dessous ; le host fiche bascule `export-capture` le temps de la capture PNG du DOM LIVE
  // (slot+ref 19-7) → SUPPRESSION du re-render Nivo off-screen de l'ex-capture fiche dédiée (bug #3).
  const [renderMode, setRenderMode] = useState<ChartRenderMode>('dashboard')
  // story 19-10 — refs DOM des zones graphe live (slot 19-7), une par carte (stable, clé = statKey).
  // Passées à la fois à `FichePromotedChartCard.chartZoneRef` ET à `ChartExportButton.chartRef` ⇒ la
  // capture PNG vise le MÊME nœud déjà peint que le territoire (`captureChartWithExportCard`).
  const chartZoneRefs = useRef<Map<string, React.RefObject<HTMLDivElement | null>>>(new Map())
  const getChartZoneRef = (key: string): React.RefObject<HTMLDivElement | null> => {
    let ref = chartZoneRefs.current.get(key)
    if (!ref) {
      ref = React.createRef<HTMLDivElement>()
      chartZoneRefs.current.set(key, ref)
    }
    return ref
  }

  // Story 28-2.3 (AC1/D1) — le `value` du `ChartRenderProvider` est MÉMOÏSÉ, comme celui de son
  // frère `ChartActionsHostProvider` dix lignes plus bas et comme `ChartRenderStoreBridge:21`
  // côté territoire. Il s'écrivait `value={{ mode: renderMode }}` en littéral dans le JSX : un
  // objet NEUF à chaque rendu, donc une identité de contexte qui change sans que le mode change.
  // Rien n'en souffre aujourd'hui (aucun consommateur mémoïsé sous ce Provider) ; le jour où un
  // graphique sera mémoïsé (28-5.1), l'objet neuf rendrait cette mémoïsation INOPÉRANTE EN
  // SILENCE, et le symptôme (« la mémoïsation ne change rien ») ne désigne pas sa cause.
  //
  // ⛔ La dépendance est `[renderMode]`, JAMAIS `[]` : une dépendance vide compile, passe la
  // garde statique, et FIGE le mode à `'dashboard'` — la capture PNG du DOM live (19-10)
  // peindrait alors ses graphiques aux marges `dashboard` au lieu d'`export-capture`, sur un
  // PNG que personne ne regarde en test. Les deux sens sont sondés par
  // `src/components/__tests__/chartRenderProviderIdentite.test.tsx` (AC3).
  //
  // ⛔ Le hook se pose ICI, avec ses frères, JAMAIS près du `return` final : le retour anticipé
  // « aucune clé dans les groupes » (D4, « l'utilisateur a tout décoché ») en ferait un hook
  // CONDITIONNEL — React jette « Rendered fewer hooks than expected » sur ce chemin exact.
  const ctxValue = useMemo<ChartRenderContextValue>(() => ({ mode: renderMode }), [renderMode])

  // Story 18-29 (P16) — année de référence INJECTÉE (`new Date()` au niveau React/edge, jamais dans
  // un sélecteur pur ; valeur stable sur la durée de vie de la fiche). Choix `getFullYear()` (D5) =
  // miroir littéral du territoire ([filterUtils.ts:101]) → parité stricte AC5.
  const currentYear = new Date().getFullYear()
  // story 19-10 — host d'actions FICHE monté UNE FOIS (provider, grille ci-dessous). `isEnabled` =
  // cascade `flagFiche(features)` (SEULE divergence légitime) ; `getExportCardMeta` = titre `ficheVisuLabel`
  // + ligne de sujet depuis l'identité d'export (son `rang` distingue taxon et espèce, story
  // `backlog-export-png-2`) ; `setRenderMode` route vers l'état local
  // (Contexte, ADR-19-02 — JAMAIS le store fiche factory). Identité de repli neutre si absente (tests).
  //
  // Story `backlog-export-png-1` (AC2/AC4) : le PNG dit les filtres sous lesquels le graphique a été
  // calculé (`pastillesFiltresFiche`, la source des pastilles de la barre, `taxo` compris) et la
  // période FILTRÉE (`periodeExportFiche` sur les bornes de l'identité, qui sont celles des données
  // complètes). Calculé ICI, une fois pour les deux rangs : les bindings espèce et taxon ne
  // fournissent que l'identité. Les noms de lieux viennent de `rows`, comme `availableTerritoires`.
  //
  // Story `backlog-vue-tableau-2` (D2-3) : les mêmes pastilles donnent la ligne de contexte de la Vue
  // tableau (C7), le texte du PNG : calculées une fois, lues par le host et par la table.
  const pastillesFiltres = useMemo(() => {
    const nomTerritoire = (code: string) => rows.find((r) => r.code_zone === code)?.nom_zone ?? code
    return pastillesFiltresFiche(filters, { nomTerritoire, nbSousEspeces })
  }, [filters, rows, nbSousEspeces])
  const ficheActionsHost = useMemo(() => {
    const identite = exportIdentity ?? {
      nomScientifique: subject.primaire,
      nbObs: 0,
      periodeDebut: currentYear,
      periodeFin: currentYear,
      ficheUrl: '',
      orgName: GENERIC_PRODUCT_NAME,
    }
    return createFicheChartActionsHost({
      features,
      identity: { ...identite, ...periodeExportFiche(identite, filters, currentYear) },
      filtersSummary: resumeFiltresFiche(pastillesFiltres),
      filenameTokens: jetonsFiltresFiche(pastillesFiltres),
      setRenderMode,
    })
  }, [features, exportIdentity, subject.primaire, currentYear, filters, pastillesFiltres])
  const contexteTable = resumeFiltresFiche(pastillesFiltres)
  // Domaine X EFFECTIF des charts à axe année : univers post-exclusion (`ficheBaseUniverse`,
  // borne `annee` appliquée, SET d'années exclu — exactement comme `annuel`/`richesse`). Sert à
  // savoir si `currentYear` est RÉELLEMENT affiché → pas de pastille fantôme (borne `annee.max` <
  // currentYear OU taxon sans obs récente). À flag DÉCOCHÉ, `showPartialYearPill` court-circuite
  // sur `excludeIncompleteYear === false` (la pastille ne s'affiche jamais → ce calcul est neutre).
  const displayedYears = useMemo(
    () =>
      selectAvailableYears(
        filterRowsExcludingYearSelection(ficheBaseUniverse(rows, filters, currentYear, rowsDistinctes), filters),
      ),
    [rows, rowsDistinctes, filters, currentYear],
  )
  // Décision pastille calculée UNE FOIS (moteur commun) — les bindings de rang la PASSENT en prop.
  const partialYearFor = (key: string): number | null =>
    showPartialYearPill(key, filters, displayedYears, currentYear) ? currentYear : null

  // Story 18-17 : ordre RÉELLEMENT rendu = `statsOrder` privé des clés gatées par les données
  // (dégénérescence). Story `backlog-sommaire-11b` (AC4) : ce retrait est l'étape 2 de la
  // composition, AVANT l'appariement (avec les sections indisponibles sur cette fiche, story 7) ;
  // sinon un `half` retiré par un gate recréerait un orphelin au milieu d'un groupe. La grille rend
  // les GROUPES du hook : le store garde l'ordre admin non replié, l'affichage replie.
  const { groupes } = useGroupesAffichesDeLaFiche(affichage, gatedOutStatKeys ?? AUCUNE_CLE_ECARTEE)
  const sectionDe = affichage.dispositif.sectionDe

  // PHÉNO re-dérivée sous contrainte géographique OU année (prep-postEpic15-6) — on exclut le
  // seul axe temporal (`filterRowsExcludingAxis(…, 'mois')`) pour que les 12 mois restent
  // visibles (le mois cliqué se surligne via activeSelection). Axe non contraint ⇒ vérité-terrain
  // `/stats` verbatim. Logique strictement IDENTIQUE à l'ex-`phenoData` des deux bindings.
  const phenoData = useMemo<FichePhenoSerie>(() => {
    // Story 17-5 : un axe GRAIN-LIGNE actif (taxo/LR/réglementaire) prime → la phéno
    // injectée (re-dérivée du sous-groupe) gagne. `null`/absent ⇒ chemin Phase 1 byte-identique.
    if (grainPhenoOverride != null) return grainPhenoOverride
    const anneeActive = filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    if (!filterable || (filters.geographic === null && !anneeActive)) return statsPheno
    // `ficheBaseUniverse` AVANT le filtrage : sans lieu posé, restreint à `type_territoire === 'com'`
    // (= univers serveur EXACT, anti double-comptage cross-VM). Sans ce garde, un filtre ANNÉE seul
    // somme l'UNION (com+epci+znieff+…) et gonfle la phéno > KPI (bug 3439). Miroir strict de
    // `deriveKpiFromRows` (selectors.ts) et du binding annuel/taxon, qui enveloppent déjà.
    // Story 18-29 — `currentYear` injecté à `ficheBaseUniverse` : flag décoché ⇒ la phéno exclut
    // les observations de l'année en cours (parité territoire `filterObservations`, agrégation
    // mensuelle SANS l'année partielle). La phéno N'A PAS de pastille (axe mois, hors YEAR_AXIS_REPS).
    // Story 18-33 (AC1) — re-dérivée via le MOTEUR GÉNÉRALISÉ (`redriveSurface`, 1ᵉʳ client phéno).
    // Iso-comportement BYTE-IDENTIQUE à l'ex-composition inline (filet TDD `redriveEngine.test.ts`).
    // Story comptage 3 — `distinct` : sans lieu, la phéno somme les OBSERVATIONS, plus les
    // rattachements de toutes les communes (D2).
    return redriveSurface(rows, filters, phenoFromRows, { excludeAxis: 'mois', currentYear, distinct: rowsDistinctes })
  }, [grainPhenoOverride, filterable, filters, rows, rowsDistinctes, statsPheno, currentYear])

  // Surlignage mois courant (charts phéno promus) — dérivé de l'axe temporal du filtre fiche.
  const moisSelection: ChartActiveSelection = { dim: 'mois', value: filters.temporal ?? null }

  // Story 18-59 (AC1/AC7) — TEMPOREL CLIENT PUR du calendrier. Le `journalier` reçu est déjà
  // DISCRIMINANT-résolu par le wrapper amont (full/empty espèce — D ; re-query supra — C) ; ici on
  // applique UNIFORMÉMENT le filtre mois/années (décision B) via la pure fn hors-React. Listes vides
  // ⇒ identité (chemin byte-identique à avant 18-59). Le calendrier reste LECTURE SEULE (pas d'onSelect).
  const journalierFiltre = useMemo(
    () =>
      filterJournalierTemporal(journalier ?? [], {
        selectedMois: moisSetFromTemporal(filters.temporal),
        selectedAnnees: filters.selectedAnnees ?? [],
        annee: filters.annee ?? null,
      }),
    [journalier, filters.temporal, filters.selectedAnnees, filters.annee],
  )

  // story opt-in #4 — INTERACTIVITÉ PAR CARTE : `filterable` global (servi) OU carte server-backed
  // déclarée par le binding de rang (`optInInteractiveKeys`, opt-in dégradé). C'est le SEUL gate
  // d'affordance (clic + badge) — il suit la re-filtrabilité réelle par carte, jamais le `filterable`
  // global immuable (qui re-créerait le bug P0 sur les cartes verbatim composition/sankey/calendrier).
  const isInteractive = (key: string): boolean =>
    filterable || (optInInteractiveKeys?.has(key) ?? false)

  // story opt-in #4 — raison de lecture seule PAR CARTE (résolveur du binding de rang) ; à défaut, le
  // réglage GLOBAL `readOnlyReason` (lecture seule stricte 18-42, l'entrée espèce ne passe pas le résolveur).
  const resolveReadOnly = (key: string): 'tooLarge' | null =>
    readOnlyReasonFor ? readOnlyReasonFor(key) : readOnlyReason

  // story backlog-pilule-etat-unique (D4/D5) — DÉCISION de pilule d'état des 3 cases COMMUNES
  // (phéno / cadran / calendrier). La règle entière vit dans `pilulesEtat` : « ne reflète pas les
  // filtres » (lecture seule stricte OU servi verbatim en opt-in) ET « un filtre UTILISATEUR est
  // actif » — le défaut admin de borne année ne compte pas.
  // ⚠️ La garde utilisateur est portée ICI aussi, et pas seulement dans le binding de rang : en
  // lecture seule stricte la barre de filtres n'est même pas rendue, donc une pilule permanente sur
  // ces trois cartes préviendrait d'un problème qui ne peut pas se produire.
  const filtreUserActif = !isFicheFilterUserEmpty(filters, adminDefaultAnneeDebut)
  const etatPiluleFor = (key: string): EtatPilule | null =>
    pilulesEtat({ nonReflete: resolveReadOnly(key) === 'tooLarge', filtreUserActif })

  // Geste promu → FicheFilterEvent (axe-taggé) ssi la carte est INTERACTIVE (story opt-in #4) ;
  // sinon affordance off (onSelect undefined → les présentations retirent l'infobulle « Cliquer pour filtrer »).
  const promotedSelect = (key: string, heavy = false) =>
    isInteractive(key)
      ? (sel: ChartSelection) => {
          const ev = heavy
            ? heavyChartSelectionToFicheFilterEvent(sel, key)
            : chartSelectionToFicheFilterEvent(sel, key)
          if (ev) applyFilterEvent(ev)
        }
      : undefined

  // Geste STRUCTUREL treemap → FicheFilterEvent axe `taxo` (story 18-11) ssi la carte est interactive.
  const promotedNodeSelect = (key: string) =>
    isInteractive(key)
      ? (sel: TaxoNodeSelection) => {
          const ev = taxoNodeSelectionToFicheFilterEvent(sel, key)
          if (ev) applyFilterEvent(ev)
        }
      : undefined

  // story 19-11 (ADR-19-11 renverse ADR-19-07) — flag d'export de données (CSV) fiche, résolu UNE
  // FOIS via la cascade `flagFicheDataExport(features)` (par-surface ⊃ global ⊃ défaut OFF aligné
  // png/embed). `data_export` n'est PAS une `ChartCapability` (enum fermé inchangé, AC2) : la porte
  // RESTE la présence du callback `onDataExport` au call-site (miroir territoire `ZoneDashboards`).
  const dataExportEnabled = flagFicheDataExport(features)

  // story 19-10 — fabrique unique des slots de carte. `ChartExportButton` PARTAGÉ (world-agnostic)
  // remplace l'ancien menu fiche forké (supprimé) : il lit le host fiche via `useChartActionsHost()` (monté
  // par le provider de la grille), `isEnabled` décide de la visibilité, la capture PNG vise le DOM
  // LIVE (slot+ref 19-7) via `captureChartWithExportCard`. La DISPONIBILITÉ d'action (info text, table
  // projetable) gate le callback (zéro option morte). Le binding rend les modales Info/Plein écran
  // (jadis internes au fork) + l'overlay Vue tableau (slot zone graphe `relative`, 19-8).
  const chartActions = (key: string, element: React.ReactElement): { actions: React.ReactNode; overlay: React.ReactNode; chartZoneRef: React.Ref<HTMLDivElement> } => {
    const target = ficheChartTarget(key)
    // story 19-3 — table projetée DEPUIS LES PROPS du graphique (`element.props` = la MÊME source
    // que les pixels, ADR-19-03 ; aucune nouvelle requête/recalcul). Projecteur PUR par famille :
    // `presentationKind` undefined (famille non projetable) ⇒ pas d'appel ⇒ `null` ⇒ pas d'option Table.
    // story backlog-vue-tableau-1 (D1-4) : projecteur COMMUN aux deux mondes, nourri du `ContexteTable`
    // du descripteur `table` de la clé (mesure, dimension) : en-têtes et mois selon le contrat C1 à C9.
    // story backlog-vue-tableau-2 (D2-2) : la projection n'est plus CALCULÉE ici, à chaque rendu de
    // chaque carte ; elle l'est par `TableauFiche`, une fois monté (table ouverte, ou calque), et au
    // clic CSV. La disponibilité du bouton vient de la famille projetable, soit du descripteur
    // `projetee` (équivalence verrouillée par `descripteurTable.test.ts`).
    const famille = target.presentationKind
    const calculerTable = famille
      ? () => projeterTable(famille, (element.props ?? {}) as unknown, ficheContexteTable(key))
      : null
    // story 19-16 — RECÂBLAGE vers le resolver world-aware (19-15) : on résout le `StatInfo` COMPLET
    // (méthode + intérêt + axes) en monde `'fiche'` — override DB (`stat_info_overrides`, monde
    // `'fiche'`) ?? défaut natif `fiche.*` ?? défaut promu ?? fallback texte TERRITOIRE (D4) — au lieu
    // de l'ex-`resolveFicheInfoText` (méthode seule pour la modale 19-2). `statInfoOverrides` (SSR-hint
    // threadé depuis la page, story 19-18 — réparation du trou 19-16/19-17 : l'admin pouvait éditer un
    // texte fiche sans qu'il n'atteigne jamais ce call-site) couvre les 9 clés natives + les 26 promues.
    // `null` ⇒ pas de bouton « i » (AC7), pas de box vide (contrat resolver 19-15).
    const ficheInfo = resolveStatInfo(key, 'fiche', statInfoOverrides)
    const label = ficheVisuLabel(key)
    const open = openTableKey === key
    const infoOpen = openInfoKey === key
    const chartZoneRef = getChartZoneRef(key)
    // story 19-11 — handler CSV « Exporter les données » : MÊME `exportChartToCSV` partagé que le
    // territoire (`@/utils/chartDataExport`, NON touché — territoire = baseline) nourri de la MÊME
    // matière `ChartTableData` que la Vue tableau (`tableData`, source unique ADR-19-03) ⇒ table et
    // CSV ne peuvent diverger. Passé SSI le flag fiche est ON ET la famille projetable (`tableData !==
    // null`, AC10 : pas de table ⇒ pas d'export — l'entrée se masque d'elle-même). `chartTitle` =
    // `label` (`ficheVisuLabel`) ; `nomZone`-équivalent = `subject.primaire` (sujet taxon). `filterDesc`
    // = undefined (aucun formateur de filtres fiche existant — AC5, pas de nouveau formateur ; le CSV
    // omet alors la ligne méta « Filtres »). Mode données limitées ⇒ binding non monté (bascule
    // <DonneesLimitees> en amont) ⇒ AC8 satisfaite PAR CONSTRUCTION, aucune garde runtime ici.
    let onDataExport: (() => void) | undefined
    if (dataExportEnabled && calculerTable !== null) {
      const calculer = calculerTable // narrowed (capturé non-null pour le closure)
      onDataExport = () => {
        const data = calculer()
        // Série `backlog-noms-fr` (story 4) : la ligne « Territoire: … » dit le nom affiché
        // (« Oiseaux ») ; `subject.primaire` (latin) nomme toujours le FICHIER, inchangé (D-N2, AC5).
        if (data) exportChartToCSV(data, label, nomSujetAffiche(subject, exportIdentity), undefined, subject.primaire)
      }
    }
    const actions = (
      <>
        {/* story 19-16 — bouton « i » permanent (D1) : `onShowInfo` passé SSI `ficheInfo` non-null
            (AC5/AC7 — sinon l'option Info se masque, pas de box vide). Info et Tableau partagent le
            MÊME slot overlay (zone graphe) ⇒ mutuellement exclusifs : ouvrir l'un ferme l'autre. */}
        <ChartExportButton
          chartRef={chartZoneRef}
          chartKey={key}
          onShowInfo={ficheInfo ? () => { setOpenTableKey(null); setOpenInfoKey((k) => (k === key ? null : key)) } : undefined}
          onFullscreen={() => setOpenFullscreenKey(key)}
          onTable={calculerTable !== null ? () => { setOpenInfoKey(null); setOpenTableKey((k) => (k === key ? null : key)) } : undefined}
          onDataExport={onDataExport}
          // Story backlog-smartphone-8 (T5) : sous 1024, Infos et Vue tableau s'ouvrent dans le
          // calque de la carte (hôte : `FichePromotedChartCard`), pas dans le slot `overlay` : le
          // contenu est le MÊME composant partagé, en variante `calque` (sans en-tête, la sortie
          // appartient au calque). `onClose` y est inerte ; il garde la forme du contrat.
          contenuInfos={ficheInfo ? <StatInfoBox info={ficheInfo} title={label} onClose={() => setOpenInfoKey(null)} variante="calque" /> : undefined}
          contenuTableau={calculerTable !== null ? <TableauFiche calculer={calculerTable} title={label} contexte={contexteTable} onClose={() => setOpenTableKey(null)} variante="calque" /> : undefined}
        />
        {/* Plein écran — `ChartFullscreenDialog` réutilisé TEL QUEL ; `stat` minimal (cast documenté). */}
        <ChartFullscreenDialog
          stat={{ title: label } as StatDefinition}
          element={element}
          nomZone={nomSujetAffiche(subject, exportIdentity)}
          open={openFullscreenKey === key}
          onClose={() => setOpenFullscreenKey(null)}
        />
      </>
    )
    // story 19-16 — slot overlay PARTAGÉ (même nœud DOM que la vue tableau, AC4) : box info OU table,
    // jamais les deux (toggles mutuellement exclusifs ci-dessus). `StatInfoBox` = composant PARTAGÉ
    // territoire (frosted-glass `absolute inset-0`, toggle au clic D1) ; `ficheInfo` résolu en amont.
    const overlay = infoOpen ? (
      <StatInfoBox info={ficheInfo} title={label} onClose={() => setOpenInfoKey(null)} />
    ) : open && calculerTable !== null ? (
      <TableauFiche calculer={calculerTable} title={label} contexte={contexteTable} onClose={() => setOpenTableKey(null)} />
    ) : null
    return { actions, overlay, chartZoneRef }
  }

  const ctx: FicheBindingContext = { filterable, interactiveFor: isInteractive, filters, phenoData, moisSelection, promotedSelect, promotedNodeSelect, partialYearFor, chartActions }

  function renderStat(key: string): React.ReactNode {
    switch (key) {
      // — Cases STRICTEMENT communs (espèce ≡ taxon) : présentation partagée (16-5/16-6) via
      //   adaptateur fiche pur, sans store territoire. Source unique (AC1). —
      case 'phenologie': {
        // story opt-in #4 — `filterable`/`readOnlyReason` PAR CARTE : la phéno est server-backed en
        // opt-in dégradé → interactive (badge + clic + infobulle) sans pilule « Lecture seule ».
        // story 19-2 — élément défini UNE fois (children + fullscreenElement = même élément).
        const el = (
          <PhenoLinePresentation
            {...fichePhenoToLineProps(phenoData ?? statsPheno)}
            activeSelection={moisSelection}
            onSelect={promotedSelect('phenologie')}
          />
        )
        return (
          <FichePromotedChartCard statKey="phenologie" filterable={isInteractive('phenologie')} etatPilule={etatPiluleFor('phenologie')} title={ficheVisuLabel('phenologie')} {...chartActions('phenologie', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      case 'radialBarPheno': {
        const el = (
          <RadialBarPhenologiePresentation
            {...fichePhenoToRadialProps(phenoData ?? statsPheno)}
            activeSelection={moisSelection}
            onSelect={promotedSelect('radialBarPheno')}
          />
        )
        return (
          <FichePromotedChartCard statKey="radialBarPheno" filterable={isInteractive('radialBarPheno')} etatPilule={etatPiluleFor('radialBarPheno')} title={ficheVisuLabel('radialBarPheno')} {...chartActions('radialBarPheno', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      case 'calendarObs':
        // story opt-in #4 — le calendrier est VERBATIM (pas de voie serveur en dégradé : grain jour
        // jamais re-fetché) → reste honnêtement en lecture seule en opt-in (pilule via resolveReadOnly).
        // story 18-59 — `unfilteredHint` RETIRÉ : les données du calendrier sont désormais RÉACTIVES aux
        // filtres (temporel client pur + re-query/tout-ou-rien discriminant) → le chip entonnoir
        // doit apparaître (entrée `calendarObs` dans FICHE_STAT_AXIS_NATURE). Garder `unfilteredHint`
        // masquerait un chip pourtant honnête (le calendrier EST affecté, décision F).
        {
          /* Fenêtre paginée de 4 ans + boutons (state local) — anti-débordement, parité
             territoire (story prep-postepic16-3, P11). LECTURE SEULE AU CLIC (story 17-4, verdict
             spike 17-3, AC7 18-59) : pas de `onSelect` → pas de cross-filter jour (le grain jour
             n'existe pas dans le moteur, contrat 17-2 figé au grain mois). Seules les DONNÉES
             (`journalierFiltre`) sont réactives aux filtres posés ailleurs (mois/années + discriminant). */
          const el = (
            <FicheCalendarObservations
              journalier={journalierFiltre}
              isHighlighting={filters.temporal !== null}
            />
          )
          return (
            <FichePromotedChartCard statKey="calendarObs" filterable={isInteractive('calendarObs')} etatPilule={etatPiluleFor('calendarObs')} title={ficheVisuLabel('calendarObs')} {...chartActions('calendarObs', el)}>
              {el}
            </FichePromotedChartCard>
          )
        }
      // — Cases SPÉCIFIQUES AU RANG : injectés par composition (AC2). —
      default:
        return renderRangStat(key, ctx)
    }
  }

  // Story `backlog-sommaire-13a` (AC14) : en mode page, le binding FOURNIT le rendu, l'explorable
  // rend le flux (en-têtes, une grille par groupe, éditoriaux). Les providers des cartes enveloppent
  // tout le flux une fois, dans tous les états : seul le contexte de rendu devient `null` (inerte).
  // Avant le retour anticipé D4 : en mode page, « tout décoché » laisse les en-têtes et leurs pilules.
  if (children !== undefined) {
    return (
      <ChartActionsHostProvider value={ficheActionsHost}>
        <MultipliciteFiltreProvider value={dimensionEstMultipleFiche}>
          <ChartRenderProvider value={ctxValue}>
            <RenduStatFicheProvider value={actif ? { renderStat, ecartees: gatedOutStatKeys ?? AUCUNE_CLE_ECARTEE } : null}>
              {children}
            </RenduStatFicheProvider>
          </ChartRenderProvider>
        </MultipliciteFiltreProvider>
      </ChartActionsHostProvider>
    )
  }

  // D4 : l'utilisateur a tout retiré du chipset → message DIGNE (cohérence « Tout effacer »).
  if (groupes.every((g) => g.cles.length === 0)) {
    return (
      <p className="text-sm text-gray-500 italic p-2">
        Aucune statistique affichée — réactivez-en une depuis le chipset ci-dessus.
      </p>
    )
  }

  // Grille demi-écran (story 16-7, A.12) — miroir territoire `ZoneDashboards` ; une grille par groupe
  // de l'affichage (story `backlog-sommaire-11b`), la parité half/full calculée DANS LE GROUPE
  // (`ficheGetColSpan(groupe.cles, key)`), sur l'ensemble RENDU (gated DATA 18-17), jamais sur le
  // registre brut ni sur la page. Le KPI/la carte/la phéno full prennent 2 colonnes ; les half se font face.
  // story 19-10 — `ChartActionsHostProvider` (host fiche) + `ChartRenderProvider` (mode local) enveloppent
  // la grille : `ChartExportButton` lit le host via Contexte, et les charts se re-peignent en
  // `export-capture` le temps de la capture PNG du DOM LIVE (pas de re-mount off-screen — bug #3 fermé).
  return (
    <ChartActionsHostProvider value={ficheActionsHost}>
      {/* Story backlog-smartphone-11 : au doigt, le bouton de l'étiquette dit « Ajouter » ou
          « Filtrer sur » selon que le clic empile EN FICHE (`ordre`/`famille` y remplacent). */}
      <MultipliciteFiltreProvider value={dimensionEstMultipleFiche}>
      <ChartRenderProvider value={ctxValue}>
        {groupes.filter((groupe) => groupe.cles.length > 0).map((groupe) => (
          <GrilleGroupeFiche
            key={groupe.id}
            id={groupe.id}
            cles={groupe.cles}
            colSpan={(key) => ficheGetColSpan(groupe.cles, key)}
            rendre={renderStat}
            sectionDe={sectionDe}
          />
        ))}
      </ChartRenderProvider>
      </MultipliciteFiltreProvider>
    </ChartActionsHostProvider>
  )
}

/**
 * LA grille d'un groupe de fiche (story `backlog-sommaire-11b`, AC4 ; story `backlog-sommaire-13a`,
 * AC9) : un seul rendu pour les deux chemins, la grille historique du binding et la grille de chaque
 * groupe en mode page (`GroupesFichePage`). Mêmes classes que `ZoneDashboards`.
 *
 * `horsGrille` (mode page seulement) : les blocs que l'explorable rend lui-même (éditoriaux,
 * `fiche.especes`), en pleine largeur, à leur place dans le groupe ; leur conteneur est
 * CONDITIONNEL (un `null` ne dépose aucun nœud), comme dans la pile historique.
 */
export function GrilleGroupeFiche({ id, cles, colSpan, rendre, sectionDe, horsGrille }: {
  id: string
  cles: readonly string[]
  colSpan: (key: string) => string
  rendre: (key: string) => React.ReactNode
  sectionDe: ReadonlyMap<string, string>
  horsGrille?: ReadonlySet<string>
}) {
  return (
    // `gap-espace-cadre` (story `backlog-mobile-4-rythme-vertical-fiches`, D3) : l'écart entre
    // cartes est celui de toutes les piles de la fiche, une valeur par gabarit.
    <div className="grid grid-cols-1 lg:grid-cols-2 lg:grid-flow-dense gap-espace-cadre w-full" data-pile-cadres data-groupe-affiche={id}>
      {cles.map((key) => {
        const node = rendre(key)
        if (horsGrille?.has(key)) {
          return node ? (
            <div key={key} className={`${colSpan(key)} empty:hidden`} data-section={sectionDe.get(key)}>
              {node}
            </div>
          ) : null
        }
        // Story 28-3.0 (A5/D7) — l'ancre de section est le CONTENEUR D'ITEM, pas
        // `FichePromotedChartCard` : trois des cinq natifs analytiques (`fiche.map`,
        // `fiche.statutsDetail`, `fiche.repartitionLr`) ne passent PAS par ce composant, et
        // ancrer là aurait laissé la section « Carte » grisée à 0 sur toutes les fiches.
        //
        // ⚠️ Le `<div>` reste INCONDITIONNEL (le packing `ficheGetColSpan` en dépend) ; c'est
        // l'ATTRIBUT qui est conditionnel. `renderStat(key)` peut rendre `null`
        // (`fiche.statutsDetail` sans famille rendable) : une ancre de hauteur nulle
        // fausserait le « k/N » de 28-3.2 et pourrait entrer dans la bande de lecture de
        // l'observateur. `?? undefined` ⇒ React n'émet AUCUN attribut (jamais `?? ''`).
        //
        // ⚠️ `empty:hidden` (mobile-4, D3) : un item vide occupait sa propre rangée en colonne
        // unique et recevait deux écarts ; en deux colonnes, il laissait une demi-cellule
        // blanche. Masqué, il sort de la grille : les cartes suivantes remontent.
        return (
          <div
            key={key}
            className={`${colSpan(key)} empty:hidden`}
            data-section={node ? sectionDe.get(key) : undefined}
            data-visu={key}
          >
            {node}
          </div>
        )
      })}
    </div>
  )
}
