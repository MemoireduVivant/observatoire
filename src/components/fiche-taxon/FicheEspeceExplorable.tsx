// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Corps explorable de la fiche espèce (Epic 15, story 15-10a — D6 / AC1-AC5).
 *
 * Rendu À L'INTÉRIEUR du `<FicheStoreProvider>` (15-8) par `FicheEspeceContent`.
 * Consomme la matière territoriale via `useFicheDerivedData` (15-9 — `setRows` +
 * shape filtrée + `donneesLimitees` DYNAMIQUE) et distribue :
 *   - zone filtres (15-2) ← `FicheFiltres` (typeahead territoire + mois — AC2/AC3)
 *   - zone stats   (15-2) ← branchement : squelette / état vide DIGNE / données
 *     limitées / charts cross-interactifs (`FicheCrossFilterBinding` — AC1/AC4)
 *   - colonne éditoriale (breadcrumb, À propos, En quelques mots, carte)
 *
 * La carte et la bascule `<DonneesLimitees>` suivent désormais le `donneesLimitees`
 * DYNAMIQUE du store (montée du toggle live reportée de 15-9 à 15-10a).
 */

import React from 'react'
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
import EspeceCarteOccurrenceSection from './sections/EspeceCarteOccurrenceSection'
import FicheFiltres from './FicheFiltres'
import { EspeceCompteursMenu, EspeceFeuillePied } from './FicheFeuillePied'
import MenuPage from '@/components/navigation/MenuPage'
import MiseEnPageLaterale from '@/components/navigation/MiseEnPageLaterale'
import SommaireDuBandeau from '@/components/navigation/SommaireDuBandeau'
import FilterSheetFooter from '@/components/filters/FilterSheetFooter'
import type { EtatFiltresActifs } from '@/components/filters/ResumeFiltresMenu'
import FicheStatsToggle from './FicheStatsToggle'
import FicheCrossFilterBinding from './FicheCrossFilterBinding'
import GroupesFichePage from './GroupesFichePage'
import FicheEtatVideFiltres from './FicheEtatVideFiltres'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { useFicheDerivedData } from '@/hooks/useFicheDerivedData'
import { useFicheStatsRefetch } from '@/hooks/useFicheStatsRefetch'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { isFicheFilterEmpty } from '@/lib/fiches/filterEngine'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { lignesDistinctesEspece, resolveStatsLieu } from '@/lib/fiches/selectors'
import { ficheCanonicalPath } from '@/lib/ficheRoutes'
import { nomFrancaisEspece } from '@/lib/nomVernaculaire'
import { FICHE_KPI_KEY, ficheUnifiedSlots, ficheLowVolumeReadableKeys, ficheGetAdminOrder } from '@/lib/visu/ficheVisibility'
import { EspeceKpiEpingle } from './FicheKpiSurface'
import { FICHE_FILTER_KEYS, type FicheFilterKey } from '@/lib/filterConfig'
import { EMPTY_VISU_CONFIG, type AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import { useAccordeonSections } from '@/hooks/useAccordeonSections'
import SectionTOC from '@/components/navigation/SectionTOC'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import type { DispositifSections } from '@/lib/layoutMonde'
import { AUCUNE_CLE_ECARTEE, ordreAffiche, type AffichageFiche } from '@/hooks/groupesAffiches'
import { useGroupesAffichesDeLaFiche, useModePageFiche } from '@/hooks/useGroupesAffichesFiche'
import { rangsDuDegrade } from '@/lib/charts/degradeDesStatistiques'
import { RangsDegradeProvider } from '@/contexts/RangsDegradeContext'
import { clesAffichees, entreesDuSommaire, segmentsDeLaSurface } from '@/lib/charts/composerAffichage'
import { clesPilotablesDuContexte, clesRendablesFiche, contexteFiche } from '@/lib/visu/sectionDisponibilite'
import BlocObservationsPerimetre from './sections/BlocObservationsPerimetre'
import type { PerimetreEspece } from '@/lib/fiches/perimetreEspece'
import type { ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'
import type { EspeceStatsPayload, EspeceObservationItem, EspeceIdentiteTaxRef, EspeceStatutBdc, EspeceJournalierPoint } from '@/types/fiche-espece'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import type { RegionRef } from '@/lib/especeStatuts'
import type { StatInfoOverride } from '@/lib/statInfoTypes'
import type { ResolvedStatutsConfig } from '@/lib/statutsConfig'
import { TitreBloc } from '@/contexts/NiveauTitreContext'

// NB : plus de skeletons locaux (FilArianeSkeleton/StatsSkeleton) — l'écran de chargement
// BLOQUANT unifié (FicheLoadingScreen) est rendu par le parent FicheEspeceContent AVANT
// le montage de cet explorable, qui n'est donc jamais monté en `loading=true`. Les anciens
// fragments progressifs étaient devenus du code mort.

export interface FicheEspeceExplorableProps {
  cdRef: string
  cdRefNum: number
  loading: boolean
  stats: EspeceStatsPayload | null
  observations: EspeceObservationItem[]
  identite: EspeceIdentiteTaxRef | null
  rangsFil: RangFilItem[]
  nomScientifique: string
  territoires: TerritoiresBreakdownPayload | null
  urlMap?: 'points' | 'mailles'
  /** Journalier (16-1, lazy) — alimente la stat promue `calendarObs` (story 16-7). */
  journalier?: EspeceJournalierPoint[] | null
  /** Statuts de conservation — lignes brutes `v_bdc_status`, consommées par la visu analytique
   * `fiche.statutsDetail` (story `backlog-statuts-s3`). Le badge consolidé `fiche.statutLr` qui
   * les lisait aussi a été retiré le 2026-08-06. */
  statuts: ReadonlyArray<EspeceStatutBdc>
  /** SSR-hint région de référence du tenant — priorité LRR/ZDET (prep-postepic10-7). */
  regionRef?: RegionRef
  /** Story `backlog-statuts-s6` — composition des statuts (masques + liste préférée). */
  statutsConfig?: ResolvedStatutsConfig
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
   * Valeur du PRÉDICAT UNIQUE `ficheKpiEpingle`, calculée par `FicheEspeceContent`. Défaut `false`
   * ⇒ rendu STRICTEMENT identique à l'avant-story (mode `'flux'`, tout le parc existant).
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
   * Périmètre de la fiche (story `backlog-fiche-espece-perimetre-sous-especes`) : calculé par
   * `FicheEspeceCorps` : disponibilité du choix, flux des sous-espèces (pastilles), et surtout
   * `perimetreAffiche`, le périmètre des chiffres À L'ÉCRAN. Absent ⇒ fiche d'avant la story.
   */
  perimetre?: PerimetreFicheEspece
  /**
   * Story `backlog-bandeau-5` (D5-2) : présent si et seulement si la page est rendue dans le
   * bandeau latéral (`bandeauLateralActif`, décidé UNE fois par le contenu de la fiche, qui rend la
   * tête). L'explorable compose alors la page : la tête et ce qui la suit dans le bandeau latéral,
   * les filtres et le sommaire dessous, le flux dans la colonne. Absent : la page d'aujourd'hui.
   */
  bandeauLateral?: { tete: React.ReactNode; sousLaTete?: React.ReactNode }
}

/** Ce que l'explorable sait du périmètre (story `backlog-fiche-espece-perimetre-sous-especes`). */
export interface PerimetreFicheEspece {
  disponible: boolean
  nbSousEspeces: number
  fluxReference: ObservationFiltrableRow[] | null | undefined
  perimetreAffiche: PerimetreEspece
  rafraichissement: boolean
  erreur: boolean
}

const PERIMETRE_ABSENT: PerimetreFicheEspece = {
  disponible: false,
  nbSousEspeces: 0,
  fluxReference: null,
  perimetreAffiche: 'seule',
  rafraichissement: false,
  erreur: false,
}

export default function FicheEspeceExplorable({
  cdRef,
  cdRefNum,
  loading,
  stats,
  observations,
  identite,
  rangsFil,
  nomScientifique,
  territoires,
  urlMap,
  journalier,
  statuts,
  regionRef,
  statutsConfig,
  visuConfig,
  ordreFiche,
  dispositif,
  affichage,
  kpiEpingle = false,
  ficheFilterAxes,
  features,
  orgName,
  statInfoOverrides,
  perimetre = PERIMETRE_ABSENT,
  bandeauLateral,
}: FicheEspeceExplorableProps) {
  const kpiNbObs = stats?.kpi?.nb_obs ?? 0
  // Le nom vernaculaire D'AFFICHAGE — nettoyé UNE fois, ici, à l'entrée du corps de fiche
  // (revue `backlog-titre-fiche-nom-vernaculaire`). `nom_vern` est la liste concaténée
  // TaxRef : brut, il repartait dans l'`aria-label` de la carte, dans le titre plein écran
  // et dans les cartouches d'export PNG — la surface la plus diffusée hors du site — pendant
  // que le H1 affichait « Citron ». Nettoyer au point d'ENTRÉE plutôt qu'aux quatre points de
  // sortie : un futur consommateur de `nomVern` hérite du nom propre sans avoir à le savoir.
  // La donnée brute reste brute côté serveur (`especeServerData.ts`, GPKG) — c'est l'affichage
  // qui se nettoie.
  // backlog-noms-fr-1 (D1-7) : le nom FRANÇAIS de l'espèce, surcharge éditoriale comprise, celui
  // que portent aussi les listes et les suggestions (D-N4).
  const nomVernAffiche = nomFrancaisEspece(cdRefNum, identite?.nom_vern)
  // Story comptage 3 (D3) — matière DISTINCTE de l'espèce (`anMois` de la réponse froide de `/stats`).
  const rowsDistinctes = React.useMemo(() => (stats ? lignesDistinctesEspece(stats) : null), [stats])
  const derived = useFicheDerivedData(territoires, kpiNbObs, rowsDistinctes)
  const { reset, resetGeographic, filters } = useFicheFilters()
  // Story `backlog-fiche-espece-perimetre-sous-especes` (D5, AC13) : filtres des requêtes de DONNÉES
  // indépendantes (carte, re-fetch stats dégradé) : le choix du store, mais au périmètre AFFICHÉ.
  // Pendant le chargement du groupe, la carte ne part pas en avance sur le KPI (jamais d'état mêlé).
  const filtresDonnees = React.useMemo(
    () => ((filters.perimetreEspece ?? 'seule') === perimetre.perimetreAffiche
      ? filters
      : { ...filters, perimetreEspece: perimetre.perimetreAffiche }),
    [filters, perimetre.perimetreAffiche],
  )

  // ─── Re-fetch serveur des surfaces lourdes (story 17-7, Option C ; étendu 18-38, O-B) ──
  // Côté espèce, dégradé = `derived.tooLarge` (matière UNION non servie). Actif ssi dégradé ET la
  // BORNE EFFECTIVE n'est pas nue (`!isFicheFilterEmpty`). Story 18-38 (AC1, O-B) : le gate passe
  // de « ≥1 filtre UTILISATEUR » à « borne effective ≠ nue » → la borne année PAR DÉFAUT admin
  // (« Depuis 2000 ») descend aussi jusqu'au `/stats` statique en dégradé (KPI/annuel cohérents
  // avec la barre, plus de contradiction). VM intacte (prédicat `annee_min` AU SERVING).
  // story `backlog-fiche-espece-filtres-toujours-presents` (D3) : le gate d'opt-in RUNTIME est
  // RETIRÉ du chemin espèce : le filtrage serveur est mesuré rapide (Fait 7) et le protéger
  // derrière un bouton absent de la fiche espèce ne protégeait plus rien. `interactiviteOptIn`
  // reste lu côté taxon supra (chemin non touché par cette story, cf. §Hors périmètre).
  const overrideEnabled = derived.tooLarge && !isFicheFilterEmpty(filters)
  const statsLieu = resolveStatsLieu(filters.geographic, derived.availableTerritoires, filters.typeLieu)
  const statsRefetch = useFicheStatsRefetch<EspeceStatsPayload>({
    endpointStats: `/api/especes/${cdRef}/stats/`,
    filters: filtresDonnees,
    lieu: statsLieu,
    enabled: overrideEnabled,
  })
  const serverOverride = { active: overrideEnabled, stats: statsRefetch.stats }

  /** story 28-3.2 — `revision` du sommaire : le visiteur coche, la grille se re-peuple. */
  const ficheStatsOrder = useFicheStore((s) => s.statsOrder)
  const toggleStat = useFicheStore((s) => s.toggleStat)
  // Correctif D-S37 : le « Tout effacer » de section de l'arbre du bandeau latéral, celui de la page.
  const masquerStats = useFicheStore((s) => s.masquerStats)
  const statsReady = !loading && !!stats?.kpi
  // Données limitées DYNAMIQUE (15-9 garde A.8) pilote la bascule live (report 15-9→15-10a).
  const donneesLimitees = derived.donneesLimitees
  // prep-postEpic15-2 : le cadre titré « Filtres » n'est monté que s'il y a une matière
  // filtrable (miroir de la garde `return null` interne de FicheFiltres) — jamais titré-vide.
  // Story 12-2b : la présence tient compte des axes activés-admin (un axe masqué ne compte
  // pas) — en miroir STRICT de la garde `return null` de FicheFiltres (sinon cadre titré-vide).
  const enabledAxes = ficheFilterAxes ?? [...FICHE_FILTER_KEYS]

  // ─── DOMAINES EFFECTIFS (story `backlog-fiche-espece-filtres-toujours-presents`, D1/D2) ──
  // En régime `tooLarge` (matière UNION absente), les domaines mois/année NE SONT PLUS sourcés
  // de la matière (vide par construction) mais de `/stats`, DÉJÀ chargé pour le KPI. Hors régime
  // `tooLarge`, `derived.tooLarge` est faux → repli BYTE-IDENTIQUE aux dérivations actuelles
  // (AC6, non-régression stricte sur les 2 600+ autres espèces).
  //
  // ⛔ Miroir DÉLIBÉRÉMENT PARTIEL de `monthsEff`/`yearsEff` du taxon supra (opt-in #5,
  // `FicheTaxonSupraExplorable.tsx`) : le taxon supra retombe sur 1–12 statique d'emblée (aucun
  // pheno alternatif à ce niveau d'agrégation) ; ici `stats.pheno` porte les VRAIS mois observés
  // (Fait 9), la story demande de les préférer, 1–12 n'étant qu'un filet si `pheno` est lui-même
  // vide. À l'état stable, ce cas n'arrive jamais pour un taxon `tooLarge` (≥100 000 obs ne
  // peuvent pas avoir zéro mois renseigné) ; il EST atteint transitoirement, un `stats`
  // fraîchement monté avant hydratation complète peut y passer un instant (flash 1–12 → domaine
  // réel dès la réponse, non testé isolément mais sans conséquence : `filtresPresents` reste
  // vrai dans les deux cas grâce à `lieuIndisponible`).
  const monthsEff = React.useMemo(() => {
    if (!derived.tooLarge) return derived.availableMonths
    const moisObserves = Array.from(
      new Set((stats?.pheno ?? []).filter((p) => p.nb_obs > 0).map((p) => p.mois_obs)),
    ).sort((a, b) => a - b)
    return moisObserves.length > 0 ? moisObserves : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  }, [derived.tooLarge, derived.availableMonths, stats])
  const yearsEff = React.useMemo(() => {
    if (!derived.tooLarge) return derived.availableYears
    const lo = stats?.kpi?.an_min
    const hi = stats?.kpi?.an_max
    return typeof lo === 'number' && typeof hi === 'number' && hi >= lo ? [lo, hi] : []
  }, [derived.tooLarge, derived.availableYears, stats])

  // ─── LIEU (D4), l'unique axe réellement adossé au découpage `/territoires` : en `tooLarge`,
  // aucun domaine de secours n'existe (§Ce que cette story ne fait PAS), le contrôle est donc
  // GRISÉ + expliqué (jamais masqué), miroir du `lieuIndisponible` posé côté taxon supra par
  // opt-in #5, SANS le gate d'opt-in (D3 : aucun bouton côté espèce).
  const lieuIndisponible = derived.tooLarge && enabledAxes.includes('lieu')

  // D1, le cadre ne disparaît plus JAMAIS en régime `tooLarge` : `lieuIndisponible` (toujours
  // vrai dès lors que l'axe lieu est activé-admin) garantit la présence même quand `monthsEff`/
  // `yearsEff` seraient tous deux vides (filet ci-dessus, cas non observé en pratique).
  const filtresPresents = statsReady && (
    (enabledAxes.includes('lieu') && derived.hasTerritoires) ||
    lieuIndisponible ||
    (enabledAxes.includes('mois') && monthsEff.length > 0) ||
    (enabledAxes.includes('annee') && yearsEff.length > 0)
  )

  // ─── FILTERABLE (revue de code, AC1) ────────────────────────────────────────────────────
  // `filterable` gouverne le CHROME mobile/tablette dans `FicheFiltres` (`gabaritEnFeuille`,
  // feuille plein écran vs barre inline) — PAS la présence du cadre (`filtresPresents`
  // ci-dessus, qui inclut `lieuIndisponible` pour ne jamais évaporer, D1).
  //
  // Hors régime `tooLarge` : `derived.hasTerritoires`, INCHANGÉ (AC2/AC6, byte-identique).
  //
  // En régime `tooLarge` : `derived.hasTerritoires` est structurellement `false` (Fait 1,
  // `/territoires` renvoie `rows: []`), donc l'ancienne formule `hasTerritoires && !tooLarge`
  // valait toujours `false` — une espèce `tooLarge` n'était JAMAIS filtrable, le cadre entier
  // disparaissait (D1 d'avant cette story). Ce n'est plus vrai (D3, Fait 7) : mois/année
  // filtrent réellement en régime `tooLarge`. Garder l'ancienne formule aurait ouvert la barre
  // inline (chrome dégradé) sur les 12 fiches vedettes visées par la story, sur mobile/tablette,
  // alors que les 2 600+ autres espèces ouvrent la feuille plein écran — exactement le chrome
  // divergent qu'AC1 interdit. Le lieu n'entre pas dans ce calcul (toujours indisponible ici) :
  // `lieuIndisponible` n'est de toute façon PAS un axe filtrable, seulement une présence
  // honnête (D1/D4).
  const filterable = derived.tooLarge
    ? (enabledAxes.includes('mois') && monthsEff.length > 0) ||
      (enabledAxes.includes('annee') && yearsEff.length > 0)
    : derived.hasTerritoires

  // FLUX UNIFIÉ résolu une seule fois (admin-aware) — sert au rendu ET au groupage du duo
  // « En quelques mots » (16-10) : les 2 clés demi-écran présentes dans les slots résolus.
  const slots = React.useMemo(
    () => ficheUnifiedSlots('espece', visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche, null, kpiEpingle),
    [visuConfig, ordreFiche, kpiEpingle],
  )
  /**
   * Story `backlog-sommaire-13a` (AC1, AC15) : LE booléen du mode page (celui du noyau, verrou et
   * aperçu compris), et les éditoriaux que le noyau range à leur place dans les groupes.
   */
  const modePage = useModePageFiche(affichage)
  const editoriauxPage = React.useMemo(() => slots.flatMap((s) => (s.kind === 'editorial' ? [s.key] : [])), [slots])

  /**
   * CATALOGUE des sections pour le sommaire (story 28-3.2, D4) — ce que la fiche PEUT rendre,
   * ÉDITORIAUX COMPRIS. ⛔ Jamais la visibilité courante : le sommaire changerait de longueur à
   * chaque clic, et l'entrée grisée — le seul indice qu’une section EXISTE et
   * qu’elle est vide — disparaîtrait exactement quand elle sert.
   */
  const catalogueSections = React.useMemo(
    () => ficheGetAdminOrder('espece', visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche, null),
    [visuConfig, ordreFiche],
  )
  /**
   * **LA SORTIE UNIQUE** de cette fiche (story `backlog-sommaire-12`, AC2) : les segments du layout
   * que le catalogue peut peupler, disponibles dans ce contexte (story 7), calculés UNE fois et lus
   * par le sommaire ET par le chipset. Puis les entrées du sommaire : ce que la fiche montre de chaque
   * section (pastille et état des pilules, même source ; rien d'analytique tant que la grille n'est
   * pas rendue) et ses pilules (ce que le visiteur peut piloter, le nom de la case du chipset).
   */
  const { segmentsSurface, entreesSommaire, pilotablesPage, allumeesPage } = React.useMemo(() => {
    const ctx = contexteFiche('espece', null)
    const visu = visuConfig ?? EMPTY_VISU_CONFIG
    const disponibilite = ctx && { ctx, rendables: clesRendablesFiche(ctx, visu, kpiEpingle) }
    const segments = segmentsDeLaSurface<string>(dispositif.blocs, new Set(catalogueSections), disponibilite)
    const ecartees = new Set<string>()
    if (kpiEpingle) ecartees.add(FICHE_KPI_KEY)
    // Grille non rendue (chargement, données limitées, filtre sans observation) : rien à piloter, sinon la
    // pilule bascule le store sans que la page change et affiche l'inverse de l'état au clic suivant.
    const grilleRendue = statsReady && !donneesLimitees && !derived.filtreSansObservation
    const pilotables = ctx && grilleRendue ? clesPilotablesDuContexte(ctx, visu, ordreFiche, kpiEpingle).filter((k) => !ecartees.has(k)) : []
    // Story `backlog-sommaire-13a` (AC6, AC11) : les pilules de la page ont la même source que celles
    // du sommaire (ce que la fiche montre, ce que le visiteur peut piloter).
    const allumees = clesAffichees({
      statsOrder: ficheStatsOrder,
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
  }, [dispositif.blocs, catalogueSections, visuConfig, kpiEpingle, ordreFiche, ficheStatsOrder, statsReady, donneesLimitees, derived.filtreSansObservation, editoriauxPage])
  /**
   * Story `backlog-sommaire-17` (D17-2) : le rang du dégradé de chaque statistique affichée, UNE fois,
   * sur la liste des cases cochées du chipset (ordre affiché, clés pilotables ; le chipset de
   * l'espèce n'écarte aucune clé). Lu par les pilules du sommaire, du menu, du bandeau latéral et de
   * la page, comme la case par `rangsDuDegrade` : une même statistique, une même couleur.
   */
  const { groupes: groupesDuChipset } = useGroupesAffichesDeLaFiche(affichage, AUCUNE_CLE_ECARTEE)
  const rangsDegrade = React.useMemo(
    () => rangsDuDegrade(ordreAffiche(groupesDuChipset).filter((k) => pilotablesPage.has(k))),
    [groupesDuChipset, pilotablesPage],
  )
  /** Ce qui fait apparaître ou disparaître une ancre — voir le commentaire au point de montage. */
  const revisionSections = `${ficheStatsOrder.join('|')}~${statsReady}~${donneesLimitees}`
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
    cle: `espece/${cdRef}`,
  })
  // Règle 3 : la pilule d'une statistique rangée dans une section fermée ouvre la section.
  const basculerDepuisSommaire = accordeon.envelopperBascule(toggleStat, (cle) => ficheStatsOrder.includes(cle))

  const duoKeys = slots
    .filter((s): s is { kind: 'editorial'; key: string } =>
      s.kind === 'editorial' &&
      (s.key === KEY_REPARTITION_MONDE || s.key === KEY_GALERIE_PHOTOS),
    )
    .map((s) => s.key)
  // Le duo est rendu UNE fois, à la position de sa 1ʳᵉ clé présente (l'autre rend null).
  const duoAnchor = duoKeys[0]

  // FAMILLE ÉDITORIALE : blocs hors chipset, hors `visibleStats`/`statsOrder` — un `toggleStat`
  // accidentel ne peut PAS les toucher (séparation structurelle). Chaque bloc est positionné
  // INDIVIDUELLEMENT dans le flux unifié (fix 12-6 : ordre admin inter-familles respecté).

  function renderEditorial(key: string): React.ReactNode {
    switch (key) {
      // Capsule « Le saviez-vous » (story v3-s1) — DÉPLACÉE ici depuis FicheEspeceContent :
      // entrée `fiche.capsule` (kind:editorial) rendue dans le flux unifié, réordonnable/masquable
      // par surface. Dégrade en `null` (aucune coquille vide) si la route renvoie `{ faits: [] }`.
      case 'fiche.capsule':
        return <CapsuleSavoirBloc endpoint={`/api/especes/${cdRef}/fait/`} />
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
            <FilArianeTaxonomique
              rangs={rangsFil}
              genre={identite?.genre}
              rangCourant="espece"
              // ⭐ S3/D6 — la provenance écrite est la page COURANTE, jamais un
              // `?from=` hérité : chaque retour défait exactement le dernier saut.
              fromHref={ficheCanonicalPath('espece', cdRef)}
            />
          </section>
        )
      case 'fiche.apropos':
        return Number.isFinite(cdRefNum) ? (
          <DashboardErrorBoundary statKey="ficheEspece.apropos">
            <TaxonAPropos rang="espece" cdRef={cdRefNum} nom={nomScientifique} />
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
            target={{ kind: 'espece', cdRef: cdRefNum }}
            nomScientifique={nomScientifique}
            // backlog-noms-fr-4 : la galerie dit « Photo de Citron », plus le binôme seul.
            nomVern={identite?.nom_vern ?? null}
            slotKeys={duoKeys}
          />
        ) : null
      default:
        return null
    }
  }

  // CROCHET « lisible à faible volume » (story 18-1) — clés à GARDER dans le fallback
  // données limitées, dérivées du flag DÉCLARATIF `lowVolumeReadable` du registre (admin-aware).
  // Pas de `if (carte)` en dur : le fallback itère sur cette liste. La finition par-représentation
  // (Phase 4 du cadrage Epic 18) généralise ce crochet sans le réécrire.
  const lowVolumeKeys = React.useMemo(
    () => ficheLowVolumeReadableKeys('espece', visuConfig),
    [visuConfig],
  )

  // Rend UNE représentation « lisible à faible volume » par sa clé (story 18-1). Aujourd'hui
  // seule `fiche.map` est flaggée ; ajouter une autre représentation = poser le flag + un `case`.
  function renderLowVolumeReadable(key: string): React.ReactNode {
    switch (key) {
      case 'fiche.map':
        return (
          <EspeceCarteOccurrenceSection
            key={key}
            cdRef={cdRefNum}
            nomVern={nomVernAffiche}
            lbNom={identite?.lb_nom ?? ''}
            nbObs={stats!.kpi.nb_obs}
            nbCommunes={stats!.kpi.nb_communes}
            urlMap={urlMap}
            filters={filtresDonnees}
          />
        )
      default:
        return null
    }
  }

  /**
   * Le bandeau KPI ÉPINGLÉ, rendu AU-DESSUS des cadres Filtres et Statistiques (AC2).
   *
   * ⚠️ **L'ordre du DOM EST l'ordre de lecture** (AC10, décision 8) : ce nœud est réellement
   * émis avant `renderControls()` dans le JSX de sortie — jamais remonté visuellement par
   * `order` CSS, `position: absolute` ou une marge négative. Un visiteur au clavier ou au
   * lecteur d'écran doit rencontrer les chiffres au même moment qu'un visiteur voyant ; c'est
   * le corollaire a11y de la demande, et le seul qui se perde en silence.
   *
   * ⚠️ **Rendu MÊME sous « données limitées »** (AC9, décision 6) : le bandeau vit hors de la
   * grille, et sur une espèce rare « 3 observations, 2 communes, 2019 » est précisément
   * l'information la plus utile de la page (même esprit que le crochet `lowVolumeReadable` de
   * 18-1). En mode `'flux'`, comportement INCHANGÉ : le KPI disparaît avec la grille.
   *
   * `null` si le prédicat est faux (mode `'flux'`, OU KPI masqué par l'admin / hors fenêtre de
   * rang — AC8 : rien n'est peint, ni bandeau, ni conteneur vide, ni marge résiduelle) ou si les
   * stats ne sont pas encore là (jamais un cadre à zéro).
   *
   * ⛔ **Le composant est MONTÉ, la valeur n'est PAS calculée ici** — c'est ce montage
   * conditionnel qui garantit qu'en mode `'flux'` (tout le parc) cet explorable ne s'abonne à
   * AUCUNE slice du store pour le KPI et ne paie AUCUN scan `O(n)` : un appel de hook au niveau
   * de l'explorable, même gaté par `enabled`, l'y abonnerait quand même. Cf. le ⛔ de
   * `FicheKpiSurface.tsx`. C'est aussi ce qui rend `stats!` sûr, sans payload vide castré.
   */
  function renderKpiEpingle(): React.ReactNode {
    if (!kpiEpingle || !statsReady) return null
    return (
      <EspeceKpiEpingle
        stats={stats!}
        filterable={filterable}
        serverStats={overrideEnabled ? statsRefetch.stats : null}
        dansLeBandeauLateral={!!bandeauLateral}
      />
    )
  }

  // MENUS DE CONTRÔLE ÉPINGLÉS EN TÊTE (story 18-14, décision PO 2026-06-20) — cadre Filtres +
  // chipset « Statistiques » s'affichent TOUJOURS sous le titre, AVANT le contenu (graphes +
  // éditoriaux entrelacés dans l'ordre admin). Chipset montré en régime normal seul.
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
    context: 'espece' as const,
    taxoControlMounted: false,
    filterable,
    lieuIndisponible,
    nbSousEspeces: perimetre.nbSousEspeces,
  }
  function renderControls(): React.ReactNode {
    return (
      <>
        {/* LE MENU DE LA PAGE, sous 1024 px (story backlog-bandeau-3, D-S21) : la barre collante à la
            place du cadre « Filtres », et le menu plein écran (filtres, sommaire). Le hook du
            bandeau n'est monté que menu ouvert (compteurs et pied, `FicheFeuillePied`). */}
        <MenuPage
          type="Espèce"
          nom={nomVernAffiche ?? identite?.lb_nom ?? ''}
          compteurs={
            statsReady ? (
              <EspeceCompteursMenu stats={stats!} filterable={filterable} serverStats={overrideEnabled ? statsRefetch.stats : null} />
            ) : undefined
          }
          nbFiltres={etatFiltres.nb}
          onEffacer={etatFiltres.effacable ? reset : undefined}
          revision={revisionSections}
          blocs={statsReady && filtresPresents ? <FicheFiltres {...propsFiltres} rendu="menu" /> : undefined}
          sommaire={{ dispositif, sections: entreesSommaire, onBasculer: basculerDepuisSommaire, accordeon }}
          pied={(fermer) =>
            statsReady ? (
              <EspeceFeuillePied
                stats={stats!}
                filterable={filterable}
                serverStats={overrideEnabled ? statsRefetch.stats : null}
                onClose={fermer}
                onClearAll={etatFiltres.effacable ? reset : undefined}
                variante="menu"
              />
            ) : (
              <FilterSheetFooter variante="menu" onClose={fermer} />
            )
          }
        />
        {/* Zone filtres — cadre titré « Filtres », collapsé tant qu'il n'y a rien de filtrable.
            Sous 1024 px, masquée : le menu de la page la porte (backlog-bandeau-3, D3-9). En
            bandeau latéral, absente : le résumé du bandeau la remplace (backlog-bandeau-5). */}
        {!bandeauLateral && (
        <FicheZoneFiltres present={filtresPresents} dansMenuSousLarge>
          {statsReady && (
            <FicheFiltres
              {...propsFiltres}
              onEtatFiltres={setEtatFiltres}
              /* story 28-3.3 (D8 corrigé par F19) — RENDER PROP : le pied porte le hook du
                 bandeau (`useEspeceKpiValues`) et n'est donc monté QUE panneau ouvert. Le
                 calculer ici abonnerait cet explorable aux slices du store et lui ferait payer
                 un scan `O(n)` sur tout le parc — exactement ce que le ⛔ de `renderKpiEpingle`
                 ci-dessus interdit, pour la même raison. */
              piedFeuille={({ onClose, onClearAll }) => (
                <EspeceFeuillePied
                  stats={stats!}
                  filterable={filterable}
                  serverStats={overrideEnabled ? statsRefetch.stats : null}
                  onClose={onClose}
                  onClearAll={onClearAll}
                />
              )}
            />
          )}
        </FicheZoneFiltres>
        )}
        {/* Story `backlog-sommaire-13a` (AC2) : en mode page, plus d'encart « Statistiques » (ni carte
            ni feuille) : chaque groupe du flux porte ses pilules et son « Tout effacer ». */}
        {showStatsMenu && !modePage && <FicheStatsToggle context="espece" visuConfig={visuConfig} ordreFiche={ordreFiche} dispositif={dispositif} affichage={affichage} segments={segmentsSurface} kpiEpingle={kpiEpingle} />}
      </>
    )
  }

  /**
   * Le binding de la fiche espèce, monté UNE fois (story `backlog-sommaire-13a`, AC14) : sans
   * `children`, il rend la grille historique ; avec, il fournit le rendu au flux par groupes.
   * Requiert `statsReady` (`stats!`).
   */
  function bindingEspece(children?: React.ReactNode, actif?: boolean): React.ReactNode {
    return (
      <FicheCrossFilterBinding
        kpiEpingle={kpiEpingle}
        stats={stats!}
        filterable={filterable}
        cdRefNum={cdRefNum}
        nomVern={nomVernAffiche}
        lbNom={identite?.lb_nom ?? ''}
        urlMap={urlMap}
        statuts={statuts}
        regionRef={regionRef}
        statutsConfig={statutsConfig}
        features={features}
        orgName={orgName}
        journalier={journalier}
        serverOverride={serverOverride}
        statInfoOverrides={statInfoOverrides}
        perimetreAffiche={perimetre.perimetreAffiche}
        nbSousEspeces={perimetre.nbSousEspeces}
        affichage={affichage}
        actif={actif}
      >
        {children}
      </FicheCrossFilterBinding>
    )
  }

  /**
   * Le flux en mode « titres dans la page » (story `backlog-sommaire-13a`, AC2, AC14, AC15) : les
   * groupes du noyau, éditoriaux à leur rang, sans encart ni région analytique. Le binding enveloppe
   * le flux dans tous les états où les stats existent (inerte hors grille rendue) : un filtre qui vide
   * le résultat ne remonte ni les éditoriaux ni les en-têtes. Le repli de la grille passe une fois, à
   * la place de la première section analytique (`GroupesFichePage`, story `backlog-sommaire-13b`, AC10).
   */
  function renderFluxPage(): React.ReactNode {
    const grilleRendue = statsReady && !derived.filtreSansObservation && !donneesLimitees
    const repli = !statsReady ? null : derived.filtreSansObservation ? (
      <FicheZoneStats>
        <FicheEtatVideFiltres
          nom={nomScientifique}
          nomFrancais={nomVernAffiche}
          sortie={derived.sortieEtatVide}
          availableTerritoires={derived.availableTerritoires}
        />
      </FicheZoneStats>
    ) : donneesLimitees ? (
      <FicheZoneStats>
        <div className="space-y-4">
          {lowVolumeKeys.map((key) => renderLowVolumeReadable(key))}
          <DonneesLimitees
            nomScientifique={nomScientifique}
            nomFrancais={nomVernAffiche}
            nbObs={stats!.kpi.nb_obs}
            observations={observations}
            carteAffichee={lowVolumeKeys.includes('fiche.map')}
          />
        </div>
      </FicheZoneStats>
    ) : null
    const flux = (
      <GroupesFichePage
        affichage={affichage}
        editoriaux={editoriauxPage}
        pilotables={pilotablesPage}
        allumees={allumeesPage}
        rendreHorsGrille={renderEditorial}
        repli={repli}
        accordeon={accordeon}
        onRetirerFiltres={etatFiltres.effacable ? reset : undefined}
      />
    )
    return statsReady ? bindingEspece(flux, grilleRendue) : flux
  }

  // GRILLE DE GRAPHES INSÉCABLE (slot `analytics` du flux unifié) — rendu piloté par `statsOrder`
  // (CS1 cross-filtering préservé), positionné dans le flux à la 1ʳᵉ clé analytique de l'ordre
  // admin (un éditorial placé avant passe au-dessus). Filtres + chipset rendus à part (épinglés).
  // Le fallback DonneesLimitees / FicheEtatVide remplace SEULEMENT cette grille (AC6).
  function renderAnalytics(): React.ReactNode {
    return (
      <>
        <FicheZoneStats>
          {/* statsReady reste le garde-fou de présence des stats (null-safety des `stats!`
              ci-dessous) ; la branche non-prête ne rend plus de skeleton (loading bloqué
              en amont par le parent), juste rien. */}
          {!statsReady ? null : derived.filtreSansObservation ? (
            // Filtre à 0 observation → phrase éditoriale + sortie (AC4/D4). 1 à 4 : la grille.
            // Story `backlog-filtres-especes-11-heritage-fiche` (AC7) : la cause est nommée, une
            // sortie par filtre posé.
            <FicheEtatVideFiltres
              nom={nomScientifique}
              nomFrancais={nomVernAffiche}
              sortie={derived.sortieEtatVide}
              availableTerritoires={derived.availableTerritoires}
            />
          ) : donneesLimitees ? (
            // Espèce globalement rare (non filtrée) → fallback Epic 9/10 + représentations
            // « lisibles à faible volume » (story 18-1). La carte rend ses quelques points
            // AU-DESSUS du fallback (info la plus précieuse d'une espèce rare) ; le reste du
            // fallback (texte + table d'observations) est inchangé. Charts toujours masqués.
            <div className="space-y-4">
              {lowVolumeKeys.map((key) => renderLowVolumeReadable(key))}
              <DonneesLimitees
                nomScientifique={nomScientifique}
                nomFrancais={nomVernAffiche}
                nbObs={stats!.kpi.nb_obs}
                observations={observations}
                carteAffichee={lowVolumeKeys.includes('fiche.map')}
              />
            </div>
          ) : (
            // Story 18-14 : bandeau mode-exploration + chipset remontés dans `renderControls`
            // (épinglés en tête) ; ce bloc ne porte plus QUE la grille de graphes.
            <section
              data-section-key="stats"
              className="flex flex-col gap-4"
              aria-label="Section Stats relations"
            >
              {/* Titre a11y de la zone analytique (le libellé visuel vit dans le chipset). */}
              <h2 className="sr-only">Statistiques</h2>
              {bindingEspece()}
            </section>
          )}
        </FicheZoneStats>
      </>
    )
  }

  // FLUX UNIFIÉ (story 18-14) — MENUS de contrôle (cadre Filtres + chipset) ÉPINGLÉS en tête,
  // PUIS le contenu : graphes (slot `analytics`) + éditoriaux ENTRELACÉS selon l'ordre admin
  // (`ordreFiche`, le monde `espece` de `layout_config` aplati). Un éditorial placé avant la 1ʳᵉ stat passe au-dessus de la grille.
  // Défaut INV-E = ordre du registre. `fiche.especes` n'apparaît jamais sur espèce (taxon-only).
  // Story `backlog-mobile-4-rythme-vertical-fiches` (D3) : l'écart entre blocs appartient à CE
  // conteneur (`gap-espace-cadre`), jamais à la marge d'un bloc. Un `display:none` ne reçoit pas
  // de `gap` : les slots muets (`empty:hidden`) ne laissent aucun blanc, ni entre deux blocs ni
  // en pied de flux.
  // Story `backlog-bandeau-5` (D5-4, D5-5) : en bandeau latéral, le KPI épinglé suit la tête, puis le
  // résumé des filtres (la MÊME `FicheFiltres` que le menu, qui publie le compte) et le sommaire.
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
      {/* Story `backlog-kpi-placement-2-rendu-fiche` (AC2/AC10) — le bandeau KPI épinglé précède
          RÉELLEMENT les cadres Filtres et Statistiques dans le DOM. Il n'est PAS un `kind` de slot :
          le flux de slots porte l'ORDRE ÉDITORIAL réglé par l'admin, l'épinglage est une POSITION
          STRUCTURELLE qui échappe à cet ordre par construction (décision 2). Les mélanger rouvrirait
          « que se passe-t-il si l'admin met un éditorial avant le KPI épinglé ? », question sans
          bonne réponse. Rend `null` en mode `'flux'` — tout le parc existant. */}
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
      {/* Story `backlog-fiche-espece-perimetre-sous-especes` (D6), bloc « Observations » : le choix
          « Espèce seule / avec ses sous-espèces » et ce que pèse chacune. HORS registre et hors
          chipset (non masquable), rendu SEULEMENT sur une espèce qui a au moins une sous-espèce
          observée : ailleurs, rien (aucune coquille, DOM de la fiche inchangé, AC3). */}
      {perimetre.disponible && Number.isFinite(cdRefNum) && (
        <BlocObservationsPerimetre
          cdRef={cdRefNum}
          fromHref={ficheCanonicalPath('espece', cdRef)}
          nbSousEspeces={perimetre.nbSousEspeces}
          fluxReference={perimetre.fluxReference}
          lieu={statsLieu}
          rafraichissement={perimetre.rafraichissement}
          erreur={perimetre.erreur}
        />
      )}
      {modePage ? renderFluxPage() : slots.map((slot) => {
        if (slot.kind === 'analytics') {
          return <React.Fragment key="analytics">{renderAnalytics()}</React.Fragment>
        }
        if (slot.kind === 'editorial') {
          // Story 28-3.0 (A6/D7) — ancre de section des blocs éditoriaux. Le wrapper est
          // CONDITIONNEL : `renderEditorial` rend légitimement `null` (la clé non-ancre du duo
          // « En quelques mots », `fiche.apropos` sans `cd_ref` fini), et un `<div>` inconditionnel
          // déposerait dans cette pile un nœud vide qui recevrait un écart plein, visible, sur des
          // fiches réelles. `?? undefined` ⇒ React n'émet AUCUN attribut (jamais `?? ''`).
          //
          // ⚠️ `empty:hidden` — le test `node ?` porte sur l'ÉLÉMENT RENDU, pas sur ce qu'il
          // PEINT, et trois composants réels sortent en `null` DEPUIS L'INTÉRIEUR d'un élément
          // truthy : `CapsuleSavoir` quand la route `/fait` répond `{faits: []}` (tenant non
          // seedé, fallback gracieux documenté), `TaxonAPropos` sans paragraphe ni date géo, et
          // le duo « En quelques mots » sans aucune de ses deux moitiés. Sans cette classe, chaque
          // slot muet recevrait un écart de la pile : jusqu'à trois écarts de blanc sur un tenant
          // non enrichi, c'est-à-dire exactement la régression que D11 interdit.
          //
          // ✅ **Le blanc déplacé de `28-3.0-E` est fermé** (story `backlog-mobile-4-rythme-
          // vertical-fiches`, D3). Sous `space-y-*` (Tailwind 4 : `:where(& > :not(:last-child))`,
          // structurel, aveugle à `display:none`), un ou plusieurs DERNIERS slots repliés
          // laissaient 24 px en pied de flux. La pile est désormais un `flex` + `gap` : un
          // élément `display:none` n'est pas un item flex et ne reçoit aucun écart, où qu'il soit.
          const node = renderEditorial(slot.key)
          return node ? (
            <div key={slot.key} className="empty:hidden" data-section={dispositif.sectionDe.get(slot.key)}>
              {node}
            </div>
          ) : null
        }
        return null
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
