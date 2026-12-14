// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Corps explorable de la fiche TAXON SUPRA (Epic 15, story 15-10b — réplication du
 * cross-filtering espèce 15-10a aux 5 rangs supra règne…famille).
 *
 * Miroir de `FicheEspeceExplorable` (15-10a) : rendu À L'INTÉRIEUR du `<FicheStoreProvider>`
 * (15-8) par `FicheTaxonSupraContent`. Consomme la matière territoriale via
 * `useFicheDerivedData` (15-9 — `setRows` + shape filtrée + `donneesLimitees` DYNAMIQUE +
 * `tooLarge`) et distribue :
 *   - zone filtres (15-2) ← `FicheFiltres` (typeahead territoire + mois) — collapse si rien
 *   - zone stats   (15-2) ← branchement : squelette / état vide DIGNE / données limitées /
 *     message éditorial `tooLarge` + charts non interactifs / charts cross-interactifs
 *     (`FicheTaxonCrossFilterBinding` — CS1)
 *   - colonne éditoriale : fil d'Ariane, À propos, En quelques mots, carte mailles, table
 *     « Espèces de ce taxon » (affordance taxo DESCENDANTE — registre `fiche.especes`
 *     contexte `taxon` only, retirée sur espèce : AC3/AC4)
 *
 * Glissement sémantique (D4) : la copy lit « recensé » (supra), via le `grain='supra'`
 * passé à `FicheEtatVide` et porté par `FicheTropLargeNotice`. Aucun `if rang` éparpillé —
 * le grain est fixé par construction (ce composant ne rend QUE des rangs supra).
 *
 * Discipline Option C : aucune écriture du singleton territoire `useAppStore` — tout passe
 * par le store FACTORY context-scoped (15-8). Composant `'use client'`.
 */

