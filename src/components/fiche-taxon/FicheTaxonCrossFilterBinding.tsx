// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Renderer de la FAMILLE ANALYTIQUE de la fiche TAXON SUPRA — point d'entrée MINCE sur le moteur
 * de câblage cross-filter unique `FicheCrossFilterBindingBase` (story prep-postepic16-8, anti-dérive).
 *
 * Miroir SUPRA de `FicheCrossFilterBinding` (espèce) : le squelette + les 3 cases STRICTEMENT
 * communs (`phenologie`/`radialBarPheno`/`calendarObs`) vivent dans le moteur partagé. Ce fichier
 * n'injecte QUE les cases SPÉCIFIQUES AU TAXON via `renderRangStat` :
 *   - `fiche.kpi` (4 KPI dont « nb espèces » — RE-DÉRIVÉ client du grain-ligne, story 17-2 ;
 *     badge d'honnêteté conservé en mode dégradé + disclaimer d'effort) + `fiche.map` (mailles) ;
 *   - `observationsAnnuelles` / `richesseAnnuelle` (annuel statique) ;
 *   - cluster STATUTS/TAXO/FUNNEL taxon-only (`listesRouges`/`statutsReglementaires`/
 *     `waffleStatuts`/`sankeyGroupesStatuts`/`bumpStatutsLR`/`heatmapGroupe`/`sunburstTaxo`/
 *     `treemapTaxo`/`funnelFraicheur`). Sous le seuil de masse : **rien** — plus de mention
 *     sobre (`backlog-statuts-c3`, cf. le ⚠️ au `default:` du switch de rendu).
 *
 * PAS de `fiche.statutsDetail` (le détail des statuts est `contexts:['espece']` ; le pendant
 * taxon est `fiche.repartitionLr`). Isolation préservée (AC4) : ni `useAppStore` ni `setFilter`.
 * `'use client'`.
 */

