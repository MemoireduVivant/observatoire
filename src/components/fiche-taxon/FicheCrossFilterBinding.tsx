// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Renderer de la FAMILLE ANALYTIQUE de la fiche ESPÈCE — point d'entrée MINCE sur le moteur de
 * câblage cross-filter unique `FicheCrossFilterBindingBase` (story prep-postepic16-8, anti-dérive).
 *
 * Le squelette (hooks store/filtres, re-dérivation phéno, `promotedSelect`, garde chipset vidé,
 * grille demi-écran) + les 3 cases STRICTEMENT communs (`phenologie`/`radialBarPheno`/`calendarObs`)
 * vivent DÉSORMAIS dans le moteur partagé. Ce fichier n'injecte QUE les cases SPÉCIFIQUES À L'ESPÈCE
 * via `renderRangStat` :
 *   - `fiche.kpi` : KPI RE-DÉRIVÉ client (prep-postepic16-6, AC1) — intersection lieu+mois+année.
 *   - `fiche.map` : carte d'occurrence (région autonome, verrouillée E2E ; routes pré-agrégées
 *     serveur → non filtrable, AC7).
 *   - `observationsAnnuelles` : annuel RE-DÉRIVÉ client (prep-postepic16-6, AC2) — exclut son
 *     propre axe (`annee`) pour ne pas s'effondrer + surligne l'année.
 *   - `fiche.statutsDetail` : statuts de conservation espèce, ligne à ligne (backlog-statuts-s3).
 *     ⛔ Le badge consolidé `fiche.statutLr` (16-9) qui le précédait a été retiré le 2026-08-06.
 *
 * Isolation préservée (AC4) : ni `useAppStore` ni `setFilter` — store fiche factory uniquement.
 * `'use client'`.
 */

import type { AffichageFiche } from '@/hooks/groupesAffiches'
import React, { useMemo } from 'react'
import { EspeceKpiSurface, useEspeceKpiValues } from './FicheKpiSurface'
import EspeceCarteOccurrenceSection from './sections/EspeceCarteOccurrenceSection'
import { BlocStatutsEspece } from './sections/BlocStatutsEspece'
import FichePromotedChartCard from './sections/FichePromotedChartCard'
import FicheChipBadge from './FicheChipBadge'
import FicheCrossFilterBindingBase from './FicheCrossFilterBindingBase'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import {
  anneeHighlightValue,
  filterRows,
  ficheGroupeAccessor,
  lignesDistinctesEspece,
  makeStatutAccessors,
} from '@/lib/fiches/selectors'
import { redriveSurface } from '@/lib/fiches/redriveEngine'
import { annuelFromRows, clipAnnuelByYear, excludeIncompleteYearBound } from '@/lib/fiches/crossFilterDerive'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import { FICHE_KPI_KEY } from '@/lib/visu/ficheVisibility'
import ObservationsAnnuellesBarPresentation from '@/components/dashboards/presentation/ObservationsAnnuellesBarPresentation'
import AccumulationCurvePresentation from '@/components/dashboards/presentation/AccumulationCurvePresentation'
import { ficheAnnuelToObservationsProps, ficheAnnuelToAccumulationProps } from '@/lib/fiches/ficheChartAdapters'
import type { FicheBindingContext } from './FicheCrossFilterBindingBase'
import type { EspeceStatsPayload, EspeceStatutBdc, EspeceJournalierPoint } from '@/types/fiche-espece'
import type { RegionRef } from '@/lib/especeStatuts'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import type { StatInfoOverride } from '@/lib/statInfoTypes'
import { buildFicheExportIdentity } from '@/lib/fiches/ficheChartHost'
import { especeFicheHref } from '@/lib/ficheRoutes'
import type { ResolvedStatutsConfig } from '@/lib/statutsConfig'
import type { PerimetreEspece } from '@/lib/fiches/perimetreEspece'

/** Set vide STABLE (identité constante) — évite une nouvelle référence à chaque render en mode `'flux'`. */
const EMPTY_GATED_OUT: ReadonlySet<string> = new Set<string>()

/** `true` si l'axe est contraint (non null ET pas un tableau vide) — miroir `axisHasValue` (binding taxon). */
function isAxisConstrained(v: string | string[] | null | undefined): boolean {
  return v != null && (!Array.isArray(v) || v.length > 0)
}

