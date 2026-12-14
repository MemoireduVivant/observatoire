// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * SURFACE UNIQUE du bandeau de chiffres clés de la fiche — valeur ET markup
 * (story `backlog-kpi-placement-2-rendu-fiche`).
 *
 * ⚠️ **Pourquoi ce module existe.** Le KPI a désormais DEUX sites de rendu possibles, décidés
 * par `kpi_placement.fiche` : dans la grille (mode `'flux'`, statu quo — rendu par le `switch(key)`
 * du binding de rang) ou ÉPINGLÉ sous le titre (mode `'entete'` — rendu par l'explorable, hors de
 * la grille et donc hors du binding). Les deux sites sont MUTUELLEMENT EXCLUSIFS (le prédicat
 * `ficheKpiEpingle` tranche), mais ils doivent afficher **exactement les mêmes chiffres, dans
 * exactement le même markup**. D'où :
 *   - un HOOK de valeur par surface (`useEspeceKpiValues` / `useTaxonKpiValues`) — la re-dérivation
 *     client (lieu / mois / année / axes grain-ligne) et l'override serveur 17-7 vivent ICI, une
 *     seule fois ;
 *   - un COMPOSANT de rendu par surface (`EspeceKpiSurface` / `TaxonKpiSurface`) — un seul JSX,
 *     donc AC11 (« aucun changement de `role`, de niveau de titre ni de libellé a11y entre les deux
 *     modes : c'est le même organe, à un autre endroit ») tenu PAR CONSTRUCTION, pas par vigilance.
 *     ⚠️ Écart borné (story `backlog-bandeau-8`, D8-12, décision D-S36) : dans le bandeau latéral, à
 *     partir de 1024 px, le KPI épinglé se lit en quatre chiffres compacts, chaque cellule un bouton
 *     d'infobulle nommé par une phrase. Sous 1024 px, même organe, même DOM visible qu'en flux.
 *
 * ⛔ **Ne JAMAIS recopier ces calculs au site d'épinglage.** Deux implémentations de la même
 * valeur divergeraient en silence : le bandeau épinglé afficherait d'autres chiffres que le
 * bandeau en flux, sur le même tenant, sans qu'aucun test ne rougisse.
 *
 * ⚠️ `enabled` n'est PAS une coquetterie, côté BINDING : la carte KPI est gatée hors du
 * `statsOrder` rendu en mode `'entete'`, mais le binding appelle quand même le hook (règle des
 * hooks React). Sans ce gate, le taxon paierait DEUX fois `redriveSurface` sur la matière
 * grain-ligne (jusqu'à ~10 k lignes) à chaque changement de filtre. `false` ⇒ la valeur serveur
 * VERBATIM, jamais un calcul.
 *
 * ⛔ **`enabled` ne suffit PAS côté EXPLORABLE, et c'est pour ça que les deux `*KpiEpingle`
 * existent** (relevé en revue adverse le 2026-09-02, avant livraison). Le gate ne court-circuite
 * que le `useMemo` : les `useFicheStore((s) => s.rows / s.obsFiltrables / s.statutsParEspece)` et
 * les scans `some(…)` s'exécutent AVANT lui, à chaque render. Appeler le hook inconditionnellement
 * depuis l'explorable ABONNAIT donc l'explorable ENTIER (fil d'Ariane, éditoriaux, table espèces,
 * carte) à des slices auxquelles il ne s'abonnait pas avant la story — sur la surface taxon supra,
 * qui est précisément le mur de rendu client connu du projet, et en mode `'flux'`, c'est-à-dire
 * pour TOUT LE PARC. Le composant monté CONDITIONNELLEMENT referme les deux : hors mode
 * `'entete'`, plus un seul abonnement, plus un seul scan. Ne pas « simplifier » en rappelant le
 * hook depuis l'explorable ; l'écart ne ferait rougir aucun test.
 */

import React, { useMemo } from 'react'
import EspeceKpiCards, { TaxonKpiCards } from './sections/EspeceKpiCards'
import FicheChipBadge from './FicheChipBadge'
import LectureSeulePill from './sections/LectureSeulePill'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import ProvenanceLigne from '@/components/ProvenanceLigne'
import { useProvenance } from '@/components/ProvenanceProvider'
import { useMarquePerf } from '@/hooks/useMarquePerf'
import { MARQUE_PREMIER_CONTENU } from '@/lib/perfMarks'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { totalSiPart } from '@/lib/fiches/kpiPart'
import {
  deriveKpiFromRows,
  deriveTaxonKpiFromRows,
  ficheTaxoAccessor,
  ficheGroupeAccessor,
  lignesDistinctesEspece,
  makeStatutAccessors,
} from '@/lib/fiches/selectors'
import { isGrainSkipped } from '@/lib/fiches/redriveEngine'
import { isFicheFilterUserEmpty } from '@/lib/fiches/filterEngine'
import { pilulesEtat, type EtatPilule } from '@/lib/fiches/pilulesEtat'
import type { FicheGrainPredicateOpts } from '@/lib/fiches/selectors'
import type { EspeceStatsPayload, EspeceStatsKpi } from '@/types/fiche-espece'
import type { TaxonStatsPayload, TaxonStatsKpi } from '@/types/fiche-taxon'
import type { ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'
import type { TaxonRangSupra } from '@/lib/taxonRang'

/** `true` si un axe est contraint (non null ET pas un tableau vide) — miroir des deux bindings. */
function axisHasValue(v: string | number | (string | number)[] | null | undefined): boolean {
  return v != null && (!Array.isArray(v) || v.length > 0)
}

/* ───────────────────────────── ESPÈCE ───────────────────────────── */

export interface UseEspeceKpiValuesInput {
  stats: EspeceStatsPayload
  /** `false` quand la matière territoriale est absente/tooLarge ⇒ aucune re-dérivation client. */
  filterable: boolean
  /** Payload re-fetché serveur DÉJÀ FILTRÉ (story 17-7) — prime sur le client quand présent. */
  serverStats?: EspeceStatsPayload | null
  /** `false` ⇒ court-circuit : valeur serveur verbatim, aucun calcul (cf. en-tête). */
  enabled?: boolean
}

/**
 * KPI ESPÈCE re-dérivé client (prep-postepic16-6, AC1) — intersection de TOUS les axes
 * (lieu + mois + borne année + set année). On ne re-dérive QUE quand un axe est posé : à l'état
 * non filtré on sert le KPI serveur VERBATIM. Déplacé ici DEPUIS `FicheCrossFilterBinding`, à
 * l'identique (aucun changement de sémantique).
 */
export function useEspeceKpiValues({
  stats,
  filterable,
  serverStats = null,
  enabled = true,
}: UseEspeceKpiValuesInput): EspeceStatsKpi {
  const rows = useFicheStore((s) => s.rows)
  const { filters } = useFicheFilters()
  // Story comptage 3 (D3) — la matière DISTINCTE de l'espèce est `anMois` de la réponse FROIDE de
  // `/stats` (chargée à l'ouverture, URL nue ; le re-fetch filtré vit dans `serverStats`, jamais ici).
  const distinct = useMemo(() => lignesDistinctesEspece(stats), [stats])
  // Story 18-29 (P16) — année de référence injectée au niveau React (jamais dans un sélecteur pur).
  const currentYear = new Date().getFullYear()
  const hasCurrentYearRows = rows.some((r) => r.an_obs >= currentYear)
  const excludeIncompleteActive = filters.excludeIncompleteYear === true && hasCurrentYearRows
  const anneeActive = filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
  const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0

  const kpiData = useMemo(() => {
    if (!enabled) return stats.kpi
    // story 18-29 — `excludeIncompleteActive` fait partie des déclencheurs : au défaut (flag
    // décoché + obs de l'année en cours présentes) le KPI re-dérive pour EXCLURE l'année en cours,
    // par cohérence avec les charts qui l'excluent.
    const anyAxis =
      filters.geographic !== null ||
      filters.temporal !== null ||
      anneeActive ||
      anneeSetActive ||
      excludeIncompleteActive
    return filterable && anyAxis ? deriveKpiFromRows(rows, filters, currentYear, distinct) : stats.kpi
  }, [enabled, filterable, filters, anneeActive, anneeSetActive, excludeIncompleteActive, rows, stats.kpi, currentYear, distinct])

  // Override SERVEUR (17-7) — en dégradé + filtré, le KPI re-fetché filtré PRIME sur la
  // re-dérivation client (impossible : matière UNION non servie).
  return serverStats != null ? serverStats.kpi : kpiData
}

export interface EspeceKpiSurfaceProps {
  values: EspeceStatsKpi
  /** Gate du chip d'entonnoir : le KPI espèce re-dérive dès qu'un axe est posé. */
  filterable: boolean
  /**
   * Observations du taxon, toutes périodes et tous lieux (KPI serveur de l'ouverture), story
   * `backlog-filtres-especes-11-heritage-fiche` (AC4). Absent ⇒ jamais de part.
   */
  totalObs?: number | null
  /**
   * Le KPI est-il une stat du FLUX (backlog-smartphone-12, F2) ? Vrai ⇒ son cadre tombe sous
   * 640 px. Passé par les bindings de la grille ; les variantes épinglées ne le passent pas (D6).
   */
  cadreStat?: boolean
  /** Forme compacte du bandeau latéral (`backlog-bandeau-8`, D8-1) : passée par l'épinglé seulement. */
  dansLeBandeauLateral?: boolean
}

/**
 * Le total à afficher à côté du KPI « Observations » (« sur 412 »), ou `null`. Lu dans le store de la
 * fiche : un filtre UTILISATEUR (posé ou hérité de l'accueil), jamais le seul défaut admin d'année.
 */
function useObsSur(valeur: number, totalObs: number | null | undefined): number | null {
  const { filters } = useFicheFilters()
  const adminDefaultAnneeDebut = useFicheStore((s) => s.adminDefaultAnneeDebut)
  return totalSiPart(valeur, totalObs, !isFicheFilterUserEmpty(filters, adminDefaultAnneeDebut))
}

/**
 * CADRE commun aux DEUX markups de bandeau (espèce et taxon supra) — et **site unique**
 * du marqueur « premier contenu lisible » (story B1, AC09).
 *
 * ⛔ **Pourquoi un cadre plutôt que deux appels.** Les deux surfaces ont déjà chacune
 * leur markup (c'est la raison d'être de ce fichier : une valeur, un JSX, deux modes de
 * placement). Poser `marquerUneFois` dans chacune donnerait DEUX sites pour une seule
 * métrique — et le jour où l'un des deux est réécrit, la fiche qu'il sert cesse
 * silencieusement d'être datée pendant que l'autre continue. Le cadre ne change RIEN au
 * DOM rendu (mêmes `DashboardErrorBoundary`, même `<div>`, même `data-testid`) : il
 * donne seulement au marqueur un endroit et un seul.
 *
 * ⚠️ **Pourquoi le bandeau de chiffres clés, et pas le premier graphique.** Le harnais
 * datait jusqu'ici `first_chart_ms`, c'est-à-dire le premier `.modern-card svg` — un
 * proxy qui MAJORE sans borne, puisque le titre du taxon et ce bandeau-ci s'affichent
 * avant lui. C'est sur ce proxy que la condition 2 du §5.2 du cadrage a été jugée, puis
 * démolie. Le bandeau est le premier contenu de DONNÉES de la fiche : c'est lui que la
 * métrique 2 du §6 appelle « premier contenu lisible ».
 */
function CadreKpi({ statKey, children }: { statKey: string; children: React.ReactNode }) {
  useMarquePerf(MARQUE_PREMIER_CONTENU)
  return (
    <DashboardErrorBoundary statKey={statKey}>
      <div className="flex flex-col gap-1" data-testid="fiche-kpi-surface" data-tour="fiche.kpi">
        {children}
        {/* Provenance des chiffres (story A5a, S6) — dans le CADRE commun, donc UNE fois par
            fiche, espèce comme taxon, et dans les DEUX modes `kpi_placement` : le cadre est le
            même organe à deux endroits, jamais deux (voir l'en-tête de fichier). `null` sans
            provenance déclarée ⇒ DOM identique à avant la story (AC1). */}
        <ProvenanceLigne className="px-1" />
      </div>
    </DashboardErrorBoundary>
  )
}

/**
 * MARKUP UNIQUE du bandeau KPI espèce — rendu à l'identique par la grille (mode `'flux'`) et par
 * le slot épinglé (mode `'entete'`). `data-testid="fiche-kpi-surface"` (prep-postepic17-4, T5) est
 * conservé : c'est lui que compte l'AC6 (exactement 1 occurrence, jamais 0, jamais 2).
 */
export function EspeceKpiSurface({ values, filterable, totalObs = null, cadreStat = false, dansLeBandeauLateral = false }: EspeceKpiSurfaceProps) {
  const obsSur = useObsSur(values.nb_obs, totalObs)
  return (
    <CadreKpi statKey="ficheEspece.kpi">
      {/* story 18-15 (AC2) — chip des filtres affectant le KPI (cœur partagé), rendu DANS le
          cadre KPI pour parité avec les autres stats fiche (bug 2026-06-21). */}
      <EspeceKpiCards
        values={values}
        obsSur={obsSur}
        cadreStat={cadreStat}
        dansLeBandeauLateral={dansLeBandeauLateral}
        chip={<FicheChipBadge statKey="fiche.kpi" filterable={filterable} />}
      />
    </CadreKpi>
  )
}

/**
 * Bandeau KPI espèce ÉPINGLÉ — le SEUL site d'appel de `useEspeceKpiValues` hors binding.
 *
 * ⚠️ Monté **conditionnellement** par `renderKpiEpingle()` (mode `'entete'` uniquement) : c'est ce
 * montage qui garantit qu'en mode `'flux'` l'explorable ne s'abonne à AUCUNE slice du store pour
 * le KPI et ne paie AUCUN scan — cf. le ⛔ de l'en-tête de fichier. `stats` est ici NON-NULL par
 * construction (l'appelant ne monte le composant que sous `statsReady`), ce qui supprime aussi le
 * besoin d'un payload vide castré en `as unknown as`.
 */
export function EspeceKpiEpingle({
  stats,
  filterable,
  serverStats = null,
  dansLeBandeauLateral = false,
}: Omit<UseEspeceKpiValuesInput, 'enabled'> & { dansLeBandeauLateral?: boolean }) {
  const values = useEspeceKpiValues({ stats, filterable, serverStats })
  return <EspeceKpiSurface values={values} filterable={filterable} totalObs={stats.kpi.nb_obs} dansLeBandeauLateral={dansLeBandeauLateral} />
}

/* ───────────────────────────── TAXON SUPRA ───────────────────────────── */

export interface UseTaxonKpiValuesInput {
  rang: TaxonRangSupra
  stats: TaxonStatsPayload
  filterable: boolean
  /** Matière grain-ligne sautée (volume) — moitié « ne reflète pas » de la pilule d'état. */
  donneesVolumineuses: boolean
  /** Lecture seule stricte (story 18-42) — `'tooLarge'` ⇒ pilule d'état, jamais un chip menteur. */
  readOnlyReason?: 'tooLarge' | null
  serverStats?: TaxonStatsPayload | null
  enabled?: boolean
}

export interface TaxonKpiValues {
  kpi: TaxonStatsKpi
  /** La matière grain-ligne permet-elle une re-dérivation ? Gate du chip (honnêteté). */
  redrivable: boolean
  /** Pilule d'état EXCLUSIVE du chip (`backlog-pilule-etat-unique`) — `null` ⇒ chip. */
  etatPilule: EtatPilule | null
}

/**
 * KPI TAXON re-dérivé du GRAIN-LIGNE (story 17-2) + sa pilule d'état. Déplacé ici DEPUIS
 * `FicheTaxonCrossFilterBinding`, à l'identique.
 *
 * ⚠️ `fiche.kpi` n'appartient PAS à `OPTIN_VERBATIM_READONLY_KEYS` (cf. le binding taxon) : sa
 * raison de lecture seule se réduit donc au `readOnlyReason` GLOBAL. Ne pas y voir un oubli.
 */
export function useTaxonKpiValues({
  rang,
  stats,
  filterable,
  donneesVolumineuses,
  readOnlyReason = null,
  serverStats = null,
  enabled = true,
}: UseTaxonKpiValuesInput): TaxonKpiValues {
  const obsFiltrables = useFicheStore((s) => s.obsFiltrables)
  // Story comptage 3 (D3) — matière DISTINCTE du taxon (`/obs-distinctes`), chargée avec
  // `obsFiltrables` et posée dans le store au même instant. `null` ⇒ repli sur les communes.
  const obsDistinctes = useFicheStore((s) => s.obsDistinctes)
  const statutsParEspece = useFicheStore((s) => s.statutsParEspece)
  const adminDefaultAnneeDebut = useFicheStore((s) => s.adminDefaultAnneeDebut)
  const { filters } = useFicheFilters()
  const currentYear = new Date().getFullYear()
  const hasCurrentYearRows = obsFiltrables.some((r) => r.an_obs >= currentYear)
  const excludeIncompleteActive = filters.excludeIncompleteYear === true && hasCurrentYearRows

  const grainOpts = useMemo<FicheGrainPredicateOpts<ObservationFiltrableRow>>(() => {
    const statutAccessors = makeStatutAccessors(statutsParEspece)
    return {
      taxoAccessor: ficheTaxoAccessor(rang),
      groupeAccessor: ficheGroupeAccessor(),
      listeRougeAccessor: statutAccessors.listeRouge,
      statutReglementaireAccessor: statutAccessors.statutReglementaire,
    }
  }, [statutsParEspece, rang])

  const kpiDerive = useMemo<{ redrivable: boolean; kpi: TaxonStatsKpi }>(() => {
    const redrivable = filterable && obsFiltrables.length > 0
    if (!enabled) return { redrivable, kpi: stats.kpi }
    const anneeActive = filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)
    const anneeSetActive = (filters.selectedAnnees?.length ?? 0) > 0
    const anyAxis =
      axisHasValue(filters.geographic) ||
      axisHasValue(filters.temporal) ||
      anneeActive ||
      anneeSetActive ||
      axisHasValue(filters.taxo) ||
      axisHasValue(filters.groupe) ||
      axisHasValue(filters.listeRouge) ||
      axisHasValue(filters.statutReglementaire) ||
      excludeIncompleteActive
    // AUCUNE exclusion d'axe : intersection complète (le SET année RE-DÉRIVE le KPI, ≠ annuel).
    // Story comptage 3 — `deriveTaxonKpiFromRows` et non `redriveSurface(…, taxonKpiFromRows)` : les
    // observations viennent de la source (D2), mais `nb_zones` DOIT être compté sur les zones, que la
    // matière distincte n'a pas. Le sélecteur fait les deux ; le moteur générique ne le peut pas.
    const kpi =
      redrivable && anyAxis
        ? deriveTaxonKpiFromRows(obsFiltrables, filters, grainOpts, currentYear, obsDistinctes)
        : stats.kpi
    return { redrivable, kpi }
  }, [enabled, filterable, filters, obsFiltrables, obsDistinctes, grainOpts, stats.kpi, excludeIncompleteActive, currentYear])

  const serverBacked = serverStats != null
  const grainSkippedBase = isGrainSkipped({
    donneesVolumineuses,
    grainRowsLength: obsFiltrables.length,
    serverBacked,
  })
  const filtreUserActif = !isFicheFilterUserEmpty(filters, adminDefaultAnneeDebut)
  const etatPilule = pilulesEtat({
    nonReflete: readOnlyReason === 'tooLarge' || grainSkippedBase,
    filtreUserActif,
  })

  return serverBacked
    ? { redrivable: true, kpi: serverStats.kpi, etatPilule }
    : { ...kpiDerive, etatPilule }
}

export type TaxonKpiSurfaceProps = TaxonKpiValues & {
  /** Cf. `EspeceKpiSurfaceProps.totalObs` (story 11, AC4). */
  totalObs?: number | null
  /** Cf. `EspeceKpiSurfaceProps.cadreStat` (backlog-smartphone-12). */
  cadreStat?: boolean
  /** Cf. `EspeceKpiSurfaceProps.dansLeBandeauLateral` (backlog-bandeau-8). */
  dansLeBandeauLateral?: boolean
}

/**
 * MARKUP UNIQUE du bandeau KPI taxon supra — 4 KPI (« Espèces présentes » / « Zones » au lieu de
 * « Communes »). Cascade EXCLUSIVE pilule OU chip (`backlog-pilule-etat-unique`), jamais les deux.
 */
/** Miroir strict d'`EspeceKpiEpingle` pour la fiche taxon supra — mêmes règles, même raison. */
export function TaxonKpiEpingle({ dansLeBandeauLateral = false, ...props }: Omit<UseTaxonKpiValuesInput, 'enabled'> & { dansLeBandeauLateral?: boolean }) {
  const values = useTaxonKpiValues(props)
  return <TaxonKpiSurface {...values} totalObs={props.stats.kpi.nb_obs} dansLeBandeauLateral={dansLeBandeauLateral} />
}

export function TaxonKpiSurface({ kpi, redrivable, etatPilule, totalObs = null, cadreStat = false, dansLeBandeauLateral = false }: TaxonKpiSurfaceProps) {
  const obsSur = useObsSur(kpi.nb_obs, totalObs)
  // Story A5a (AC6) — la provenance est lue ICI et passée en prop : `TaxonKpiCards` reste un
  // composant PUR prop-driven (il est aussi monté par `CadreTaxonInline`, hors périmètre, qui
  // ne la passe pas et garde donc son rendu historique).
  const provenance = useProvenance()
  return (
    <CadreKpi statKey="ficheTaxon.kpi">
      <TaxonKpiCards
        values={kpi}
        obsSur={obsSur}
        cadreStat={cadreStat}
        dansLeBandeauLateral={dansLeBandeauLateral}
        provenance={provenance}
        chip={
          etatPilule === 'nonFiltre' ? (
            <LectureSeulePill testId="non-filtre-fiche.kpi" />
          ) : (
            <FicheChipBadge statKey="fiche.kpi" filterable={redrivable} />
          )
        }
      />
    </CadreKpi>
  )
}