import type { AffichageFiche } from '@/hooks/groupesAffiches'
import React, { useMemo } from 'react'
import { useRouter } from 'next/navigation'
// Story BAS-1bis — porte des NAVIGATIONS IMPÉRATIVES (le décor du prospect doit survivre
// au clic). Hors instance de démonstration, `usePreviewHref()` est l'identité.
// ⚠️ Le preview se pose SUR le href produit par `especeFicheHref`, jamais DEDANS : la fabrique
// `ficheRoutes.ts` produit aussi le chemin canonique de PARTAGE, la contaminer mettrait le
// paramètre dans les QR codes (D6).
import { usePreviewHref } from '@/components/PreviewProvider'
import { MapPin } from 'lucide-react'
import { especeFicheHref } from '@/lib/ficheRoutes'
import { TaxonKpiSurface, useTaxonKpiValues } from './FicheKpiSurface'
import EspeceMapClientLoader from './sections/EspeceMapClientLoader'
import MontageAuDefilement from './sections/MontageAuDefilement'
import PlaceholderCarte from './sections/PlaceholderCarte'
import FichePromotedChartCard from './sections/FichePromotedChartCard'
import BlocRepartitionLr from './sections/BlocRepartitionLr'
import LectureSeulePill from './sections/LectureSeulePill'
import FicheChipBadge from './FicheChipBadge'
import FicheCrossFilterBindingBase from './FicheCrossFilterBindingBase'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { useFicheJournalierBySet } from '@/hooks/useFicheJournalierBySet'
import { useFicheDrillBack } from '@/hooks/useFicheDrillBack'
import { getFicheDrillLevel, isFicheDrillLeaf, terminalRangFor, resolveDrill } from '@/lib/fiches/ficheDrillLevel'
import type { TaxoCol, FicheDrillTerminal, DrillAscendanceRow } from '@/lib/fiches/ficheDrillLevel'
import { ventilerAnnuelGroupe } from '@/lib/fiches/annuelGroupeVentilation'
import type { AnnuelVentilationResult } from '@/lib/fiches/annuelGroupeVentilation'
import { useFicheStore } from '@/store/FicheStoreProvider'
import DrillPilule from './sections/DrillPilule'
import {
  filterRows,
  filterRowsExcludingAxis,
  ficheBaseUniverse,
  ficheTaxoAccessor,
  ficheGroupeAccessor,
  makeStatutAccessors,
  statutsFromRows,
  compositionTaxoFromRows,
  type FicheGrainPredicateOpts,
} from '@/lib/fiches/selectors'
import { redriveSurface, isGrainSkipped } from '@/lib/fiches/redriveEngine'
import { isFicheFilterUserEmpty } from '@/lib/fiches/filterEngine'
import { pilulesEtat, type EtatPilule } from '@/lib/fiches/pilulesEtat'
import { phenoFromRows, annuelFromRows, richesseFromRows, decouvertesFromRows, fraicheurFromRows, famillesRankFromRows, famillesRankFromStructure, famillesValuesFromRows, famillesValuesFromStructure, groupesBubbleFromRows, groupesBubbleFromSaison, heatmapPointsFromRows, evolutionGroupesFromStructure, annuelGroupeFromRows, richesseGroupeFromRows, scatterRichesseFromRows, scatterRichesseFromStructure, swarmEspecesFromRows, swarmEspecesFromStructure, topEspecesFromRows, topEspecesFromStructure, radarFromRows, chordGroupesStatutsFromRows, chordGroupesStatutsFromStatutsEspeces, clipAnnuelByYear, clipBumpByYear, excludeIncompleteYearBound } from '@/lib/fiches/crossFilterDerive'
import type { FamilleRankSerie, FamilleValueSerie, GroupBubbleDatum, EvolutionGroupesProjection, ScatterRichesseDatum, SwarmEspeceDatum, TopEspeceDatum, RadarFamilleSerie, ChordMatrix } from '@/lib/fiches/crossFilterDerive'
import type { ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import { ficheTaxonGatedOutKeys } from '@/lib/visu/ficheVisibility'
import { anneeHighlightValue, filteredCdRefs } from '@/lib/fiches/selectors'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import { construireRepartitionLr, codesLrMarques } from '@/lib/statutsRepartition'
// Présentations props-only (16-5/16-6) + adaptateurs fiche purs.
import ObservationsAnnuellesBarPresentation from '@/components/dashboards/presentation/ObservationsAnnuellesBarPresentation'
import type { ObservationsAnnuellesBarDatum } from '@/components/dashboards/presentation/ObservationsAnnuellesBarPresentation'
import AccumulationCurvePresentation from '@/components/dashboards/presentation/AccumulationCurvePresentation'
import RichesseAnnuelleBarPresentation from '@/components/dashboards/presentation/RichesseAnnuelleBarPresentation'
import type { RichesseAnnuelleBarDatum } from '@/components/dashboards/presentation/RichesseAnnuelleBarPresentation'
import DecouvertesAnnuellesBarPresentation from '@/components/dashboards/presentation/DecouvertesAnnuellesBarPresentation'
import EffortRichesseLinePresentation from '@/components/dashboards/presentation/EffortRichesseLinePresentation'
import RedListBarPresentation from '@/components/dashboards/presentation/RedListBarPresentation'
import StatusTreemapPresentation from '@/components/dashboards/presentation/StatusTreemapPresentation'
import WaffleStatutsConservationPresentation from '@/components/dashboards/presentation/WaffleStatutsConservationPresentation'
import SankeyPresentation from '@/components/dashboards/presentation/SankeyPresentation'
import BumpStatutsLRPresentation from '@/components/dashboards/presentation/BumpStatutsLRPresentation'
import BumpFamillesPresentation from '@/components/dashboards/presentation/BumpFamillesPresentation'
import AreaBumpFamillesPresentation from '@/components/dashboards/presentation/AreaBumpFamillesPresentation'
import ScatterRichesseAbondancePresentation from '@/components/dashboards/presentation/ScatterRichesseAbondancePresentation'
import GroupBubblePresentation from '@/components/dashboards/presentation/GroupBubblePresentation'
import PieGroupesPresentation from '@/components/dashboards/presentation/PieGroupesPresentation'
import GroupsEvolutionStreamPresentation from '@/components/dashboards/presentation/GroupsEvolutionStreamPresentation'
import SwarmplotEspecesPresentation from '@/components/dashboards/presentation/SwarmplotEspecesPresentation'
import TopEspecesBarPresentation from '@/components/dashboards/presentation/TopEspecesBarPresentation'
import ChordGroupesStatutsPresentation from '@/components/dashboards/presentation/ChordGroupesStatutsPresentation'
import HeatmapMoisGroupePresentation from '@/components/dashboards/presentation/HeatmapMoisGroupePresentation'
import SunburstTaxonomiquePresentation from '@/components/dashboards/presentation/SunburstTaxonomiquePresentation'
import TreemapTaxonomiquePresentation from '@/components/dashboards/presentation/TreemapTaxonomiquePresentation'
import FunnelFraicheurPresentation from '@/components/dashboards/presentation/FunnelFraicheurPresentation'
import RadarComparaisonPresentation from '@/components/dashboards/presentation/RadarComparaisonPresentation'
import {
  ficheAnnuelToObservationsProps,
  ficheAnnuelToAccumulationProps,
  ficheAnnuelToRichesseProps,
  ficheAnnuelToDecouvertesProps,
  ficheAnnuelToEffortRichesseProps,
  ficheStatutsCubeToWaffleProps,
  ficheStatutsCubeToRedListProps,
  ficheStatutsCubeToTreemapProps,
  ficheListeRougeHighlightValue,
  ficheListeRougeCategories,
  ficheStatutReglHighlightValue,
  activeFamilleFromFilters,
  activeGroupeFromFilters,
  activeNodeAtCurrentCol,
  buildFunnelCohortsFromAnnuel,
  ficheRadarSeriesToProps,
  chartSelectionDimFor,
  FICHE_RADAR_AXIS_LABELS,
} from '@/lib/fiches/ficheChartAdapters'
import type { ChartSelection } from '@/components/dashboards/presentation/types'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { generateCategoricalColors } from '@/utils/colors'
import {
  ficheStatutsCubeToSankeyProps,
  ficheStatutsCubeToBumpProps,
  ficheSaisonToHeatmapProps,
  ficheStructureToSunburstProps,
  ficheStructureToTreemapProps,
} from '@/lib/fiches/ficheHeavyChartAdapters'
// story S7 (ADR-18Cx-01 D2) — sélecteur PUR grain→{nodes,links}, JUMEAU de `chordGroupesStatutsFromRows`
// (importé direct, comme le chord depuis crossFilterDerive). Le repli cube reste `ficheStatutsCubeToSankeyProps`.
import { sankeyGroupesStatutsFromRows } from '@/lib/fiches/heavyChartTransforms'
import type { FicheBindingContext } from './FicheCrossFilterBindingBase'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import type { StatInfoOverride } from '@/lib/statInfoTypes'
import { buildFicheExportIdentity } from '@/lib/fiches/ficheChartHost'
import { taxonFicheHref } from '@/lib/ficheRoutes'
import type {
  TaxonStatsPayload,
  TaxonStatutsCubePayload,
  TaxonStructureCubePayload,
  TaxonJournalierPoint,
  TaxonSaisonGroupePoint,
} from '@/types/fiche-taxon'
import { StatCalqueHote, ZoneCalque } from '@/components/visu/StatCalqueHote'
import { TitreBloc } from '@/contexts/NiveauTitreContext'

/**
 * story opt-in #4 — INTERACTIVITÉ PAR CARTE en mode dégradé volume + opt-in (« Activer les filtres »).
 *
 * Le bug corrigé : l'opt-in (#3) ré-arme le re-fetch SERVEUR (`overrideEnabled`) mais l'interactivité
 * par carte restait gatée sur le `filterable` GLOBAL (immuable à `false` en dégradé) → seules KPI/Carte
 * réagissaient. La correction généralise le principe du KPI (qui lit DÉJÀ son `redrivable` par carte) :
 * l'affordance suit la re-filtrabilité RÉELLE par carte, pas le gate global.
 *
 * Deux familles disjointes :
 *  - SERVER-BACKED (re-filtrables côté serveur en dégradé) — l'override 17-7 re-fetch `/stats`+`/statuts`,
 *    DÉJÀ FILTRÉS : ces cartes redeviennent interactives (chip entonnoir + clic cross-filtre +
 *    infobulle). Gate d'activation = la donnée serveur a RÉSOLU (`serverBacked` / `serverStatutsEspeces`).
 *  - VERBATIM (sans voie de re-filtrage en dégradé) — `/structure` jamais re-fetché (composition),
 *    matrice/série jamais re-dérivée (sankey/bump), grain jour lecture seule (calendrier 17-4), funnel
 *    fraîcheur, heatmap : restent HONNÊTEMENT en lecture seule (pilule « Lecture seule »), JAMAIS
 *    cliquables-mais-inertes. C'est le garde-fou anti-mensonge (AC5) : ne PAS flipper `filterable`
 *    globalement réintroduirait le bug P0 sur ces cartes.
 *
 * `fiche.kpi` (badge via `kpiFinal.redrivable`) et `fiche.map` (re-fetch mailles propre) échappent
 * déjà aux deux sets — leur interactivité est portée par leur propre signal, pas par ces tables.
 */
const OPTIN_SERVER_STATS_KEYS: readonly string[] = [
  'phenologie',
  'radialBarPheno',
  'observationsAnnuelles',
  'richesseAnnuelle',
  'fiche.accumulationObs',
  // story 18-57 — effortRichesse : 4ᵉ consommateur de `annuelFinal` (effort `nb_obs` + richesse
  // `nb_especes`), donc server-backed comme les annuels (repli `/stats`, JAMAIS cube `/structure`)
  // → redevient interactif en opt-in dégradé 17-7. PAS dans OPTIN_VERBATIM_READONLY_KEYS (Décision G).
  'effortRichesse',
  // story 18-58 — decouvertesAnnuelles : repli `/stats` server-backed (série `decouvertes`
  // re-fetchée filtrée within-window), comme la famille annuelle → interactif en opt-in dégradé.
  // PAS dans OPTIN_VERBATIM_READONLY_KEYS / STRUCTURE_CONSUMERS (matière grain + `/stats`, pas le
  // cube `/structure`). [Décision F]
  'decouvertesAnnuelles',
]
const OPTIN_SERVER_STATUTS_KEYS: readonly string[] = [
  'listesRouges',
  'statutsReglementaires',
  'waffleStatuts',
  // story 18-52 — chordStatuts : son repli verbatim dégradé dérive du MÊME `serverStatutsEspeces ?? statutsEspeces`
  // (cube `/statuts` re-fetché filtré en opt-in 17-7) ⇒ redevient interactif en dégradé, comme waffleStatuts (Décision H).
  'chordStatuts',
]
const OPTIN_VERBATIM_READONLY_KEYS: ReadonlySet<string> = new Set([
  'sunburstTaxo',
  'treemapTaxo',
  'sankeyGroupesStatuts',
  'bumpStatutsLR',
  'heatmapGroupe',
  'funnelFraicheur',
  'calendarObs',
  // story 18-45 — bumpFamilles sert le cube `/structure` VERBATIM (pas de voie de re-fetch serveur,
  // 17-7 ne re-fetch que stats+statuts) → reste honnêtement en lecture seule même en opt-in dégradé.
  'bumpFamilles',
  // story 18-46 — areaBumpFamilles (streamgraph volume) : même repli cube `/structure` verbatim,
  // même absence de voie de re-fetch serveur → lecture seule honnête conservée en opt-in dégradé.
  'areaBumpFamilles',
  // story 18-47 — groupes (circle-packing) : sert le cube `/structure` (saisonnaliteGroupe) VERBATIM
  // en dégradé, pas de voie de re-fetch serveur → lecture seule honnête conservée en opt-in dégradé.
  'groupes',
  // story 18-55 — pieGroupes (camembert) : JUMEAU de `groupes`, consomme EXACTEMENT le même memo
  // `groupesBubble` (cube `/structure` saisonnaliteGroupe VERBATIM, aucune voie de re-fetch /structure)
  // → lecture seule honnête en opt-in dégradé. L'omettre rendrait la carte faussement interactive
  // (cliquable-mais-inerte) alors que `groupes` y est — parité stricte avec son jumeau.
  'pieGroupes',
  // story 18-49 — scatterRichesse (richesse vs abondance) : sert le cube `/structure` (especes) VERBATIM
  // en dégradé, pas de voie de re-fetch serveur → lecture seule honnête conservée en opt-in dégradé.
  'scatterRichesse',
  // story 18-50 — swarmplotEspeces (distribution individuelle espèces) : MÊME repli que scatterRichesse
  // (cube `/structure` especes VERBATIM, aucune voie de re-fetch /structure côté 17-7) → lecture seule
  // honnête en opt-in dégradé. (Écart assumé vs garde-fou story « ne pas ajouter à OPTIN_VERBATIM » :
  // le garde-fou s'appuyait sur « server-backed comme scatterRichesse », or scatterRichesse y EST —
  // l'omettre rendrait la carte faussement interactive en opt-in alors qu'elle sert un cube non filtré.)
  'swarmplotEspeces',
  // story 18-56 — topEspeces (top 15 espèces en barres) : sert le cube `/structure` (especes, AVEC
  // borne année) VERBATIM en dégradé, pas de voie de re-fetch serveur → lecture seule honnête conservée
  // en opt-in dégradé. (La NAVIGATION du clic barre reste active — naviguer ≠ filtrer ; la lecture seule
  // ne concerne que le cross-filtre, structurellement absent ici.)
  'topEspeces',
  // story `backlog-statuts-s4` — `fiche.repartitionLr` sert le cube `/statuts` VERBATIM en opt-in
  // dégradé, et c'est VOULU (son memo refuse `serverStatutsEspeces`, qui a l'axe `listeRouge`
  // appliqué côté serveur — cf. le ⛔ sur `repartitionLr`). Elle appartient donc à cette liste, pas
  // à `OPTIN_SERVER_STATUTS_KEYS`.
  // ⚠️ **Son omission était MUETTE et n'existait QUE dans le régime opt-in armé** : là,
  // `readOnlyReason` global est `null` et `serverBacked` rend `grainSkippedBase` faux, donc
  // `etatPiluleFor` ne peignait AUCUNE pilule ; la branche `else` rendait un `FicheChipBadge
  // filterable={false}`, qui rend `null` par contrat. Résultat : des chiffres NON filtrés à côté
  // de cartes filtrées, sans pilule, sans chip, sans rien. Le commentaire du memo affirmait déjà
  // l'inverse (« `etatPiluleFor` rend la pilule "ne reflète pas les filtres" ») — il est
  // désormais vrai. Relevé en revue adverse.
  'fiche.repartitionLr',
])

export interface FicheTaxonCrossFilterBindingProps {
  stats: TaxonStatsPayload
  /** `false` quand la matière territoriale est absente/tooLarge → charts non interactifs. */
  filterable: boolean
  /**
   * Raison TYPÉE de la lecture seule des cubes drillables (story 18-16) — `'tooLarge'` ⇒ chaque
   * cube affiche le badge d'honnêteté « Lecture seule ». Dérivé de `derived.tooLarge` (PAS de
   * `!filterable` : un taxon sans matière mais non-`tooLarge` ne porte pas « trop volumineux »).
   * `null`/absent ⇒ aucun badge (cubes pleinement drillables, AC2). Le handler de clic est déjà
   * coupé en amont (`promotedSelect`→`undefined` quand `!filterable`) : ce prop n'ajoute QUE le signal.
   */
  readOnlyReason?: 'tooLarge' | null
  /**
   * Le taxon est-il en MODE DÉGRADÉ VOLUME (`nb_obs ≥ DONNEES_TROP_VOLUMINEUSES_THRESHOLD`,
   * KPI 17-2) ? (story 18-34, AC6). En dégradé, la matière grain-ligne `obsFiltrables` n'est PAS
   * fetchée (skip) → la re-dérivation est STRUCTURELLEMENT impossible. Combiné à « filtre user
   * posé », alimente le flag `isGrainSkipped` → **pilule grisée « Filtres indisponibles »** sur les
   * 3 cartes annuelles + le KPI (jamais un chip actif-mais-inerte). Miroir EXACT de `fiche.especes`
   * (18-33). `serverOverride` actif (17-7) ⇒ matière re-fetchée filtrée ⇒ `isGrainSkipped` faux.
   */
  donneesVolumineuses: boolean
  /**
   * Le bandeau KPI est-il ÉPINGLÉ en tête par l'explorable ? (story
   * `backlog-kpi-placement-2-rendu-fiche`, AC5 — POINT D'EXCLUSION N°2).
   *
   * ⚠️ Valeur du PRÉDICAT UNIQUE `ficheKpiEpingle`, jamais une condition ré-inlinée. `true` ⇒
   * `'fiche.kpi'` rejoint `gatedOutStatKeys` : le `switch(key)` ne le voit jamais et la parité
   * bandeau n'est jamais rendu deux fois. ⚠️ « parité half/full » ici était FAUX — cf. la note
   * canonique au-dessus de `FICHE_KPI_KEY` (`ficheVisibility.ts`). L'oublier est la panne de la story
   * (cf. le jumeau espèce `FicheCrossFilterBinding`).
   */
  kpiEpingle?: boolean
  /** Rang supra de la fiche (story 17-5) — résout l'accesseur du sous-groupe taxo (Q4). */
  rang: TaxonRangSupra
  // — props de la carte de répartition mailles (visu analytique `fiche.map`) —
  cdRefNum: number
  lbNom: string
  maillesEndpoint: string
  mapAriaLabel: string
  // — cubes lazy (16-2/16-3/16-1) alimentant les stats promues taxon-only (story 16-7) —
  cubeStatuts?: TaxonStatutsCubePayload | null
  cubeStructure?: TaxonStructureCubePayload | null
  journalier?: TaxonJournalierPoint[] | null
  /**
   * Override SERVEUR (story 17-7, Option C) — en mode DÉGRADÉ + FILTRÉ, les surfaces
   * lourdes (KPI/annuel/richesse/phéno + listes rouges/réglementaire) sont re-fetchées
   * DÉJÀ FILTRÉES côté serveur (`useFicheStatsRefetch`) et priment sur la re-dérivation
   * client (impossible : matière grain-ligne non chargée). `active` ⇒ mode override ;
   * `stats`/`statutsCube` `null` tant que le 1ᵉʳ fetch n'a pas résolu (totaux de montage
   * affichés transitoirement, badge tant que non server-backed). AC-7.4/7.6/7.7.
   */
  serverOverride?: {
    active: boolean
    stats: TaxonStatsPayload | null
    statutsCube: TaxonStatutsCubePayload | null
  } | null
  /**
   * Href de retour contextuel (story 18-56) — threadé depuis l'Explorable (= `filFromHref`, même
   * valeur que `TaxonEspecesTable`/`FicheTaxonLink`). Réutilisé par le handler de clic du `topEspeces`
   * pour `router.push(especeFicheHref(cdRef, fromHref))` (NAVIGATION vers la fiche espèce, Décision B).
   */
  fromHref?: string
  /** Flags admin par-surface (story 19-2, AC22) — threadés depuis la page, relayés à la base
   *  pour le menu d'actions (Info/Plein écran). Défaut `{}` ⇒ cascade `DEFAULT_FICHE`. */
  features?: FicheFlagFeatures
  /** Marque tenant (story 19-4, AC14) — `adminConfig.seo.title` threadé depuis la page (miroir
   *  `features`). Alimente `exportIdentity.orgName` (carte PNG). Fallback `GENERIC_PRODUCT_NAME`. */
  orgName?: string
  /** SSR-hint overrides DB du cadre info monde 'fiche' (story 19-15/19-17, réparation 19-18) —
   *  relayé à `FicheCrossFilterBindingBase` pour `resolveStatInfo(key, 'fiche', …)`. */
  statInfoOverrides?: Record<string, StatInfoOverride>
  /**
   * Story `backlog-sommaire-11b` (AC4) : l'affichage de la fiche (monde `espece` stabilisé, dispositif,
   * contexte, clés rendables), construit une fois par le Content et relayé par l'explorable. La grille
   * en lit ses groupes (le store ne replie plus, l'affichage replie) et ses ancres `data-section`
   * (`affichage.dispositif.sectionDe`, vide sans section dans le layout). Requise.
   */
  affichage: AffichageFiche
  /**
   * Story `backlog-sommaire-13a` (AC14) : en mode « titres dans la page », le flux de l'explorable,
   * relayé à `FicheCrossFilterBindingBase`, qui fournit alors le rendu au lieu de rendre la grille.
   */
  children?: React.ReactNode
  /** Story `backlog-sommaire-13a` (AC14) : faux, le fournisseur reste monté mais inerte. */
  actif?: boolean
}

/**
 * `true` si un axe multi-valeurs est contraint (non null ET pas un tableau vide).
 * Utilisé pour les axes grain-ligne (taxo/LR/réglo, `string`) ET les axes Phase 1
 * `geographic`/`temporal` (`number`) : un `[]` ne doit JAMAIS réveiller la re-dérivation
 * (filet anti-flicker du spike 17-0, tolérance zéro). `[]` est inatteignable aujourd'hui
 * (`toggleMultiValue` retombe sur `null`, le parseur de partage ne pose que `length >= 1`),
 * mais la garde reste uniforme entre les six axes plutôt qu'un `!== null` à deux vitesses.
 */
function axisHasValue(
  v: string | number | (string | number)[] | null | undefined,
): boolean {
  return v != null && (!Array.isArray(v) || v.length > 0)
}

/**
 * Story S2 (drill gestuel + terminal `no-op`, ADR-18Cx-01 D1) — handler de sélection NEUTRE
 * posé au TERMINAL d'une carte taxo-drillable : il garde le clic/curseur/hover VIVANTS (≠
 * `onSelect=undefined`, qui « tuait » le graphe au clic — rejet produit) mais ne pose AUCUN
 * maillon de drill plus profond (`no-op`). S3 lui donnera un effet (re-sélection latérale du
 * frère cliqué → grisage `activeGroupe`). Identité STABLE (module-level) : ne JAMAIS recréer à
 * chaque render (une nouvelle identité re-rendrait inutilement les charts au terminal). Ignore
 * son argument ⇒ assignable à la fois aux `onSelect(ChartSelection)` et `onNodeSelect(TaxoNodeSelection)`.
 */
const NOOP_SELECT = () => {
  /* terminal de drill (S2) : no-op — pas de descente ; effet visuel (grisage) = S3 */
}

export default function FicheTaxonCrossFilterBinding({
  stats,
  filterable,
  readOnlyReason = null,
  donneesVolumineuses,
  kpiEpingle = false,
  rang,
  cdRefNum,
  lbNom,
  maillesEndpoint,
  mapAriaLabel,
  cubeStatuts,
  cubeStructure,
  journalier,
  serverOverride,
  fromHref,
  features,
  orgName,
  statInfoOverrides,
  affichage,
  children,
  actif = true,
}: FicheTaxonCrossFilterBindingProps) {
  // story 19-2 (AC24) — sujet pour la modale d'info / titre plein écran, depuis l'identité SSR-hint
  // déjà reçue (taxon : lb_nom / rang). Figé, pas de state.
  const subject = { primaire: lbNom, secondaire: rang }
  // story 19-4 (AC11/AC12) — identité d'export PNG (lb_nom/rang/cdRefNum + KPI déjà en scope) :
  // AUCUNE nouvelle requête. `nbObs` = `stats.kpi.nb_obs` (total fiche). Période = min/max des
  // années de `stats.annuel` (données existantes, AC13 ; fallback `currentYear`). `ficheUrl`
  // canonique `/taxon/{rang}/{cd_ref}` sans `?from=`. `orgName` DÉRIVÉ (jamais une marque en dur).
  // Story `backlog-export-png-2` (AC3) : le rang voyage avec le nom, le host en tire
  // « Classe : Mammifères » par `sujetTaxon`, la source de l'en-tête de la fiche.
  const exportIdentity = buildFicheExportIdentity({
    nomScientifique: lbNom,
    rang,
    nbObs: stats.kpi.nb_obs,
    annees: (stats.annuel ?? []).map((p) => p.an_obs),
    path: taxonFicheHref(rang, cdRefNum),
    orgName,
    currentYear: new Date().getFullYear(),
  })
  // Année courante côté client (funnel fraîcheur — jamais figée en dur). `new Date()` au rendu
  // (pas de `useMemo` : valeur stable sur la durée de vie de la fiche, recalcul anodin).
  const currentYear = new Date().getFullYear()
  // story 18-56 — routeur pour la NAVIGATION du clic barre `topEspeces` (→ `/espece/[cd_ref]`).
  const router = useRouter()
  const avecPreviewHref = usePreviewHref()
  // Filtres actifs — transmis à la carte pour le re-fetch serveur (story 17-6).
  const { filters } = useFicheFilters()
  // Matière GRAIN-LIGNE (17-2) + lookup statut — alimentent l'EFFET VISIBLE des axes
  // taxo/LR/réglementaire (story 17-5) : la phéno se re-dérive du sous-groupe filtré.
  const obsFiltrables = useFicheStore((s) => s.obsFiltrables)
  // Story comptage 3 (D2/D3) — matière DISTINCTE (`/obs-distinctes`), posée avec `obsFiltrables`.
  // ⛔ Passée à CHAQUE re-dérivation ci-dessous : sans lieu, toute somme d'observations vient d'elle
  // (`ficheBaseUniverse`), jamais des communes. `null` ⇒ repli sur les communes (avant la story).
  const obsDistinctes = useFicheStore((s) => s.obsDistinctes)
  const statutsParEspece = useFicheStore((s) => s.statutsParEspece)
  // story 18-34 (AC6) — défaut admin de borne année : sert à distinguer un FILTRE UTILISATEUR
  // (qui mérite la pilule « Filtres indisponibles » en dégradé) du seul défaut admin (neutre).
  const adminDefaultAnneeDebut = useFicheStore((s) => s.adminDefaultAnneeDebut)

  // Story 18-64 — drill taxonomique BORNÉ au rang de la fiche (pilule mono-cran). Lit le ficheStore
  // (jamais `useAppStore`) + le moteur pur `getFicheDrillLevel` (18-63). Appelé inconditionnellement
  // (règle des hooks). Story 18-65 — le résultat est désormais CONSOMMÉ par TOUS les graphes taxo
  // de la grille (le pilote `groupes` + les 7 restants : heatmap/pie/swarm/treemap/sunburst/chord/
  // evolution) via le slot partagé `drillSlot` ci-dessous. La pilule est GLOBALE (un seul état de
  // chaîne dans le ficheStore) : elle reflète le `currentCol` du moteur quel que soit le point
  // d'entrée du drill (group2 OU maillon taxo posé via treemap/sunburst — AC2.7), et `popOneLevel`
  // remonte d'un cran le maillon le plus profond, borné au rang (jamais au-dessus — fil d'Ariane).
  // `pilule === null` au plancher ⇒ aucune pilule (ADR-18D-06).
  const groupesDrill = useFicheDrillBack(rang, lbNom)
  // Story 18-65 (AC1.2) — niveau de DÉPART (plancher) de la chaîne, borné au rang : pilote le
  // libellé « par {niveau} » des graphes taxo ARBRES (treemap/sunburst) au plancher. `null` sur un
  // rang feuille (famille/espèce — chaîne vide) ⇒ aucun libellé (ni pilule). Les graphes group2
  // PLATS (groupes/pie/swarm/heatmap/chord/evolution) gardent leur libellé naturel « par groupe »
  // (jumeaux du pilote — la chaîne saute `group2` dans `floor`, mais ces vues SONT des vues group2).
  const drillFloor = getFicheDrillLevel(rang, filters).floor
  const taxoFloorLabel = drillFloor ? `par ${drillFloor === 'group2' ? 'groupe' : drillFloor}` : null
  // Story 18-65 — PÉRIMÈTRE DRILL PROFOND (résolution du « Point ouvert » §9 / Q4 du cadrage) : le
  // drill PROFOND (currentCol qui descend ordre→famille) est porté STRUCTURELLEMENT par les arbres
  // taxo (treemap/sunburst — geste `col` 18-9/18-11 INCHANGÉ, AC2.6) et par le moteur de chaîne
  // (18-63, déjà testé « drill PROFOND »). Les graphes group2 PLATS (heatmap/pie/swarm + branche
  // group2 de chord/evolution) sont par construction des vues `group2_inpn` (memos `excludeAxis:
  // 'groupe'`, clic ⇒ `{dim:'group2'}`) : ils NE PEUVENT PAS se re-grouper à ordre/famille sans un
  // NOUVEAU sélecteur + nouvelle route/SQL — explicitement HORS-SCOPE §3 du cadrage. Leur geste
  // reste donc mono-cran `group2` (le maillon de chaîne porté par l'axe `groupe`), MAIS leur pilule/
  // jauge reflète FIDÈLEMENT le `currentCol` GLOBAL (AC2.7) : drille via un arbre et toute la grille
  // affiche la même profondeur, `popOneLevel` remonte le maillon le plus profond. La signalétique
  // feuille explicite (ADR-18D-05) et le mono-groupe (Q1) restent 18-66.

  // Story S4 (ADR-18Cx-01 D3) — l'ancienne signalétique feuille (annotation 18-66) et les 3 flags de
  // feuille qui la pilotaient sont RETIRÉS : le terminal ne se signale plus par une annotation ni en
  // coupant l'affordance, il se REND par le grisage des frères (S3, vue parent conservée) — parité
  // territoire exacte. La descente s'arrête par le `no-op` gestuel (S2). Le moteur
  // `isFicheDrillLeaf`/`terminalRangFor` RESTE (consommé par S1/S2/S3) ; seule la surface UI disparaît.

  // ⚠️ `hasCurrentYearRows` / `excludeIncompleteActive` ONT ÉTÉ RETIRÉS D'ICI (story
  // `backlog-kpi-placement-2-rendu-fiche`, nettoyage de revue adverse 2026-09-02) : ils ne
  // servaient QU'au KPI, parti dans `FicheKpiSurface`. Sur cette surface le résidu coûtait un scan
  // `O(n)` sur `obsFiltrables` (jusqu'à ~10 k lignes) à chaque render, pour une valeur jetée. Ils
  // vivent désormais dans `useTaxonKpiValues`, à l'identique.

  // Accesseurs des axes GRAIN-LIGNE (taxo/LR/réglementaire) — FACTORISÉS (story 17-1) :
  // partagés par la phéno (17-5) ET la famille annuels (annuel/accumulation/richesse).
  // Mêmes injecteurs que le moteur 17-5 : le rang résout la colonne de sous-groupe taxo,
  // le lookup `statutsParEspece` (keyed `cd_ref`) résout LR/réglementaire.
  const grainOpts = useMemo<FicheGrainPredicateOpts<ObservationFiltrableRow>>(() => {
    const statutAccessors = makeStatutAccessors(statutsParEspece)
    return {
      taxoAccessor: ficheTaxoAccessor(rang),
      // story 18-10 (AC2) : accesseur de l'axe `groupe` (`group2_inpn`) — INJECTÉ ici pour
      // RÉVEILLER `filterRows`/les KPI/annuels/statuts re-dérivés sur le clic heatmapGroupe.
      // Sans cette injection, `filters.groupe` posé resterait sans effet (clic mort, §piège n°1).
      groupeAccessor: ficheGroupeAccessor(),
      listeRougeAccessor: statutAccessors.listeRouge,
      statutReglementaireAccessor: statutAccessors.statutReglementaire,
    }
  }, [statutsParEspece, rang])

  // story S3 (ADR-18Cx-01) — ascendance dénormalisée des rows grain-ligne pour `resolveDrill` (S1) :
  // map `group2_inpn → group2` (décalage de nom de colonne), porte ordre/famille/nom_valide tels quels.
  // C'est la matière qui permet à `resolveDrill` de retrouver le PARENT IMMÉDIAT du nœud cliqué (perdu
  // dans l'état de filtre car l'axe `taxo` est single) et d'en dériver la fratrie scopée (grisage terminal).
  const obsAscendance = useMemo<DrillAscendanceRow[]>(
    () => obsFiltrables.map((r) => ({
      group2: r.group2_inpn,
      ordre: r.ordre,
      famille: r.famille,
      nom_valide: r.nom_valide,
    })),
    [obsFiltrables],
  )

  // PHÉNO re-dérivée du grain-ligne quand un axe taxo/LR/réglementaire est actif (17-5).
  // Combine Phase 1 (lieu/mois/année) + grain (le grain-ligne porte aussi les colonnes
  // territoriales/temporelles) : on EXCLUT l'axe `mois` (12 mois visibles, surlignage du
  // mois cliqué), on applique tout le reste via les accesseurs injectés. `null` quand aucun
  // axe grain-ligne n'est posé ⇒ le moteur partagé garde le chemin Phase 1 byte-identique.
  const grainPheno = useMemo(() => {
    const grainActive =
      axisHasValue(filters.taxo) ||
      axisHasValue(filters.groupe) ||
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    if (!filterable || !grainActive || obsFiltrables.length === 0) return null
    // story 18-29 — `currentYear` à `ficheBaseUniverse` : la phéno re-dérivée du sous-groupe exclut
    // aussi l'année en cours quand le flag est décoché (parité agrégation mensuelle territoire).
    const base = ficheBaseUniverse(obsFiltrables, filters, currentYear, obsDistinctes)
    return phenoFromRows(filterRowsExcludingAxis(base, filters, 'mois', grainOpts))
  }, [filterable, filters, obsFiltrables, obsDistinctes, grainOpts, currentYear])

  // FAMILLE ANNUELS re-dérivée du GRAIN-LIGNE (story 17-1, AC1/AC4/AC5) — câble les TROIS
  // surfaces (observations annuelles + accumulation + richesse) sur `obsFiltrables` (SEULE
  // matière portant `cd_ref` → indispensable à la richesse). `redrivable` = matière grain-ligne
  // disponible (couvre les DEUX cas d'absence : `donneesVolumineuses` skip-fetch ET route mdv
  // `42P01` ⇒ `obsFiltrables = []`) → pilote `unfilteredHint={!redrivable}` (A1, badge conservé
  // en dégradé). On re-dérive SSI un axe est posé (Phase 1 lieu/mois/borne OU grain taxo/LR/réglo) ;
  // sinon `stats.annuel` VERBATIM (invariant A6 trivialement tenu). `filterRowsExcludingYearSelection`
  // GARDE la borne `annee` (clippe l'axe X) et EXCLUT le seul SET cliqué (anti-effondrement, AC4) ;
  // `ficheBaseUniverse` restreint à `com` sans lieu posé (= univers serveur exact, anti-3439, AC5).
  const annuelDerive = useMemo(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      axisHasValue(filters.taxo) ||
      axisHasValue(filters.groupe) ||
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    if (!redrivable || !anyAxis) {
      // story 18-5 (AC1/AC4) — branche VERBATIM : la matière grain-ligne n'est pas (encore)
      // chargée OU aucun axe posé. On sert `stats.annuel` serveur (1970+), MAIS on CLIPPE à la
      // borne année (défaut admin « Depuis 2000 » posé dès le montage dans `filters.annee`) pour
      // que l'axe X dise la vérité de son périmètre temporel SANS interaction. `annee` nul ⇒
      // série inchangée (AC4). Observations ET richesse clippées (même payload verbatim).
      // story 18-29 — borne EFFECTIVE : flag décoché ⇒ max resserré à `currentYear-1` → l'axe X
      // n'affiche jamais l'année en cours dès le verbatim (parité stricte AC5 avec le territoire).
      const clipped = clipAnnuelByYear(stats.annuel, excludeIncompleteYearBound(filters.annee, filters.excludeIncompleteYear, currentYear))
      return { redrivable, annuel: clipped, richesse: clipped }
    }
    // story 18-34 (AC2) — la composition inline `annuelFromRows/richesseFromRows(
    // filterRowsExcludingYearSelection(ficheBaseUniverse(…)))` est SUPPRIMÉE au profit du MOTEUR
    // UNIQUE `redriveSurface` (mode P14 `excludeYearSelection` : garde la borne `annee`, exclut le
    // seul SET cliqué — anti-effondrement de l'axe X). `currentYear` pilote l'exclusion « année en
    // cours » au sein de `ficheBaseUniverse` (18-29). Deux appels purs byte-identiques à l'ex-`base`
    // partagé (mêmes entrées ⇒ mêmes lignes filtrées). Le court-circuit verbatim reste au-dessus.
    return {
      redrivable,
      annuel: redriveSurface(obsFiltrables, filters, annuelFromRows, { distinct: obsDistinctes, grainOpts, currentYear, excludeYearSelection: true }),
      richesse: redriveSurface(obsFiltrables, filters, richesseFromRows, { distinct: obsDistinctes, grainOpts, currentYear, excludeYearSelection: true }),
    }
  }, [filterable, filters, obsFiltrables, obsDistinctes, grainOpts, stats.annuel, currentYear])

  // RYTHME DE DÉCOUVERTE re-dérivé du GRAIN-LIGNE (story 18-58, AC5) — sœur de `annuelDerive`,
  // métrique « première année par cd_ref » (`decouvertesFromRows`) que le payload `/annuel` n'a PAS
  // (≠ observations/richesse). Même P14 deux étages (`excludeYearSelection` : garde la borne `annee`
  // qui clippe l'axe X, exclut le seul SET cliqué — anti-effondrement). Court-circuit VERBATIM :
  // `stats.decouvertes` serveur clippé à la borne effective (within-window à borne nue = no-op ;
  // re-fetch 18-38 within-window dès borne posée). `currentYear` pilote l'exclusion année en cours.
  const decouvertesDerive = useMemo(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      axisHasValue(filters.taxo) ||
      axisHasValue(filters.groupe) ||
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    if (!redrivable || !anyAxis) {
      // Branche VERBATIM : matière grain-ligne absente OU aucun axe posé → `stats.decouvertes`
      // serveur, CLIPPÉ à la borne effective (défaut admin « Depuis 2000 » + exclusion année en
      // cours). ⚠️ clip ≠ recalcul within-window pour decouvertes (la valeur par-an dépend de
      // l'ensemble en scope) — sans danger ici : à borne nue clip = no-op (correct), et dès une
      // borne posée le re-fetch `/stats` (18-38) recalcule la primeur within-window côté serveur.
      // `?? []` : garde anti-payload-partiel — un corps `/stats` CACHÉ d'avant 18-58 (servi en 304
      // si l'ETag ne distingue pas la forme) n'a PAS la clé `decouvertes` → sans garde, `.filter`
      // jette (régression 18-58). L'ETag est par ailleurs bumpé serveur pour invalider ces caches.
      const clipped = clipAnnuelByYear(stats.decouvertes ?? [], excludeIncompleteYearBound(filters.annee, filters.excludeIncompleteYear, currentYear))
      return { redrivable, decouvertes: clipped }
    }
    // Re-dérivation MOTEUR (P14 `excludeYearSelection`) — within-window naturel : `ficheBaseUniverse`
    // borne les lignes AVANT `decouvertesFromRows` (MIN an_obs/cd_ref). ⚠️ JAMAIS `excludeAxis`.
    return {
      redrivable,
      decouvertes: redriveSurface(obsFiltrables, filters, decouvertesFromRows, { distinct: obsDistinctes, grainOpts, currentYear, excludeYearSelection: true }),
    }
  }, [filterable, filters, obsFiltrables, obsDistinctes, grainOpts, stats.decouvertes, currentYear])

  // KPI TAXON RE-DÉRIVÉ du GRAIN-LIGNE (story 17-2, AC1/AC2/AC5/AC6) — `obsFiltrables`
  // (SEULE matière portant `cd_ref` → indispensable à `nb_especes`). `redrivable` couvre les
  // DEUX cas d'absence de matière (`donneesVolumineuses` skip-fetch ET route mdv `42P01` ⇒
  // `obsFiltrables = []`) → pilote `unfilteredHint={!redrivable}` (A1, badge conservé en
  // dégradé). On re-dérive SSI un axe est posé (Phase 1 lieu/mois/borne/set OU grain taxo/LR/
  // réglo) ; sinon `stats.kpi` VERBATIM (VM Plan C fiable même en dégradé, invariant A6 tenu).
  // Contrairement à l'annuel (17-1), le KPI N'EXCLUT AUCUN axe : `deriveTaxonKpiFromRows` →
  // `filterRows` complet (intersection de tous les axes), `ficheBaseUniverse`→`com` sans lieu
  // posé (= univers serveur exact, anti-3439, AC5).
  // Story `backlog-kpi-placement-2-rendu-fiche` — le calcul est DÉPLACÉ dans la surface partagée
  // `FicheKpiSurface` (hook + markup), consommée à l'identique par la grille et par le slot épinglé
  // de `FicheTaxonSupraExplorable`. `enabled` coupe la re-dérivation quand le KPI est épinglé
  // (c'est l'explorable qui le rend, et qui appelle alors le hook) — sinon `redriveSurface`
  // tournerait DEUX fois sur la matière grain-ligne à chaque changement de filtre.
  const kpiFinal = useTaxonKpiValues({
    rang,
    stats,
    filterable,
    donneesVolumineuses,
    readOnlyReason,
    serverStats: serverOverride?.active ? serverOverride.stats : null,
    enabled: !kpiEpingle,
  })

  // STATUTS TAXON RE-DÉRIVÉS du GRAIN-LIGNE (story 17-3, AC1/AC4/AC5) — `listesRouges` (par
  // catégorie LR) ET `statutsReglementaires` (protégé/ZNIEFF) projettent les ESPÈCES DISTINCTES
  // de l'univers filtré sur `statutsParEspece` (keyed `cd_ref`) via `statutsFromRows`. Les DEUX
  // surfaces re-dérivent ENSEMBLE depuis cette source unique (garde-fou : jamais un
  // dashboard à moitié réactif). `redrivable` exige AUSSI le cube présent (source de repli
  // VERBATIM à filtre ∅, anti-flicker A6) : en dégradé (`obsFiltrables=[]` — donneesVolumineuses
  // OU mdv — OU `cubeStatuts=null`) on sert `cubeStatuts?.especes ?? []` + badge CONSERVÉ
  // (A1, bascule conditionnée `{!redrivable}`, jamais retirée en dur). On re-dérive SSI un axe est
  // posé ; sinon le cube VERBATIM (invariant A6 trivialement tenu). ⚠️ Nom DISTINCT de
  // `statutsEspeces` (cube) consommé par les cubes lourds non câblés (waffle/sankey/… = 17-3b, §9).
  const statutsDerive = useMemo(() => {
    const redrivable = filterable && obsFiltrables.length > 0 && cubeStatuts != null
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      axisHasValue(filters.taxo) ||
      axisHasValue(filters.groupe) ||
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    const especes =
      redrivable && anyAxis
        // story 18-29 — `currentYear` à `statutsFromRows` : quand un axe est posé + flag décoché,
        // l'univers projeté exclut l'année en cours (cohérence avec le KPI/les charts). Au défaut, le
        // cube `/statuts` reste servi verbatim (distribution de conservation, hors axe année — D6).
        ? statutsFromRows(obsFiltrables, statutsParEspece, filters, grainOpts, currentYear)
        : cubeStatuts?.especes ?? []
    return { redrivable, especes }
  }, [filterable, filters, obsFiltrables, statutsParEspece, grainOpts, cubeStatuts, currentYear])

  // RÉPARTITION LISTE ROUGE — story `backlog-statuts-s4` (AC6/AC7/AC8). CLONE de `statutsDerive`
  // ci-dessus À UNE DIFFÉRENCE PRÈS, qui est TOUT le sujet de la story : l'axe `listeRouge` est
  // NEUTRALISÉ avant la composition, parce que ce bloc le POSSÈDE (`S` dans `FICHE_STAT_AXIS_NATURE`).
  //
  // ⚠️ **Sans cette neutralisation, le bloc répond la question qu'on vient de lui poser.** Le
  // visiteur clique « NT · 12 espèces » : le filtre part sur la fiche (ce qu'on veut) ET le bloc se
  // recalcule — il n'affiche plus que NT à 100 %. Le tableau qu'il consultait s'effondre sous son
  // doigt, et il ne peut plus passer de NT à EN sans d'abord annuler.
  //
  // ⚠️ **La neutralisation vaut AUSSI pour le dénominateur** (AC8), et c'est le point que la
  // relecture rate : « 12 espèces évaluées sur 12 présentes » afficherait 100 % d'évaluation sur un
  // taxon qui en évalue 37 %. Un mensonge propre — cohérent, arithmétiquement juste, et faux.
  // Comme `neutralized` est passé à `ficheBaseUniverse` ET à `filterRows`, les deux dénominateurs
  // sortent du même univers : il n'y a pas de porte par laquelle l'axe puisse rentrer.
  //
  // ⚠️ `anyAxis` EXCLUT `listeRouge` du DÉCLENCHEMENT : poser SEULEMENT ce filtre ne doit pas
  // basculer du cube verbatim vers une re-dérivation — le résultat serait identique, mais on aurait
  // payé le calcul pour rien et introduit un flicker. Miroir exact de `chordMatrix`/`sankeyData`
  // (deux axes possédés) et de `compositionDerive` (`taxo`).
  const repartitionLrDerive = useMemo(() => {
    const redrivable = filterable && obsFiltrables.length > 0 && cubeStatuts != null
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      axisHasValue(filters.taxo) ||
      axisHasValue(filters.groupe) ||
      // ⚠️ `listeRouge` VOLONTAIREMENT exclu (axe POSSÉDÉ auto-exclu, AC7).
      axisHasValue(filters.statutReglementaire)
    const neutralized = { ...filters, listeRouge: null }
    const especes =
      redrivable && anyAxis
        ? statutsFromRows(obsFiltrables, statutsParEspece, neutralized, grainOpts, currentYear)
        : cubeStatuts?.especes ?? []
    return { redrivable, especes }
  }, [filterable, filters, obsFiltrables, statutsParEspece, grainOpts, cubeStatuts, currentYear])

  // Modèle du bloc (module PUR — aucune règle de comptage ici, cf. `statutsRepartition.ts`).
  //
  // ⛔ **VOLONTAIREMENT PAS de `serverStatutsEspeces ??`**, contrairement à `statutsFinal` et à
  // `chordMatrix`. Le cube re-fetché en opt-in dégradé est résolu par `statutFilterService`, qui
  // APPLIQUE l'axe `listeRouge` côté serveur : le servir ici rétablirait, par la porte de derrière,
  // exactement l'auto-filtrage qu'`anyAxis` et `neutralized` viennent d'interdire — et seulement en
  // mode dégradé, c'est-à-dire là où personne ne regarde. Le bloc retombe donc sur le cube
  // `/statuts` verbatim, et le porte : `etatPiluleFor` rend la pilule « ne reflète pas les
  // filtres », qui est vraie. Une carte qui ne peut pas être honnête doit le DIRE, pas se taire.
  // ⇒ la clé est absente d'`OPTIN_SERVER_STATUTS_KEYS`, et ce n'est pas un oubli.
  const repartitionLr = useMemo(
    () => construireRepartitionLr(repartitionLrDerive.especes),
    [repartitionLrDerive.especes],
  )

  // COMPOSITION TAXONOMIQUE RE-DÉRIVÉE du GRAIN-LIGNE (story 18-36, AC2) — `sunburstTaxo` +
  // `treemapTaxo` recomposent leur arbre via le MOTEUR (`compositionTaxoFromRows` →
  // `redriveSurface(excludeAxis:'taxo')`). CLONE EXACT de `statutsDerive` (cube source =
  // `cubeStructure`) AVEC `excludeAxis: 'taxo'` : l'abscisse de la carte EST la hiérarchie taxo →
  // le drill `taxo` ne doit PAS rétrécir l'arbre lui-même (miroir EXACT de la phéno qui exclut
  // `'mois'`) ; tous les AUTRES axes (lieu/mois/borne+set année/groupe/LR/réglo) le recomposent.
  // `redrivable` exige AUSSI le cube présent (repli VERBATIM à filtre ∅, anti-flicker A6). `anyAxis`
  // EXCLUT `taxo` du déclenchement : poser SEULEMENT `taxo` ⇒ arbre complet inchangé (le drill zoome,
  // la carte ne re-dérive pas — cohérence `taxo: S`). En dégradé (`obsFiltrables=[]`) ⇒ cube `/structure`
  // verbatim (1ᵉʳ client de `redriveSurface` à utiliser `excludeAxis` hors phéno).
  const compositionDerive = useMemo(() => {
    const redrivable = filterable && obsFiltrables.length > 0 && cubeStructure != null
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      // ⚠️ `taxo` VOLONTAIREMENT exclu (excludeAxis:'taxo') — poser le drill seul ne re-dérive PAS l'arbre.
      axisHasValue(filters.groupe) ||
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    const especes =
      redrivable && anyAxis
        ? redriveSurface(obsFiltrables, filters, compositionTaxoFromRows, { distinct: obsDistinctes, grainOpts, currentYear, excludeAxis: 'taxo' })
        : cubeStructure?.especes ?? []
    return { redrivable, especes }
  }, [filterable, filters, obsFiltrables, obsDistinctes, grainOpts, cubeStructure, currentYear])

  // CLASSEMENT DES FAMILLES (story 18-45, AC4) — `bumpFamilles` recompose son top-10 via le MOTEUR
  // (`famillesRankFromRows` → `redriveSurface(excludeAxis:'taxo')`) quand un axe est posé ET la
  // matière grain-ligne dispo ; SINON il sert le CUBE `/structure` VERBATIM (`famillesRankFromStructure`,
  // MÊME sélecteur pur ⇒ classement identique). CLONE EXACT de `compositionDerive` (sunburst/treemap) :
  // cube `/structure` toujours fetché (bumpFamilles ∈ STRUCTURE_CONSUMERS) → en dégradé volume
  // (`obsFiltrables=[]`) la carte affiche le classement serveur verbatim (repli serveur), JAMAIS vide.
  // `excludeAxis:'taxo'` neutralise l'abscisse-famille (clic famille ne collapse pas le bump — garde
  // ses 10 familles, grise la cliquée, AC4/AC6) ; `anyAxis` EXCLUT `taxo` du déclenchement.
  const bumpFamillesSeries = useMemo<FamilleRankSerie[]>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      // ⚠️ `taxo` VOLONTAIREMENT exclu (excludeAxis:'taxo') — poser le drill famille ne re-dérive PAS le bump.
      axisHasValue(filters.groupe) ||
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    return redrivable && anyAxis
      ? redriveSurface(obsFiltrables, filters, famillesRankFromRows, { distinct: obsDistinctes, grainOpts, currentYear, excludeAxis: 'taxo' })
      // Repli cube VERBATIM : borne année effective appliquée (défaut admin « Depuis 2000 » + exclusion
      // année en cours) — sinon l'axe X afficherait toute la plage (1970+) en dégradé, parité annuels (18-5).
      : famillesRankFromStructure(
          cubeStructure?.especes ?? [],
          excludeIncompleteYearBound(filters.annee, filters.excludeIncompleteYear, currentYear),
        )
  }, [filterable, filters, obsFiltrables, obsDistinctes, grainOpts, cubeStructure, currentYear])

  // ÉVOLUTION DES FAMILLES (story 18-46, AC4) — `areaBumpFamilles` (streamgraph VOLUME) : CLONE EXACT
  // de `bumpFamillesSeries` ci-dessus mais avec le sélecteur VALEURS BRUTES (`famillesValuesFromRows`
  // → `redriveSurface(excludeAxis:'taxo')`) au lieu du sélecteur rang. Mêmes axes déclencheurs
  // (`taxo` VOLONTAIREMENT exclu, abscisse-famille), même repli cube `/structure` VERBATIM
  // (`famillesValuesFromStructure`, MÊME sélecteur ⇒ cohorte top-10 identique) toujours fetché
  // (`areaBumpFamilles` ∈ STRUCTURE_CONSUMERS) → JAMAIS vide en dégradé volume. Borne année effective
  // appliquée au repli (parité annuels 18-5).
  const areaBumpFamillesSeries = useMemo<FamilleValueSerie[]>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      // ⚠️ `taxo` VOLONTAIREMENT exclu (excludeAxis:'taxo') — poser le drill famille ne re-dérive PAS le streamgraph.
      axisHasValue(filters.groupe) ||
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    return redrivable && anyAxis
      ? redriveSurface(obsFiltrables, filters, famillesValuesFromRows, { distinct: obsDistinctes, grainOpts, currentYear, excludeAxis: 'taxo' })
      : famillesValuesFromStructure(
          cubeStructure?.especes ?? [],
          excludeIncompleteYearBound(filters.annee, filters.excludeIncompleteYear, currentYear),
        )
  }, [filterable, filters, obsFiltrables, obsDistinctes, grainOpts, cubeStructure, currentYear])

  // RICHESSE vs ABONDANCE (story 18-49, AC4) — `scatterRichesse` (1 famille = 1 point) : CLONE EXACT
  // de `bumpFamillesSeries` mais avec le sélecteur SCATTER (`scatterRichesseFromRows` → re-dérive X =
  // richesse / Y = abondance par famille, `redriveSurface(excludeAxis:'taxo')`). Mêmes axes
  // déclencheurs (`taxo` VOLONTAIREMENT exclu, abscisse-famille), même repli cube `/structure`
  // VERBATIM (`scatterRichesseFromStructure`, MÊME sélecteur ⇒ projection identique) toujours fetché
  // (`scatterRichesse` ∈ STRUCTURE_CONSUMERS) → JAMAIS vide en dégradé volume. Borne année effective
  // appliquée au repli (le cube `especes.annees` porte `an_obs`, parité annuels 18-5 ; ≠ groupes 18-47).
  // ⚠️ PAS de `excludeYearSelection` (X = richesse, pas année — aucune fourche double-axe, Décision B).
  const scatterRichessePoints = useMemo<ScatterRichesseDatum[]>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      // ⚠️ `taxo` VOLONTAIREMENT exclu (excludeAxis:'taxo') — poser le drill famille ne re-dérive PAS le scatter.
      axisHasValue(filters.groupe) ||
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    return redrivable && anyAxis
      ? redriveSurface(obsFiltrables, filters, scatterRichesseFromRows, { distinct: obsDistinctes, grainOpts, currentYear, excludeAxis: 'taxo' })
      : scatterRichesseFromStructure(
          cubeStructure?.especes ?? [],
          excludeIncompleteYearBound(filters.annee, filters.excludeIncompleteYear, currentYear),
        )
  }, [filterable, filters, obsFiltrables, obsDistinctes, grainOpts, cubeStructure, currentYear])

  // TOP ESPÈCES (story 18-56, AC4) — `topEspeces` (top 15 espèces en barres) : re-dérive via le
  // MOTEUR SANS `excludeAxis` (`filterRows` COMPLET — la barre n'a PAS d'abscisse-axe à neutraliser,
  // exactement comme `especesFromRows`/`fiche.especes` : un filtre LR/année/groupe/lieu/taxo re-scope
  // le top) quand un axe est posé ET la matière grain dispo ; SINON repli cube `/structure` VERBATIM
  // (`topEspecesFromStructure`, MÊME sélecteur ⇒ projection identique) toujours fetché (`topEspeces` ∈
  // STRUCTURE_CONSUMERS) → JAMAIS vide en dégradé volume. Borne année effective appliquée au repli
  // (`especes.annees` porte `an_obs`, parité annuels 18-5 ; comme scatterRichesse, ≠ groupes 18-47).
  // `anyAxis` INCLUT `taxo` (re-dérive COMPLET, ≠ scatter qui exclut son abscisse-famille). PAS de
  // `excludeYearSelection` ni `excludeAxis` (Décision C). Le clic NAVIGUE, il ne filtre pas (Décision B).
  const topEspecesBars = useMemo<TopEspeceDatum[]>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      axisHasValue(filters.taxo) ||
      axisHasValue(filters.groupe) ||
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    return redrivable && anyAxis
      ? redriveSurface(obsFiltrables, filters, topEspecesFromRows, { distinct: obsDistinctes, grainOpts, currentYear })
      : topEspecesFromStructure(
          cubeStructure?.especes ?? [],
          excludeIncompleteYearBound(filters.annee, filters.excludeIncompleteYear, currentYear),
        )
  }, [filterable, filters, obsFiltrables, obsDistinctes, grainOpts, cubeStructure, currentYear])

  // GROUPES TAXONOMIQUES (story 18-47, AC4) — `groupes` recompose ses bulles plates via le MOTEUR
  // (`groupesBubbleFromRows` → `redriveSurface(excludeAxis:'groupe')`) quand un axe est posé ET la
  // matière grain-ligne dispo ; SINON il sert le CUBE `/structure` VERBATIM (`groupesBubbleFromSaison`
  // sur `saisonnaliteGroupe`, MÊME forme ⇒ bulles identiques). CLONE de `compositionDerive`, mais
  // l'abscisse de CETTE carte EST l'axe `groupe` → c'est `groupe` (pas `taxo`) qui est exclu du redrive :
  // poser le drill groupe ne collapse PAS la bulle (garde tous ses groupes, grise le cliqué, AC4/AC6).
  // `anyAxis` EXCLUT `groupe` du déclenchement, INCLUT `taxo` (un drill taxo re-scope la bulle, H).
  // Pas de borne année (la bulle n'a pas d'axe X = année, Décision F ; `saisonnaliteGroupe` est sans an_obs).
  const groupesBubble = useMemo<GroupBubbleDatum[]>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      axisHasValue(filters.taxo) ||
      // ⚠️ `groupe` VOLONTAIREMENT exclu (excludeAxis:'groupe') — poser le drill groupe ne re-dérive PAS la bulle.
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    if (!(redrivable && anyAxis)) return groupesBubbleFromSaison(cubeStructure?.saisonnaliteGroupe ?? [])
    // story S3 (ADR-18Cx-01 D3/D4) — ZOOM au niveau de drill courant + SCOPING TERMINAL. `groupeCol` suit
    // le `currentCol` du moteur (18-63) clampé à `group2` (floor NATUREL de cette vue group2 — ≠
    // `getFicheDrillLevel.floor` qui saute group2). Au TERMINAL (`famille`), on substitue le dataset par la
    // FRATRIE du parent immédiat (`resolveDrill.siblings`, S1) : `excludeAxis:'taxo'` seul donnerait toutes
    // les familles du group2 racine (cohorte trop large — PIÈGE) car l'axe `taxo` single a REMPLACÉ l'ordre
    // parent. On NE s'effondre JAMAIS sur un singleton (D3) — le nœud cliqué garde sa couleur (D4), grisage
    // de ses frères via `activeNodeAtCurrentCol` au JSX.
    const drill = resolveDrill('groupes', rang, filters, obsAscendance)
    const groupeCol: TaxoCol = drill.level === 'ordre' || drill.level === 'famille' ? drill.level : 'group2'
    const seriesAxis: 'groupe' | 'taxo' = groupeCol === 'group2' ? 'groupe' : 'taxo'
    const bubbles = redriveSurface(obsFiltrables, filters, (rows) => groupesBubbleFromRows(rows, { groupeCol }), { distinct: obsDistinctes, grainOpts, currentYear, excludeAxis: seriesAxis })
    if (!drill.terminal) return bubbles
    const sib = new Set(drill.siblings)
    return bubbles.filter((b) => sib.has(b.id))
  }, [filterable, filters, obsFiltrables, obsDistinctes, obsAscendance, grainOpts, cubeStructure, currentYear, rang])

  // ÉVOLUTION DES GROUPES (story 18-53, AC4) — `evolutionGroupes` (stream X = année, séries =
  // `group2_inpn`) : FUSION de `bumpFamillesSeries` (axe année + repli cube `especes` avec borne)
  // et `groupesBubble` (axe `groupe` auto-exclu). RE-DÉRIVÉ via le MOTEUR (`evolutionGroupesFromRows`
  // → `redriveSurface(excludeAxis:'groupe')`) quand un axe re-scope ET la matière grain dispo ; SINON
  // CUBE `/structure especes` VERBATIM (`evolutionGroupesFromStructure`, MÊME sélecteur ⇒ projection
  // identique). `excludeAxis:'groupe'` neutralise l'abscisse-séries (clic légende ne collapse pas le
  // stream — garde toutes ses séries, grise la cliquée, AC4/AC5). Le SET d'années `selectedAnnees`
  // est STRIPÉ (`{ ...filters, selectedAnnees: [] }`) AVANT le redrive : axe `anneeSelect` = SURLIGNAGE
  // possédé (Décision C) — toutes les années restent visibles, l'année cliquée est seulement surlignée.
  // `anyAxis` EXCLUT `groupe` (abscisse-séries) ET `anneeSetActive` (SET = surlignage, pas un re-scope) ;
  // INCLUT la BORNE `annee` (F, clippe l'axe X) et `taxo` (un drill re-scope le stream). Repli cube avec
  // borne année effective AVANT agrégation (`especes.annees` porte `an_obs`, parité annuels 18-5).
  const evolutionGroupesProj = useMemo<EvolutionGroupesProjection>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      // ⚠️ `anneeSetActive` EXCLU — le SET `selectedAnnees` est SURLIGNAGE possédé (Décision C), pas un re-scope.
      axisHasValue(filters.taxo) ||
      // ⚠️ `groupe` VOLONTAIREMENT exclu (excludeAxis:'groupe') — poser le drill groupe ne re-dérive PAS le stream.
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    if (!(redrivable && anyAxis)) {
      return evolutionGroupesFromStructure(
        cubeStructure?.especes ?? [],
        excludeIncompleteYearBound(filters.annee, filters.excludeIncompleteYear, currentYear),
      )
    }
    // story S3 (ADR-18Cx-01 D3/D4) — ZOOM au niveau courant (séries empilées = `groupeCol`) + SCOPING
    // TERMINAL. `annuelGroupeFromRows({groupeCol})` est BYTE-IDENTIQUE à `evolutionGroupesFromRows` à
    // `group2` (test 18-67) ⇒ non-régression. Au terminal (`famille`), on RESTREINT les séries à la
    // FRATRIE du parent immédiat (`resolveDrill.siblings`, S1 — sinon toutes les familles du group2 racine).
    const drill = resolveDrill('evolutionGroupes', rang, filters, obsAscendance)
    const groupeCol: TaxoCol = drill.level === 'ordre' || drill.level === 'famille' ? drill.level : 'group2'
    const seriesAxis: 'groupe' | 'taxo' = groupeCol === 'group2' ? 'groupe' : 'taxo'
    const proj = redriveSurface(obsFiltrables, { ...filters, selectedAnnees: [] }, (rows) => annuelGroupeFromRows(rows, { groupeCol }), { distinct: obsDistinctes, grainOpts, currentYear, excludeAxis: seriesAxis })
    if (!drill.terminal) return proj
    const sib = new Set(drill.siblings)
    const keys = proj.keys.filter((k) => sib.has(k))
    const data = proj.data.map((row) => {
      const kept: Record<string, number | string> = { year: row.year }
      keys.forEach((k) => { kept[k] = row[k] ?? 0 })
      return kept
    })
    return { data, keys, years: proj.years }
  }, [filterable, filters, obsFiltrables, obsDistinctes, obsAscendance, grainOpts, cubeStructure, currentYear, rang])

  // « OBSERVATIONS PAR ANNÉE » VENTILÉE par groupe (story 18-67, AC1/AC2/AC4) — barres empilées au niveau
  // d'empilement du moteur de drill (18-63). CLONE de
  // `evolutionGroupesProj` (même cube `{data,keys,years}`, même STRIP `selectedAnnees` — surlignage possédé
  // Décision C — même BORNE `annee` conservée qui clippe l'axe X) MAIS à colonne d'empilement DYNAMIQUE :
  // group2 au plancher d'une fiche classe (`floor` saute group2 → ordre), bascule sur `ordre`/`famille` au
  // fil du drill (arbres). VENTILE dès que le grain est dispo (`redrivable`), SANS gate
  // `anyAxis` : le payload `/annuel` ne porte AUCUN breakdown, donc la ventilation ne peut venir QUE du grain
  // (≠ `evolutionGroupes` qui a un cube `/structure` ventilé en repli). SINON (dégradé/!filterable, ou rang
  // feuille `famille` sans descendance ⇒ `floor` null) → `ventilated:false` ⇒ repli mono-série `annuelFinal`
  // au render (AC4/AC6 — ADR-18D-07 fige `/stats` comme unique repli NON ventilé).
  //
  // story `backlog-drill-annuelles-fiche-parite` — la RÈGLE d'empilement (3 états : plancher /
  // descente / terminal, et leur `excludeAxis` qui DIFFÈRE) vit désormais dans le module pur
  // `annuelGroupeVentilation.ts`. Elle vivait ici, DUPLIQUÉE dans les deux memos jumeaux, et lisait
  // le maillon ACTIF (`currentCol ?? floor`) au lieu du SUIVANT : le clic de légende posait le filtre
  // sans jamais faire descendre les barres, et l'auto-exclusion de l'axe jetait au passage le filtre
  // PARENT (R1 — toutes les familles de la classe au lieu des seules familles de l'ordre cliqué).
  const annuelGroupeProj = useMemo<AnnuelVentilationResult>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    if (!redrivable) return { ventilated: false, proj: null, groupeCol: null }
    return ventilerAnnuelGroupe({
      rang, filters, chart: 'observationsAnnuelles',
      rows: obsFiltrables, distinct: obsDistinctes, ascendance: obsAscendance,
      selector: (rows, opts) => annuelGroupeFromRows(rows, opts),
      grainOpts, currentYear,
    })
  }, [filterable, filters, obsFiltrables, obsDistinctes, obsAscendance, grainOpts, currentYear, rang])

  // « RICHESSE PAR ANNÉE » VENTILÉE par groupe (story 18-68, AC3) — JUMELLE COUNT DISTINCT de
  // `annuelGroupeProj` : MÊME double-chemin (redrive grain dès `redrivable`, repli mono-série hors-grain),
  // MÊME règle d'empilement (module partagé `annuelGroupeVentilation`, story
  // `backlog-drill-annuelles-fiche-parite`), MÊME STRIP `selectedAnnees` (surlignage année possédé,
  // Décision C). SEUL change le sélecteur : `richesseGroupeFromRows` (Set<cd_ref> par cellule ≠ Σ nb_obs
  // d'`annuelGroupeFromRows`) — distinction sémantique NON négociable (ADR-18D-07), c'est elle qui fait
  // que les deux cartes restent deux cartes. `annuelFinal.richesse` (mono-série) reste INTACT (Décision F)
  // — il alimente toujours `effortRichesse` ET sert de repli au render (dégradé / !filterable / rang feuille).
  const richesseGroupeProj = useMemo<AnnuelVentilationResult>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    if (!redrivable) return { ventilated: false, proj: null, groupeCol: null }
    return ventilerAnnuelGroupe({
      rang, filters, chart: 'richesseAnnuelle',
      rows: obsFiltrables, distinct: obsDistinctes, ascendance: obsAscendance,
      selector: (rows, opts) => richesseGroupeFromRows(rows, opts),
      grainOpts, currentYear,
    })
  }, [filterable, filters, obsFiltrables, obsDistinctes, obsAscendance, grainOpts, currentYear, rang])

  // FRAÎCHEUR DES CONNAISSANCES (story 18-54, AC3/AC4/AC5) — `funnelFraicheur` MÉTRIQUE-ADAPTATIF.
  // RE-TRAVAIL du stub 16-8 (observations-volume statique) vers la PARITÉ territoire (espèces
  // distinctes re-dérivées du grain). Quand la matière grain-ligne est dispo (`redrivable`), les 4
  // cohortes sont RE-DÉRIVÉES via le MOTEUR (`fraicheurFromRows` → `redriveSurface(excludeAxis:'annee')`,
  // `metricType='especes'`) : l'abscisse du funnel EST le temps (4 fenêtres de fraîcheur) → l'axe `annee`
  // (BORNE + SET) est NEUTRALISÉ, strict miroir du territoire qui annule anneeDebut/Fin/selectedAnnee
  // ([FunnelFraicheur.tsx:63-71]). SINON (dégradé volume `obsFiltrables=[]` / `!filterable`), repli
  // VERBATIM P-VOL : `buildFunnelCohortsFromAnnuel(stats.annuel, currentYear)` (`metricType='observations'`),
  // EXACTEMENT le stub 16-8 conservé — pas de re-fetch `/structure` (le funnel n'en consomme pas, HORS
  // STRUCTURE_CONSUMERS). ⚠️ PIÈGE #1 (AC4) : `currentYear` N'EST PAS passé aux opts du moteur (sinon
  // `ficheBaseUniverse` amputerait l'année en cours via l'exclusion incomplete-year) — il n'est passé
  // QU'À la closure du sélecteur ⇒ la cohorte `cette_annee` reste correcte (parité `excludeIncompleteYear:false`).
  // PAS d'`anyAxis` gate (display-only re-dérivant comme `radarComparaison` : on re-dérive dès que le grain
  // est servi, le territoire fait pareil). `excludeYearSelection` JAMAIS posé (mutuellement exclusif).
  const funnelCohorts = useMemo(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    return {
      redrivable,
      data: redrivable
        ? redriveSurface(obsFiltrables, filters, (rows) => fraicheurFromRows(rows, currentYear), { distinct: obsDistinctes, grainOpts, excludeAxis: 'annee' })
        : buildFunnelCohortsFromAnnuel(stats.annuel, currentYear),
    }
  }, [filterable, filters, obsFiltrables, obsDistinctes, grainOpts, currentYear, stats.annuel])

  // DISTRIBUTION INDIVIDUELLE ESPÈCES (story 18-50, AC4) — `swarmplotEspeces` (1 espèce = 1 point,
  // colonne par `group2_inpn`) : CLONE EXACT de `groupesBubble` (MÊME axe `groupe`, `excludeAxis:'groupe'`)
  // mais avec le sélecteur SWARM (`swarmEspecesFromRows` → re-dérive un point par `cd_ref`, top-300) et un
  // repli SERVER-BACKED via `especes[]` (comme `scatterRichesse`/18-49, ≠ `saisonnaliteGroupe`/18-47).
  // `anyAxis` EXCLUT `groupe` (abscisse-group2, poser le drill groupe ne collapse PAS le swarm → garde
  // ses colonnes, grise la cliquée, AC4/AC6), INCLUT `taxo` (un drill taxo re-scope le swarm, H).
  // ⚠️ PAS de borne année au repli (Décision I) : le swarm n'a PAS d'axe X = année (l'axe X est le groupe)
  // → `swarmEspecesFromStructure` sert les totaux toute-période par espèce (honnête, `unfilteredHint`).
  // ⚠️ PAS de `excludeYearSelection` (mutuellement exclusif avec `excludeAxis`, Décision G).
  const swarmEspeces = useMemo<SwarmEspeceDatum[]>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      axisHasValue(filters.taxo) ||
      // ⚠️ `groupe` VOLONTAIREMENT exclu (excludeAxis:'groupe') — poser le drill groupe ne re-dérive PAS le swarm.
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    if (!(redrivable && anyAxis)) return swarmEspecesFromStructure(cubeStructure?.especes ?? [])
    // story S3 (ADR-18Cx-01 D3/D4) — ZOOM de la COLONNE de répartition au niveau courant + SCOPING
    // TERMINAL. Terminal du swarm = ESPÈCE (`nom_valide`, S1) : à ce niveau chaque espèce est sa propre
    // colonne ⇒ la fratrie (`resolveDrill.siblings` = espèces sous la même famille) isole 1 point coloré
    // (le sélectionné, D4), les frères grisés. Aux niveaux supra (group2/ordre/famille) la colonne suit
    // `currentCol` (zoom), sans scoping terminal.
    const drill = resolveDrill('swarmplotEspeces', rang, filters, obsAscendance)
    const groupeCol: TaxoCol | 'nom_valide' =
      drill.level === 'ordre' || drill.level === 'famille' || drill.level === 'nom_valide' ? drill.level : 'group2'
    const seriesAxis: 'groupe' | 'taxo' = groupeCol === 'group2' ? 'groupe' : 'taxo'
    const points = redriveSurface(obsFiltrables, filters, (rows) => swarmEspecesFromRows(rows, { groupeCol }), { distinct: obsDistinctes, grainOpts, currentYear, excludeAxis: seriesAxis })
    if (!drill.terminal) return points
    const sib = new Set(drill.siblings)
    return points.filter((p) => sib.has(p.groupe))
  }, [filterable, filters, obsFiltrables, obsDistinctes, obsAscendance, grainOpts, cubeStructure, currentYear, rang])

  // PROFIL BIODIVERSITÉ (story 18-51, AC4) — `radarComparaison` : DISPLAY-ONLY, séries = familles
  // (5 axes : richesse/abondance/menacées/saisonnalité/ancienneté). Re-dérive via le MOTEUR SANS
  // `excludeAxis` ni `excludeYearSelection` (le radar ne POSSÈDE aucun axe d'abscisse — tous les
  // filtres s'appliquent, y compris `taxo` : un filtre famille réduit honnêtement le radar à cette
  // famille). PAS de repli cube `/structure` (Option A, Décision G : le cube ne porte ni statut ni
  // mois par famille → 2 des 5 axes manquants ⇒ malhonnête). En dégradé volume (grain sauté), la
  // mémo renvoie `[]` → la présentation rend `NoDataAnimation` + la carte affiche la pilule canonique
  // (`radarGrainSkipped`). AUCUN `grainXxxOverride`, AUCUN `anyAxis` gate (display-only re-dérivant
  // comme le KPI). [Δ#1, Δ#2]
  const radarSeries = useMemo<RadarFamilleSerie[]>(() => {
    if (!filterable || obsFiltrables.length === 0) return []
    return redriveSurface(obsFiltrables, filters, (rows) => radarFromRows(rows, statutsParEspece), {
      distinct: obsDistinctes,
      grainOpts,
      currentYear,
    })
  }, [filterable, filters, obsFiltrables, obsDistinctes, grainOpts, statutsParEspece, currentYear])
  // Normalisation per-axe-max + top-N familles (AC5) — projection PURE (l'adaptateur ne fait pas de couleur).
  const radarProps = useMemo(() => ficheRadarSeriesToProps(radarSeries), [radarSeries])
  // Couleurs STABLES par famille (hook de CONTEXTE couleur, jamais le singleton territoire) — AC5.
  const radarChartRamp = useChartRamp()
  const radarColors = useStableColors(radarProps.keys, 'famille_categorical', radarChartRamp, generateCategoricalColors)
  // `grainSkipped` PROPRE au radar : projection PURE de l'état dégradé (`isGrainSkipped`, jamais un
  // nouveau seuil). SANS garde `isFicheFilterUserEmpty` ET SANS `serverBacked` : le radar n'a NI repli
  // cube NI re-fetch serveur (l'override 17-7 ne ramène pas un grain par-famille exploitable) → dès que
  // le grain est sauté (dense), il ne PEUT PAS afficher de polygone, indépendamment d'un filtre user.
  // Même forme que `mapGrainSkipped`/`compositionGrainSkipped`. [Décision G, AC7]
  const radarGrainSkipped = isGrainSkipped({ donneesVolumineuses, grainRowsLength: obsFiltrables.length })

  // ─── OVERRIDE SERVEUR (story 17-7, AC-7.4/7.6/7.7) ───────────────────────────
  // En mode dégradé + filtré, les surfaces re-fetchées serveur PRIMENT sur la re-dérivation
  // client (impossible : obsFiltrables non chargé). `serverBacked` ⇒ `redrivable` devient
  // vrai par construction → les badges « non affectée » s'éteignent (transition d'honnêteté
  // AC-7.6a). Tant que le 1ᵉʳ fetch n'a pas résolu (`stats`/`statutsCube` null), on retombe
  // sur la re-dérivation client (totaux + badge) — pas de surface vide.
  const serverStats = serverOverride?.active ? serverOverride.stats : null
  const serverBacked = serverStats != null
  const serverStatutsEspeces = serverOverride?.active ? serverOverride.statutsCube?.especes ?? null : null

  // L'annuel serveur porte {an_obs, nb_obs, nb_especes} → alimente observations ET richesse.
  const annuelFinal = serverBacked
    ? { redrivable: true, annuel: serverStats.annuel, richesse: serverStats.annuel }
    : annuelDerive
  // story 18-58 — la série `decouvertes` serveur (re-fetchée filtrée within-window) prime en dégradé.
  const decouvertesFinal = serverBacked
    ? { redrivable: true, decouvertes: serverStats.decouvertes }
    : decouvertesDerive
  const statutsFinal =
    serverStatutsEspeces != null ? { redrivable: true, especes: serverStatutsEspeces } : statutsDerive
  // Phéno : la série serveur prime (en dégradé `grainPheno` est null — obsFiltrables vide).
  const phenoOverrideFinal = serverBacked ? serverStats.pheno : grainPheno

  // ─── story opt-in #4 — INTERACTIVITÉ PAR CARTE en opt-in dégradé ──────────────
  // Set des cartes redevenues INTERACTIVES bien que `filterable` global soit faux : suit la donnée
  // serveur RÉSOLUE par famille (phéno/annuels via `serverBacked` ; statuts via `serverStatutsEspeces`).
  // Hors opt-in (`serverOverride` inactif) ⇒ set VIDE → `ctx.interactiveFor` retombe sur `filterable`
  // (servi inchangé AC6 ; dégradé-sans-opt-in lecture seule stricte 18-42). Avant la résolution du 1ᵉʳ
  // fetch, le set reste vide (transition d'honnêteté : la carte n'est déclarée interactive qu'une fois
  // re-fetchée — parité avec le badge KPI piloté par `kpiFinal.redrivable`).
  const optInInteractiveKeys = useMemo<ReadonlySet<string>>(() => {
    const keys = new Set<string>()
    if (!serverOverride?.active) return keys
    if (serverBacked) for (const k of OPTIN_SERVER_STATS_KEYS) keys.add(k)
    if (serverStatutsEspeces != null) for (const k of OPTIN_SERVER_STATUTS_KEYS) keys.add(k)
    return keys
  }, [serverOverride?.active, serverBacked, serverStatutsEspeces])

  // Raison de lecture seule PAR CARTE (AC5). Priorité au réglage GLOBAL `readOnlyReason` (lecture
  // seule stricte 18-42, hors opt-in : TOUTES les cartes). En opt-in (`readOnlyReason` null, override
  // actif), seules les cartes VERBATIM portent la pilule « Lecture seule » — les server-backed
  // redeviennent interactives (null). `fiche.kpi`/`fiche.map` hors set ⇒ jamais de pilule mensongère.
  const readOnlyFor = (key: string): 'tooLarge' | null => {
    if (readOnlyReason) return readOnlyReason
    if (serverOverride?.active && OPTIN_VERBATIM_READONLY_KEYS.has(key)) return 'tooLarge'
    return null
  }

  // story 18-34 (AC6) — HONNÊTETÉ UNIFIÉE : en mode DÉGRADÉ VOLUME (`donneesVolumineuses`, matière
  // grain-ligne sautée) AVEC un filtre UTILISATEUR posé (le défaut admin de borne année ne compte
  // pas — `isFicheFilterUserEmpty`), les 3 cartes annuelles + le KPI ne PEUVENT PAS re-dériver →
  // pilule grisée « Filtres indisponibles » (jamais un chip actif-mais-inerte). `serverBacked`
  // (override 17-7 résolu) ⇒ `isGrainSkipped` faux : la matière re-fetchée filtrée RÉTABLIT la
  // re-dérivation. Projection PURE de l'état dégradé EXISTANT (pas un nouveau seuil). Miroir
  // EXACT de `fiche.especes` ([FicheTaxonSupraExplorable.tsx]).
  // story backlog-pilule-etat-unique (D5) — la garde « filtre UTILISATEUR actif » n'est plus une
  // nuance PAR CARTE : c'est la MOITIÉ de la règle de pilule, portée une seule fois par
  // `pilulesEtat`. Cinq variantes du même prédicat cohabitaient avec des gardes divergentes — seule
  // `grainSkipped` l'avait, d'où la double pilule PERMANENTE de `funnelFraicheur` (AC5).
  const filtreUserActif = !isFicheFilterUserEmpty(filters, adminDefaultAnneeDebut)
  // Prédicat NU (sans la garde utilisateur) : c'est lui qui dit « la matière grain-ligne est
  // absente » — la moitié « ne reflète pas » de la règle.
  const grainSkippedBase = isGrainSkipped({
    donneesVolumineuses,
    grainRowsLength: obsFiltrables.length,
    serverBacked,
  })
  // ⚠️ `grainSkipped` (avec garde) reste STRICTEMENT ce qu'il était : il ne peint plus de pilule
  // (D3/AC8) mais gate toujours `showBadge` côté carte. Ne pas le supprimer, ne pas le fusionner.
  const grainSkipped = grainSkippedBase && filtreUserActif

  /**
   * story backlog-pilule-etat-unique (D4) — DÉCISION de pilule d'état d'une carte, en un seul
   * point. `nonRefleteExtra` = le prédicat « grain absent » PROPRE à la carte (nu, sans garde
   * utilisateur : la garde vit dans `pilulesEtat`).
   *
   * ⚠️ `readOnlyFor(key)` est une SECONDE ENTRÉE LÉGITIME, pas un doublon à jeter : en régime
   * opt-in armé, `readOnlyReason` global est `null` mais `readOnlyFor(key)` vaut `'tooLarge'` pour
   * les clés d'`OPTIN_VERBATIM_READONLY_KEYS` — cartes servies verbatim ALORS QUE la barre de
   * filtres existe. Ce sont précisément celles qui DOIVENT porter la pilule. Se contenter du
   * « grain absent » leur retirerait leur signal dans le régime où il est nécessaire, et rien ne
   * rougirait.
   */
  const etatPiluleFor = (key: string, nonRefleteExtra = false): EtatPilule | null =>
    pilulesEtat({
      nonReflete: readOnlyFor(key) === 'tooLarge' || nonRefleteExtra,
      filtreUserActif,
    })

  // story 18-36 (AC2) — composition : PAS de voie server-backed (17-7 ne re-fetch que `stats` +
  // `statutsCube`, JAMAIS `/structure`) ⇒ `compositionFinal` = `compositionDerive` directement.
  const compositionFinal = compositionDerive
  // story 18-36 (AC5) — `grainSkipped` PROPRE à la composition : projection PURE de l'état dégradé
  // (`isGrainSkipped` — jamais un nouveau seuil). En dégradé volume, l'arbre est servi verbatim et NE
  // PEUT PAS re-dériver → `unfilteredHint` (hint « non re-dérivée ») + `coexistChipWithHint` (le drill
  // `taxo` reste retirable, patron sankey/bump). Distinct du `grainSkipped` annuels/statuts (pilule
  // grisée + garde `isFicheFilterUserEmpty`) : ici la composition est TOUJOURS verbatim en dégradé,
  // indépendamment d'un filtre user — d'où l'absence de garde user-empty (AC5 littéral).
  const compositionGrainSkipped = isGrainSkipped({ donneesVolumineuses, grainRowsLength: obsFiltrables.length })

  // story 18-54 (AC6) — `grainSkipped` PROPRE au funnel : projection PURE de l'état dégradé volume
  // (`isGrainSkipped` bare, jamais un nouveau seuil — comme `compositionGrainSkipped`/`radarGrainSkipped`).
  // En dégradé, le funnel sert le payload `/annuel` VERBATIM (observations) et NE PEUT PAS re-dériver sur
  // les filtres → pilule grisée canonique « Filtres indisponibles » (jamais un chip actif-mais-inerte).
  // PAS de `serverBacked` (le funnel n'a aucune voie de re-fetch serveur — repli payload, pas un cube re-filtré).
  const funnelGrainSkipped = isGrainSkipped({ donneesVolumineuses, grainRowsLength: obsFiltrables.length })

  // story 18-37 (AC3/AC4/AC5) — set `cd_ref` pour la carte mailles (option B spike) :
  // passé UNIQUEMENT quand (LR ou statut réglementaire actif) ET grain servi (!grainSkipped de base).
  // Dérivé de la MÊME chaîne que `especesFromRows` (anti-divergence AC3). En dégradé (`grainSkipped`
  // grain-ligne) ⇒ `mapCdRefs=null` → carte non filtrée (repli honnête D-A / P7.3).
  const mapGrainSkipped = isGrainSkipped({ donneesVolumineuses, grainRowsLength: obsFiltrables.length })
  const mapLrOrStatutActive = axisHasValue(filters.listeRouge) || axisHasValue(filters.statutReglementaire)
  const mapCdRefs = useMemo<number[] | null>(() => {
    if (!mapLrOrStatutActive || mapGrainSkipped || obsFiltrables.length === 0) return null
    return filteredCdRefs(obsFiltrables, filters, grainOpts, currentYear)
  }, [mapLrOrStatutActive, mapGrainSkipped, obsFiltrables, filters, grainOpts, currentYear])

  // story 18-59 (AC5) — RE-QUERY SUPRA du calendrier sur filtre DISCRIMINANT (LR/réglementaire/groupe).
  // Le calendrier `calendarObs` est servi par une route lazy au grain `(cd_ref × date_iso)` qui ne porte
  // AUCUNE dimension discriminante. Pour refléter le sous-ensemble d'espèces matchant, on POSTe le set de
  // `cd_ref` (le spike AC-S1 impose l'agrégation serveur — grain client = 8 Mo Animalia). Le set est dérivé
  // des SEULS axes discriminants (le TEMPOREL est appliqué client-pur PAR-DESSUS dans le base binding via
  // `filterJournalierTemporal`) → pas de re-POST sur changement mois/années. `geographic`/`taxo` exclus du
  // set (le journalier est cd_ref/rang-scopé, jamais zone ; taxo hors trigger AC5 — cohérent avec le chip).
  const calendarDiscriminantActive =
    axisHasValue(filters.groupe) ||
    axisHasValue(filters.listeRouge) ||
    axisHasValue(filters.statutReglementaire)
  // Filtres RÉDUITS aux axes discriminants (neutralise lieu/temporel/année/taxo) → set stable vs temporel.
  const calendarSetFilters = useMemo(
    () => ({ ...filters, geographic: null, temporal: null, annee: null, selectedAnnees: [], taxo: null }),
    [filters],
  )
  // Univers calendrier = cd_ref distincts d'`obsFiltrables` SANS discriminant (mêmes autres axes
  // neutralisés que le set) → cardinalité du rang entier (contrat 17-2 : == ce que sert le GET lazy).
  const calendarUniverseSize = useMemo(() => {
    if (mapGrainSkipped || obsFiltrables.length === 0) return 0
    const base = { ...calendarSetFilters, groupe: null, listeRouge: null, statutReglementaire: null }
    return filteredCdRefs(obsFiltrables, base, grainOpts, currentYear).length
  }, [mapGrainSkipped, obsFiltrables, calendarSetFilters, grainOpts, currentYear])
  // `null` ⇒ veille (le câblage retombe sur le GET lazy non filtré). En dégradé volume (`mapGrainSkipped` :
  // matière grain-ligne absente) ⇒ `null` aussi (pas de set fiable → calendrier verbatim honnête).
  const calendarCdRefs = useMemo<number[] | null>(() => {
    if (!calendarDiscriminantActive || mapGrainSkipped || obsFiltrables.length === 0) return null
    const set = filteredCdRefs(obsFiltrables, calendarSetFilters, grainOpts, currentYear)
    // story 18-59 (Décision H / bench AC-S7) — si le discriminant ne RESTREINT pas l'univers
    // (set == rang entier, filtre permissif), NE PAS re-query : le GET lazy non filtré est
    // identique (contrat 17-2) ET évite le `ANY` géant (~10k cd_ref → plan Bitmap dégénéré,
    // 1066 ms mesuré > SLO 800 ms ; sets restreints réels ≤ ~300 ms — bench AuRA/dev 2026-06-26).
    if (set.length >= calendarUniverseSize) return null
    return set
  }, [calendarDiscriminantActive, mapGrainSkipped, obsFiltrables, calendarSetFilters, grainOpts, currentYear, calendarUniverseSize])
  const { journalier: journalierReQuery } = useFicheJournalierBySet({
    endpoint: `/api/taxons/${rang}/${cdRefNum}/journalier/`,
    // Story `backlog-sommaire-13a` (AC14) : fournisseur inerte (mode page, grille non rendue) ⇒ veille.
    // Sans cela, un filtre qui vide le résultat POSTerait un set vide pour un calendrier jamais peint.
    cdRefs: actif ? calendarCdRefs : null,
  })
  // Discriminant actif ⇒ re-query agrégé (vide tant que non résolu, état honnête AC8) ; sinon GET lazy.
  // Le `filterJournalierTemporal` (mois/années) s'applique PAR-DESSUS, uniformément, dans le base binding.
  const journalierFinal = calendarCdRefs !== null ? journalierReQuery ?? [] : journalier ?? null

  // Données de cube (lazy 16-2/16-3/16-1) projetées par les adaptateurs purs.
  // (story 18-36 — `structureEspeces` RETIRÉ : sunburst/treemap lisent désormais `compositionFinal.especes`,
  //  re-dérivé du grain-ligne via le moteur ; le cube `/structure` verbatim est le repli interne de `compositionDerive`.)
  const statutsEspeces = cubeStatuts?.especes ?? []

  // SAISONNALITÉ PAR GROUPE (story 18-69) — `heatmapGroupe` RE-DÉRIVE désormais sa matrice du grain-ligne
  // (`heatmapPointsFromRows`) quand un axe re-scope ET la matière dispo ; SINON sert le CUBE `/structure`
  // `saisonnaliteGroupe` VERBATIM (repli dégradé tooLarge — MÊME forme `TaxonSaisonGroupePoint[]`). Patron
  // MANUEL de `chordStatuts` (pas `redriveSurface` mono-axe) car la heatmap neutralise DEUX axes SURLIGNÉS :
  // `temporal` (le mois sélectionné surligne une COLONNE — neutralisé sinon on retire des mois de la matrice)
  // ET `groupe` (le groupe drillé surligne une LIGNE). `anyAxis` EXCLUT ces deux-là, INCLUT la BORNE `annee`
  // (le fix : parité territoire `HeatmapMoisGroupe` qui applique l'année — [HeatmapMoisGroupe.tsx:80] ne
  // neutralise que `selectedMois`) + SET `selectedAnnees` + lieu/taxo/LR/réglo. `currentYear` à
  // `ficheBaseUniverse` (exclusion année en cours, parité KPI/groupes). L'ancien « la matrice ne re-dérive
  // pas » (chip `{temporal:S,groupe:S}` seul) est VOIDÉ pour le chemin redrivable — cf. `ficheChipAxes`.
  const heatmapSaison = useMemo<ReadonlyArray<TaxonSaisonGroupePoint>>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      // ⚠️ `temporal` (mois) VOLONTAIREMENT exclu — le mois surligne une colonne, ne re-dérive pas (S).
      anneeActive ||
      anneeSetActive ||
      axisHasValue(filters.taxo) ||
      // ⚠️ `groupe` VOLONTAIREMENT exclu — le groupe drillé surligne une ligne, ne re-dérive pas (S).
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire)
    if (redrivable && anyAxis) {
      // story S3 (ADR-18Cx-01 D3/D4) — ZOOM des LIGNES au niveau courant + SCOPING TERMINAL. `groupeCol`
      // suit le `currentCol` (18-63) clampé à group2. On neutralise AVANT le filtrage le mois (colonne
      // surlignée) ET l'axe-SÉRIE courant (`seriesAxis` : `groupe` au niveau group2, `taxo` aux niveaux
      // ordre/famille) — sinon le maillon drillé retirerait des lignes au lieu de les surligner. Au TERMINAL
      // (`famille`), on RESTREINT les lignes à la FRATRIE du parent immédiat (`resolveDrill.siblings`, S1 —
      // sinon toutes les familles du group2 racine, l'axe `taxo` single ayant remplacé l'ordre parent).
      const drill = resolveDrill('heatmapGroupe', rang, filters, obsAscendance)
      const groupeCol: TaxoCol = drill.level === 'ordre' || drill.level === 'famille' ? drill.level : 'group2'
      const seriesAxis: 'groupe' | 'taxo' = groupeCol === 'group2' ? 'groupe' : 'taxo'
      const neutralized = seriesAxis === 'groupe'
        ? { ...filters, temporal: null, groupe: null }
        : { ...filters, temporal: null, taxo: null, taxoCol: null }
      const universe = filterRows(ficheBaseUniverse(obsFiltrables, neutralized, currentYear, obsDistinctes), neutralized, grainOpts)
      const points = heatmapPointsFromRows(universe, { groupeCol })
      if (!drill.terminal) return points
      const sib = new Set(drill.siblings)
      return points.filter((p) => sib.has(p.group2_inpn))
    }
    // Repli verbatim depuis la référence STABLE du cube (dépendance `cubeStructure`, PAS un `?? []`
    // intermédiaire au corps du composant qui changerait d'identité à chaque render — cf. gate 18-17).
    return cubeStructure?.saisonnaliteGroupe ?? []
  }, [filterable, filters, obsFiltrables, obsDistinctes, obsAscendance, grainOpts, currentYear, cubeStructure, rang])

  // GROUPES × STATUTS LR (story 18-52, AC4) — `chordStatuts` : PREMIER portage à DEUX axes possédés
  // (`groupe` ET `listeRouge`) → re-dérive façon 18-35 (composition MANUELLE, PAS `redriveSurface` dont
  // l'`excludeAxis` est mono-axe). Univers = grain-ligne filtré par TOUS les axes SAUF `groupe` ET
  // `listeRouge` (neutralisés du jeu de filtres) ; le statut LR par `cd_ref` est projeté via
  // `statutsParEspece` (la donnée du chord vient du grain + lookup, ≠ `statutsFromRows` qui perd group2).
  // `anyAxis` EXCLUT `groupe` ET `listeRouge` (les deux axes possédés) : cliquer un groupe/statut ne
  // recompose PAS la matrice (elle garde tous ses groupes + catégories, seul le grisage change, AC4/AC6) ;
  // un filtre lieu/mois/année/taxo/réglo la recompose. En dégradé volume (`obsFiltrables=[]`) → repli
  // cube `/statuts` VERBATIM (`serverStatutsEspeces ?? statutsEspeces` — le cube porte `group2_inpn`,
  // possible ≠ sankey ; Décision G/H). Matrice `null` (garde `hasLRData`) ⇒ la présentation rend le repli.
  const chordMatrix = useMemo<ChordMatrix>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      axisHasValue(filters.taxo) ||
      // ⚠️ `groupe` ET `listeRouge` VOLONTAIREMENT exclus (deux axes possédés auto-exclus, Décision F).
      axisHasValue(filters.statutReglementaire)
    if (redrivable && anyAxis) {
      // Neutralise les DEUX axes possédés avant la composition manuelle (sinon la matrice se vide
      // en cliquant sa propre catégorie). `currentYear` à `ficheBaseUniverse` (exclusion année en cours).
      const neutralized = { ...filters, groupe: null, listeRouge: null }
      const universe = filterRows(ficheBaseUniverse(obsFiltrables, neutralized, currentYear, obsDistinctes), neutralized, grainOpts)
      return chordGroupesStatutsFromRows(universe, statutsParEspece)
    }
    // Repli verbatim depuis le ref STABLE `cubeStatuts?.especes` (le `?? []` de `statutsEspeces`
    // créerait une nouvelle identité chaque render → recompute inutile).
    return chordGroupesStatutsFromStatutsEspeces(serverStatutsEspeces ?? cubeStatuts?.especes ?? [])
  }, [filterable, filters, obsFiltrables, obsDistinctes, statutsParEspece, grainOpts, currentYear, serverStatutsEspeces, cubeStatuts])

  // GROUPES × STATUTS LR — SANKEY (story S7, ADR-18Cx-01 D2) — CLONE 1:1 de `chordMatrix` ci-dessus :
  // le sankey est le JUMEAU structurel du chord (même couple `group2_inpn × lrCode`, même donnée du
  // cube `/statuts`, même règle « deux axes possédés auto-exclus »). DERNIER chart taxo encore sur sa
  // source STATIQUE (cube verbatim 18-11/18-61) → re-dérivé du grain-ligne comme le chord. Univers =
  // grain-ligne filtré par TOUS les axes SAUF `groupe` ET `listeRouge` (neutralisés) ; le statut LR par
  // `cd_ref` projeté via `statutsParEspece`. `anyAxis` EXCLUT `groupe` ET `listeRouge` (deux axes possédés,
  // Décision F) : cliquer un nœud groupe/catégorie ne recompose PAS le flux (il garde tous ses nœuds, seul
  // le grisage change — AC5/AC6) ; lieu/mois/année/taxo/réglo le recompose. En dégradé volume
  // (`obsFiltrables=[]`) → repli cube `/statuts` VERBATIM (`cubeStatutsToSankey` via l'adaptateur, BORNE
  // année appliquée — parité 18-61). Divergence ASSUMÉE vs chord : bucketing LR (`DD`/`NA` séparés côté
  // sankey) + bucket `'Inconnu'` (group2 null gardé). Liste de dépendances IDENTIQUE à `chordMatrix`.
  const sankeyData = useMemo(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    const anneeActive =
      filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      axisHasValue(filters.taxo) ||
      // ⚠️ `groupe` ET `listeRouge` VOLONTAIREMENT exclus (deux axes possédés auto-exclus, Décision F).
      axisHasValue(filters.statutReglementaire)
    if (redrivable && anyAxis) {
      // Neutralise les DEUX axes possédés avant la composition manuelle (sinon le flux se vide en
      // cliquant son propre nœud). `currentYear` à `ficheBaseUniverse` (exclusion année en cours).
      // L'année (chip/borne) est appliquée par `filterRows` sur l'univers (parité chord) ⇒ le clip
      // `excludeIncompleteYearBound` DISPARAÎT du chemin re-dérivé, ne survit que dans le repli cube.
      const neutralized = { ...filters, groupe: null, listeRouge: null }
      const universe = filterRows(ficheBaseUniverse(obsFiltrables, neutralized, currentYear, obsDistinctes), neutralized, grainOpts)
      return sankeyGroupesStatutsFromRows(universe, statutsParEspece)
    }
    // Repli verbatim depuis le ref STABLE `cubeStatuts?.especes` (le `?? []` de `statutsEspeces`
    // créerait une nouvelle identité chaque render → recompute inutile, gate 18-17). La BORNE année
    // clippe l'APPARTENANCE par espèce (parité 18-61), n'existe QUE dans ce repli statique.
    return ficheStatutsCubeToSankeyProps(
      serverStatutsEspeces ?? cubeStatuts?.especes ?? [],
      excludeIncompleteYearBound(filters.annee, filters.excludeIncompleteYear, currentYear),
    )
  }, [filterable, filters, obsFiltrables, obsDistinctes, statutsParEspece, grainOpts, currentYear, serverStatutsEspeces, cubeStatuts])

  // GATE DE RENDU de la grille (story 18-17, puis `backlog-admin-31` AC3). Les gates de données sont
  // ré-appliqués au `statsOrder` RÉELLEMENT consommé par la grille : même si un chemin toggle ou
  // restore `?stats=` réintroduit une clé hors compose gaté, sa forme dégénérée n'est PAS rendue.
  // Depuis `backlog-admin-31`, la règle n'est plus recopiée ici : `ficheTaxonGatedOutKeys` lit la
  // table `CONDITIONS_DONNEES` (`src/lib/fiches/conditionsDonnees.ts`), la même que le compose et
  // le chipset. Avant, la grille n'appliquait ni le gate de statuts ni le gate hiérarchique, et une
  // pastille cliquée sur une famille rendait ce que le compose avait refusé.
  // La fonction garde aussi `FICHE_NON_GRID_KEYS` (`fiche.especes`, story 18-26) et le KPI épinglé
  // (story `backlog-kpi-placement-2-rendu-fiche`, AC5, POINT D'EXCLUSION N°2 : l'oublier fait
  // rendre le bandeau DEUX fois dès que `statsOrder` porte encore la clé, panne B).
  // Dép. sur les références STABLES des cubes (undefined tant que non chargés), jamais sur un
  // `?? []` recréé à chaque render.
  const saisonGroupe = cubeStructure?.saisonnaliteGroupe
  const structureEspeces = cubeStructure?.especes
  const statutsEspecesCube = cubeStatuts?.especes
  const gatedOutStatKeys = useMemo<ReadonlySet<string>>(
    () =>
      ficheTaxonGatedOutKeys(
        { statutsEspeces: statutsEspecesCube, structureEspeces, structureSaison: saisonGroupe, rang },
        kpiEpingle,
      ),
    [statutsEspecesCube, saisonGroupe, structureEspeces, rang, kpiEpingle],
  )

  // Cases SPÉCIFIQUES AU TAXON injectés dans le moteur partagé (AC2). Aucune case commune ici.
  // Les stats taxonomiques/statuts (axe ancré/none en fiche) passent onSelect=undefined
  // (affordance off, AC5) ; seul l'annuel/la richesse utilisent `ctx.promotedSelect`.
  function renderRangStat(key: string, ctx: FicheBindingContext): React.ReactNode {
  // Story 18-65 — SLOT de drill PARTAGÉ (réplication PILE du pilote `groupes` 18-64) monté dans le
  // TITRE de la carte par le binding (jamais dans la présentation pure — invariant props-only
  // 16-5/16-6, A.14 #1). `interactive` aligne la visibilité sur l'interactivité RÉELLE de la carte
  // (jamais de pilule cliquable-mais-inerte en lecture seule / repli dégradé). `floorLabel` est le
  // libellé de niveau de DÉPART propre à la carte, affiché au plancher (pilule null) — `null` ⇒ rien
  // (rang feuille). La pilule rendue est GLOBALE (`groupesDrill`) : même `currentCol`/`depth` sur
  // toute la grille (AC2.7), `onBack` remonte d'un cran borné au rang (popTaxoChain — AC1.3).
  // Story S4 (ADR-18Cx-01 D3) — le 3ᵉ état feuille (ancienne annotation 18-66) est RETIRÉ : la pilule
  // de retour (back-nav) reste rendue dès qu'un cran est posé, y compris au terminal (le terminal se
  // rend par grisage S3, pas par une annotation). Au plancher (pilule null), le `floorLabel` (libellé
  // de niveau de départ) est affiché.
  const drillSlot = (interactive: boolean, floorLabel: string | null): React.ReactNode => {
    if (!interactive) return undefined
    const pilule = groupesDrill.pilule ? (
      <DrillPilule
        labelParent={groupesDrill.pilule.labelParent}
        depth={groupesDrill.pilule.depth}
        onBack={groupesDrill.popOneLevel}
      />
    ) : null
    if (pilule) {
      return <span className="inline-flex items-center gap-2">{pilule}</span>
    }
    if (!floorLabel) return undefined
    return (
      <span
        data-testid="fiche-drill-floor-label"
        className="inline-flex items-center h-6 text-xs font-medium text-slate-400 whitespace-nowrap"
      >
        {floorLabel}
      </span>
    )
  }
    // Story S2 (ADR-18Cx-01 D1) — sélection terminal-aware des 7 charts taxo-drillables. Le
    // « push » d'un maillon RÉUTILISE le dispatch existant (`ctx.promotedSelect/promotedNodeSelect`
    // → `chartSelectionToFicheFilterEvent` → `applyFilterEvent`) — AUCUNE nouvelle action store (AC2).
    //  - hors interactif (`promotedSelect` → `undefined`, mode dégradé/lecture seule) : on PROPAGE
    //    `undefined` — coupure de volume LÉGITIME (AC1 réserve), JAMAIS forcée en `no-op` ;
    //  - au TERMINAL par-carte (`terminalRangFor`, S1) : handler VIVANT mais `no-op` (≠ `undefined`) ;
    //  - au-dessus du terminal : descente gestuelle normale.
    // `terminalRangFor` ∈ {famille, nom_valide} pour ces 7 charts (jamais `ordre`/`group2`) ⊂
    // `FicheDrillTerminal` ⇒ cast sûr (cf. S1, type `DrillTerminalCol` plus large mais non atteint ici).
    const isChartTerminal = (chart: string): boolean =>
      isFicheDrillLeaf(rang, filters, terminalRangFor(chart) as FicheDrillTerminal)
    const drillSelect = (key: string, heavy = true) => {
      const base = ctx.promotedSelect(key, heavy)
      if (!base) return undefined
      return isChartTerminal(key) ? NOOP_SELECT : base
    }
    const drillNodeSelect = (key: string) => {
      const base = ctx.promotedNodeSelect(key)
      if (!base) return undefined
      return isChartTerminal(key) ? NOOP_SELECT : base
    }
    switch (key) {
      case 'fiche.kpi':
        // prep-postepic17-2 (AC1/AC3) — KPI taxon RE-DÉRIVÉ du grain-ligne. Story
        // `backlog-kpi-placement-2-rendu-fiche` : MARKUP PARTAGÉ avec le slot épinglé de
        // `FicheTaxonSupraExplorable` (un seul JSX ⇒ aucun écart a11y entre les deux placements,
        // AC11). En mode `'entete'` cette branche est INATTEIGNABLE (clé gatée hors de
        // `renderedStatsOrder`), jamais un doublon.
        return <TaxonKpiSurface {...kpiFinal} totalObs={stats.kpi.nb_obs} cadreStat />
      case 'fiche.map':
        // Carte de répartition — filtrée par re-fetch serveur (17-6) + intersection cd_ref (18-37).
        return (
          // Story backlog-smartphone-8 (AC7) : HÔTE du calque de son entonnoir ; zone = la carte.
          // Story backlog-smartphone-13 (D7) : même variante que la section jumelle de la fiche
          // espèce (`EspeceCarteOccurrenceSection`), la carte va au bord sous 640 px.
          <StatCalqueHote
            as="section"
            zoneSeparee
            data-section-key="carte"
            className="modern-card p-6"
            data-cadre-stat
            aria-label="Section Carte de répartition"
          >
            <div className="flex items-center justify-between gap-2 mb-4">
              <TitreBloc className="text-lg font-semibold flex items-center gap-2" style={{ color: 'var(--color-primary-ink-site)' }}>
                <MapPin size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
                <span className="text-gradient">Carte de répartition</span>
              </TitreBloc>
              {/* story 18-37 (AC5/AC6) — la carte reflète la plupart des filtres par re-fetch
                  serveur (17-6) ; SEULE l'intersection LR/statut passe par le grain-ligne. D'où un
                  « ne reflète pas » CONDITIONNÉ à `mapLrOrStatutActive` : sans axe LR/réglementaire
                  actif, la carte dit vrai et ne doit rien signaler.
                  story backlog-pilule-etat-unique — cascade EXCLUSIVE conservée, condition unifiée. */}
              {etatPiluleFor('fiche.map', mapGrainSkipped && mapLrOrStatutActive) === 'nonFiltre' ? (
                <LectureSeulePill testId="non-filtre-fiche.map" />
              ) : (
                /* ⚠️ `filterable` OBLIGATOIRE ici — la branche `else` n'était PAS atteignable en
                   lecture seule stricte tant que la pilule occupait la première branche sur le seul
                   `readOnlyReason`. Depuis que la pilule est gardée par « filtre UTILISATEUR actif »,
                   elle l'est : un tenant dont le défaut admin pose une borne d'année servait alors
                   un chip ACTIF (« Depuis 2000 » + bouton « Supprimer le filtre ») dans un régime où
                   `filtresPresents` est faux — le visiteur pouvait retirer la borne sans aucun moyen
                   de la remettre. Affordance orpheline, exactement ce que 18-16/18-42 interdisent.
                   Le KPI voisin porte ce gate depuis toujours (`kpiFinal.redrivable`). */
                <FicheChipBadge statKey="fiche.map" filterable={readOnlyFor('fiche.map') !== 'tooLarge'} />
              )}
            </div>
            <ZoneCalque>
            {/* Story backlog-sommaire-2 : la carte n'est montée qu'à l'APPROCHE du lecteur, comme
                sur la fiche espèce (story 28-5.2). Montée d'office, elle était instanciée loin sous
                le premier écran ; dès que son canvas WebGL entrait dans la marge de peinture du
                navigateur (fenêtre + 4 000 px à 1 440 × 900), il était composé, et un compositeur logiciel (le
                harnais headless, un poste sans accélération GPU) le relisait à chaque image que
                MapLibre dessine : ~64 ms par image, 2,2 s de tâches longues sur Carcinidae. Le coût
                tenait à la POSITION de la carte, donc à tout ce qui s'empile au-dessus d'elle.
                Relevé : `mesures/2026-10-18-sommaire-2/releve.md`. */}
            <MontageAuDefilement placeholder={<PlaceholderCarte />}>
            <DashboardErrorBoundary statKey="ficheTaxon.mailles">
              <EspeceMapClientLoader
                cdRef={cdRefNum}
                lbNom={lbNom}
                nbObs={stats.kpi.nb_obs}
                nbCommunes={stats.kpi.nb_zones}
                maillesOnly
                maillesEndpoint={maillesEndpoint}
                ariaLabelOverride={mapAriaLabel}
                filters={filters}
                cdRefs={mapCdRefs}
              />
            </DashboardErrorBoundary>
            </MontageAuDefilement>
            </ZoneCalque>
          </StatCalqueHote>
        )

      // — Stats territoire PROMUES annuelles : RE-DÉRIVÉES du grain-ligne (story 17-1) quand un
      //   axe est posé ET la matière dispo (`redrivable`) ; sinon `stats.annuel` verbatim + badge. —
      // story 18-67 — VENTILATION par groupe : « Observations par année » devient des BARRES EMPILÉES par le
      //   niveau de drill courant (`annuelGroupeProj`, calque `evolutionGroupes`) + LÉGENDE cliquable, comme
      //   sur le territoire. Clic composite : barre → année (LIGHT, `anneeSelect` surlignage, parité stricte
      //   mono-série) ; légende → drill du niveau courant (HEAVY → `group2`=axe `groupe` / `ordre·famille·
      //   classe·phylum`=axe `taxo`). Repli mono-série en dégradé/!filterable/rang feuille (AC4/AC6).
      case 'observationsAnnuelles': {
        const obsLight = ctx.promotedSelect('observationsAnnuelles')
        // story `backlog-drill-annuelles-fiche-parite` (AC6) — le geste LÉGENDE passe par le wrapper
        // terminal-aware `drillSelect` (parité stricte des 9 cartes déjà conformes) ; la légende est
        // en outre rendue INERTE au plancher via `legendDim`/`legendTerminal` (pas de clic mort).
        const obsHeavy = drillSelect('observationsAnnuelles')
        // Affordance off (lecture seule / dégradé) ⇒ `obsLight` undefined ⇒ composite undefined (parité base).
        const obsComposite: ((sel: ChartSelection) => void) | undefined = obsLight
          ? (sel) => (sel.dim === 'annee' ? obsLight(sel) : obsHeavy?.(sel))
          : undefined
        const obsTerminal = isChartTerminal('observationsAnnuelles')
        const vent = annuelGroupeProj.ventilated && annuelGroupeProj.proj !== null && annuelGroupeProj.groupeCol !== null
        const el = vent ? (
              /* story 18-67 — VENTILÉ : barres empilées par `groupeCol`, résolu par la règle des 3 états
                 d'`annuelGroupeVentilation` (`nextCol ?? currentCol ?? floor` — story
                 `backlog-drill-annuelles-fiche-parite` ; ⚠️ PAS `currentCol ?? floor`, qui filtrait sans
                 descendre). Légende cliquable = drill du niveau SUIVANT, inerte au terminal.
                 `colorField`/`legendDim` suivent le niveau ; surlignage année (barre) via
                 `anneeHighlightValue` sur les années du cube ventilé. */
              <ObservationsAnnuellesBarPresentation
                // Cube `{ year, [group]: nb_obs }` (EvolutionGroupesProjection.data) ≡ structurellement
                // `ObservationsAnnuellesBarDatum[]` (year:string + clés groupes) — l'index signature large
                // de la projection ne garantit pas `year:string` au compilateur, d'où le cast (sûr).
                data={annuelGroupeProj.proj!.data as ObservationsAnnuellesBarDatum[]}
                keys={annuelGroupeProj.proj!.keys}
                colorField={annuelGroupeProj.groupeCol!}
                legendDim={obsTerminal ? undefined : chartSelectionDimFor(annuelGroupeProj.groupeCol!)}
                legendTerminal={obsTerminal}
                activeSelection={{ dim: 'annee', value: anneeHighlightValue(ctx.filters.selectedAnnees ?? [], annuelGroupeProj.proj!.years) }}
                onSelect={obsComposite}
              />
            ) : (
              /* AC4 — repli mono-série (dégradé / !filterable / rang feuille) : comportement VERBATIM d'avant
                 18-67. En dégradé+filtré, l'annuel SERVEUR prime (annuelFinal, story 17-7). */
              <ObservationsAnnuellesBarPresentation
                {...ficheAnnuelToObservationsProps(annuelFinal.annuel)}
                activeSelection={{ dim: 'annee', value: anneeHighlightValue(ctx.filters.selectedAnnees ?? [], annuelFinal.annuel.map((p) => p.an_obs)) }}
                onSelect={obsLight}
              />
            )
        return (
          <FichePromotedChartCard statKey="observationsAnnuelles" filterable={ctx.interactiveFor('observationsAnnuelles')} etatPilule={etatPiluleFor('observationsAnnuelles', grainSkippedBase)} unfilteredHint={!annuelFinal.redrivable} grainSkipped={grainSkipped} partialYear={ctx.partialYearFor('observationsAnnuelles')} drillPilule={drillSlot(ctx.interactiveFor('observationsAnnuelles'), taxoFloorLabel)} title={ficheVisuLabel('observationsAnnuelles')} {...ctx.chartActions('observationsAnnuelles', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      case 'fiche.repartitionLr': {
        // story `backlog-statuts-s4` — RÉPARTITION LISTE ROUGE : la part des espèces du taxon par
        // catégorie, avec le dénominateur écrit dans l'objet et les pourcentages calculés sur
        // l'ÉVALUÉ. Remplace l'encart du bandeau d'identité (`TaxonStatutsAgregesBar`, retiré).
        //
        // ⚠️ Sa source est `repartitionLr` — le memo AUTO-EXCLU de l'axe `listeRouge` — et JAMAIS
        // `statutsFinal.especes`, qui alimente ses voisines (`listesRouges`/waffle/treemap) et
        // applique cet axe. Les deux memos se ressemblent à s'y méprendre : c'est la seule ligne
        // de ce `case` qu'une relecture distraite peut « harmoniser » en cassant AC7 sans qu'un
        // test de rendu ne bronche.
        //
        // `codesLrMarques` projette l'axe (clés d'identité S2) vers les CODES du tableau : sans
        // elle, le clic n'aurait aucun retour visuel, silencieusement.
        //
        // ⛔ **PAS de `FichePromotedChartCard`** — patron `fiche.map`/`fiche.kpi`, les deux autres
        // surfaces `fiche.*` natives non-graphes. La card promue donnait un SECOND cadre, un
        // SECOND titre, et surtout une hauteur FIXE (`--fh-*`, 360 px au filet) : sur `Aves`
        // (7 catégories) le contenu débordait d'un conteneur non scrollable et la ligne « Non
        // évaluées » disparaissait sous le bord. Constat revue navigateur du 2026-08-05. Les deux
        // signaux d'en-tête (pilule d'état / chip, menu d'actions) sont donc passés en SLOTS,
        // comme le fait `TaxonKpiCards` avec sa prop `chip`.
        return (
          <DashboardErrorBoundary statKey="ficheTaxon.repartitionLr">
            <BlocRepartitionLr
              repartition={repartitionLr}
              codesActifs={codesLrMarques(ctx.filters.listeRouge)}
              onSelect={ctx.promotedSelect('fiche.repartitionLr')}
              chip={
                etatPiluleFor('fiche.repartitionLr', grainSkippedBase) === 'nonFiltre' ? (
                  <LectureSeulePill testId="non-filtre-fiche.repartitionLr" />
                ) : (
                  <FicheChipBadge statKey="fiche.repartitionLr" filterable={repartitionLrDerive.redrivable} />
                )
              }
            />
          </DashboardErrorBoundary>
        )
      }
      case 'fiche.accumulationObs': {
        // story 17-1 (AC1) — accumulation RE-DÉRIVÉE (cumul de l'annuel re-dérivé, métrique
        // OBSERVATIONS — jamais nb_especes, double-compte) ; clic année cross-filtre la PAGE
        // (ctx.promotedSelect → anneeSelect) + surlignage du SET cliqué (set vide ⇒ aucun anneau).
        const el = (
            <AccumulationCurvePresentation
              {...ficheAnnuelToAccumulationProps(annuelFinal.annuel)}
              serieId="Observations cumulées"
              yLegend="Observations cumulées"
              cumulUnit="observations cumulées"
              deltaLabel={(n) => `+${n} observation${n > 1 ? 's' : ''} cette année`}
              activeSelection={{ dim: 'annee', value: anneeHighlightValue(ctx.filters.selectedAnnees ?? [], annuelFinal.annuel.map((p) => p.an_obs)) }}
              onSelect={ctx.promotedSelect('fiche.accumulationObs')}
            />
        )
        return (
          <FichePromotedChartCard statKey="fiche.accumulationObs" filterable={ctx.interactiveFor('fiche.accumulationObs')} etatPilule={etatPiluleFor('fiche.accumulationObs', grainSkippedBase)} unfilteredHint={!annuelFinal.redrivable} grainSkipped={grainSkipped} partialYear={ctx.partialYearFor('fiche.accumulationObs')} title={ficheVisuLabel('fiche.accumulationObs')} {...ctx.chartActions('fiche.accumulationObs', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      case 'richesseAnnuelle': {
        // story 17-1 — richesse annuelle RE-DÉRIVÉE (COUNT DISTINCT cd_ref/an via richesseFromRows sur la
        //   matière grain-ligne filtrée). story 18-68 — VENTILATION par groupe (JUMELLE de 18-67) : « Richesse
        //   par année » devient des BARRES EMPILÉES par le niveau de drill courant (`richesseGroupeProj`,
        //   jumelle COUNT DISTINCT d'`annuelGroupeProj`) + LÉGENDE cliquable. Clic composite : barre → année
        //   (LIGHT, `anneeSelect` surlignage, parité stricte mono-série) ; légende → drill du niveau courant
        //   (HEAVY → `group2`=axe `groupe` / `ordre·famille·classe·phylum`=axe `taxo`). Repli mono-série
        //   (`annuelFinal.richesse`, Décision F) en dégradé / !filterable / rang feuille (AC4/AC7).
        const richLight = ctx.promotedSelect('richesseAnnuelle')
        // story `backlog-drill-annuelles-fiche-parite` (AC6) — jumelle stricte d'`observationsAnnuelles`.
        const richHeavy = drillSelect('richesseAnnuelle')
        // Affordance off (lecture seule / dégradé) ⇒ `richLight` undefined ⇒ composite undefined (parité base).
        const richComposite: ((sel: ChartSelection) => void) | undefined = richLight
          ? (sel) => (sel.dim === 'annee' ? richLight(sel) : richHeavy?.(sel))
          : undefined
        const richTerminal = isChartTerminal('richesseAnnuelle')
        const vent = richesseGroupeProj.ventilated && richesseGroupeProj.proj !== null && richesseGroupeProj.groupeCol !== null
        const el = vent ? (
              /* story 18-68 — VENTILÉ : barres empilées par `groupeCol`, résolu par la règle des 3 états
                 d'`annuelGroupeVentilation` (`nextCol ?? currentCol ?? floor` — story
                 `backlog-drill-annuelles-fiche-parite` ; ⚠️ PAS `currentCol ?? floor`) + légende cliquable,
                 inerte au terminal. Cube `{ year, [group]: Set.size }` (EvolutionGroupesProjection.data) ≡
                 structurellement `RichesseAnnuelleBarDatum[]` (year:string + clés groupes) — l'index signature
                 large de la projection ne garantit pas `year:string` au compilateur, d'où le cast (sûr). */
              <RichesseAnnuelleBarPresentation
                data={richesseGroupeProj.proj!.data as RichesseAnnuelleBarDatum[]}
                keys={richesseGroupeProj.proj!.keys}
                colorField={richesseGroupeProj.groupeCol!}
                legendDim={richTerminal ? undefined : chartSelectionDimFor(richesseGroupeProj.groupeCol!)}
                legendTerminal={richTerminal}
                activeSelection={{ dim: 'annee', value: anneeHighlightValue(ctx.filters.selectedAnnees ?? [], richesseGroupeProj.proj!.years) }}
                onSelect={richComposite}
              />
            ) : (
              /* AC4 — repli mono-série (dégradé / !filterable / rang feuille) : comportement VERBATIM d'avant
                 18-68 (clé unique `Espèces`). `annuelFinal.richesse` INTACT (Décision F). */
              <RichesseAnnuelleBarPresentation
                {...ficheAnnuelToRichesseProps(annuelFinal.richesse)}
                activeSelection={{ dim: 'annee', value: anneeHighlightValue(ctx.filters.selectedAnnees ?? [], annuelFinal.richesse.map((p) => p.an_obs)) }}
                onSelect={richLight}
              />
            )
        return (
          <FichePromotedChartCard statKey="richesseAnnuelle" filterable={ctx.interactiveFor('richesseAnnuelle')} etatPilule={etatPiluleFor('richesseAnnuelle', grainSkippedBase)} unfilteredHint={!annuelFinal.redrivable} grainSkipped={grainSkipped} partialYear={ctx.partialYearFor('richesseAnnuelle')} drillPilule={drillSlot(ctx.interactiveFor('richesseAnnuelle'), taxoFloorLabel)} title={ficheVisuLabel('richesseAnnuelle')} {...ctx.chartActions('richesseAnnuelle', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      case 'effortRichesse': {
        // story 18-57 — Effort vs Richesse RE-DÉRIVÉ : 4ᵉ consommateur de `annuelFinal`
        // (effort = `annuelFinal.annuel.nb_obs`, richesse = `annuelFinal.richesse.nb_especes`),
        // exactement comme `accumulationObs`. AUCUN sélecteur neuf — adaptateur 2-séries valeurs
        // brutes, la présentation absorbe la normalisation % du max. Axe ANNÉE P14 (borne clippe via
        // annuelFinal, SET surligne via anneeHighlightValue) ; clic point → anneeSelect (promotedSelect).
        const el = (
            <EffortRichesseLinePresentation
              {...ficheAnnuelToEffortRichesseProps(annuelFinal.annuel, annuelFinal.richesse)}
              activeSelection={{ dim: 'annee', value: anneeHighlightValue(ctx.filters.selectedAnnees ?? [], annuelFinal.annuel.map((p) => p.an_obs)) }}
              onSelect={ctx.promotedSelect('effortRichesse')}
            />
        )
        return (
          <FichePromotedChartCard statKey="effortRichesse" filterable={ctx.interactiveFor('effortRichesse')} etatPilule={etatPiluleFor('effortRichesse', grainSkippedBase)} unfilteredHint={!annuelFinal.redrivable} grainSkipped={grainSkipped} partialYear={ctx.partialYearFor('effortRichesse')} title={ficheVisuLabel('effortRichesse')} {...ctx.chartActions('effortRichesse', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      case 'decouvertesAnnuelles': {
        // story 18-58 — Rythme de découverte RE-DÉRIVÉ (decouvertesFromRows = première année par
        // cd_ref, within-window) ; sœur des annuelles mais sur sa PROPRE série `decouvertesFinal`
        // (le payload `/annuel` n'a pas la métrique « primeur »). Axe ANNÉE P14 (borne clippe via
        // decouvertesFinal, SET surligne via anneeHighlightValue) ; clic barre → anneeSelect
        // (promotedSelect). `effortDisclaimer` (P-EFFORT, Décision J) : un creux = moindre effort.
        const el = (
            <DecouvertesAnnuellesBarPresentation
              {...ficheAnnuelToDecouvertesProps(decouvertesFinal.decouvertes)}
              activeSelection={{ dim: 'annee', value: anneeHighlightValue(ctx.filters.selectedAnnees ?? [], decouvertesFinal.decouvertes.map((p) => p.an_obs)) }}
              effortDisclaimer="Un creux peut refléter un moindre effort de prospection, pas une absence d'espèces."
              onSelect={ctx.promotedSelect('decouvertesAnnuelles')}
            />
        )
        return (
          <FichePromotedChartCard statKey="decouvertesAnnuelles" filterable={ctx.interactiveFor('decouvertesAnnuelles')} etatPilule={etatPiluleFor('decouvertesAnnuelles', grainSkippedBase)} unfilteredHint={!decouvertesFinal.redrivable} grainSkipped={grainSkipped} partialYear={ctx.partialYearFor('decouvertesAnnuelles')} title={ficheVisuLabel('decouvertesAnnuelles')} {...ctx.chartActions('decouvertesAnnuelles', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // — Stats territoire PROMUES taxon-only (statuts/structure) : axe ancré/none en fiche
      //   → onSelect undefined (affordance off, AC5). Gates appliqués en AMONT (composeur 16-7) :
      //   ces `case` ne sont atteints que pour les clés ayant passé leur gate. —
      // story 17-3 (AC1) — listesRouges + statutsReglementaires RE-DÉRIVÉES du grain-ligne
      //   (statutsDerive.especes = espèces distinctes filtrées projetées sur statutsParEspece) :
      //   le clic année/mois/lieu/sous-groupe taxo recalcule la distribution ; badge retiré quand
      //   `redrivable`. En dégradé : cube `/statuts` verbatim + badge conservé.
      // story 18-11 (AC2, B1/B2) — listesRouges + statutsReglementaires DÉSORMAIS CLIQUABLES :
      //   `chartSelectionToFicheFilterEvent` mappe `redListCategory`→`listeRouge` (code) et
      //   `statutReglementaire`→`statutReglementaire` (tag). `readOnlyHint` RETIRÉ (elles ne sont
      //   plus en lecture seule). `unfilteredHint={!statutsFinal.redrivable}` CONSERVÉ (distinction
      //   dégradé : badge présent quand la matière grain-ligne est absente).
      // story 18-35 (AC1/AC6) — GRISAGE HONNÊTE : `grainSkipped` (mode dégradé volume + filtre user,
      //   seuil 60 k) rend la pilule grisée « Filtres indisponibles » à la place du chip — parité
      //   EXACTE avec `fiche.especes`/le KPI/les annuels (18-33/18-34). FERME le trou 60 k–100 k :
      //   le grain est sauté dès 60 k mais `tooLarge` n'arrive qu'à 100 k, l'ancien couple
      //   `unfilteredHint`/`readOnlyReason='tooLarge'` (100 k) laissait ces cartes actives-mais-inertes.
      case 'listesRouges': {
        // story 18-31 (AC1) — grisage des catégories hors-sélection : passer `activeSelection`
        // (oubli initial du binding taxon → grisage muet, OK côté territoire). `value` =
        // LIBELLÉ(s) reconverti(s) du CODE de l'axe `listeRouge` (la barre grise par `category`
        // = libellé ; passer le code brut griserait la catégorie ACTIVE — cf. helper).
        const el = (
            <RedListBarPresentation
              {...ficheStatutsCubeToRedListProps(statutsFinal.especes)}
              activeSelection={{ dim: 'redListCategory' as const, value: ficheListeRougeHighlightValue(ctx.filters.listeRouge) }}
              onSelect={ctx.promotedSelect('listesRouges', true)}
            />
        )
        return (
          <FichePromotedChartCard statKey="listesRouges" tourSelection={[ctx.filters.listeRouge ?? []].flat().join(',')} filterable={ctx.interactiveFor('listesRouges')} etatPilule={etatPiluleFor('listesRouges', grainSkippedBase)} unfilteredHint={!statutsFinal.redrivable} grainSkipped={grainSkipped} title={ficheVisuLabel('listesRouges')} {...ctx.chartActions('listesRouges', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      case 'statutsReglementaires': {
        // story 18-31 (AC2) — même oubli que `listesRouges` : grisage muet faute
        // d'`activeSelection`. `value` = LIBELLÉ(s) de nœud reconverti(s) du TAG de l'axe
        // `statutReglementaire` (le treemap grise par `node.id` = libellé).
        const el = (
            <StatusTreemapPresentation
              {...ficheStatutsCubeToTreemapProps(statutsFinal.especes)}
              activeSelection={{ dim: 'statutReglementaire' as const, value: ficheStatutReglHighlightValue(ctx.filters.statutReglementaire) }}
              onSelect={ctx.promotedSelect('statutsReglementaires', true)}
            />
        )
        return (
          <FichePromotedChartCard statKey="statutsReglementaires" filterable={ctx.interactiveFor('statutsReglementaires')} etatPilule={etatPiluleFor('statutsReglementaires', grainSkippedBase)} unfilteredHint={!statutsFinal.redrivable} grainSkipped={grainSkipped} title={ficheVisuLabel('statutsReglementaires')} {...ctx.chartActions('statutsReglementaires', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      // story 18-11 (AC3, C1) — waffle BASCULÉ sur `statutsFinal.especes` (re-dérive saine :
      //   distribution LR des espèces distinctes filtrées, identique à listesRouges) + `onSelect`
      //   (`redListCategory`→`listeRouge`). `unfilteredHint` → conditionné `{!redrivable}`.
      // story 18-35 (AC1/AC6) — `grainSkipped` ajouté (parité listesRouges/treemap) ET
      //   `readOnlyReason='tooLarge'` RETIRÉ : le waffle était LA SEULE des 3 cartes statuts à le
      //   porter (incohérence P7.2 — seuil 100 k, partiel). Le grisage des filtres est désormais
      //   piloté par `grainSkipped` (60 k) UNIQUEMENT → un seul signal honnête, pas de double pilule
      //   à ≥100 k (grainSkipped + Lecture seule). sankey/bump gardent leur `readOnlyReason` (hors périmètre).
      case 'waffleStatuts': {
        // story 18-31 (AC2) — miroir de `listesRouges` (re-dérive `statutsFinal`, grise par
        // `id` = libellé) : `activeSelection` reconverti du CODE de l'axe `listeRouge`.
        const el = (
            <WaffleStatutsConservationPresentation
              {...ficheStatutsCubeToWaffleProps(statutsFinal.especes)}
              activeSelection={{ dim: 'redListCategory' as const, value: ficheListeRougeHighlightValue(ctx.filters.listeRouge) }}
              onSelect={ctx.promotedSelect('waffleStatuts', true)}
            />
        )
        return (
          <FichePromotedChartCard statKey="waffleStatuts" filterable={ctx.interactiveFor('waffleStatuts')} etatPilule={etatPiluleFor('waffleStatuts', grainSkippedBase)} unfilteredHint={!statutsFinal.redrivable} grainSkipped={grainSkipped} title={ficheVisuLabel('waffleStatuts')} {...ctx.chartActions('waffleStatuts', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      // — Groupes × Statuts LR (story S7, ADR-18Cx-01 D2) — SANKEY mis à PARITÉ du Chord son JUMEAU
      //   (DERNIER chart taxo encore sur source statique 18-11/18-61). RE-DÉRIVÉ du grain-ligne via le
      //   memo `sankeyData` (clone de `chordMatrix` : neutralise `groupe`+`listeRouge`, `ficheBaseUniverse`/
      //   `filterRows`, repli cube `/statuts` VERBATIM en dégradé). Clic nœud groupe → `{dim:'groupe'}` →
      //   axe `groupe` (le traducteur fiche route `groupe`→axe `groupe`=`group2_inpn`, S7) ; clic nœud LR →
      //   `{dim:'redListCategory'}` → axe `listeRouge` ; lien → LES DEUX (onSelect ×2). Tout via
      //   `ctx.promotedSelect('sankeyGroupesStatuts', true)` PLAIN (PAS `drillSelect` : terminal `group2`,
      //   vue group2-PLATE comme le chord — pas de chaîne `group2→ordre→famille`). Grisage P6 DOUBLE (AC5) :
      //   `activeGroupe` (libellé via `activeGroupeFromFilters`) + `activeLR` = la CATÉGORIE de l'axe
      //   (`ficheListeRougeCategories`) — le sankey grise ses nœuds LR par CODE, jamais par libellé.
      //   ⚠️ `backlog-statuts-s2` : l'axe porte une clé d'identité, plus un code nu ; la passer brute
      //   griserait TOUS les nœuds (aucun ne matcherait `'LRN|TERFXFR|VU'`), sans erreur.
      //   `unfilteredHint`/`coexistChipWithHint`
      //   conditionnés `{!statutsFinal.redrivable}` (parité chord — remplacent les inconditionnels 18-11/18-61
      //   ; le cube statique borné année reste le chemin de REPLI, jamais le nominal).
      case 'sankeyGroupesStatuts': {
        const el = (
            <SankeyPresentation
              nodes={sankeyData.nodes}
              links={sankeyData.links}
              onSelect={ctx.promotedSelect('sankeyGroupesStatuts', true)}
              activeGroupe={activeGroupeFromFilters(ctx.filters)}
              activeLR={ficheListeRougeCategories(ctx.filters.listeRouge)}
            />
        )
        return (
          <FichePromotedChartCard statKey="sankeyGroupesStatuts" filterable={ctx.interactiveFor('sankeyGroupesStatuts')} etatPilule={etatPiluleFor('sankeyGroupesStatuts')} unfilteredHint={!statutsFinal.redrivable} coexistChipWithHint drillPilule={drillSlot(ctx.interactiveFor('sankeyGroupesStatuts'), 'par groupe')} title={ficheVisuLabel('sankeyGroupesStatuts')} {...ctx.chartActions('sankeyGroupesStatuts', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      // story 18-11 (AC3, C2, D-redérive) — Bump SOURCE STATIQUE (verbatim `statutsEspeces`) :
      //   série TEMPORELLE reconstruite des `annees[]` par espèce, que `statutsFromRows` ne porte
      //   PAS (`annees:[]`) ⇒ re-dérive casserait la chronologie → cube conservé + `unfilteredHint`.
      //   `onSelect` câblé (`redListCategory`→`listeRouge`, le clic cross-filtre la PAGE).
      // story 18-13 (AC1) — la PLAGE AFFICHÉE du cube temporel est CLIPPÉE à la borne année
      //   (`clipBumpByYear`, frère de `clipAnnuelByYear` 18-5) : le défaut admin « Depuis 2000 »
      //   posé dès le montage dans `filters.annee` doit déjà borner l'axe X, comme pour les séries
      //   annuelles. C'est un PLANCHER d'affichage (≠ filtre utilisateur) : le cube reste statique
      //   (`unfilteredHint` CONSERVÉ, re-dérive ⛔ assumé) ; on ne touche NI `onSelect` NI
      //   `selectedAnnees`. `annee` nul ⇒ plage complète inchangée (AC2).
      // story 18-29 (correctif bump) — `bumpStatutsLR` est un multi-lignes à axe année : il doit
      //   suivre le flag admin « année partielle » EXACTEMENT comme les séries annuelles et comme le
      //   territoire ([ZoneDashboards.tsx:288], cas spécial à côté de `category === 'temporel'`).
      //   (a) EXCLUSION : `excludeIncompleteYearBound` resserre la borne max à `currentYear-1` quand
      //   le flag est décoché ⇒ l'axe X du bump n'affiche plus l'année en cours (même machinerie que
      //   `clipAnnuelByYear` l.243, cube STATIQUE préservé — clip de PLAGE, pas re-dérive).
      //   (b) PASTILLE : `partialYear` quand coché (décision UNE FOIS dans le moteur commun via
      //   `ctx.partialYearFor`, jamais re-dérivée ici — piège #13 ; `bumpStatutsLR` ∈ YEAR_AXIS_REPS).
      case 'bumpStatutsLR': {
        // story 18-31 (suite) — grisage des séries hors-sélection : passer `activeLR`. L'audit
        // AC2 l'avait raté car le bump nomme sa prop de surlignage `activeLR` (≠ `activeSelection`).
        // ⚠️ CONTRAIRE à RedListBar/Waffle : le bump grise par `seriesId` = CODE (`'LC'`), donc on
        // passe la CATÉGORIE de l'axe — PAS le libellé (qui griserait la série active). Miroir du
        // territoire ([BumpStatutsLR.tsx:168]). ⚠️ `backlog-statuts-s2` : l'axe porte désormais une
        // clé d'identité — `ficheListeRougeCategories` en extrait le code ; la passer brute griserait
        // TOUTES les séries, silencieusement.
        const el = (
            <BumpStatutsLRPresentation
              {...clipBumpByYear(ficheStatutsCubeToBumpProps(statutsEspeces), excludeIncompleteYearBound(filters.annee, filters.excludeIncompleteYear, currentYear))}
              activeLR={ficheListeRougeCategories(ctx.filters.listeRouge)}
              onSelect={ctx.promotedSelect('bumpStatutsLR', true)}
            />
        )
        return (
          <FichePromotedChartCard statKey="bumpStatutsLR" filterable={ctx.interactiveFor('bumpStatutsLR')} etatPilule={etatPiluleFor('bumpStatutsLR')} unfilteredHint coexistChipWithHint partialYear={ctx.partialYearFor('bumpStatutsLR')} title={ficheVisuLabel('bumpStatutsLR')} {...ctx.chartActions('bumpStatutsLR', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      case 'heatmapGroupe': {
        // story 18-10 (AC1/AC4/AC5, D2/D3/D4) — 1ᵉʳ cube taxon-only DRILL-DOWN câblé : cliquer
        // une cellule pose l'axe `groupe` (`group2_inpn`, niveau unique — pas de drill-stack) via
        // `ctx.promotedSelect('heatmapGroupe', true)` → `heavyChartSelectionToFicheFilterEvent`
        // → `applyFilterEvent` (jamais `setFilter`). `canDrillDown={ctx.filterable}` : affordance
        // OFF si la matière territoriale est absente/tooLarge (parité dégradé). Le clic émet
        // `{dim:'group2', value:<nom du groupe>}` (cell.serieId = id de ligne = group2_inpn).
        // D4 — `unfilteredHint` RETIRÉ : la heatmap est désormais INTERACTIVE (source de filtre,
        // plus « non affectée / non cliquable »). PAS de `readOnlyHint` (elle filtre, ≠ lecture
        // seule). story 18-69 — sa matrice RE-DÉRIVE désormais sur la borne année (et lieu/taxo/LR/réglo)
        // via `heatmapSaison` (double-chemin grain-ligne ↔ cube), parité territoire ; `temporal`/`groupe`
        // restent SURLIGNÉS (le mois/groupe actif met en évidence colonne/ligne sans re-dériver, D3).
        const el = (
            <HeatmapMoisGroupePresentation
              {...ficheSaisonToHeatmapProps(heatmapSaison)}
              // story S2 — gestuel à tous les niveaux ; au terminal (`famille`, S1) le clic est un
              // `no-op` (handler vivant, plus de descente) au lieu d'être coupé.
              onSelect={drillSelect('heatmapGroupe')}
              drillDim="group2"
              drillLevelLabel="groupe"
              canDrillDown={ctx.interactiveFor('heatmapGroupe')}
              selectedMois={ctx.filters.temporal ?? null}
              // story S3 — la LIGNE surlignée suit le niveau de drill courant (group2 → ordre → famille) :
              // au terminal c'est `resolveDrill.selectedNode` (la famille cliquée), ses frères grisés (D3/D4).
              selectedGroupe={activeNodeAtCurrentCol(rang, ctx.filters) ?? null}
            />
        )
        return (
          <FichePromotedChartCard statKey="heatmapGroupe" filterable={ctx.interactiveFor('heatmapGroupe')} etatPilule={etatPiluleFor('heatmapGroupe')} drillPilule={drillSlot(ctx.interactiveFor('heatmapGroupe'), 'par groupe')} title={ficheVisuLabel('heatmapGroupe')} {...ctx.chartActions('heatmapGroupe', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      // — Groupes taxonomiques (story 18-47) — circle-packing PLAT des `group2_inpn`. Taxon-only
      //   (une espèce n'a qu'un group2), gate registre `minRang:'phylum'` (masqué classe/ordre/famille)
      //   + gate cardinalité runtime (gridGatedKeys, commit ③). RE-DÉRIVÉ du grain-ligne via le moteur
      //   (`groupesBubble` = `groupesBubbleFromRows` re-dérivé, `excludeAxis:'groupe'`) ; repli cube
      //   `/structure` verbatim (`groupesBubbleFromSaison`) en dégradé. Parité d'interaction STRICTE :
      //   clic bulle → `{dim:'group2'}` (chemin heavy) → `heavyChartSelectionToFicheFilterEvent` → axe
      //   `groupe` → re-scope de la PAGE, exactement comme `heatmapGroupe`. La carte s'auto-exclut de
      //   `groupe` → garde toutes ses bulles + grise la cliquée (`activeGroupeFromFilters`, AC6). En
      //   dégradé : repli honnête (`unfilteredHint`/`coexistChipWithHint`). Pas de `partialYear`.
      //
      //   ⚠️ story 18-64 — REVIREMENT de l'ancienne « Décision E : pas de drill-stack en fiche ». Ce
      //   graphe est le PILOTE du drill multi-niveaux BORNÉ au rang (ADR-18D-02/-04) : poser `group2`
      //   est un MAILLON DE CHAÎNE (`MAILLON_STORE_AXIS.group2 === 'groupe'`, 18-63) — pas un filtre
      //   isolé. `useFicheDrillBack(rang, lbNom)` lit ce niveau et rend, DANS LE TITRE de la carte (slot
      //   `drillPilule`, jamais dans `GroupBubblePresentation`) : la `<DrillPilule>` mono-cran quand un
      //   group2 est posé (clic → remontée d'un cran via `popTaxoChain`, borné par le rang fiche — le
      //   fil d'Ariane gère, lui, le franchissement au-dessus), SINON le libellé de niveau de départ
      //   « par groupe » au plancher (ADR-18D-06 : la présence d'une pilule EST le signal de départ
      //   quitté). Gaté sur `interactiveFor('groupes')` : sans matière drillable, ni pilule ni libellé.
      case 'groupes': {
        // story 18-64 PILOTE → story 18-65 : slot factorisé `drillSlot` (réplication PILE sur les 7
        // restants). Le graphe `groupes` est par nature une vue `group2_inpn` ⇒ départ « par groupe »
        // (la jauge de la pilule prend le relais dès qu'on descend). Comportement INCHANGÉ vs 18-64.
        const groupesInteractive = ctx.interactiveFor('groupes')
        const el = (
            <GroupBubblePresentation
              bubbles={groupesBubble}
              colorKey="group2"
              levelLabel="groupe"
              selectDim="group2"
              // story S2 — gestuel à tous les niveaux (terminal `famille`, S1) : clic terminal =
              // `no-op` (handler vivant) au lieu de `undefined`. Zoom group2→ordre→famille = S3.
              onSelect={drillSelect('groupes')}
              activeGroupe={activeNodeAtCurrentCol(rang, filters)}
            />
        )
        return (
          <FichePromotedChartCard statKey="groupes" filterable={groupesInteractive} etatPilule={etatPiluleFor('groupes')} unfilteredHint={compositionGrainSkipped} coexistChipWithHint drillPilule={drillSlot(groupesInteractive, 'par groupe')} title={ficheVisuLabel('groupes')} {...ctx.chartActions('groupes', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // — Répartition groupes (story 18-55) — CAMEMBERT PLAT des `group2_inpn` (Décision B : pas de
      //   drill-stack en fiche). JUMEAU quasi-clone de `groupes` (18-47) : MÊME agrégat, MÊME axe
      //   `groupe`, MÊME memo `groupesBubble` RÉUTILISÉ TEL QUEL (zéro sélecteur neuf, AC3 — la
      //   dérivation `redriveSurface(excludeAxis:'groupe')` + repli cube `groupesBubbleFromSaison` est
      //   strictement identique). Le DELTA est la FORME (camembert) + le bucketing « Autres < 2 % »
      //   (concern de PRÉSENTATION, vit dans `PieGroupesPresentation`). Taxon-only (une espèce n'a qu'un
      //   group2 ⇒ secteur unique dégénéré), gate registre `minRang:'phylum'` (masqué classe/ordre/famille)
      //   + gate cardinalité runtime (gridGatedKeys). Clic secteur ≠ « Autres » → `{dim:'group2'}` (chemin
      //   heavy) → `heavyChartSelectionToFicheFilterEvent` → axe `groupe` → re-scope page (parité `groupes`).
      //   La carte s'auto-exclut de `groupe` → garde tous ses secteurs + grise le cliqué
      //   (`activeGroupeFromFilters`, AC6). En dégradé : repli honnête (`unfilteredHint`/`coexistChipWithHint`).
      //   Pas de `partialYear` (camembert sans axe année). defaultVisible:false (anti-doublon, hors seed).
      case 'pieGroupes': {
        const el = (
            <PieGroupesPresentation
              data={groupesBubble}
              colorKey="group2"
              levelLabel="groupe"
              selectDim="group2"
              // story S2 — gestuel à tous les niveaux (terminal `famille`, S1) : clic terminal =
              // `no-op` (handler vivant) au lieu de `undefined`. Zoom group2→ordre→famille = S3.
              onSelect={drillSelect('pieGroupes')}
              activeGroupe={activeNodeAtCurrentCol(rang, filters)}
            />
        )
        return (
          <FichePromotedChartCard statKey="pieGroupes" filterable={ctx.interactiveFor('pieGroupes')} etatPilule={etatPiluleFor('pieGroupes')} unfilteredHint={compositionGrainSkipped} coexistChipWithHint drillPilule={drillSlot(ctx.interactiveFor('pieGroupes'), 'par groupe')} title={ficheVisuLabel('pieGroupes')} {...ctx.chartActions('pieGroupes', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // — Évolution des groupes (story 18-53) — STREAM empilé (X = année, séries = `group2_inpn`,
      //   valeur = nb_obs). FUSION 18-45 (axe année, pastille P16, repli cube `especes`) × 18-47 (axe
      //   `groupe`, chemin heavy `{dim:'group2'}`, grisage `activeGroupeFromFilters`, double gate
      //   `minRang:'phylum'` + cardinalité runtime). Taxon-only (Décision A : 1 espèce ⇒ stream dégénéré
      //   1 série). DEUX gestes possédés : clic LÉGENDE → `onSelectGroupe` HEAVY `{dim:'group2'}` → axe
      //   `groupe` (re-scope page) ; clic GRAPHIQUE → `onSelectYear` LIGHT `{dim:'annee'}` → axe
      //   `anneeSelect` SURLIGNAGE (Décision C — le SET `selectedAnnees` est stripé du redrive dans
      //   `evolutionGroupesProj`, l'année reste un overlay `YearHighlightLayer`). `evolutionGroupesProj`
      //   re-dérive via le moteur (`excludeAxis:'groupe'`) ou sert le cube `especes` verbatim (dégradé) →
      //   `unfilteredHint={compositionGrainSkipped} coexistChipWithHint`. Grisage P6 `activeGroupeFromFilters`
      //   (réutilisé 18-47). Pastille année partielle via `ctx.partialYearFor` (∈ YEAR_AXIS_REPS, P16).
      case 'evolutionGroupes': {
        const el = (
            <GroupsEvolutionStreamPresentation
              data={evolutionGroupesProj.data}
              keys={evolutionGroupesProj.keys}
              years={evolutionGroupesProj.years}
              colorKey="group2"
              highlightedYears={anneeHighlightValue(ctx.filters.selectedAnnees ?? [], evolutionGroupesProj.years) ?? []}
              // story S2 — l'axe GROUPE (légende) est gestuel à tous les niveaux ; au terminal
              // (`famille`, S1) clic = `no-op` (handler vivant) au lieu de `undefined`. L'axe ANNÉE
              // (`onSelectYear`, orthogonal hors chaîne de drill) reste TOUJOURS actif et inchangé (AC6).
              onSelectGroupe={drillSelect('evolutionGroupes')}
              onSelectYear={ctx.promotedSelect('evolutionGroupes')}
              activeGroupe={activeNodeAtCurrentCol(rang, filters)}
            />
        )
        return (
          <FichePromotedChartCard statKey="evolutionGroupes" filterable={ctx.interactiveFor('evolutionGroupes')} etatPilule={etatPiluleFor('evolutionGroupes')} unfilteredHint={compositionGrainSkipped} coexistChipWithHint partialYear={ctx.partialYearFor('evolutionGroupes')} drillPilule={drillSlot(ctx.interactiveFor('evolutionGroupes'), 'par groupe')} title={ficheVisuLabel('evolutionGroupes')} {...ctx.chartActions('evolutionGroupes', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // — Distribution individuelle espèces (story 18-50) — SWARM PLAT des espèces (1 point/`cd_ref`,
      //   colonne par `group2_inpn`, top-300). JUMEAU de `groupes` : MÊME axe `groupe`, chemin heavy
      //   `{dim:'group2'}` → axe `groupe` → re-scope page, double gate `minRang:'phylum'` (masqué
      //   classe/ordre/famille) + cardinalité runtime (gridGatedKeys). Divergences : points = espèces
      //   (≠ bulles agrégées) ; repli SERVER-BACKED via `especes[]` (`swarmEspecesFromStructure`, SANS
      //   borne année — Décision I, pas d'axe temporel) ; largeur `full`. RE-DÉRIVÉ du grain-ligne via
      //   le moteur (`swarmEspeces` = `swarmEspecesFromRows` re-dérivé, `excludeAxis:'groupe'`). Le swarm
      //   s'auto-exclut de `groupe` → garde toutes ses colonnes + grise la cliquée (`activeGroupeFromFilters`,
      //   AC6). Taxon-only (Décision A : 1 espèce ⇒ graphe dégénéré). Pas de `partialYear` (axe X = groupe).
      case 'swarmplotEspeces': {
        const el = (
            <SwarmplotEspecesPresentation
              data={swarmEspeces}
              colorKey="group2"
              groupFieldLabel="groupe"
              selectDim="group2"
              // story S2 — gestuel à tous les niveaux ; terminal `nom_valide` (espèce, S1) : clic
              // terminal = `no-op` (handler vivant) au lieu de `undefined`. Zoom = S3.
              onSelect={drillSelect('swarmplotEspeces')}
              // story S3 — terminal ESPÈCE (`nom_valide`) : passer le terminal pour que le nœud actif
              // soit lu au niveau nom_valide (sinon une espèce posée serait lue au group2 ⇒ non grisée).
              activeGroupe={activeNodeAtCurrentCol(rang, filters, terminalRangFor('swarmplotEspeces'))}
            />
        )
        return (
          <FichePromotedChartCard statKey="swarmplotEspeces" filterable={ctx.interactiveFor('swarmplotEspeces')} etatPilule={etatPiluleFor('swarmplotEspeces')} unfilteredHint={compositionGrainSkipped} coexistChipWithHint drillPilule={drillSlot(ctx.interactiveFor('swarmplotEspeces'), 'par groupe')} title={ficheVisuLabel('swarmplotEspeces')} {...ctx.chartActions('swarmplotEspeces', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // — Groupes × Statuts LR (story 18-52) — diagramme de cordes (top-10 group2_inpn × 6 cat LR,
      //   valeurs = nb d'espèces distinctes). PREMIER portage à DEUX axes possédés (`groupe` ET
      //   `listeRouge`) + DEUX cubes consommés (`/statuts` donnée+repli, `/structure` gate cardinalité).
      //   Taxon-only (Décision A : 1 espèce ⇒ chord dégénéré). Double gate : `minRang:'phylum'` (masqué
      //   classe/ordre/famille) + cardinalité group2 ≥ 2 (gridGatedKeys runtime) + `hasStatuts` (compose).
      //   RE-DÉRIVÉ façon 18-35 (composition MANUELLE, deux axes auto-exclus — PAS `redriveSurface`) ;
      //   repli cube `/statuts` VERBATIM en dégradé. Clic arc groupe → `{dim:'group2'}` → axe `groupe` ;
      //   arc LR → `{dim:'redListCategory'}` → axe `listeRouge` ; ruban → LES DEUX (onSelect ×2). Tout via
      //   `ctx.promotedSelect('chordStatuts', true)` (le translateur route par dim → `chartSelectionToFiche
      //   FilterEvent`). Grisage P6 DOUBLE (AC6) : `activeGroupe` (libellé via `activeGroupeFromFilters`) +
      //   `activeLR` = la CATÉGORIE de l'axe (`ficheListeRougeCategories`) — le chord grise les arcs LR
      //   par CODE, jamais par libellé (miroir bumpStatutsLR). ⚠️ `backlog-statuts-s2` : l'axe porte une
      //   clé d'identité ; la passer brute griserait tous les arcs, sans un mot.
      //   `unfilteredHint`/`coexistChipWithHint` en dégradé (repli verbatim).
      case 'chordStatuts': {
        const el = (
            <ChordGroupesStatutsPresentation
              matrix={chordMatrix?.matrix ?? null}
              keys={chordMatrix?.keys ?? []}
              colorKey="group2"
              groupeSelectDim="group2"
              onSelect={ctx.promotedSelect('chordStatuts', true)}
              // story S4 (ADR-18Cx-01 D3) — la coupure GROUPE au terminal (`groupeDrillLeaf`) n'est
              // plus passée : défaut `false` ⇒ parité territoire (le container `ChordGroupesStatuts.tsx`
              // ne la passe pas non plus). L'arc de groupe redevient cliquable au terminal (inoffensif).
              activeGroupe={activeGroupeFromFilters(ctx.filters)}
              activeLR={ficheListeRougeCategories(ctx.filters.listeRouge)}
            />
        )
        return (
          <FichePromotedChartCard statKey="chordStatuts" filterable={ctx.interactiveFor('chordStatuts')} etatPilule={etatPiluleFor('chordStatuts')} unfilteredHint={!statutsFinal.redrivable} coexistChipWithHint drillPilule={drillSlot(ctx.interactiveFor('chordStatuts'), 'par groupe')} title={ficheVisuLabel('chordStatuts')} {...ctx.chartActions('chordStatuts', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // — Famille TAXO (story 18-11, AC1, D-heavy) — DRILL-DOWN câblé sur l'axe `taxo` (Option B
      //   18-9, déjà réveillé dans les 4 gardes). `unfilteredHint` RETIRÉ : ces cubes sont
      //   désormais SOURCES de filtre (≠ « non affectés »). Leur propre arbre reste statique
      //   (re-dérive du périmètre = sous-arbre cliqué, effet visible côté PAGE : KPI/annuel/phéno). —
      // story 18-36 (AC2/AC5) — `sunburstTaxo`/`treemapTaxo` RE-DÉRIVENT leur arbre via le moteur
      //   (`compositionFinal.especes` = `compositionTaxoFromRows` re-dérivé OU cube `/structure`
      //   verbatim selon `redrivable && anyAxis`) au lieu du `structureEspeces` statique. Le drill
      //   `taxo` (A1/A2) est INCHANGÉ : `excludeAxis:'taxo'` neutralise l'abscisse de la re-composition,
      //   le clic continue de cross-filtrer la PAGE sans collapser l'arbre. En dégradé volume
      //   (`compositionGrainSkipped`) ⇒ `unfilteredHint` (« non re-dérivée ») + `coexistChipWithHint`
      //   (le chip de drill `taxo` survit, patron sankey/bump). `readOnlyReason` (tooLarge) conservé.
      case 'sunburstTaxo': {
        // A1 — `onSelect` ChartSelection → `chartSelectionToFicheFilterEvent` mappe DÉJÀ
        // `{dim:'ordre'|'famille'}` → `{axis:'taxo', col, value}` (translators.ts, 18-9).
        const el = (
            <SunburstTaxonomiquePresentation
              {...ficheStructureToSunburstProps(compositionFinal.especes)}
              // story S2 — gestuel jusqu'à la famille (terminal `famille`, S1 ; le sunburst n'émet
              // qu'ordre/famille) : au terminal le clic = `no-op` (handler vivant) au lieu de `undefined`.
              onSelect={drillSelect('sunburstTaxo')}
            />
        )
        return (
          <FichePromotedChartCard statKey="sunburstTaxo" filterable={ctx.interactiveFor('sunburstTaxo')} etatPilule={etatPiluleFor('sunburstTaxo')} unfilteredHint={compositionGrainSkipped} coexistChipWithHint drillPilule={drillSlot(ctx.interactiveFor('sunburstTaxo'), taxoFloorLabel)} title={ficheVisuLabel('sunburstTaxo')} {...ctx.chartActions('sunburstTaxo', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      case 'treemapTaxo': {
        // A2 — geste STRUCTUREL `onNodeSelect({level,id})` (≠ ChartSelection) → nouveau traducteur
        // `taxoNodeSelectionToFicheFilterEvent` (story 18-11) via `ctx.promotedNodeSelect`.
        const el = (
            <TreemapTaxonomiquePresentation
              {...ficheStructureToTreemapProps(compositionFinal.especes)}
              // story S2 — gestuel jusqu'à l'espèce (terminal `nom_valide`, S1 ; un cran sous la
              // famille, hors chaîne — 18-60) : au terminal le clic = `no-op` (handler vivant) au
              // lieu de `undefined`. Geste STRUCTUREL `onNodeSelect` → `promotedNodeSelect` (18-11).
              onNodeSelect={drillNodeSelect('treemapTaxo')}
            />
        )
        return (
          <FichePromotedChartCard statKey="treemapTaxo" filterable={ctx.interactiveFor('treemapTaxo')} etatPilule={etatPiluleFor('treemapTaxo')} unfilteredHint={compositionGrainSkipped} coexistChipWithHint drillPilule={drillSlot(ctx.interactiveFor('treemapTaxo'), taxoFloorLabel)} title={ficheVisuLabel('treemapTaxo')} {...ctx.chartActions('treemapTaxo', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      // — Classement des familles (story 18-45) — BUMP du rang des 10 familles les plus observées
      //   par année. Taxon-only (une espèce n'a qu'une famille), gate registre `minRang:'ordre'`
      //   (masqué sur fiche famille où le classement dégénère). RE-DÉRIVÉ du grain-ligne via le
      //   moteur (`bumpFamillesSeries` = `famillesRankFromRows` re-dérivé, `excludeAxis:'taxo'`).
      //   Parité d'interaction STRICTE (Décision A) : clic famille → `{dim:'famille'}` →
      //   `chartSelectionToFicheFilterEvent` → axe `taxo` (col `famille`) → re-scope de la PAGE
      //   (grain-ligne `ficheTaxoAccessor` route sur la colonne `famille`, Option B). La carte
      //   s'auto-exclut de `taxo` → garde ses 10 familles + grise la cliquée (`activeFamilleFromFilters`).
      //   `partialYear` ∈ YEAR_AXIS_REPS (AC8, pastille « année partielle »). En dégradé : repli
      //   honnête (`unfilteredHint`/`grainSkipped`, patron grain-ligne — risque résiduel assumé).
      case 'bumpFamilles': {
        // En dégradé volume, le cube `/structure` est servi VERBATIM (repli serveur, patron
        // sunburst/treemap) → `unfilteredHint={compositionGrainSkipped} coexistChipWithHint`
        // (hint « non re-dérivée » + le drill `taxo` survit). Sinon re-dérive grain (chip honnête).
        const el = (
            <BumpFamillesPresentation
              series={bumpFamillesSeries}
              onSelect={ctx.promotedSelect('bumpFamilles')}
              activeFamille={activeFamilleFromFilters(filters, compositionFinal.especes)}
            />
        )
        return (
          <FichePromotedChartCard statKey="bumpFamilles" filterable={ctx.interactiveFor('bumpFamilles')} etatPilule={etatPiluleFor('bumpFamilles')} unfilteredHint={compositionGrainSkipped} coexistChipWithHint partialYear={ctx.partialYearFor('bumpFamilles')} title={ficheVisuLabel('bumpFamilles')} {...ctx.chartActions('bumpFamilles', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // — Évolution des familles (story 18-46) — AREA BUMP (streamgraph) du VOLUME d'observations
      //   des 10 familles les plus observées par année. Jumeau VOLUME de `bumpFamilles` (rang) :
      //   même gate registre `minRang:'ordre'`, même axe `taxo` possédé, même repli cube. Délègue
      //   à `areaBumpFamillesSeries` (= `famillesValuesFromRows` re-dérivé, `excludeAxis:'taxo'` ;
      //   sinon cube `/structure` verbatim via `famillesValuesFromStructure`). Clic famille →
      //   `{dim:'famille'}` → axe `taxo` (col `famille`) → re-scope page ; la carte garde ses 10
      //   familles + grise la cliquée (`activeFamilleFromFilters`, AC6). `partialYear` ∈ YEAR_AXIS_REPS.
      case 'areaBumpFamilles': {
        const el = (
            <AreaBumpFamillesPresentation
              series={areaBumpFamillesSeries}
              onSelect={ctx.promotedSelect('areaBumpFamilles')}
              activeFamille={activeFamilleFromFilters(filters, compositionFinal.especes)}
            />
        )
        return (
          <FichePromotedChartCard statKey="areaBumpFamilles" filterable={ctx.interactiveFor('areaBumpFamilles')} etatPilule={etatPiluleFor('areaBumpFamilles')} unfilteredHint={compositionGrainSkipped} coexistChipWithHint partialYear={ctx.partialYearFor('areaBumpFamilles')} title={ficheVisuLabel('areaBumpFamilles')} {...ctx.chartActions('areaBumpFamilles', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // — Richesse vs Abondance (story 18-49) — SCATTER (1 famille = 1 point : X = richesse / nb
      //   espèces distinctes, Y = abondance / nb obs). Jumeau de `bumpFamilles` (granularité FAMILLE,
      //   axe `taxo` possédé, repli `/structure`, `minRang:'ordre'`) mais SANS fourche double-axe
      //   (X = richesse, pas année → `excludeYearSelection` JAMAIS posé) + gate cardinalité famille ≥ 2
      //   (le scatter n'a pas de gate temporel natif). Délègue à `scatterRichessePoints`
      //   (= `scatterRichesseFromRows` re-dérivé `excludeAxis:'taxo'` ; sinon cube `/structure` verbatim
      //   via `scatterRichesseFromStructure`, borne année). Clic point → `{dim:'famille'}` → axe `taxo`
      //   (col `famille`) → re-scope page ; la carte garde tous ses points + grise la cliquée
      //   (`activeFamilleFromFilters`, AC6). PAS de `partialYear` (aucun axe année).
      case 'scatterRichesse': {
        const el = (
            <ScatterRichesseAbondancePresentation
              points={scatterRichessePoints}
              onSelect={ctx.promotedSelect('scatterRichesse')}
              activeFamille={activeFamilleFromFilters(filters, compositionFinal.especes)}
            />
        )
        return (
          <FichePromotedChartCard statKey="scatterRichesse" filterable={ctx.interactiveFor('scatterRichesse')} etatPilule={etatPiluleFor('scatterRichesse')} unfilteredHint={compositionGrainSkipped} coexistChipWithHint title={ficheVisuLabel('scatterRichesse')} {...ctx.chartActions('scatterRichesse', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // — Top espèces (story 18-56) — BARRES horizontales des 15 espèces les plus observées (taxon-only).
      //   Version graphique de la table `fiche.especes` (même top-15 par nb_obs) : `topEspecesBars`
      //   re-dérive du grain via le moteur SANS `excludeAxis` (`filterRows` COMPLET, comme
      //   `especesFromRows` ; un filtre re-scope le top) ; repli cube `/structure` verbatim
      //   (`topEspecesFromStructure`, borne année) en dégradé. PAS de `minRang` (espèces à tout rang) +
      //   gate cardinalité espèce ≥ 2 runtime (gridGatedKeys, commit ③). ⚠️ DIVERGENCE de parité ASSUMÉE
      //   (Décision B) : le clic NAVIGUE vers `/espece/[cd_ref]` (`router.push(especeFicheHref(...))`,
      //   précédent EXACT `fiche.especes` — naviguer ≠ filtrer A6), PAS un cross-filtre → AUCUN
      //   `promotedSelect`, AUCUN axe `S`, AUCUN grisage P6. `fromHref` (= `filFromHref`) threadé pour
      //   `?from=`. `filterable` posé pour le pivot chip P7 (le top EST affecté par les filtres). En
      //   dégradé : repli honnête (`unfilteredHint`/`coexistChipWithHint`). Pas de `partialYear` (X = nb_obs).
      case 'topEspeces': {
        const el = (
            <TopEspecesBarPresentation
              bars={topEspecesBars}
              actions={['Cliquez pour voir la fiche de l\'espèce']}
              navigation
              onSelect={(item) => router.push(avecPreviewHref(especeFicheHref(item.cdRef, fromHref)))}
            />
        )
        return (
          <FichePromotedChartCard statKey="topEspeces" filterable={ctx.interactiveFor('topEspeces')} etatPilule={etatPiluleFor('topEspeces')} unfilteredHint={compositionGrainSkipped} coexistChipWithHint title={ficheVisuLabel('topEspeces')} {...ctx.chartActions('topEspeces', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // — Profil biodiversité (story 18-51) — RADAR (séries = familles, 5 axes normalisés per-axe-max :
      //   richesse / abondance / menacées / saisonnalité / ancienneté). DISPLAY-ONLY (Δ#1) : AUCUN
      //   `onSelect`, aucun grisage, aucun axe posté (le radar ne possède pas d'axe de drill). `filterable`
      //   est posé UNIQUEMENT pour le pivot chip P7 (le radar EST affecté par les filtres → la pastille
      //   entonnoir liste les filtres actifs qui le re-dérivent). En dégradé volume (`radarGrainSkipped`),
      //   pilule canonique « Filtres indisponibles » + corps `NoDataAnimation` (Option A, PAS de repli cube).
      case 'radarComparaison': {
        const el = (
            <RadarComparaisonPresentation
              data={radarProps.data}
              keys={radarProps.keys}
              axisLabels={FICHE_RADAR_AXIS_LABELS}
              colors={radarColors}
              rawValuesByKey={radarProps.rawValuesByKey}
              enableLegend
            />
        )
        return (
          <FichePromotedChartCard statKey="radarComparaison" filterable={ctx.interactiveFor('radarComparaison')} etatPilule={etatPiluleFor('radarComparaison', radarGrainSkipped)} grainSkipped={radarGrainSkipped} title={ficheVisuLabel('radarComparaison')} {...ctx.chartActions('radarComparaison', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // — Fraîcheur taxon (story 18-54, RE-TRAVAIL du stub 16-8) : funnel MÉTRIQUE-ADAPTATIF.
      //   Servi (`funnelCohorts.redrivable`) ⇒ cohortes d'ESPÈCES DISTINCTES re-dérivées du grain
      //   (`metricType='especes'`, parité territoire, réactif aux filtres non-année) ; dégradé volume
      //   ⇒ repli VERBATIM observations-volume (payload `/annuel`, stub 16-8 conservé). Display-only
      //   (pas de `onSelect`, ∈ OPTIN_VERBATIM_READONLY_KEYS) : le filtre temporel fiche est discret.
      //   Honnêteté (AC6) : `unfilteredHint={!redrivable}` (badge UNIQUEMENT sur le repli verbatim,
      //   plus de mensonge hardcodé) ; `grainSkipped={funnelGrainSkipped}` ⇒ pilule grisée en dégradé. —
      case 'funnelFraicheur': {
        const el = (
            <FunnelFraicheurPresentation
              data={funnelCohorts.data}
              metricType={funnelCohorts.redrivable ? 'especes' : 'observations'}
            />
        )
        return (
          <FichePromotedChartCard statKey="funnelFraicheur" filterable={ctx.interactiveFor('funnelFraicheur')} etatPilule={etatPiluleFor('funnelFraicheur', funnelGrainSkipped)} unfilteredHint={!funnelCohorts.redrivable} grainSkipped={funnelGrainSkipped} title={ficheVisuLabel('funnelFraicheur')} {...ctx.chartActions('funnelFraicheur', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }

      // ⚠️ Il n'y a PLUS de case « mention statuts » (ex-`FICHE_STATUTS_MENTION_KEY`, A.10 / C.5)
      //    — story `backlog-statuts-c3`. Sous le seuil de masse, les formes spectaculaires statuts
      //    sont une ABSENCE PURE : `ficheComposeStatsOrder` ne pousse plus aucune clé de
      //    remplacement. Ne pas la recréer « pour combler le vide » : elle affirmait, dans sa
      //    forme `0`, une absence de menace que la donnée n'établit pas (garde :
      //    `src/lib/visu/__tests__/absenceDeMenaceInterdite.test.ts`).
      //
      // ⚠️ Ce `default: return null` n'est PAS ce qui protège du trou de grille : une clé
      //    forcée jusqu'ici a déjà été enveloppée par `FicheCrossFilterBindingBase` dans un
      //    `<div>` porteur de son `colSpan`, donc elle laisserait une case vide pleine largeur.
      //    Ce qui protège est EN AMONT — `buildFicheRestoreOptions` écarte la clé héritée d'un
      //    `?stats=` ancien (verrou : `src/lib/fiches/__tests__/ficheShareState.test.ts`).

      default:
        return null
    }
  }

  return (
    <FicheCrossFilterBindingBase
      filterable={filterable}
      statsPheno={stats.pheno}
      rowsDistinctes={obsDistinctes}
      journalier={journalierFinal}
      renderRangStat={renderRangStat}
      grainPhenoOverride={phenoOverrideFinal}
      gatedOutStatKeys={gatedOutStatKeys}
      readOnlyReason={readOnlyReason}
      optInInteractiveKeys={optInInteractiveKeys}
      readOnlyReasonFor={readOnlyFor}
      features={features}
      subject={subject}
      exportIdentity={exportIdentity}
      statInfoOverrides={statInfoOverrides}
      affichage={affichage}
      actif={actif}
    >
      {children}
    </FicheCrossFilterBindingBase>
  )
}
