// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { ordreAffiche, type AffichageFiche } from '@/hooks/groupesAffiches'
import { useGroupesAffichesDeLaFiche } from '@/hooks/useGroupesAffichesFiche'
import React, { useEffect, useMemo, useState } from 'react'
import { ShareProvider } from './ShareContext'
import { useFicheStore, useFicheStoreApi } from '@/store/FicheStoreProvider'
import {
  buildFicheShareWorld,
  projectFicheFiltersToShare,
  ficheHasActiveFilters,
  type FicheShareKpi,
} from '@/lib/fiches/ficheShareWorld'
import type { ShareMode, ShareNotify } from './shareWorld'
import type { TaxonANommer } from '@/lib/nomsFr/nomAffichableTaxon'

/**
 * `FicheShareProvider` — adaptateur de la surface FICHE (story 14-2b).
 *
 * Pendant de `TerritoireShareProvider` : il lit le store FICHE (factory isolé, jamais le
 * singleton `useAppStore`), reçoit l'identité en props (elle n'est PAS dans le store) et fournit
 * le `ShareWorld` construit par le builder pur au `ShareProvider` EXISTANT — aucun second
 * contexte n'est créé.
 *
 * ⚠️ ISOLATION (AD1/CS4) : ce module n'importe JAMAIS `@/store/useAppStore` ni `@/utils/urlUtils`,
 * et ne doit pas devenir le trou dans la coque. Verrouillé par le test-garde statique du commit 5.
 *
 * PORTÉE EXACTE de cette isolation — à ne pas surestimer : elle est de DONNÉES, pas de graphe de
 * modules. Depuis 14-2b, `fiche-taxon/FicheActionsBar.tsx` importe `ShareExportModal`, dont
 * l'import statique de `TerritoireShareProvider` (`:9`) tire `useAppStore` dans le graphe d'une
 * page fiche. En revanche, plus AUCUN onglet ne lit ce singleton depuis le défork 14-3 :
 * `PartagerTab` et ses étages ne consomment que le world injecté (AC12). Ce que l'isolation
 * garantit vraiment : AUCUN
 * état de la fiche ne TRANSITE par le store territoire — le world injecté ici est construit à
 * 100 % depuis le store fiche, donc le lien partagé, les pastilles et le QR ne peuvent pas hériter
 * de l'exploration d'un territoire précédemment visité (le singleton survit aux navigations).
 *
 * ⚠️ POURQUOI CE PROVIDER EST OBLIGATOIRE autour de la modale : sans lui, le tronc s'auto-enveloppe
 * en `TerritoireShareProvider` (`ShareExportModal.tsx:1526-1536`, stratégie A). La fiche
 * partagerait alors un monde TERRITOIRE — sans erreur ni crash, donc silencieusement. Verrouillé
 * par le test-garde comportemental du commit 5.
 */

export interface FicheShareProviderProps {
  /** `/espece/60585` | `/taxon/famille/186141`. */
  canonicalPath: string
  /** Nom d'affichage résolu (le call-site garantit un non-`undefined`). */
  titre: string
  /** `'Espèce'` | `RANG_LIBELLE[rang]`. */
  rangLabel: string
  /** `null` pendant le chargement — `data.stats` est nullable. */
  kpi?: FicheShareKpi | null
  /** Ouverture de la modale — (ré)initialise `shareMode`, comme côté territoire. */
  isOpen: boolean
  /**
   * Notification UI (Toaster) — story 14-6, T3. Reçue EN PROP d'un call-site autorisé (via
   * `useNotify`), jamais lue d'un store ici : l'isolation AD1/CS4 interdit à ce module de nommer
   * `useAppStore` (test-garde statique). Forwardée telle quelle au builder. Absente ⇒ no-op.
   */
  notify?: ShareNotify
  /**
   * Résolveur code_zone → nom de zone pour la pastille « Lieu » — story 14-6, T4. Même discipline :
   * injecté en prop (le call-site header détient `availableTerritoires`), forwardé au builder.
   */
  resolveLieuLabel?: (code: string) => string
  /** Nombre de sous-espèces observées (fiche espèce) : libellé de la pastille du périmètre. */
  nbSousEspeces?: number
  /** L'affichage de la fiche (story `backlog-sommaire-11b`) : l'ordre affiché des exports en dérive. */
  affichage: AffichageFiche
  /** Le taxon de la fiche, à nommer dans le CSV de répartition (`nom_valide`, `nom_francais`, D-N12). */
  taxon?: TaxonANommer
  /** `nom_taxon` et nom du fichier du CSV de répartition, quand `titre` est le nom français (AC5). */
  nomTaxonExport?: string
  children: React.ReactNode
}

