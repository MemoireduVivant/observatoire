// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Composition UNIQUE du `statsOrder` de la fiche TAXON après arrivée des cubes (anti-saut C.4,
 * gates A.10). Extrait de `FicheTaxonSupraExplorable` (régression-zéro) pour devenir testable
 * en isolation — verrouille le fix du « calendrier des observations » (cf. plus bas).
 *
 * Le seed de montage ne contient que les clés immédiates (cluster cube différé) ; une fois les
 * cubes statuts/structure arrivés, on compose UNE SEULE fois l'ordre résolu + gardé
 * (`ficheComposeStatsOrder`), puis on l'écrit via `composeStats`.
 *
 * ─── Correctif bug calendrier fiche taxon ──────────────────────────────────────────────────
 * La composition ne dépend QUE de l'identité du taxon et des cubes statuts/structure (les seules
 * entrées de `ficheComposeStatsOrder`). Le **journalier** (`calendarObs`) n'en est PAS une entrée.
 * Avant ce fix, l'effet se ré-armait sur le drapeau `cubeLoading` — qui repasse à `true` à CHAQUE
 * chargement de cube lazy, journalier compris. Activer `calendarObs` (hors-défaut taxon) déclenchait
 * donc le fetch `/journalier/` → `cubeLoading` true→false → recomposition PARASITE → `composeStats`
 * réécrivait `visibleStats` de zéro depuis un ordre composé qui n'inclut PAS `calendarObs` ⇒ le
 * calendrier (et les autres stats activées par l'utilisateur) disparaissaient. En fiche ESPÈCE le
 * bug n'apparaît pas : `calendarObs` y est défaut-visible (chargé au montage, `cubeLoading` stabilisé
 * avant toute interaction).
 *
 * On indexe désormais l'idempotence sur une SIGNATURE des seules entrées de composition (identité +
 * cubes statuts/structure). Le (re)chargement du journalier laisse cette signature inchangée → aucune
 * recomposition → les toggles utilisateur sont préservés.
 */

import { useEffect, useRef } from 'react'
import { ficheComposeStatsOrder } from '@/lib/visu/ficheVisibility'
import { reconcileStatsOrder } from '@/lib/fiches/ficheShareState'
import type { AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { TaxonStatutsCubePayload, TaxonStructureCubePayload } from '@/types/fiche-taxon'

export interface UseFicheTaxonComposeStatsOrderArgs {
  rang: TaxonRangSupra
  cdRef: number | null
  /** Vrai tant qu'un cube lazy (statuts/structure/journalier) est en vol — on attend la fin. */
  cubeLoading: boolean
  cubeStatuts: TaxonStatutsCubePayload | null | undefined
  cubeStructure: TaxonStructureCubePayload | null | undefined
  visuConfig: AdminVisuConfig | undefined
  /**
   * L'ordre admin (monde `espece` de `layout_config` aplati, story `backlog-sommaire-10`), stable
   * par chargement de page : comme `visuConfig`, il n'entre pas dans la signature de composition.
   */
  ordreFiche: readonly string[]
  /**
   * Le bandeau KPI est-il ÉPINGLÉ en tête ? (story `backlog-kpi-placement-2-rendu-fiche`, AC7).
   * ⚠️ La recomposition repart du défaut curé : sans ce drapeau elle RÉINTRODUIRAIT `'fiche.kpi'`
   * dans `statsOrder` quelques centaines de ms après un seed qui l'en avait sorti — la clé
   * réapparaîtrait alors DANS LA GRILLE en plus d'être épinglée, sans qu'aucun réglage n'ait
   * bougé (cf. la note canonique au-dessus de `FICHE_KPI_KEY`, `ficheVisibility.ts`).
   */
  kpiEpingle?: boolean
  /** Ordre restauré depuis `?stats=` (story 17-7) — honoré via `reconcileStatsOrder`. */
  restoredStatsOrder: string[]
  composeStats: (statsOrder: string[]) => void
}

/**
 * Signature des SEULES entrées de `ficheComposeStatsOrder` (identité taxon + cubes statuts/structure).
 * Le journalier en est VOLONTAIREMENT absent : il n'est pas une entrée de la composition, donc son
 * chargement lazy ne doit jamais en changer la signature (sinon recomposition parasite). On se base
 * sur les longueurs des tableaux de cube : pour un taxon donné le contenu est déterministe, seule la
 * transition `null → données` (longueur -1 → N) doit (re)déclencher la composition.
 */
export function ficheTaxonCompositionSignature(
  rang: TaxonRangSupra,
  cdRef: number | null,
  cubeStatuts: TaxonStatutsCubePayload | null | undefined,
  cubeStructure: TaxonStructureCubePayload | null | undefined,
): string {
  return JSON.stringify([
    rang,
    cdRef,
    cubeStatuts?.especes.length ?? -1,
    cubeStructure?.especes.length ?? -1,
    cubeStructure?.saisonnaliteGroupe.length ?? -1,
  ])
}

export function useFicheTaxonComposeStatsOrder({
  rang,
  cdRef,
  cubeLoading,
  cubeStatuts,
  cubeStructure,
  visuConfig,
  ordreFiche,
  kpiEpingle = false,
  restoredStatsOrder,
  composeStats,
}: UseFicheTaxonComposeStatsOrderArgs): void {
  const composedSigRef = useRef<string | null>(null)
  useEffect(() => {
    // Cubes en vol → on attend l'arrivée des données réelles (anti-saut C.4). On NE réarme PAS la
    // signature : un cube en cours de (re)chargement ne doit pas, à lui seul, forcer une recomposition.
    if (cubeLoading) return
    const sig = ficheTaxonCompositionSignature(rang, cdRef, cubeStatuts, cubeStructure)
    if (composedSigRef.current === sig) return
    composedSigRef.current = sig
    const composed = ficheComposeStatsOrder('taxon', visuConfig ?? {}, ordreFiche, {
      statutsEspeces: cubeStatuts?.especes ?? [],
      structureEspeces: cubeStructure?.especes ?? [],
      structureSaison: cubeStructure?.saisonnaliteGroupe ?? [],
      rang,
    }, kpiEpingle)
    // story 17-7 (T2/AC-7.2) — honore l'ordre `?stats=` partagé (restored vide ⇒ verbatim).
    composeStats(reconcileStatsOrder(restoredStatsOrder, composed))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cubeLoading, rang, cdRef, cubeStatuts, cubeStructure])
}
