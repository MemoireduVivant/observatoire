// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Provider context-scoped du store fiche (Epic 15, story 15-8 — D2 / AC2).
 *
 * Crée l'instance Zustand UNE SEULE FOIS au mount (`useRef` — pas à chaque render)
 * et la fournit par React Context. `useFicheStore` lit CE context, JAMAIS un import
 * global — deux `FicheStoreProvider` montés ⇒ deux instances indépendantes (AC1/D4).
 *
 * Le React Context ne porte QUE l'instance Zustand (docs/store-reference.md :
 * Context ≠ store ; l'état vit dans l'instance, pas dans le Context). INTERDICTION
 * DURE (AD1/CS4) : aucun import de `useAppStore` (singleton territoire).
 */
import { createContext, useContext, useRef, type ReactNode } from 'react'
import { useStore } from 'zustand'
import {
  createFicheStore,
  type FicheStore,
  type FicheStoreState,
  type CreateFicheStoreOptions,
} from './ficheStore'
import { setFicheVisuDecorations } from '@/lib/fiches/visuDecoration'
import { seedFicheVisibilityAdmin, ficheOrderVisibleStats } from '@/lib/visu/ficheVisibility'
import { buildFicheRestoreOptions } from '@/lib/fiches/ficheShareState'
import { EMPTY_VISU_CONFIG, type AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import type { FicheContext } from '@/lib/fiches/types'
import type { TaxonRangSupra } from '@/lib/taxonRang'

const FicheStoreContext = createContext<FicheStore | null>(null)

export type FicheStoreProviderProps = CreateFicheStoreOptions & {
  children?: ReactNode
  /**
   * Contexte fiche (prep-postEpic15-3 / C6). Quand fourni, le Provider SEED l'état
   * initial `visibleStats`/`statsOrder` depuis `FICHE_VISU_REGISTRY` (entrées
   * analytiques `defaultVisible` du contexte) et câble `reorderStats` sur l'ordre
   * admin — c'est le chaînon « `defaultVisible:true` = parité de montage ».
   * Des `visibleStats`/`statsOrder` explicites en options PRIMENT
   * (échappatoire pour tests / cas spéciaux).
   */
  context?: FicheContext
  /**
   * SSR-hint `visu_config` (story 12-2 / T5). Filtre le seed : les visus analytiques
   * masquées par l'admin n'apparaissent pas. Absent ⇒ comportement registre (INV-E).
   */
  visuConfig?: AdminVisuConfig
  /**
   * Rang courant de la fiche taxon (story backlog-fiche-admin-seuil-rang-visu) — propagé au
   * seed + au ré-ordonnancement pour gater les visus dont le seuil de rang exclut ce rang.
   * `null`/absent (contexte ESPÈCE ou hors fiche taxon) ⇒ seuil ignoré (AC5, no-op).
   */
  rang?: TaxonRangSupra | null
  /**
   * Restaurer l'état d'exploration depuis `window.location.search` au montage (story
   * 17-7, T2 / AC-7.2) : filtres fiche + ordre des stats (`?stats=`+axes) sont DÉRIVÉS
   * de l'URL et injectés en état INITIAL (PAS une rafale de dispatch post-montage). Posé
   * par les vrais sites de montage (`FicheEspeceContent`/`FicheTaxonSupraContent`, sous
   * `dynamic({ ssr:false })` → `window` dispo). Absent/false (tests) ⇒ aucune lecture URL.
   * Les options explicites (tests) PRIMENT sur la restauration (échappatoire).
   */
  restoreFromUrl?: boolean
  /**
   * Le bandeau KPI est-il ÉPINGLÉ en tête (story `backlog-kpi-placement-2-rendu-fiche`, AC7) ?
   * Valeur du PRÉDICAT UNIQUE `ficheKpiEpingle`, calculée par le Content. `true` ⇒ `'fiche.kpi'`
   * ne fait plus partie du seed (`visibleStats`/`statsOrder`) : il n'est plus une stat de la
   * grille (ni un chip du chipset) — cf. la note canonique au-dessus de `FICHE_KPI_KEY`.
   * Défaut `false` ⇒ seed BYTE-IDENTIQUE à l'avant-story (tout le parc existant).
   */
  kpiEpingle?: boolean
  /**
   * Le choix « avec ses sous-espèces » existe-t-il sur CETTE fiche ? (story
   * `backlog-fiche-espece-perimetre-sous-especes`, AC4). Posé par `FicheEspeceContent` depuis
   * l'identité (au moins une sous-espèce observée). `false` (défaut, fiche taxon, fiche sans
   * sous-espèce ou de sous-espèce) ⇒ un `sse=1` d'URL est IGNORÉ à la restauration.
   */
  perimetreEspeceDisponible?: boolean
} & SeedOrdonne

/**
 * L'ordre admin du seed et de `reorderStats` : requis dès qu'un `context` est fourni, interdit
 * sinon (sans contexte, aucun seed). C'est le monde `espece` de `layout_config` aplati, dérivé UNE
 * fois par le Content (story `backlog-sommaire-10`, AC10) ; le store le capture dans la closure de
 * `reorderStats` comme `visuConfig`. Jamais de défaut : un câblage oublié ne compile pas.
 */
type SeedOrdonne =
  | { context: FicheContext; ordreFiche: readonly string[] }
  | { context?: undefined; ordreFiche?: undefined }

/**
 * Monte une instance de store fiche isolée. Les options (état initial, résolveur de
 * largeur) sont capturées au PREMIER render et figées pour la durée de vie du Provider
 * (instance créée 1× — changer les props ensuite ne recrée pas le store, AC2).
 */
export function FicheStoreProvider({ children, context, visuConfig, ordreFiche, rang = null, restoreFromUrl, kpiEpingle = false, perimetreEspeceDisponible = false, ...options }: FicheStoreProviderProps) {
  const storeRef = useRef<FicheStore | null>(null)
  // Story backlog-admin-parite-personnaliser-icone-titre (T5) — ÉCRIVAIN UNIQUE de la
  // décoration admin (icône / titre / nom des visus fiche). Posé À CHAQUE RENDER du
  // provider, et non dans le bloc d'initialisation du store ci-dessous, pour deux raisons :
  //   1. le store est créé UNE fois pour la vie du provider, alors qu'en navigation client
  //      d'une fiche à l'autre React peut RÉUTILISER l'instance de provider — la décoration
  //      resterait alors celle du taxon précédent ;
  //   2. `visuConfig` absent doit REMETTRE À ZÉRO, pas conserver l'état d'avant.
  // Exécuté pendant le render du parent, donc avant tout render d'enfant : les seams
  // (`ficheVisuLabel`, `FichePromotedChartCard`) lisent une valeur déjà installée.
  setFicheVisuDecorations(visuConfig)
  if (storeRef.current === null) {
    // Restauration d'URL (story 17-7, T2) — état initial dérivé de `window.location.search`.
    // Lecture UNE seule fois au montage (`window` dispo : provider sous `ssr:false`). Priorité
    // seed < restauration < options explicites (ces dernières = échappatoire tests).
    // Story 18-2 (AC1) : le `context` (`'espece'`/`'taxon'`) filtre le `statsOrder`
    // restauré aux clés VALIDES dans ce contexte (garde URL `?stats=` hors-contexte —
    // ex. `sunburstTaxo` forgé sur une fiche espèce est droppé). `context` absent ⇒
    // aucun filtrage (rétrocompat dure).
    const restore: CreateFicheStoreOptions =
      restoreFromUrl && typeof window !== 'undefined'
        ? buildFicheRestoreOptions(window.location.search, context, { perimetreEspeceDisponible })
        : {}
    // Seed registre-driven (C6) + filtre admin 12-2 si un contexte est fourni — les
    // options explicites priment (échappatoire tests / cas spéciaux).
    const seeded: CreateFicheStoreOptions = context
      ? {
          // Story seuil-rang : `rang` propagé au seed (visus seuillées hors fenêtre exclues du
          // montage) ET au ré-ordonnancement (une stat ré-activée reste gatée par son seuil).
          ...seedFicheVisibilityAdmin(context, visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche, rang, kpiEpingle),
          // Story 18-14 : l'activation d'une stat re-dérive l'ordre admin (même source d'ordre que
          // le chipset) plutôt que d'appender en fin ; sans repli, l'affichage replie (story 11b).
          reorderStats: (keys: string[]) =>
            ficheOrderVisibleStats(context, visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche, keys, rang),
          ...restore,
          ...options,
        }
      : { ...restore, ...options }
    storeRef.current = createFicheStore(seeded)
  }
  return (
    <FicheStoreContext.Provider value={storeRef.current}>
      {children}
    </FicheStoreContext.Provider>
  )
}

/**
 * Lit l'instance de store du Context et y abonne le composant via un sélecteur.
 * THROW explicite si utilisé hors `<FicheStoreProvider>` (AC2) — aucun fallback
 * silencieux vers un singleton global.
 */
export function useFicheStore<T>(selector: (state: FicheStoreState) => T): T {
  const store = useContext(FicheStoreContext)
  if (store === null) {
    throw new Error(
      'useFicheStore doit être utilisé à l’intérieur d’un <FicheStoreProvider>.',
    )
  }
  return useStore(store, selector)
}

/**
 * Récupère l'INSTANCE `FicheStore` (Zustand vanilla, qui A `.getState()`) du Context,
 * SANS s'y abonner (`useContext` seul, jamais `useStore`) — story 19-1, Dev Notes point #1.
 *
 * Distinct de `useFicheStore` (hook sélecteur, s'abonne et re-render). C'est un hook utilisé
 * AU RENDER pour OBTENIR l'instance, qu'on capture ensuite dans une closure (ex.
 * `ficheChartHost(instance, …)`) où `instance.getState().filters` est lu AU CLIC (vanilla,
 * hors cycle de render → aucune violation des règles des hooks). Le montage du bouton par les
 * bindings fiche (story 19-2) consomme cet accesseur ; 19-1 ne fait que le livrer.
 *
 * THROW hors Provider (AC2) — même garde que `useFicheStore`, aucun fallback singleton.
 */
export function useFicheStoreApi(): FicheStore {
  const store = useContext(FicheStoreContext)
  if (store === null) {
    throw new Error(
      'useFicheStoreApi doit être utilisé à l’intérieur d’un <FicheStoreProvider>.',
    )
  }
  return store
}