import type { DefinitionPatrimoniale } from '@/lib/patrimoniale'
import React, { useMemo } from 'react'
import { ListTree } from 'lucide-react'
import {
  FicheZoneFiltres,
  FicheZoneStats,
} from './FicheShell'
import { FilArianeTaxonomique, type RangFilItem } from './sections/FilArianeTaxonomique'
import TaxonAPropos from './sections/TaxonAPropos'
import { CapsuleSavoirBloc } from './CapsuleSavoirBloc'
import FicheEnQuelquesMotsDuo, {
  KEY_REPARTITION_MONDE,
  KEY_GALERIE_PHOTOS,
} from '@/components/especes/FicheEnQuelquesMotsDuo'
import DonneesLimitees from './sections/DonneesLimitees'
import { TaxonEspecesTable } from './sections/TaxonEspecesTable'
import FicheFiltres from './FicheFiltres'
import { TaxonCompteursMenu, TaxonFeuillePied } from './FicheFeuillePied'
import MenuPage from '@/components/navigation/MenuPage'
import MiseEnPageLaterale from '@/components/navigation/MiseEnPageLaterale'
import SommaireDuBandeau from '@/components/navigation/SommaireDuBandeau'
import FilterSheetFooter from '@/components/filters/FilterSheetFooter'
import type { EtatFiltresActifs } from '@/components/filters/ResumeFiltresMenu'
import FicheStatsToggle from './FicheStatsToggle'
import FicheTaxonCrossFilterBinding from './FicheTaxonCrossFilterBinding'
import GroupesFichePage from './GroupesFichePage'
import { TaxonKpiEpingle } from './FicheKpiSurface'
import FicheEtatVideFiltres from './FicheEtatVideFiltres'
import FicheAffinerSousTaxon from './sections/FicheAffinerSousTaxon'
import FicheSousGroupesDescente from './sections/FicheSousGroupesDescente'
import ZoneSkeleton from '@/components/fiches/ZoneSkeleton'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { useFicheDerivedData } from '@/hooks/useFicheDerivedData'
import { useFicheObsFiltrables } from '@/hooks/useFicheObsFiltrables'
import { useFicheStatsRefetch } from '@/hooks/useFicheStatsRefetch'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { useFicheTaxonComposeStatsOrder } from '@/hooks/useFicheTaxonComposeStatsOrder'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { availableAxes } from '@/lib/filterConfig'
import { isFicheFilterUserEmpty, isFicheFilterEmpty } from '@/lib/fiches/filterEngine'
import { pilulesEtat } from '@/lib/fiches/pilulesEtat'
import { clesRetireesSurCubesConnus } from '@/lib/fiches/conditionsDonnees'
import FicheRefetchIndicator from './FicheRefetchIndicator'
import { buildFicheRestoreOptions } from '@/lib/fiches/ficheShareState'
import {
  ficheTaxoAccessor,
  ficheGroupeAccessor,
  makeStatutAccessors,
  resolveStatsLieu,
  especesFromRows,
  especesFromCubeServeur,
  cubeListeRougeDomain,
  cubeStatutReglDomain,
  cubeStatutReglHasVariety,
  cubeSubgroupDomain,
} from '@/lib/fiches/selectors'
import { isGrainSkipped } from '@/lib/fiches/redriveEngine'
import FicheChipBadge from './FicheChipBadge'
import type { FicheGrainPredicateOpts } from '@/lib/fiches/selectors'
import type { ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'
import { EMPTY_VISU_CONFIG, type AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import { FICHE_KPI_KEY, ficheUnifiedSlots, ficheGetAdminOrder } from '@/lib/visu/ficheVisibility'
import { FICHE_FILTER_KEYS, type FicheFilterKey } from '@/lib/filterConfig'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import { useAccordeonSections } from '@/hooks/useAccordeonSections'
import SectionTOC from '@/components/navigation/SectionTOC'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import type { DispositifSections } from '@/lib/layoutMonde'
import { ordreAffiche, type AffichageFiche } from '@/hooks/groupesAffiches'
import { useGroupesAffichesDeLaFiche, useModePageFiche } from '@/hooks/useGroupesAffichesFiche'
import { rangsDuDegrade } from '@/lib/charts/degradeDesStatistiques'
import { RangsDegradeProvider } from '@/contexts/RangsDegradeContext'
import { clesAffichees, entreesDuSommaire, segmentsDeLaSurface } from '@/lib/charts/composerAffichage'
import { clesPilotablesDuContexte, clesRendablesFiche, contexteFiche } from '@/lib/visu/sectionDisponibilite'
import type {
  TaxonStatsPayload,
  TaxonEspecesPayload,
  TaxonStatutsCubePayload,
  TaxonStructureCubePayload,
  TaxonJournalierPoint,
} from '@/types/fiche-taxon'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import type { StatInfoOverride } from '@/lib/statInfoTypes'
import { TitreBloc } from '@/contexts/NiveauTitreContext'

export interface FicheTaxonSupraExplorableProps {
  rang: TaxonRangSupra
  cdRef: string
  cdRefNum: number
  loading: boolean
  stats: TaxonStatsPayload | null
  especes: TaxonEspecesPayload | null
  rangsFil: RangFilItem[]
  /** Libellé du rang (« Famille »…) — DonneesLimitees + aria carte. */
  libelleRang: string
  /** Nom du taxon (lb_nom) — état vide, DonneesLimitees, carte. */
  lbNom: string
  /** `/taxon/{rang}/{cdRef}` — fil d'Ariane + table espèces (drill-down). */
  filFromHref: string
  territoires: TerritoiresBreakdownPayload | null
  /** Cubes lazy (16-2/16-3/16-1) alimentant les stats promues taxon-only (story 16-7). */
  cubeStatuts?: TaxonStatutsCubePayload | null
  cubeStructure?: TaxonStructureCubePayload | null
  journalier?: TaxonJournalierPoint[] | null
  /** Chargement des cubes lazy en cours (anti-saut C.4) — pilote le squelette + la composition unique. */
  cubeLoading?: boolean
  /** SSR-hint admin `visu_config` (story 12-2) — masquage des visus. */
  visuConfig?: AdminVisuConfig
  /**
   * L'ordre admin des visus : le monde `espece` de `layout_config` aplati, dérivé UNE fois par le
   * Content (`aplatirMonde`, story `backlog-sommaire-10`). Requis : un câblage oublié ne compile pas.
   */
  ordreFiche: readonly string[]
  /**
   * Le dispositif de sections du monde `espece` (prédicat, table clé vers section, sections
   * résolues), dérivé UNE fois par le Content (`deriverDispositif`, story `backlog-sommaire-11a`).
   * Requis : un câblage oublié ne compile pas.
   */
  dispositif: DispositifSections
  /**
   * L'affichage de la fiche (story `backlog-sommaire-11b`, AC4), construit une fois par le Content
   * (`useAffichageFiche`) ; `dispositif` en est la valeur `affichage.dispositif`. Relayé à la grille
   * (ses groupes) et au chipset (cases actives dans l'ordre affiché). Requis.
   */
  affichage: AffichageFiche
  /**
   * Le bandeau KPI est-il ÉPINGLÉ sous le titre ? (story `backlog-kpi-placement-2-rendu-fiche`).
   * MIROIR STRICT de `FicheEspeceExplorable` : la clé `kpi_placement.fiche` gouverne les DEUX
   * fiches (espèce ET les 5 rangs supra), elles bougent ENSEMBLE (décision 7). Défaut `false`
   * ⇒ rendu strictement identique à l'avant-story.
   */
  kpiEpingle?: boolean
  /** SSR-hint admin `filters_config_fiche` résolu (story 12-2b) — axes activés/ordonnés.
   *  `undefined` ⇒ les 3 axes lieu/mois/année, ordre du registre (INV-E). */
  ficheFilterAxes?: FicheFilterKey[]
  /** SSR-hint flags admin par-surface (story 19-2, AC22) — relayés au binding pour le menu d'actions. */
  features?: FicheFlagFeatures
  /** SSR-hint marque tenant (story 19-4, AC14) — relayée au binding pour la carte d'identité PNG. */
  orgName?: string
  /** SSR-hint overrides DB du cadre info monde 'fiche' (story 19-15/19-17, réparation 19-18) —
   *  relayé au binding pour `resolveStatInfo(key, 'fiche', …)`. */
  statInfoOverrides?: Record<string, StatInfoOverride>
  /**
   * Définition patrimoniale RÉSOLUE de l'instance (story `backlog-patrimoniale-definition-instance`),
   * pour la case « Patrimoniales seulement » de la liste d'espèces descendantes. ⚠️ Requise : un
   * maillon coupé filtrerait selon une autre définition que celle du territoire, en silence.
   */
  definitionPatrimoniale: DefinitionPatrimoniale
  /**
   * Story `backlog-bandeau-5` (D5-2) : présent si et seulement si la page est rendue dans le
   * bandeau latéral (`bandeauLateralActif`, décidé UNE fois par le contenu de la fiche, qui rend la
   * tête). L'explorable compose alors la page : la tête et ce qui la suit dans le bandeau latéral,
   * les filtres et le sommaire dessous, le flux dans la colonne. Absent : la page d'aujourd'hui.
   */
  bandeauLateral?: { tete: React.ReactNode; sousLaTete?: React.ReactNode }
}

export default function FicheTaxonSupraExplorable({
  rang,
  cdRef,
  cdRefNum,
  loading,
  stats,
  especes,
  rangsFil,
  libelleRang,
  lbNom,
  filFromHref,
  territoires,
  cubeStatuts,
  cubeStructure,
  journalier,
  cubeLoading,
  visuConfig,
  ordreFiche,
  dispositif,
  affichage,
  kpiEpingle = false,
  ficheFilterAxes,
  features,
  orgName,
  statInfoOverrides,
  definitionPatrimoniale,
  bandeauLateral,
}: FicheTaxonSupraExplorableProps) {
  const kpiNbObs = stats?.kpi?.nb_obs ?? 0
  const { reset, resetGeographic, filters, applyFilterEvent } = useFicheFilters()
  const composeStats = useFicheStore((s) => s.composeStats)
  const statsOrder = useFicheStore((s) => s.statsOrder)
  const toggleStat = useFicheStore((s) => s.toggleStat)
  // Correctif D-S37 : le « Tout effacer » de section de l'arbre du bandeau latéral, celui de la page.
  const masquerStats = useFicheStore((s) => s.masquerStats)
  // story 18-26 — visibilité chipset de la table « Espèces de ce taxon ». La table devient
  // `userToggleable` : son slot reste émis par `ficheUnifiedSlots` à sa position admin, mais son
  // RENDU est gaté par cet état (toggler OFF dans le chipset → table masquée ; ON → réaffichée).
  const visibleStats = useFicheStore((s) => s.visibleStats)

  // ─── Axes grain-ligne taxo/LR/réglementaire (story 17-5) ─────────────────────
  // Matière grain-ligne (17-2) chargée à PART du Promise.all identité (A7), feedée au
  // store par le hook. Dégrade AVANT fetch si `donneesVolumineuses` (KPI 17-2, AC-11)
  // → matière vide → axes masqués. Sur fiche ESPÈCE ce hook n'est jamais monté (binding
  // séparé) ; ici (taxon supra) il alimente l'effet visible (phéno re-dérivée) + les contrôles.
  const donneesVolumineuses = stats?.donneesVolumineuses ?? false
  const obsData = useFicheObsFiltrables(
    rang,
    Number.isFinite(cdRefNum) ? cdRefNum : null,
    !!stats?.kpi && !donneesVolumineuses,
  )
  // Story comptage 3 (D3) — le seuil « données limitées » somme des observations : il reçoit la
  // matière DISTINCTE du taxon (chargée avec la matière grain-ligne), `null` ⇒ repli sur les communes.
  const derived = useFicheDerivedData(territoires, kpiNbObs, obsData.distinct)

  // ─── Re-fetch serveur des surfaces lourdes (story 17-7, Option C ; étendu 18-38, O-B) ──
  // Actif ssi DÉGRADÉ (`donneesVolumineuses`, matière grain-ligne non chargée) ET la BORNE
  // EFFECTIVE n'est pas nue (`!isFicheFilterEmpty`). Story 18-38 (AC1, O-B) : le gate passe de
  // « ≥1 filtre UTILISATEUR » (`!isFicheFilterUserEmpty`, qui neutralisait le défaut admin) à
  // « borne effective ≠ nue » — de sorte que la borne année PAR DÉFAUT admin (« Depuis 2000 »)
  // descende AUSSI jusqu'au `/stats` statique en dégradé : le KPI/annuel/richesse reflètent alors
  // « depuis 2000 » et ne CONTREDISENT plus la barre. La route applique `annee_min` AU SERVING
  // (VM intacte) ; le KPI dégradé borné passe live (Plan C VM-first réservé à l'URL nue / SEO).
  // Lieu résolu depuis geographic + availableTerritoires (D-STATS.1). Event-driven, HORS Promise.all
  // identité (AC-7.8). Sous le seuil OU URL nue ⇒ veille (override inactif → re-dérivation / total).
  const adminDefaultAnneeDebut = useFicheStore((s) => s.adminDefaultAnneeDebut)
  // story opt-in #3 — réarmement RUNTIME (remplace le drapeau build `INTERACTIVITE_FORCEE_OPTIN`).
  // OFF par défaut = lecture seule stricte (18-42) ; le bouton « Activer les filtres » du bandeau
  // bascule l'état → l'override serveur se ré-arme.
  const interactiviteOptIn = useFicheStore((s) => s.interactiviteOptIn)
  const statsBoundActive = !isFicheFilterEmpty(filters)
  // story opt-in #3 — override serveur ré-armé ssi DÉGRADÉ + borne effective ≠ nue + OPT-IN actif.
  // OFF ⇒ `serverBacked` faux → lecture seule stricte (plus de chip actif-mais-inerte, bug P0 18-42).
  const overrideEnabled = donneesVolumineuses && statsBoundActive && interactiviteOptIn
  const statsLieu = resolveStatsLieu(filters.geographic, derived.availableTerritoires, filters.typeLieu)
  const statsRefetch = useFicheStatsRefetch<TaxonStatsPayload>({
    endpointStats: `/api/taxons/${rang}/${cdRef}/stats/`,
    endpointStatuts: `/api/taxons/${rang}/${cdRef}/statuts/`,
    filters,
    lieu: statsLieu,
    enabled: overrideEnabled,
  })
  const serverOverride = {
    active: overrideEnabled,
    stats: statsRefetch.stats,
    statutsCube: statsRefetch.statutsCube,
  }

  // Accesseurs grain-ligne (rang → sous-groupe Q4 ; statuts via lookup keyed cd_ref).
  const taxoAccessor = useMemo(() => ficheTaxoAccessor(rang), [rang])
  const statutAccessors = useMemo(
    () => makeStatutAccessors(obsData.statutsParEspece),
    [obsData.statutsParEspece],
  )

  // story 18-33 — accesseurs grain-ligne assemblés pour le MOTEUR (`especesFromRows`) : mêmes
  // injecteurs que `FicheTaxonCrossFilterBinding` (taxo rang-dépendant, groupe, LR/réglo via lookup).
  const grainOpts = useMemo<FicheGrainPredicateOpts<ObservationFiltrableRow>>(
    () => ({
      taxoAccessor,
      groupeAccessor: ficheGroupeAccessor(),
      listeRougeAccessor: statutAccessors.listeRouge,
      statutReglementaireAccessor: statutAccessors.statutReglementaire,
    }),
    [taxoAccessor, statutAccessors],
  )
  // Année de référence INJECTÉE (jamais `new Date()` dans le pur) — pilote l'exclusion 18-29.
  const currentYear = new Date().getFullYear()

  // Sous-groupes disponibles (domaine de l'axe taxo) — distincts, triés (locale fr).
  const subgroups = useMemo(() => {
    const set = new Set<string>()
    for (const r of obsData.rows) {
      const v = taxoAccessor(r)
      if (v) set.add(v)
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'fr'))
  }, [obsData.rows, taxoAccessor])

  // Codes Liste Rouge présents (options des chips LR) — triés par sévérité décroissante.
  //
  // ⚠️ Story `backlog-statuts-s2` — on lit `listeRougeCategorie`, PAS `listeRouge`. La barre de
  // filtres n'offre que des filtres « toutes portées » (elle n'a aucune surface pour choisir une
  // portée : ce sont les blocs de S3/S4 qui l'auront). Lire la clé complète y ferait apparaître
  // autant d'options que de couples (portée × catégorie) — « VU » quatre fois, sans que rien ne
  // dise en quoi elles diffèrent. La catégorie est DÉRIVÉE de la clé, jamais recalculée à côté.
  const lrCodes = useMemo(() => {
    const ORDER = ['CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA', 'NE']
    const set = new Set<string>()
    for (const r of obsData.rows) {
      const c = statutAccessors.listeRougeCategorie(r)
      if (c) set.add(c)
    }
    return [...set].sort((a, b) => {
      const ia = ORDER.indexOf(a)
      const ib = ORDER.indexOf(b)
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
    })
  }, [obsData.rows, statutAccessors])

  // Tags réglementaires présents (options des chips réglementaire).
  const reglTags = useMemo(() => {
    const set = new Set<string>()
    for (const r of obsData.rows) {
      for (const t of statutAccessors.statutReglementaire(r)) set.add(t)
    }
    return ['protege', 'znieff'].filter((t) => set.has(t))
  }, [obsData.rows, statutAccessors])

  // PRÉSENCE axe-aware (AC-9.1, domaine NON filtré) — `availableAxes` (≥2 valeurs
  // distinctes), CROISÉE avec le garde-fou de visibilité (≥1 visu visible consommant la dimension,
  // Q3 : la présence d'une visu, pas son axe de rendu). Effet visible = la phéno re-dérivée
  // (FicheTaxonCrossFilterBinding) → taxo gated sur une visu phéno visible ; LR/réglementaire
  // (statut) gated sur une visu statut visible (parité du mapping de la story).
  const hasPhenoViz = statsOrder.includes('phenologie') || statsOrder.includes('radialBarPheno')
  const STATUT_VIZ = ['listesRouges', 'statutsReglementaires', 'waffleStatuts', 'sankeyGroupesStatuts', 'bumpStatutsLR']
  const hasStatutViz = statsOrder.some((k) => STATUT_VIZ.includes(k))

  // `availableAxes` consommé en PRÉSENTATION (frontière A4 : hors `filterEngine`). Accesseurs
  // grain-ligne injectés (taxo rang-dépendant, statut via lookup). État réglementaire : un
  // accesseur d'état (combo de tags, `aucun` pour les non-taggées) → ≥2 états = variété réelle.
  const reglStateAccessor = (r: ObservationFiltrableRow) => {
    const t = statutAccessors.statutReglementaire(r)
    return t.length ? t.slice().sort().join('|') : 'aucun'
  }
  const taxoHasDomain = availableAxes(obsData.rows, ['taxo'], { taxo: taxoAccessor }).length > 0
  // ⚠️ `listeRougeCategorie` et NON `listeRouge` (story `backlog-statuts-s2`) : `availableAxes`
  // compte les valeurs DISTINCTES (≥ 2 = l'axe a un domaine réel et mérite d'être offert). Sur la
  // clé complète, deux espèces toutes deux « VU » mais l'une en LRN et l'autre en LRR compteraient
  // pour DEUX — l'axe apparaîtrait là où il était masqué, alors qu'il n'offre toujours qu'une
  // seule option. La sentinelle « sans statut LR » est écartée pour la même raison : elle rendait
  // `null` avant la story, elle ne doit pas se mettre à compter comme une valeur de domaine.
  const lrHasDomain = availableAxes(obsData.rows, ['lr'], { lr: statutAccessors.listeRougeCategorie }).length > 0
  const reglHasDomain = availableAxes(obsData.rows, ['regl'], { regl: reglStateAccessor }).length > 0

  // ─── story opt-in #5 — DOMAINES DE FILTRE EN DÉGRADÉ + OPT-IN (AC2/AC3/AC4) ───────────────────
  // En dégradé volume avec opt-in ARMÉ, le grain-ligne est sauté (`obsData.rows` vide) ET le
  // découpage `/territoires` est absent en `tooLarge` → toutes les dérivations ci-dessus retombent
  // à vide. On RE-SOURCE alors les domaines SANS `/territoires` ni grain-ligne :
  //   - mois  : statiques 1–12 (AC2) ; années : bornes KPI `an_min`/`an_max` (AC2) ;
  //   - LR / réglementaire : cube `/statuts` (2ᵉ passe déjà calculée, bornée par nb d'espèces, AC3) ;
  //   - sous-taxon : cube `/structure` (colonne du sous-niveau immédiat, AC3).
  // Le lieu reste l'unique axe réellement adossé au découpage → traité honnêtement (AC4, plus bas).
  // HORS dégradé+opt-in, `degradeOptinActif` est faux ⇒ tous les `*Eff` retombent BYTE-IDENTIQUES
  // aux dérivations grain-ligne (non-régression stricte, AC6).
  const degradeOptinActif = (donneesVolumineuses || derived.tooLarge) && interactiviteOptIn

  const cubeLrCodes = useMemo(() => cubeListeRougeDomain(cubeStatuts?.especes ?? []), [cubeStatuts])
  const cubeReglTags = useMemo(() => cubeStatutReglDomain(cubeStatuts?.especes ?? []), [cubeStatuts])
  const cubeReglVariety = useMemo(() => cubeStatutReglHasVariety(cubeStatuts?.especes ?? []), [cubeStatuts])
  const cubeSubgroups = useMemo(() => cubeSubgroupDomain(cubeStructure?.especes ?? [], rang), [cubeStructure, rang])

  // Domaines EFFECTIFS (cube en dégradé+opt-in, grain-ligne sinon).
  const lrCodesEff = degradeOptinActif ? cubeLrCodes : lrCodes
  const reglTagsEff = degradeOptinActif ? cubeReglTags : reglTags
  const subgroupsEff = degradeOptinActif ? cubeSubgroups : subgroups
  const taxoHasDomainEff = degradeOptinActif ? cubeSubgroups.length >= 2 : taxoHasDomain
  const lrHasDomainEff = degradeOptinActif ? cubeLrCodes.length >= 2 : lrHasDomain
  const reglHasDomainEff = degradeOptinActif ? cubeReglVariety : reglHasDomain

  // AC2 — mois statiques 1–12 quand le découpage est absent (tooLarge) ; années bornes KPI.
  // Garde `length === 0` : en dégradé NON-tooLarge (Columbidae, matière territoires servie) les
  // domaines réels priment (plus honnêtes que 1–12 / [an_min,an_max]).
  const monthsEff = useMemo(
    () => (degradeOptinActif && derived.availableMonths.length === 0
      ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
      : derived.availableMonths),
    [degradeOptinActif, derived.availableMonths],
  )
  const yearsEff = useMemo(() => {
    if (!(degradeOptinActif && derived.availableYears.length === 0)) return derived.availableYears
    const lo = stats?.kpi?.an_min
    const hi = stats?.kpi?.an_max
    return typeof lo === 'number' && typeof hi === 'number' && hi >= lo ? [lo, hi] : []
  }, [degradeOptinActif, derived.availableYears, stats])

  // Composition UNIQUE de `statsOrder` après arrivée du cube (anti-saut C.4 + gates A.10) :
  // le seed de montage ne contient que les clés immédiates (cluster cube différé) ; une fois
  // `cubeLoading` retombé, on compose une seule fois l'ordre RÉSOLU + gardé (gates appliqués
  // en amont par `ficheComposeStatsOrder`) → pas de recomposition à chaud, pas de bascule de parité.
  // Ordre des stats restauré depuis l'URL (`?stats=`, story 17-7) — lu UNE fois au montage.
  // Le compose taxon (ci-dessous) écraserait l'ordre injecté ; on le HONORE via reconcile.
  // Story 18-2 : on passe par la GARDE DE CONTEXTE (`buildFicheRestoreOptions(.., 'taxon')`)
  // et non `parseFicheShareState` brut — ainsi la garde URL gouverne AUSSI le chemin taxon
  // (avant : `reconcileStatsOrder` filtrait incidemment via l'ensemble composé ; la garde était
  // dead code côté taxon). Comportement final inchangé (l'ensemble composé reste un sur-filtre),
  // mais la séparation devient autoritative sur les deux contextes, pas un effet de bord du compose.
  const restoredStatsOrder = useMemo(
    () =>
      typeof window !== 'undefined'
        ? (buildFicheRestoreOptions(window.location.search, 'taxon').statsOrder ?? [])
        : [],
    [],
  )

  // Composition UNIQUE après arrivée des cubes — indexée sur les SEULES entrées de composition
  // (identité + cubes statuts/structure), JAMAIS sur le journalier (`calendarObs`). Cf.
  // `useFicheTaxonComposeStatsOrder` pour le détail du fix « calendrier des observations ».
  useFicheTaxonComposeStatsOrder({
    rang,
    cdRef: cdRefNum,
    cubeLoading: !!cubeLoading,
    cubeStatuts,
    cubeStructure,
    visuConfig,
    ordreFiche,
    kpiEpingle,
    restoredStatsOrder,
    composeStats,
  })

  // Story `backlog-admin-31` (AC4, D2) : les pastilles que les DONNÉES du taxon retirent, lues dans
  // la même table que le compose et la grille (`CONDITIONS_DONNEES`). Seuls les cubes CHARGÉS sont
  // jugés : les cubes sont paresseux, une pastille retirée sur un cube jamais demandé ne pourrait
  // plus être activée. Un cube inconnu ⇒ la pastille reste, et disparaît à son arrivée.
  const clesRetireesChipset = useMemo(
    () =>
      clesRetireesSurCubesConnus({
        statutsEspeces: cubeStatuts?.especes,
        structureEspeces: cubeStructure?.especes,
        structureSaison: cubeStructure?.saisonnaliteGroupe,
        rang,
      }),
    [cubeStatuts, cubeStructure, rang],
  )

  // story opt-in #3 — LECTURE SEULE STRICTE = mode dégradé volume (`donneesVolumineuses` ≥ 60k OU
  // `tooLarge` ≥ 100k) ET opt-in NON armé. C'est désormais ce drapeau (et non `donneesVolumineuses`
  // nu) qui pilote la bascule des surfaces : armer l'opt-in le neutralise → barre de filtres rendue,
  // pilules retirées, override serveur actif. `tooLarge` (≥ 100k) n'expose PAS de bouton (matière
  // territoires absente → aucun chip à offrir) : pour lui `interactiviteOptIn` reste `false` → la
  // lecture seule stricte tient. Cf. `FicheTaxonDegradeBandeau` (le bouton est gaté `!tooLarge`).
  const lectureSeuleStricte = (donneesVolumineuses || derived.tooLarge) && !interactiviteOptIn
  // story 18-42 (Phase 0, Option A) — la matière grain-ligne est sautée en dégradé volume → aucune
  // carte ne peut re-dériver CÔTÉ CLIENT → `filterable=false` même en opt-in (l'interactivité passe
  // par l'override SERVEUR, Chemin 2, pas par le cross-filtering client). Inchangé.
  const filterable = derived.hasTerritoires && !derived.tooLarge && !donneesVolumineuses
  // story 18-16 — raison TYPÉE de la lecture seule des cubes drillables : badge d'honnêteté.
  // story opt-in #3 — le badge « Lecture seule » suit `lectureSeuleStricte` : armer l'opt-in le
  // retire (AC4), sinon il couvre tout le régime dégradé volume (18-42, 18-16).
  const readOnlyReason: 'tooLarge' | null = lectureSeuleStricte ? 'tooLarge' : null
  const statsReady = !loading && !!stats?.kpi
  // Données limitées DYNAMIQUE (15-9 garde A.8) pilote la bascule live (parité espèce 15-10a).
  const donneesLimitees = derived.donneesLimitees
  // prep-postEpic15-2 : cadre titré « Filtres » monté seulement s'il y a une matière
  // filtrable (miroir de la garde `return null` interne de FicheFiltres) — jamais titré-vide.
  // Story 12-2b : tient compte des axes activés-admin (miroir STRICT de la garde FicheFiltres).
  const enabledAxes = ficheFilterAxes ?? [...FICHE_FILTER_KEYS]

  // story opt-in #5 (AC4) — lieu = l'unique exception (réellement adossé au découpage
  // `/territoires`). En `tooLarge` + opt-in (matière territoires absente), le contrôle lieu est
  // DÉSACTIVÉ + libellé honnête (jamais un domaine vide muet). En dégradé NON-tooLarge, lieu reste
  // normal (matière servie). Le contrôle lieu honnête garde aussi la zone filtres présente.
  const lieuIndisponible = degradeOptinActif && derived.tooLarge && enabledAxes.includes('lieu')

  // PRÉSENCE FINALE des axes grain-ligne (story 17-5) = activé-admin ∧ domaine ≥2
  // (`availableAxes`) ∧ garde-fou de visibilité (visu consommatrice visible) ∧ pas en données limitées.
  // Démontage DOM (jamais masquage CSS, AC-9.5) : un axe non retenu ⇒ contrôle ABSENT.
  // story opt-in #5 (AC3) — `*HasDomainEff` source le cube en dégradé+opt-in (grain-ligne sinon).
  const showTaxoAxis = enabledAxes.includes('taxo') && taxoHasDomainEff && hasPhenoViz && !donneesLimitees && statsReady
  const showLrAxis = enabledAxes.includes('liste_rouge') && lrHasDomainEff && hasStatutViz && !donneesLimitees && statsReady
  const showReglAxis = enabledAxes.includes('statuts_regl') && reglHasDomainEff && hasStatutViz && !donneesLimitees && statsReady

  // MODE DÉGRADÉ volume — story 18-42 (Phase 0, Option A) : l'ancien `FicheAxesVolumineuxNotice`
  // (17-7) affirmait « lieu/mois/année recalculent côté serveur », FAUX en lecture seule stricte.
  // Le bandeau unique `FicheTropLargeNotice` (rendu dès `donneesVolumineuses` par le PARENT)
  // porte désormais l'explication honnête (« croisement par lieu ou par mois désactivé »).

  // story 18-18 — un axe grain-ligne ACTIF (posé par drill, contrôle éventuellement non monté)
  // doit garder le cadre « Filtres » présent pour porter son chip retirable. Check d'emptiness
  // inline (le store/réducteur reste intouché) : forme `string[] | string | null`.
  const axisActif = (v: string | string[] | null | undefined): boolean =>
    v != null && (Array.isArray(v) ? v.length > 0 : true)
  const grainLineActif =
    axisActif(filters.taxo) || axisActif(filters.listeRouge) || axisActif(filters.statutReglementaire)

  // story 18-42 / opt-in #3 — en LECTURE SEULE STRICTE la barre de filtres est REMPLACÉE par le
  // bandeau « Taxon trop large » : on collapse la zone filtres pour ne jamais offrir d'affordance
  // cliquable inerte. Armer l'opt-in lève `lectureSeuleStricte` → la barre réapparaît (AC4) avec
  // les axes lieu/mois/année (matière territoires servie tant que `!tooLarge`).
  // story opt-in #5 — domaines EFFECTIFS (mois statiques / années KPI en dégradé tooLarge) + lieu
  // honnête (`lieuIndisponible`) gardent la zone présente même quand le découpage est absent.
  const filtresPresents = statsReady && !lectureSeuleStricte && (
    (enabledAxes.includes('lieu') && derived.hasTerritoires) ||
    lieuIndisponible ||
    (enabledAxes.includes('mois') && monthsEff.length > 0) ||
    (enabledAxes.includes('annee') && yearsEff.length > 0) ||
    showLrAxis ||
    showReglAxis ||
    grainLineActif
  )

  // Valeur active de l'axe taxo (single, forme array 1-élément) → scalaire pour le contrôle.
  const taxoActive = (filters.taxo && filters.taxo.length > 0) ? filters.taxo[0] : null
  // Émet l'application de l'axe taxo + le `domain` (sous-groupes) qui active l'invariant
  // anti-vide DANS `reduceSingle` (AC-9.7.3 — l'UI ne dédouble pas la garde).
  const handleAffinerTaxo = (value: string | null) =>
    applyFilterEvent({ axis: 'taxo', value, domain: subgroupsEff, source: 'fiche.affiner.taxo' })

  // Série `backlog-noms-fr` (D-N1) : le lecteur d'écran entend le nom français (« Oiseaux »), le
  // latin seul sans nom français.
  const mapAriaLabel = `Carte de densité de ${libelleRang.toLowerCase()} ${nomAffichableTaxon({ rang, latin: lbNom }).principal} : ${kpiNbObs.toLocaleString('fr-FR')} observations agrégées`

  // FLUX UNIFIÉ résolu une seule fois (admin-aware) — sert au rendu ET au groupage du duo
  // « En quelques mots » (16-10) : les 2 clés demi-écran présentes dans les slots résolus.
  const slots = useMemo(
    () => ficheUnifiedSlots('taxon', visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche, rang, kpiEpingle),
    [visuConfig, ordreFiche, rang, kpiEpingle],
  )
  /**
   * Story `backlog-sommaire-13a` (AC1, AC15) : LE booléen du mode page (celui du noyau, verrou et
   * aperçu compris), et les éditoriaux que le noyau range à leur place dans les groupes. Miroir
   * strict de la fiche espèce.
   */
  const modePage = useModePageFiche(affichage)
  const editoriauxPage = useMemo(() => slots.flatMap((s) => (s.kind === 'editorial' ? [s.key] : [])), [slots])

  /**
   * CATALOGUE des sections pour le sommaire (story 28-3.2, D4) — ce que la fiche PEUT rendre,
   * ÉDITORIAUX COMPRIS. ⛔ Jamais la visibilité courante : le sommaire changerait de longueur à
   * chaque clic, et l'entrée grisée — le seul indice qu’une section EXISTE et
   * qu’elle est vide — disparaîtrait exactement quand elle sert.
   */
  const catalogueSections = useMemo(
    () => ficheGetAdminOrder('taxon', visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche, rang),
    [visuConfig, ordreFiche, rang],
  )
  /**
   * **LA SORTIE UNIQUE** de cette fiche (story `backlog-sommaire-12`, AC2) : les segments du layout
   * que le catalogue peut peupler, disponibles dans ce contexte (story 7), calculés UNE fois et lus
   * par le sommaire ET par le chipset. Puis les entrées du sommaire : ce que la fiche montre de chaque
   * section (pastille et état des pilules, même source ; rien d'analytique tant que la grille n'est
   * pas rendue) et ses pilules (ce que le visiteur peut piloter, le nom de la case du chipset).
   */
  const { segmentsSurface, entreesSommaire, pilotablesPage, allumeesPage } = React.useMemo(() => {
    const ctx = contexteFiche('taxon', rang)
    const visu = visuConfig ?? EMPTY_VISU_CONFIG
    const disponibilite = ctx && { ctx, rendables: clesRendablesFiche(ctx, visu, kpiEpingle) }
    const segments = segmentsDeLaSurface<string>(dispositif.blocs, new Set(catalogueSections), disponibilite)
    const ecartees = new Set<string>(clesRetireesChipset)
    if (kpiEpingle) ecartees.add(FICHE_KPI_KEY)
    // Grille non rendue (chargement, données limitées, filtre sans observation) : rien à piloter, sinon la
    // pilule bascule le store sans que la page change et affiche l'inverse de l'état au clic suivant.
    const grilleRendue = statsReady && !donneesLimitees && !derived.filtreSansObservation
    const pilotables = ctx && grilleRendue ? clesPilotablesDuContexte(ctx, visu, ordreFiche, kpiEpingle).filter((k) => !ecartees.has(k)) : []
    // Story `backlog-sommaire-13a` (AC6, AC11) : les pilules de la page ont la même source que celles
    // du sommaire (ce que la fiche montre, ce que le visiteur peut piloter).
    const allumees = clesAffichees({
      statsOrder: statsOrder,
      grilleRendue,
      ecartees,
      toujoursRendues: editoriauxPage,
    })
    const pilotablesSet = new Set(pilotables)
    const entrees = entreesDuSommaire(segments, {
      allumees,
      pilotables: pilotablesSet,
      libelle: ficheVisuLabel,
    })
    return { segmentsSurface: segments, entreesSommaire: entrees, pilotablesPage: pilotablesSet, allumeesPage: allumees }
  }, [dispositif.blocs, catalogueSections, visuConfig, kpiEpingle, ordreFiche, rang, statsOrder, clesRetireesChipset, statsReady, donneesLimitees, derived.filtreSansObservation, editoriauxPage])
  /**
   * Story `backlog-sommaire-17` (D17-2) : le rang du dégradé de chaque statistique affichée, UNE fois,
   * sur la liste des cases cochées du chipset (ordre affiché, mêmes clés écartées que lui, clés
   * pilotables). Lu par les pilules du sommaire, du menu, du bandeau latéral et de la page, comme la
   * case par `rangsDuDegrade` : une même statistique, une même couleur.
   */
  const { groupes: groupesDuChipset } = useGroupesAffichesDeLaFiche(affichage, clesRetireesChipset)
  const rangsDegrade = useMemo(
    () => rangsDuDegrade(ordreAffiche(groupesDuChipset).filter((k) => pilotablesPage.has(k))),
    [groupesDuChipset, pilotablesPage],
  )
  /** Ce qui fait apparaître ou disparaître une ancre — voir le commentaire au point de montage. */
  const revisionSections = `${statsOrder.join('|')}~${statsReady}~${donneesLimitees}`
  /**
   * Story `backlog-bandeau-4` : l'accordéon des sections (disposition `lateral`), décidé UNE fois ici
   * et lu par le flux, le sommaire et le menu. Inerte en `classique` et sous `donneesLimitees`.
   */
  const accordeon = useAccordeonSections({
    presentation: affichage.monde.presentation,
    entrees: entreesSommaire,
    sectionDe: dispositif.sectionDe,
    donneesLimitees,
    pret: statsReady,
    cle: `taxon/${rang}/${cdRef}`,
  })
  // Règle 3 : la pilule d'une statistique rangée dans une section fermée ouvre la section.
  const basculerDepuisSommaire = accordeon.envelopperBascule(toggleStat, (cle) => statsOrder.includes(cle))

  const duoKeys = slots
    .filter((s): s is { kind: 'editorial'; key: string } =>
      s.kind === 'editorial' &&
      (s.key === KEY_REPARTITION_MONDE || s.key === KEY_GALERIE_PHOTOS),
    )
    .map((s) => s.key)
  // Le duo est rendu UNE fois, à la position de sa 1ʳᵉ clé présente (l'autre rend null).
  const duoAnchor = duoKeys[0]

  // FAMILLE ÉDITORIALE supra. Le détail des statuts (`fiche.statutsDetail`) est
  // `contexts:['espece']` → ABSENT supra. La carte mailles devient
  // analytique (rendue par le binding). Chaque bloc est positionné individuellement dans le flux
  // unifié (fix 12-6). L'affordance taxo DESCENDANTE « Espèces de ce taxon » (`fiche.especes`,
  // taxon-only) est rendue par le slot `especes` du flux, à la position pilotée par l'admin.
  function renderEditorial(key: string): React.ReactNode {
    switch (key) {
      // Capsule « Le saviez-vous » (story v3-s1) — DÉPLACÉE ici depuis FicheTaxonSupraContent :
      // entrée `fiche.capsule` (kind:editorial) rendue dans le flux unifié, réordonnable/masquable
      // par surface. Dégrade en `null` (aucune coquille vide) si la route renvoie `{ faits: [] }`.
      case 'fiche.capsule':
        return <CapsuleSavoirBloc endpoint={`/api/taxons/${rang}/${cdRef}/fait/`} />
      case 'fiche.positionTaxo':
        return (
          <section
            data-section-key="breadcrumb"
            className="modern-card p-4 sm:p-6"
            aria-label="Section Position taxonomique"
          >
            <TitreBloc className="text-lg font-semibold flex items-center gap-2 mb-3" style={{ color: 'var(--color-primary-ink-site)' }}>
              <ListTree size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
              <span className="text-gradient">Position taxonomique</span>
            </TitreBloc>
            <FilArianeTaxonomique rangs={rangsFil} rangCourant={rang} fromHref={filFromHref} />
            {/* Navigation DESCENDANTE « Sous-groupes de ce <rang> » (story prep-postepic17-8) —
                symétrique descendant du fil d'Ariane (montant). Des LIENS vers les fiches
                enfants R+1 (règle d'or A6 : navigue ≠ filtre). NON gaté par le volume (D-NAV.3)
                ni par showTaxoAxis : présent même sur un taxon volumineux. Rend null sur famille
                (plafond, enfant = genre non routable) ou si aucun enfant matérialisé. */}
            {Number.isFinite(cdRefNum) && (
              <FicheSousGroupesDescente rang={rang} cdRef={cdRefNum} fromHref={filFromHref} />
            )}
            {/* Axe taxo « Affiner sous ce <rang> » (story 17-5, AC-A6) — ANCRÉ sous le fil
                d'Ariane (règle d'or A6 : le fil NAVIGUE, ce contrôle AFFINE). Démonté du DOM
                quand l'axe n'est pas retenu (availableAxes ≥2 + garde de visibilité, AC-9.5). */}
            {showTaxoAxis && (
              <FicheAffinerSousTaxon
                rang={rang}
                lbNom={lbNom}
                subgroups={subgroupsEff}
                value={taxoActive}
                onApply={handleAffinerTaxo}
              />
            )}
          </section>
        )
      case 'fiche.apropos':
        return Number.isFinite(cdRefNum) ? (
          <DashboardErrorBoundary statKey="ficheTaxon.apropos">
            <TaxonAPropos rang={rang} cdRef={cdRefNum} nom={lbNom} />
          </DashboardErrorBoundary>
        ) : null
      // Duo demi-écran « En quelques mots » scindé (16-10) : les 2 clés sont groupées
      // en UNE unité rendue à `duoAnchor` (l'autre clé rend null — absorbée). Chaque
      // stat porte son propre <DashboardErrorBoundary> à l'intérieur du duo.
      case KEY_REPARTITION_MONDE:
      case KEY_GALERIE_PHOTOS:
        if (key !== duoAnchor) return null
        return Number.isFinite(cdRefNum) ? (
          <FicheEnQuelquesMotsDuo
            target={{ kind: 'taxon', rang, cdRef: cdRefNum }}
            nomScientifique={lbNom}
            slotKeys={duoKeys}
          />
        ) : null
      default:
        return null
    }
  }

  /**
   * Le bandeau KPI ÉPINGLÉ, rendu AU-DESSUS des cadres Filtres et Statistiques (AC2).
   *
   * MIROIR STRICT de `FicheEspeceExplorable` (le risque n°1 de la story est de livrer l'espèce et
   * d'oublier le taxon : la clé n'a qu'UN champ pour les deux surfaces, décision 7). Cf. le jumeau
   * espèce pour les trois règles : ordre du DOM réel (AC10), rendu conservé sous « données
   * limitées » (AC9), `null` si le prédicat est faux (masqué admin ou hors fenêtre de rang, AC8).
   *
   * ⛔ Comme chez le jumeau, on MONTE le composant au lieu d'appeler le hook ici : c'est le seul
   * moyen de ne pas abonner l'explorable entier à `obsFiltrables` / `statutsParEspece` en mode
   * `'flux'`. Cette surface est le mur de rendu client connu du projet — cf. `FicheKpiSurface.tsx`.
   */
  function renderKpiEpingle(): React.ReactNode {
    if (!kpiEpingle || !statsReady) return null
    return (
      <TaxonKpiEpingle
        rang={rang}
        stats={stats!}
        filterable={filterable}
        donneesVolumineuses={donneesVolumineuses}
        readOnlyReason={readOnlyReason}
        serverStats={overrideEnabled ? statsRefetch.stats : null}
        dansLeBandeauLateral={!!bandeauLateral}
      />
    )
  }

  // MENUS DE CONTRÔLE ÉPINGLÉS EN TÊTE (story 18-14, décision PO 2026-06-20) — cadre Filtres +
  // chipset « Statistiques » s'affichent TOUJOURS sous le titre, AVANT le contenu (graphes +
  // éditoriaux entrelacés dans l'ordre admin). Le chipset (et le bandeau mode-exploration) ne
  // sont montrés qu'en régime normal (stats prêtes, pas de fallback données-limitées).
  const showStatsMenu = statsReady && !donneesLimitees
  // Story backlog-bandeau-3 : le nombre de filtres actifs publié par la barre de la page, lu par
  // le menu de la page sous 1024 px.
  const [etatFiltres, setEtatFiltres] = React.useState<EtatFiltresActifs>({ nb: 0, effacable: false })
  /** Les props de la barre de filtres, communes à la page et au menu : une liste, deux rendus. */
  const propsFiltres = {
    availableTerritoires: derived.availableTerritoires,
    availableMonths: monthsEff,
    availableYears: yearsEff,
    axes: ficheFilterAxes,
    availableListeRouge: showLrAxis ? lrCodesEff : [],
    availableStatutsRegl: showReglAxis ? reglTagsEff : [],
    context: 'taxon' as const,
    taxoControlMounted: showTaxoAxis,
    lieuIndisponible,
    filterable,
  }
  /** Les entrées du hook du bandeau, communes au pied et aux compteurs du menu. */
  const entreesKpi = () => ({
    rang,
    stats: stats!,
    filterable,
    donneesVolumineuses,
    readOnlyReason,
    serverStats: overrideEnabled ? statsRefetch.stats : null,
  })
  function renderControls(): React.ReactNode {
    return (
      <>
        {/* LE MENU DE LA PAGE, sous 1024 px (story backlog-bandeau-3, D-S21) : miroir strict de la
            fiche espèce. Le hook du bandeau n'est monté que menu ouvert. */}
        <MenuPage
          type={libelleRang}
          nom={lbNom !== '—' ? nomAffichableTaxon({ rang, latin: lbNom }).principal : lbNom}
          compteurs={statsReady ? <TaxonCompteursMenu {...entreesKpi()} /> : undefined}
          nbFiltres={etatFiltres.nb}
          onEffacer={etatFiltres.effacable ? reset : undefined}
          revision={revisionSections}
          blocs={statsReady && filtresPresents ? <FicheFiltres {...propsFiltres} rendu="menu" /> : undefined}
          sommaire={{ dispositif, sections: entreesSommaire, onBasculer: basculerDepuisSommaire, accordeon }}
          pied={(fermer) =>
            statsReady ? (
              <TaxonFeuillePied
                {...entreesKpi()}
                onClose={fermer}
                onClearAll={etatFiltres.effacable ? reset : undefined}
                variante="menu"
              />
            ) : (
              <FilterSheetFooter variante="menu" onClose={fermer} />
            )
          }
        />
        {/* Zone filtres — cadre titré « Filtres », collapsé tant qu'il n'y a rien de filtrable
            (route absente OU tooLarge → matière vide). Sous 1024 px, masquée : le menu de la page
            la porte (backlog-bandeau-3, D3-9). En bandeau latéral, absente : le résumé du bandeau
            la remplace (backlog-bandeau-5). */}
        {!bandeauLateral && (
        <FicheZoneFiltres present={filtresPresents} dansMenuSousLarge>
          {statsReady && (
            <FicheFiltres
              {...propsFiltres}
              onEtatFiltres={setEtatFiltres}
              /* story 28-3.3 (D8 corrigé par F19) — miroir strict de la fiche espèce : le pied
                 porte `useTaxonKpiValues` et n'est monté que panneau ouvert. */
              piedFeuille={({ onClose, onClearAll }) => (
                <TaxonFeuillePied
                  rang={rang}
                  stats={stats!}
                  filterable={filterable}
                  donneesVolumineuses={donneesVolumineuses}
                  readOnlyReason={readOnlyReason}
                  serverStats={overrideEnabled ? statsRefetch.stats : null}
                  onClose={onClose}
                  onClearAll={onClearAll}
                />
              )}
            />
          )}
        </FicheZoneFiltres>
        )}
        {/* story opt-in #3 (AC3) — indicateur BREF pendant le re-fetch serveur opt-in (Chemin 2,
            50–130 ms mesurés). Erreur/timeout ⇒ le hook retombe gracieusement (stats null → totaux
            de montage), jamais d'écran rouge. Rendu seulement quand l'override est actif et en vol. */}
        <FicheRefetchIndicator active={overrideEnabled && statsRefetch.isFetching} />
        {/* Story `backlog-sommaire-13a` (AC2) : en mode page, plus d'encart « Statistiques » (ni carte
            ni feuille) : chaque groupe du flux porte ses pilules et son « Tout effacer ». */}
        {showStatsMenu && !modePage && (
          <FicheStatsToggle
            context="taxon"
            visuConfig={visuConfig}
            ordreFiche={ordreFiche}
            dispositif={dispositif}
            affichage={affichage}
            segments={segmentsSurface}
            rang={rang}
            kpiEpingle={kpiEpingle}
            clesRetirees={clesRetireesChipset}
          />
        )}
      </>
    )
  }

  /**
   * Le binding de la fiche taxon, monté UNE fois (story `backlog-sommaire-13a`, AC14) : sans
   * `children`, il rend la grille historique ; avec, il fournit le rendu au flux par groupes.
   * Requiert `statsReady` (`stats!`).
   */
  function bindingTaxon(children?: React.ReactNode, actif?: boolean): React.ReactNode {
    return (
      <FicheTaxonCrossFilterBinding
        kpiEpingle={kpiEpingle}
        stats={stats!}
        filterable={filterable}
        readOnlyReason={readOnlyReason}
        donneesVolumineuses={donneesVolumineuses}
        rang={rang}
        cdRefNum={cdRefNum}
        lbNom={lbNom}
        maillesEndpoint={`/api/taxons/${rang}/${cdRef}/mailles/`}
        mapAriaLabel={mapAriaLabel}
        cubeStatuts={cubeStatuts}
        cubeStructure={cubeStructure}
        journalier={journalier}
        serverOverride={serverOverride}
        fromHref={filFromHref}
        features={features}
        orgName={orgName}
        statInfoOverrides={statInfoOverrides}
        affichage={affichage}
        actif={actif}
      >
        {children}
      </FicheTaxonCrossFilterBinding>
    )
  }

  /** Le rendu d'un bloc hors grille en mode page : un éditorial, ou la table `fiche.especes`. */
  function renderHorsGrille(key: string): React.ReactNode {
    return key === 'fiche.especes' ? renderEspeces() : renderEditorial(key)
  }

  /**
   * Le flux en mode « titres dans la page » (story `backlog-sommaire-13a`, AC2, AC14, AC15) : miroir
   * strict de la fiche espèce. `fiche.especes` est rendue dans son groupe, à son rang du layout.
   * Le squelette des cubes (anti-saut C.4) suit le flux, tant qu'ils chargent.
   */
  function renderFluxPage(): React.ReactNode {
    const grilleRendue = statsReady && !derived.filtreSansObservation && !donneesLimitees
    const repli = !statsReady ? (
      <FicheZoneStats>
        <ZoneSkeleton slots={[{ kind: 'analytics' }]} data-testid="stats-skeleton" />
      </FicheZoneStats>
    ) : derived.filtreSansObservation ? (
      <FicheZoneStats>
        <FicheEtatVideFiltres
          nom={lbNom}
          grain="supra"
          sortie={derived.sortieEtatVide}
          availableTerritoires={derived.availableTerritoires}
        />
      </FicheZoneStats>
    ) : donneesLimitees ? (
      <FicheZoneStats>
        <DonneesLimitees
          nomScientifique={lbNom}
          nbObs={stats!.kpi.nb_obs}
          observations={[]}
          grain="taxon"
          libelleRang={libelleRang}
        />
      </FicheZoneStats>
    ) : null
    const flux = (
      <GroupesFichePage
        affichage={affichage}
        editoriaux={editoriauxPage}
        pilotables={pilotablesPage}
        allumees={allumeesPage}
        rendreHorsGrille={renderHorsGrille}
        repli={repli}
        accordeon={accordeon}
        onRetirerFiltres={etatFiltres.effacable ? reset : undefined}
      />
    )
    return (
      <>
        {statsReady ? bindingTaxon(flux, grilleRendue) : flux}
        {grilleRendue && cubeLoading && (
          <div
            className="modern-card p-4 animate-pulse min-h-[360px] bg-gray-100/50"
            aria-hidden="true"
            data-testid="cube-skeleton"
          />
        )}
      </>
    )
  }

  // GRILLE DE GRAPHES INSÉCABLE (slot `analytics` du flux unifié) — rendu piloté par `statsOrder`
  // (CS1 supra), positionné dans le flux à la 1ʳᵉ clé analytique de l'ordre admin (un éditorial
  // placé avant passe au-dessus). Filtres + chipset sont rendus à part (renderControls, épinglés).
  // Fallback DonneesLimitees / FicheEtatVide localisé ici (remplace SEULEMENT la grille).
  function renderAnalytics(): React.ReactNode {
    return (
      <>
        <FicheZoneStats>
          {!statsReady ? (
            // Squelette HONNÊTE de la zone analytique (AC2/D2) — primitive partagée
            // `ZoneSkeleton` (kind `analytics` = chipset + charts), à la place de l'ancien
            // 4+2 menteur. `data-testid="stats-skeleton"` conservé (INV-B).
            <ZoneSkeleton slots={[{ kind: 'analytics' }]} data-testid="stats-skeleton" />
          ) : derived.filtreSansObservation ? (
            // Filtre à 0 observation → phrase éditoriale DIGNE + sortie (AC4/D4). 1 à 4 : la grille.
            // Story `backlog-filtres-especes-11-heritage-fiche` (AC7) : cause nommée, une sortie par filtre.
            <FicheEtatVideFiltres
              nom={lbNom}
              grain="supra"
              sortie={derived.sortieEtatVide}
              availableTerritoires={derived.availableTerritoires}
            />
          ) : donneesLimitees ? (
            // Taxon globalement rare (non filtré) → fallback Epic 9/10 inchangé.
            <DonneesLimitees
              nomScientifique={lbNom}
              nbObs={stats!.kpi.nb_obs}
              observations={[]}
              grain="taxon"
              libelleRang={libelleRang}
            />
          ) : (
            // Story 18-14 : le bandeau mode-exploration + le chipset sont remontés dans
            // `renderControls` (épinglés en tête) ; ce bloc ne porte plus QUE la grille de graphes.
            <section
              data-section-key="stats"
              className="flex flex-col gap-4"
              aria-label="Section Statistiques"
            >
              {/* Titre de zone conservé (parité visuelle + ancrage a11y supra). */}
              <h2 className="sr-only">Statistiques</h2>
              {/* story 18-42 — le bandeau « Taxon trop large » est désormais rendu par le PARENT
                  (FicheTaxonSupraContent), remonté entre header et stats, pleine largeur. Retiré
                  d'ici pour éviter le double-rendu. */}
              {bindingTaxon()}
                {/* Anti-saut C.4 : squelette qui RÉSERVE la zone du cluster cube tant que les
                    cubes statuts/structure (16-2/16-3) chargent. `statsOrder` n'intègre ces clés
                    qu'UNE fois (composeStats ci-dessus) → pas de reflow ni de bascule de parité. */}
                {cubeLoading && (
                  <div
                    className="modern-card p-4 animate-pulse min-h-[360px] bg-gray-100/50"
                    aria-hidden="true"
                    data-testid="cube-skeleton"
                  />
                )}
            </section>
          )}
        </FicheZoneStats>
      </>
    )
  }

  // Table « Espèces de ce taxon » (bloc D2, Story 9-8) — affordance taxo DESCENDANTE
  // (registre `fiche.especes` contexte `taxon` only). Story 18-26 : DEVENUE `userToggleable`
  // (chip dans le chipset, défaut par contexte 18-22) tout en restant rendue par le slot `especes`
  // du flux unifié (HORS grille de graphes). Sa POSITION vient du flux unifié ; sa VISIBILITÉ est
  // gatée par `visibleStats['fiche.especes']` (chipset) ET `donneesLimitees` (seuil, prioritaire).
  //
  // story 18-33 (AC2/AC5, bug P0 « liste qui ment ») — son CONTENU re-dérive désormais via le MOTEUR
  // (`especesFromRows`) : poser un filtre LR/année/… restreint RÉELLEMENT la liste. Re-dérive SSI la
  // matière grain-ligne est servie (`obsData.rows`) ET un filtre UTILISATEUR est posé (le défaut admin
  // ne compte pas — `isFicheFilterUserEmpty` : « re-retirer le filtre restaure la liste complète »).
  // En mode DÉGRADÉ volume (`grainSkipped`, Columbidae 107 k : matière sautée), la table ne peut PAS
  // re-dériver → liste complète servie HONNÊTEMENT + chip GRISÉ (jamais actif-mais-inerte, AC5/AC6).
  const especesUserFiltered = !isFicheFilterUserEmpty(filters, adminDefaultAnneeDebut)
  // Story `backlog-visites-13-retours-2026-10-29` (retours du 2026-10-30) : en dégradé volume, filtres
  // ACTIVÉS (opt-in), la liste suit les filtres par le cube de statuts que le serveur recalcule
  // (`especesFromCubeServeur`), comme les graphiques de statuts. Avant, elle restait complète,
  // pastille « Non filtré », sous des graphiques filtrés. Tant que le cube n'est pas arrivé : null.
  const statutsCubeServeur = serverOverride.active ? serverOverride.statutsCube?.especes ?? null : null
  const especesServeur = useMemo(
    () => (statutsCubeServeur && especesUserFiltered && especes ? especesFromCubeServeur(statutsCubeServeur, especes.especes) : null),
    [statutsCubeServeur, especesUserFiltered, especes],
  )
  const especesRedrivable = (filterable && obsData.rows.length > 0) || especesServeur !== null
  const especesFiltres = useMemo(
    () =>
      filterable && obsData.rows.length > 0 && especesUserFiltered
        ? especesFromRows(obsData.rows, obsData.statutsParEspece, filters, grainOpts, currentYear, obsData.distinct)
        : especesServeur,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filterable, especesUserFiltered, obsData.rows, obsData.statutsParEspece, obsData.distinct, filters, grainOpts, especesServeur],
  )
  // story backlog-pilule-etat-unique (D4/D5) — DÉCISION de pilule d'état de la table espèces, prise
  // par la MÊME fonction pure que les 24 cartes, le KPI et la carte. « Ne reflète pas » = matière
  // grain-ligne sautée (dégradé volume) OU lecture seule stricte ; la garde « filtre UTILISATEUR
  // posé » est portée par `pilulesEtat`, plus par ce call-site.
  // ⚠️ En lecture seule stricte, la table portait une pilule PERMANENTE alors que la barre de
  // filtres n'est même pas rendue : elle prévenait d'un problème qui ne peut pas se produire.
  const especesEtatPilule = pilulesEtat({
    nonReflete:
      (isGrainSkipped({ donneesVolumineuses, grainRowsLength: obsData.rows.length }) && especesServeur === null) ||
      readOnlyReason === 'tooLarge',
    filtreUserActif: especesUserFiltered,
  })

  function renderEspeces(): React.ReactNode {
    if (donneesLimitees) return null
    // story 18-26 — gate chipset : la table ne se rend que si elle est visible dans `visibleStats`
    // (en plus du gate `donneesLimitees` prioritaire). Le slot `{kind:'especes'}` est toujours émis
    // par `ficheUnifiedSlots` ; c'est le RENDU qui est gaté ici. Défaut-on taxon (seed 18-26) ⇒
    // visible au 1ᵉʳ montage ; toggler OFF ⇒ `null`.
    if (!visibleStats['fiche.especes']) return null
    // story 18-33 — contenu re-dérivé (filtré) si dispo ; sinon payload statique (liste complète).
    const especesShown = especesFiltres ?? especes?.especes ?? []
    const especesTotal = especesFiltres ? especesFiltres.length : especes?.statutsAgreges.nbTotal ?? 0
    return (
      <DashboardErrorBoundary statKey="ficheTaxon.especes">
        {loading || !especes ? (
          // Squelette HONNÊTE de la table espèces (AC2/AC4) — même primitive partagée
          // `ZoneSkeleton` (kind `especes`). Révélé par présence de donnée (`!!especes`),
          // sans écriture du store (INV-D).
          <ZoneSkeleton slots={[{ kind: 'especes' }]} />
        ) : (
          // Story `backlog-visites-13-retours-2026-10-29` : la V2 y lit les espèces restées après le
          // filtre « En danger ». Une enveloppe, aucun comportement.
          <div data-tour="fiche.especes">
            <TaxonEspecesTable
              especes={especesShown}
              total={especesTotal}
              fromHref={filFromHref}
              definitionPatrimoniale={definitionPatrimoniale}
              // story 18-33 — chip « entonnoir » des axes re-dérivés (annee/listeRouge/…) ; masqué quand
              // non re-dérivable (pas de chip menteur).
              // story backlog-pilule-etat-unique — la pilule d'état est portée par `etatPilule` SEUL
              // (une prop, un rendu) : plus de branche pilule ici, sinon la table pourrait de nouveau
              // rendre deux signaux d'état côte à côte.
              chip={<FicheChipBadge statKey="fiche.especes" filterable={especesRedrivable} />}
              etatPilule={especesEtatPilule}
            />
          </div>
        )}
      </DashboardErrorBoundary>
    )
  }

  // FLUX UNIFIÉ (story 18-14) — MENUS de contrôle (cadre Filtres + chipset) ÉPINGLÉS en tête,
  // PUIS le contenu : graphes (slot `analytics` = grille insécable) + éditoriaux + table
  // descendante ENTRELACÉS selon l'ordre admin (`ordreFiche`, le monde `espece` de `layout_config` aplati). Un éditorial placé
  // avant la 1ʳᵉ stat passe donc au-dessus de la grille. Défaut INV-E = ordre du registre.
  //
  // Le flux est TOUJOURS monté (UX §7.3 : identité + fil d'Ariane prop-driven rendus
  // IMMÉDIATEMENT, sans attendre le fetch ; AC4 : chaque zone se révèle dès que SA donnée
  // est prête). Le squelette de chargement est porté PAR ZONE (zone stats / table espèces),
  // à sa position unifiée — l'ordre à l'écran reste donc celui du flux réel (AC2).
  // Story `backlog-mobile-4-rythme-vertical-fiches` (D3) : miroir de la fiche espèce, l'écart
  // entre blocs appartient à CE conteneur (`gap-espace-cadre`), jamais à la marge d'un bloc.
  // Story `backlog-bandeau-5` (D5-4, D5-5) : miroir strict de la fiche espèce.
  const outilsDuBandeau = bandeauLateral ? (
    <>
      {statsReady && filtresPresents && (
        <div className="modern-card shadow-xl p-marge-cadre">
          <FicheFiltres {...propsFiltres} rendu="menu" onEtatFiltres={setEtatFiltres} />
        </div>
      )}
      <SommaireDuBandeau sommaire={{ dispositif, sections: entreesSommaire, onBasculer: basculerDepuisSommaire, accordeon }} onToutEffacer={masquerStats} />
    </>
  ) : undefined

  const pile = (
    <div className="flex flex-col gap-espace-cadre" data-pile-cadres>
      {/* Story `backlog-kpi-placement-2-rendu-fiche` (AC2/AC10) — miroir strict de la fiche espèce :
          le bandeau épinglé précède RÉELLEMENT Filtres et Statistiques dans le DOM, et n'est PAS un
          `kind` de slot (le flux porte l'ordre éditorial admin ; l'épinglage est structurel). */}
      {/* ── SOMMAIRE PAR SECTION (story 28-3.2, D1) ────────────────────────────────
          ⛔ **Monté ICI, dans l'EXPLORABLE, JAMAIS dans `FicheCrossFilterBindingBase`** — que
          le cadrage désignait (faits F1/F2 ; sa ligne `:572` est d'ailleurs une accolade
          fermante, pas un point de montage). La grille ne rend QUE les analytiques : les cinq
          blocs éditoriaux (section « Présentation ») et la table descendante `fiche.especes`
          (section « Liste ») sont rendus ICI. Or « Présentation » est la 7ᵉ section, PROPRE à
          la fiche, et son existence est la raison d'être documentée de l'ancien `sectionsDuCatalogue` (sa règle vit dans `segmentsDeLaSurface`, `src/lib/charts/composerAffichage.ts`).
          Un sommaire monté dans la grille ne la verrait jamais — et rien ne rougirait.

          ⚠️ **Deux montages côté fiche, pas un** : les deux explorables sont des jumeaux
          structurels sans parent commun qui rende le flux. Le MARKUP est unique (`SectionTOC`),
          seul le point de montage est doublé — exactement comme `renderKpiEpingle()` et
          `renderControls()` le sont déjà dans ces deux mêmes fichiers.

          Le CATALOGUE est `ficheGetAdminOrder`, le catalogue COMPLET (D4/F9). ⛔ Surtout pas
          `ficheRenderableVisus` / `ficheAnalyticalKeys` : ils portent le mot juste et rendent
          le mauvais ensemble — 8 clés et 4 sections sur la fiche espèce, contre 13 et 5 pour
          le catalogue complet. La différence est « Présentation ».

          `revision` : ce qui fait apparaître ou disparaître des ancres. Les trois termes sont
          nécessaires — `statsOrder` (le visiteur coche), `statsReady` et `donneesLimitees` (le
          flux est monté AVANT le fetch, UX §7.3, puis la grille se peuple). */}
      <SectionTOC dispositif={dispositif} sections={entreesSommaire} onBasculer={basculerDepuisSommaire} accordeon={accordeon} revision={revisionSections} boutonFlottant={!bandeauLateral} />
      {!bandeauLateral && renderKpiEpingle()}
      {renderControls()}
      {modePage ? renderFluxPage() : slots.map((slot) => {
        if (slot.kind === 'analytics') {
          return <React.Fragment key="analytics">{renderAnalytics()}</React.Fragment>
        }
        // Story 28-3.0 (A6/D7) — miroir strict de la fiche espèce. Le wrapper est CONDITIONNEL :
        // `renderEspeces()` rend `null` quand la table est décochée ou sous « données limitées »,
        // et `renderEditorial` rend `null` sur trois cas légitimes. Un `<div>` inconditionnel
        // déposerait dans cette pile un nœud vide qui recevrait un écart plein, visible.
        // ⚠️ Le slot `especes` ne porte PAS de `key` (cf. `ficheUnifiedSlots`) : sa section se
        // dérive de la clé de registre `fiche.especes`, jamais d'un littéral.
        //
        // ⚠️ `empty:hidden` — même raison qu'en fiche espèce, et elle vaut d'être relue : le
        // test `node ?` porte sur l'ÉLÉMENT RENDU, pas sur ce qu'il PEINT. `CapsuleSavoir`,
        // `TaxonAPropos` et le duo « En quelques mots » sortent en `null` DEPUIS L'INTÉRIEUR
        // d'un élément truthy, et sans cette classe chaque slot muet recevrait un écart de la
        // pile, sur les tenants dont les tables d'enrichissement ne sont pas seedées.
        // ✅ Le blanc de PIED de `28-3.0-E` est fermé par la pile `flex` + `gap` (story
        // `backlog-mobile-4-rythme-vertical-fiches`) : voir le commentaire jumeau de
        // `FicheEspeceExplorable.tsx`.
        if (slot.kind === 'especes') {
          const node = renderEspeces()
          return node ? (
            <div key="especes" className="empty:hidden" data-section={dispositif.sectionDe.get('fiche.especes')}>
              {node}
            </div>
          ) : null
        }
        const node = renderEditorial(slot.key)
        return node ? (
          <div key={slot.key} className="empty:hidden" data-section={dispositif.sectionDe.get(slot.key)}>
            {node}
          </div>
        ) : null
      })}
    </div>
  )
  return (
    <RangsDegradeProvider value={rangsDegrade}>
      {bandeauLateral ? (
        <MiseEnPageLaterale
          actif
          tete={bandeauLateral.tete}
          sousLaTete={<>{bandeauLateral.sousLaTete}{renderKpiEpingle()}</>}
          outils={outilsDuBandeau}
        >
          {pile}
        </MiseEnPageLaterale>
      ) : (
        pile
      )}
    </RangsDegradeProvider>
  )
}