export interface FicheCrossFilterBindingProps {
  stats: EspeceStatsPayload
  /** `false` quand la matière territoriale est absente/tooLarge → charts non interactifs. */
  filterable: boolean
  // — props de la carte d'occurrence (visu analytique `fiche.map`) —
  cdRefNum: number
  nomVern: string | null
  lbNom: string
  urlMap?: 'points' | 'mailles'
  // — lignes brutes `v_bdc_status`, consommées par la visu `fiche.statutsDetail` —
  statuts: ReadonlyArray<EspeceStatutBdc>
  regionRef?: RegionRef
  /** Story `backlog-statuts-s6` — composition des statuts (masques + liste préférée). */
  statutsConfig?: ResolvedStatutsConfig
  /** Flags admin par-surface (story 19-2, AC22) — threadés depuis la page, relayés à la base
   *  pour le menu d'actions (Info/Plein écran). Défaut `{}` ⇒ cascade `DEFAULT_FICHE`. */
  features?: FicheFlagFeatures
  /** Marque tenant (story 19-4, AC14) — `adminConfig.seo.title` threadé depuis la page (miroir
   *  `features`). Alimente `exportIdentity.orgName` (carte PNG). Fallback `GENERIC_PRODUCT_NAME`. */
  orgName?: string
  /** Journalier (16-1, lazy) — alimente la stat promue `calendarObs` (story 16-7). */
  journalier?: EspeceJournalierPoint[] | null
  /**
   * Override SERVEUR (story 17-7, Option C) — en mode dégradé (`derived.tooLarge`) + filtré,
   * le KPI/annuel/accumulation/phéno sont re-fetchés DÉJÀ FILTRÉS côté serveur et priment sur
   * la re-dérivation client (impossible : matière UNION non servie). `fiche.statutsDetail` reste
   * INTRINSÈQUE (jamais overridé). `stats` `null` tant que le 1ᵉʳ fetch n'a pas résolu. AC-7.4/7.6.
   */
  serverOverride?: {
    active: boolean
    stats: EspeceStatsPayload | null
  } | null
  /** SSR-hint overrides DB du cadre info monde 'fiche' (story 19-15/19-17, réparation 19-18) —
   *  relayé à `FicheCrossFilterBindingBase` pour `resolveStatInfo(key, 'fiche', …)`. */
  statInfoOverrides?: Record<string, StatInfoOverride>
  /**
   * Le bandeau KPI est-il ÉPINGLÉ en tête par l'explorable ? (story
   * `backlog-kpi-placement-2-rendu-fiche`, AC5 — POINT D'EXCLUSION N°2).
   *
   * ⚠️ Valeur du PRÉDICAT UNIQUE `ficheKpiEpingle`, jamais une condition ré-inlinée. `true` ⇒
   * `'fiche.kpi'` entre dans `gatedOutStatKeys` : le `switch(key)` ne le voit JAMAIS, et — c'est
   * là tout l'enjeu — le bandeau n'est JAMAIS rendu deux fois, même si `statsOrder` porte encore
   * la clé (lien partagé `?stats=`, toggle hérité). ⚠️ Ce commentaire disait « la parité half/full
   * est calculée sans lui » : c'était FAUX (`fiche.kpi` est `width:'full'`). Cf. la note canonique
   * au-dessus de `FICHE_KPI_KEY` dans `ficheVisibility.ts`.
   * L'oublier ne rend pas le KPI deux fois (l'exclusion n°1 tient), mais laisse une clé fantôme
   * dans `statsOrder` : une demi-largeur qui devait avoir une partenaire se retrouve seule et
   * s'étale. Aucune erreur, aucun warning, aucun test existant ne rougit. C'est LA panne
   * silencieuse de cette story.
   */
  kpiEpingle?: boolean
  /**
   * Périmètre des chiffres À L'ÉCRAN (story `backlog-fiche-espece-perimetre-sous-especes`, AC13) :
   * la carte (re-fetch serveur indépendant) le suit, jamais le choix brut du store : pendant le
   * chargement du groupe, elle resterait sinon en avance sur le KPI. Absent ⇒ `'seule'`.
   */
  perimetreAffiche?: PerimetreEspece
  /** Nombre de sous-espèces observées : pastille du périmètre sur le PNG (story `backlog-export-png-1`). */
  nbSousEspeces?: number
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

export default function FicheCrossFilterBinding({
  stats,
  filterable,
  cdRefNum,
  nomVern,
  lbNom,
  urlMap,
  statuts,
  regionRef,
  statutsConfig,
  features,
  orgName,
  journalier,
  serverOverride,
  statInfoOverrides,
  kpiEpingle = false,
  perimetreAffiche = 'seule',
  nbSousEspeces = 0,
  affichage,
  children,
  actif = true,
}: FicheCrossFilterBindingProps) {
  // story 19-2 (AC24) — sujet pour la modale d'info / titre plein écran, depuis l'identité
  // SSR-hint déjà reçue (espèce : nom valide / nom vernaculaire). Figé, pas de state.
  const subject = { primaire: lbNom, secondaire: nomVern ?? undefined }
  // story 19-4 (AC11/AC12) — identité d'export PNG construite ICI (cdRefNum/nomVern/lbNom + KPI
  // déjà en scope) : AUCUNE nouvelle requête. `nbObs` = `stats.kpi.nb_obs` (total fiche, pas le
  // compte filtré — l'image montre déjà le graphique filtré). Période = min/max des années de
  // `stats.annuel` (données existantes, AC13 ; fallback `currentYear`). `ficheUrl` canonique sans
  // `?from=` (instantané autonome). `orgName` DÉRIVÉ (fallback `GENERIC_PRODUCT_NAME`, jamais une marque en dur).
  const exportIdentity = buildFicheExportIdentity({
    nomScientifique: lbNom,
    nomVernaculaire: nomVern,
    nbObs: stats.kpi.nb_obs,
    annees: (stats.annuel ?? []).map((p) => p.an_obs),
    path: especeFicheHref(cdRefNum),
    orgName,
    currentYear: new Date().getFullYear(),
  })
  // Dérivations ESPÈCE-SPÉCIFIQUES (KPI/annuel re-dérivés) — lues du store fiche factory au
  // niveau de l'entrée (le moteur partagé porte la phéno ; ces deux-là restent espèce-only car
  // « nb espèces » du KPI taxon est absent de la matière agrégée — arbitrage 16-6).
  const rows = useFicheStore((s) => s.rows)
  // story 18-59 (AC6) — matière grain-ligne + lookup statut pour le TOUT-OU-RIEN du calendrier espèce.
  // ⚠️ Sur la fiche ESPÈCE, les axes grain-ligne (taxo/groupe/LR/réglo) ne sont JAMAIS posés (taxon-only,
  // 17-5) ET `obsFiltrables` n'est peuplé que côté taxon (`useFicheObsFiltrables`) ⇒ ces tranches sont
  // vides/inertes ici. On les lit quand même pour implémenter le tout-ou-rien LITTÉRALEMENT (Décision D :
  // « réutiliser obsFiltrables filtrées », ne PAS réimplémenter le prédicat) — no-op défensif structurel.
  const obsFiltrables = useFicheStore((s) => s.obsFiltrables)
  const statutsParEspece = useFicheStore((s) => s.statutsParEspece)
  const { filters } = useFicheFilters()
  // AC13 : la carte suit le périmètre AFFICHÉ (cf. prop), jamais en avance sur le KPI.
  const filtresCarte = useMemo(
    () => ((filters.perimetreEspece ?? 'seule') === perimetreAffiche ? filters : { ...filters, perimetreEspece: perimetreAffiche }),
    [filters, perimetreAffiche],
  )

  // Story 18-29 (P16) — année de référence injectée (`new Date()` au niveau React, jamais dans un
  // sélecteur pur ; `getFullYear()` = parité stricte territoire, D5). Pilote l'exclusion « année en
  // cours » à TOUS les étages (univers re-dérivé `ficheBaseUniverse`, clip verbatim, KPI).
  const currentYear = new Date().getFullYear()
  // Story comptage 3 (D3) — matière DISTINCTE de l'espèce : `anMois` de la réponse FROIDE de `/stats`.
  // Une seule source pour l'annuel, l'accumulation et la phéno (passée au moteur partagé ci-dessous).
  const rowsDistinctes = useMemo(() => lignesDistinctesEspece(stats), [stats])
  // ⚠️ `hasCurrentYearRows` / `excludeIncompleteActive` / `anneeSetActive` ONT ÉTÉ RETIRÉS D'ICI
  // (story `backlog-kpi-placement-2-rendu-fiche`, nettoyage de revue adverse 2026-09-02) : ils ne
  // servaient QU'au KPI, parti dans `FicheKpiSurface` avec sa re-dérivation. Les laisser aurait
  // gardé un scan `O(n)` sur `rows` à chaque render, pour une valeur jetée — et surtout un
  // commentaire décrivant une logique qui ne vit plus dans ce fichier. Ils vivent désormais dans
  // `useEspeceKpiValues`, à l'identique.
  const anneeActive = filters.annee != null && (filters.annee.min !== null || filters.annee.max !== null)

  // KPI RE-DÉRIVÉ client (prep-postepic16-6, AC1) — DÉPLACÉ dans la surface partagée
  // `FicheKpiSurface` (story `backlog-kpi-placement-2-rendu-fiche`) : le bandeau a désormais deux
  // sites de rendu possibles (grille en mode `'flux'`, épinglé en mode `'entete'`) et ils doivent
  // afficher les MÊMES chiffres. Le hook porte la valeur, le composant le markup. `enabled` coupe
  // le calcul quand le KPI est épinglé (c'est l'explorable qui le rend, et qui appelle le hook).
  const kpiFinal = useEspeceKpiValues({
    stats,
    filterable,
    serverStats: serverOverride?.active ? serverOverride.stats : null,
    enabled: !kpiEpingle,
  })

  // ANNUEL RE-DÉRIVÉ client (prep-postepic16-10, AC5/AC6) — GARDE la BORNE `annee` (clippe l'axe X
  // « Depuis 2000 » → la data ne repart PAS de 1973, écart 1a) et EXCLUT le seul SET `selectedAnnees`
  // (sinon 1 barre) : un clic année garde toutes les barres bornées, applique lieu+mois, et SURLIGNE
  // les années cliquées (écart 1b : set vide ⇒ aucun anneau). Re-dérivé ssi lieu OU mois OU borne posé
  // (la borne seule doit clipper l'axe ; le set seul ne change pas les barres puisqu'il est exclu).
  const annuelChart = useMemo(() => {
    const baseAnnuel = stats.annuel ?? []
    const deriveAnnuel = filterable && (filters.geographic !== null || filters.temporal !== null || anneeActive)
    // story 18-5 (AC1/AC4) — branche VERBATIM (cold-start : `filterable=false` tant que la matière
    // territoriale n'est pas chargée ⇒ `rows=[]` ⇒ on sert `stats.annuel` serveur 1970+). On CLIPPE
    // à la borne année (défaut admin « Depuis 2000 » déjà posé dans `filters.annee`) pour que l'axe X
    // soit honnête dès le 1ᵉʳ paint, sans interaction. `annee` nul ⇒ série inchangée (AC4).
    // story 18-29 — `excludeIncompleteYearBound` resserre la borne max à `currentYear-1` quand le flag
    // est décoché → l'axe X n'affiche jamais l'année en cours, dès le verbatim (parité stricte AC5).
    // La branche re-dérivée passe `currentYear` à `ficheBaseUniverse` (même exclusion à l'univers).
    // Story comptage 3 — re-dérivé par le moteur, donc par le SÉLECTEUR DE SOURCE (D2) : sans lieu,
    // la matière distincte (`stats.anMois` froid), jamais la somme des communes.
    const annuel = deriveAnnuel
      ? redriveSurface(rows, filters, annuelFromRows, { currentYear, excludeYearSelection: true, distinct: rowsDistinctes })
      : clipAnnuelByYear(baseAnnuel, excludeIncompleteYearBound(filters.annee, filters.excludeIncompleteYear, currentYear))
    const value = anneeHighlightValue(filters.selectedAnnees ?? [], annuel.map((p) => p.an_obs))
    return {
      props: ficheAnnuelToObservationsProps(annuel),
      activeSelection: { dim: 'annee' as const, value },
    }
  }, [filterable, filters, anneeActive, rows, rowsDistinctes, stats.annuel, currentYear])

  // ACCUMULATION RE-DÉRIVÉE client (prep-postepic16-9/16-10, AC5/AC6) — MIROIR exact d'`annuelChart` :
  // même matière re-dérivée (GARDE la borne, EXCLUT le set → la courbe garde toutes ses années bornées,
  // applique lieu+mois) mais projetée en CUMUL d'observations (jamais espèces — double-compte). Clic année
  // → filtre la page + surlignage du SET (la courbe ne s'effondre pas, pas d'anneau sans clic).
  const accumulationChart = useMemo(() => {
    const baseAnnuel = stats.annuel ?? []
    const deriveAnnuel = filterable && (filters.geographic !== null || filters.temporal !== null || anneeActive)
    // story 18-5 (AC1/AC4) — MIROIR d'`annuelChart` : clip de la borne année dans la branche
    // verbatim (cold-start), pour que la courbe d'accumulation reparte du plancher admin et ne
    // cumule pas les observations < borne au 1ᵉʳ paint. `annee` nul ⇒ série inchangée (AC4).
    // story 18-29 — MIROIR d'`annuelChart` : exclusion « année en cours » via la borne effective
    // (verbatim) + `currentYear` à `ficheBaseUniverse` (re-dérivé). La courbe ne cumule pas l'année partielle.
    const annuel = deriveAnnuel
      ? redriveSurface(rows, filters, annuelFromRows, { currentYear, excludeYearSelection: true, distinct: rowsDistinctes })
      : clipAnnuelByYear(baseAnnuel, excludeIncompleteYearBound(filters.annee, filters.excludeIncompleteYear, currentYear))
    const value = anneeHighlightValue(filters.selectedAnnees ?? [], annuel.map((p) => p.an_obs))
    return {
      props: ficheAnnuelToAccumulationProps(annuel),
      activeSelection: { dim: 'annee' as const, value },
    }
  }, [filterable, filters, anneeActive, rows, rowsDistinctes, stats.annuel, currentYear])

  // ─── OVERRIDE SERVEUR (story 17-7, AC-7.4/7.6) ───────────────────────────────
  // En mode dégradé (`derived.tooLarge`) + filtré, le KPI/annuel/accumulation/phéno re-fetchés
  // serveur PRIMENT sur la re-dérivation client (impossible : `rows` UNION vide).
  // `fiche.statutsDetail` reste intrinsèque (jamais overridé). Tant que le 1ᵉʳ fetch n'a pas résolu (`stats` null), on
  // retombe sur le client (totaux verbatim) — pas de surface vide ni de flicker.
  const serverStats = serverOverride?.active ? serverOverride.stats : null
  const serverBacked = serverStats != null

  // ─── TOUT-OU-RIEN du calendrier ESPÈCE (story 18-59, AC6 / Décision D) ────────
  // Sur une fiche espèce (1 cd_ref), un filtre LR/réglementaire/groupe est DÉGÉNÉRÉ : soit l'espèce
  // matche (calendrier inchangé), soit non (calendrier vide). On NE réimplémente PAS le prédicat : on
  // réutilise `obsFiltrables` filtrées par les SEULS axes discriminants (`filterRows`) → `length > 0`.
  // ⚠️ Ces axes ne sont JAMAIS posés sur la fiche espèce (grain-ligne taxon-only, 17-5) ⇒ branche inerte
  // (no-op structurel) : `especeMatchesFilters` reste `true`, le calendrier ne reçoit que le filtre
  // TEMPOREL appliqué PAR-DESSUS dans le base binding (`filterJournalierTemporal`). AUCUNE route neuve.
  const especeDiscriminantActive =
    isAxisConstrained(filters.groupe) ||
    isAxisConstrained(filters.listeRouge) ||
    isAxisConstrained(filters.statutReglementaire)
  const especeMatchesFilters = useMemo(() => {
    if (!especeDiscriminantActive) return true
    if (obsFiltrables.length === 0) return true // matière grain absente (espèce : structurel) → ne pas masquer.
    const statutAccessors = makeStatutAccessors(statutsParEspece)
    const discriminantFilters = {
      temporal: null,
      geographic: null,
      annee: null,
      selectedAnnees: [],
      groupe: filters.groupe ?? null,
      listeRouge: filters.listeRouge ?? null,
      statutReglementaire: filters.statutReglementaire ?? null,
    }
    return (
      // comptage-source-exempt: test d'APPARTENANCE (`.length > 0`), aucune observation comptée
      filterRows(obsFiltrables, discriminantFilters, {
        groupeAccessor: ficheGroupeAccessor(),
        listeRougeAccessor: statutAccessors.listeRouge,
        statutReglementaireAccessor: statutAccessors.statutReglementaire,
      }).length > 0
    )
  }, [especeDiscriminantActive, obsFiltrables, statutsParEspece, filters.groupe, filters.listeRouge, filters.statutReglementaire])
  // Espèce matchée ⇒ journalier lazy verbatim (filtre temporel par-dessus) ; non matchée ⇒ [] (état-vide AC8).
  const journalierFinal = especeMatchesFilters ? journalier ?? null : []

  const annuelFinalChart = serverBacked
    ? {
        props: ficheAnnuelToObservationsProps(serverStats.annuel),
        activeSelection: {
          dim: 'annee' as const,
          value: anneeHighlightValue(filters.selectedAnnees ?? [], serverStats.annuel.map((p) => p.an_obs)),
        },
      }
    : annuelChart

  const accumulationFinalChart = serverBacked
    ? {
        props: ficheAnnuelToAccumulationProps(serverStats.annuel),
        activeSelection: {
          dim: 'annee' as const,
          value: anneeHighlightValue(filters.selectedAnnees ?? [], serverStats.annuel.map((p) => p.an_obs)),
        },
      }
    : accumulationChart

  // Cases SPÉCIFIQUES À L'ESPÈCE injectés dans le moteur partagé (AC2). Aucune case commune ici.
  function renderRangStat(key: string, ctx: FicheBindingContext): React.ReactNode {
    switch (key) {
      case 'fiche.kpi':
        // Story `backlog-kpi-placement-2-rendu-fiche` — MARKUP PARTAGÉ avec le slot épinglé de
        // `FicheEspeceExplorable` : un seul JSX, donc aucun écart de `role`/titre/libellé a11y
        // entre les deux placements (AC11). En mode `'entete'` cette branche est INATTEIGNABLE
        // (la clé est gatée hors de `renderedStatsOrder`), jamais un doublon.
        return <EspeceKpiSurface values={kpiFinal} filterable={filterable} totalObs={stats.kpi.nb_obs} cadreStat />
      case 'fiche.map':
        // Carte d'occurrence — désormais filtrée par re-fetch serveur (story 17-6, A7).
        // La carte réagit aux filtres mois+année via `useFicheMaillesData` dans `<EspeceMap>`.
        // Markup extrait dans `EspeceCarteOccurrenceSection` (story 18-1) pour être réutilisé
        // par le fallback « données limitées » (crochet `lowVolumeReadable`).
        return (
          <EspeceCarteOccurrenceSection
            cdRef={cdRefNum}
            nomVern={nomVern}
            lbNom={lbNom}
            nbObs={stats.kpi.nb_obs}
            nbCommunes={stats.kpi.nb_communes}
            urlMap={urlMap}
            filters={filtresCarte}
            // story 18-15 (AC2) — chip des filtres affectant la carte (mois/année uniquement ;
            // le LIEU est exclu du re-fetch carte, D-CARTE.1). La carte re-fetch serveur quel que
            // soit `filterable` ⇒ badge actif (gate `true` par défaut), honnête.
            headerBadge={<FicheChipBadge statKey="fiche.map" />}
          />
        )
      case 'observationsAnnuelles': {
        // prep-postepic16-6 (AC2) — annuel re-dérivé (exclusion de l'axe année) + surlignage.
        const el = (
          <ObservationsAnnuellesBarPresentation
            {...annuelFinalChart.props}
            activeSelection={annuelFinalChart.activeSelection}
            onSelect={ctx.promotedSelect('observationsAnnuelles')}
          />
        )
        return (
          <FichePromotedChartCard statKey="observationsAnnuelles" filterable={ctx.filterable} partialYear={ctx.partialYearFor('observationsAnnuelles')} title={ficheVisuLabel('observationsAnnuelles')} {...ctx.chartActions('observationsAnnuelles', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      case 'fiche.accumulationObs': {
        // prep-postepic16-9 (AC6) — accumulation re-dérivée (exclusion de l'axe année) + surlignage.
        const el = (
          <AccumulationCurvePresentation
            {...accumulationFinalChart.props}
            serieId="Observations cumulées"
            yLegend="Observations cumulées"
            cumulUnit="observations cumulées"
            deltaLabel={(n) => `+${n} observation${n > 1 ? 's' : ''} cette année`}
            activeSelection={accumulationFinalChart.activeSelection}
            onSelect={ctx.promotedSelect('fiche.accumulationObs')}
          />
        )
        return (
          <FichePromotedChartCard statKey="fiche.accumulationObs" filterable={ctx.filterable} partialYear={ctx.partialYearFor('fiche.accumulationObs')} title={ficheVisuLabel('fiche.accumulationObs')} {...ctx.chartActions('fiche.accumulationObs', el)}>
            {el}
          </FichePromotedChartCard>
        )
      }
      // ⛔ Le `case 'fiche.statutLr'` a été RETIRÉ (décision PO du 2026-08-06) : il montait
      // `EspeceStatutsBar`, une card de trois badges consolidés (liste rouge / protection /
      // ZNIEFF) rendue juste au-dessus du bloc ci-dessous, qui dit les mêmes faits en mieux.
      // Pierre tombale complète dans `sections/EspeceIdentite.tsx`. Retrait verrouillé par
      // `src/lib/__tests__/statutsConfigCablageFiche.s6.test.ts`.
      case 'fiche.statutsDetail':
        // SEUL organe de statuts de la fiche espèce depuis le 2026-08-06 (story
        // `backlog-statuts-s3`) : toutes les lignes de `v_bdc_status`, groupées par famille,
        // portée + population + millésime + source.
        //
        // ⚠️ `statuts.length > 0` n'est PAS suffisant à lui seul et ne remplace pas l'AC7 :
        // une espèce qui ne porte QUE des lignes `SENSIBILITE` a un tableau non vide et
        // aucune famille rendable. C'est `BlocStatutsEspece` qui rend `null` dans ce cas —
        // le garde ici ne fait qu'éviter de monter le composant pour rien.
        return statuts.length > 0 ? (
          <DashboardErrorBoundary statKey="ficheEspece.statutsDetail">
            <BlocStatutsEspece statuts={statuts} regionRef={regionRef} statutsConfig={statutsConfig} />
          </DashboardErrorBoundary>
        ) : null
      default:
        return null
    }
  }

  // Story `backlog-kpi-placement-2-rendu-fiche` (AC5) — POINT D'EXCLUSION N°2. Réemploi du gate
  // de rendu 18-17 : la clé sort du `statsOrder` RÉELLEMENT consommé par la grille, quel que soit
  // le chemin par lequel elle y est entrée (seed, toggle chipset, restore `?stats=`). C'est la
  // CEINTURE du retrait fait au seed/compose — et la seule qui couvre un lien partagé portant
  // `?stats=…,fiche.kpi,…`. Set vide en mode `'flux'` ⇒ chemin BYTE-IDENTIQUE (`renderedStatsOrder`
  // court-circuite sur `size === 0`).
  const gatedOutStatKeys = useMemo<ReadonlySet<string>>(
    () => (kpiEpingle ? new Set([FICHE_KPI_KEY]) : EMPTY_GATED_OUT),
    [kpiEpingle],
  )

  return (
    <FicheCrossFilterBindingBase
      filterable={filterable}
      gatedOutStatKeys={gatedOutStatKeys}
      statsPheno={stats.pheno}
      rowsDistinctes={rowsDistinctes}
      journalier={journalierFinal}
      renderRangStat={renderRangStat}
      grainPhenoOverride={serverBacked ? serverStats.pheno : undefined}
      features={features}
      subject={subject}
      exportIdentity={exportIdentity}
      statInfoOverrides={statInfoOverrides}
      nbSousEspeces={nbSousEspeces}
      affichage={affichage}
      actif={actif}
    >
      {children}
    </FicheCrossFilterBindingBase>
  )
}