export function FicheShareProvider({
  canonicalPath, titre, rangLabel, kpi, isOpen, notify, resolveLieuLabel, nbSousEspeces, affichage, taxon, nomTaxonExport, children,
}: FicheShareProviderProps) {
  // Le taxon arrive en objet littéral, neuf à chaque rendu : le world dépend de ses champs, pas de
  // son identité (sinon il se reconstruirait à chaque rendu).
  const taxonRang = taxon?.rang
  const taxonLatin = taxon?.latin
  const taxonNomVern = taxon?.nomVern
  const taxonCdRef = taxon?.cdRef
  const filters = useFicheStore((s) => s.filters)
  const statsOrder = useFicheStore((s) => s.statsOrder)
  // Story `backlog-sommaire-11b` (AC4) : l'ordre AFFICHÉ, pour l'export ; le lien garde `statsOrder`
  // brut. Composé par le même hook que la grille, sans ses gates de données (le binding seul les
  // connaît) : un graphique gaté reste à sa place relative, l'export ne trouve pas sa carte.
  const { groupes } = useGroupesAffichesDeLaFiche(affichage)
  const statsOrderAffiche = useMemo(() => ordreAffiche(groupes), [groupes])
  const statsDirty = useFicheStore((s) => s.statsDirty)
  // Story 14-5 — composition + cycle de vie, lus du STORE FICHE (seedé par props RSC).
  // ⚠️ JAMAIS `useAppStore` ici : l'isolation AD1/CS4 est verrouillée par un test-garde statique.
  const adminShareConfig = useFicheStore((s) => s.adminShareConfig)
  const adminBetaFeatures = useFicheStore((s) => s.adminBetaFeatures)
  // Story 14-8 — matière du CSV agrégé fiche (UNION brute, grain A). Lue du STORE FICHE isolé,
  // JAMAIS `useAppStore` : `rows` est le seul chemin vers la répartition territoriale du taxon.
  const rows = useFicheStore((s) => s.rows)
  const storeApi = useFicheStoreApi()

  // `hasActiveFilters` DOIT être calculé en amont du world : `shareMode` en dépend, et le world
  // dépend de `shareMode`. Le lire depuis `world.snapshot()` créerait une dépendance circulaire.
  // Les deux helpers purs du builder évitent de dupliquer le prédicat (et donc de le voir dériver).
  const hasActiveFilters = useMemo(
    () => ficheHasActiveFilters(projectFicheFiltersToShare(filters)),
    [filters]
  )

  // `shareMode` est possédé par l'adaptateur (parité `ShareContext.tsx:102-107`).
  const [shareMode, setShareMode] = useState<ShareMode>('filtered')
  useEffect(() => {
    if (isOpen) setShareMode(hasActiveFilters ? 'filtered' : 'full')
  }, [isOpen, hasActiveFilters])

  // `origin` est lu ICI (frontière React/navigateur) et INJECTÉ dans le builder, qui reste pur.
  const origin = typeof window === 'undefined' ? '' : window.location.origin

  const world = useMemo(
    () =>
      buildFicheShareWorld({
        canonicalPath,
        titre,
        rangLabel,
        filters,
        statsOrder,
        statsOrderAffiche,
        statsDirty,
        // 14-5 — les clés BRUTES descendent jusqu'au builder, qui appelle `getShareConfig` :
        // l'arbitrage reste au seul helper qui sache (cascade), pas ici.
        adminShareConfig,
        adminBetaFeatures,
        kpi,
        shareMode,
        setShareMode,
        // Lecture FRAÎCHE du store (hors cycle de render). Le contrat exige un `FilterState` alors
        // que le store porte un `FicheFilterState` ⇒ on PROJETTE (jamais un cast : les deux formes
        // n'ont pas les mêmes clés, un cast mentirait au consommateur). Chemin mort côté fiche —
        // seul le ZIP l'appelle, et il sort tôt sur `!speciesData` — mais le type doit tenir.
        snapshotNow: () => {
          const s = storeApi.getState()
          return {
            statsOrder: s.statsOrder,
            statsOrderAffiche,
            filters: projectFicheFiltersToShare(s.filters),
          }
        },
        origin,
        // 14-6 — capacités injectées EN PROP (jamais lues d'un store ici, isolation AD1/CS4).
        notify,
        resolveLieuLabel,
        // 14-8 — matière du CSV agrégé fiche (lue du store fiche isolé).
        repartitionRows: rows,
        nbSousEspeces,
        // backlog-noms-fr-4 : le taxon nommé du CSV de répartition, et son `nom_taxon` figé (AC5).
        taxon: taxonRang && taxonLatin ? { rang: taxonRang, latin: taxonLatin, nomVern: taxonNomVern, cdRef: taxonCdRef } : undefined,
        nomTaxonExport,
      }),
    // Dep array COMPLÈTE — leçon 14-2a : un world dont l'identité vient d'ailleurs (props, ici)
    // figerait le libellé du premier rendu si on omettait `titre`/`rangLabel`/`canonicalPath`.
    [canonicalPath, titre, rangLabel, filters, statsOrder, statsOrderAffiche, statsDirty,
     adminShareConfig, adminBetaFeatures, kpi, shareMode, storeApi, origin, notify, resolveLieuLabel, rows, nbSousEspeces,
     taxonRang, taxonLatin, taxonNomVern, taxonCdRef, nomTaxonExport]
  )

  return <ShareProvider world={world}>{children}</ShareProvider>
}
