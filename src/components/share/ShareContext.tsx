// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { ordreAfficheTerritoireDepuis, useClesAfficheesTerritoire } from '@/hooks/useGroupesAffichesTerritoire'
import React, { createContext, useContext, useCallback, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store/useAppStore'
import { generateTerritoireShareLink } from '@/utils/urlUtils'
import { libelleType } from '@/lib/typesTerritoire'
import { computePeriodeFromSpecies } from '@/utils/exportUtils'
import { isExcludableFilterKey } from '@/utils/filterHelpers'
import { FILTER_LABELS, gateTabs, gateOptions } from '@/utils/shareExportHelpers'
import { libellesValeursFiltre } from '@/lib/filterConfig'
import { getShareConfig } from '@/lib/shareConfig'
import { creditCarteDepuisEtat } from '@/lib/carte/creditCarteAffichee'
import { useDiffusionAffichage } from '@/contexts/DiffusionAffichageContext'
import { hachuresDiffusionVisible } from '@/lib/diffusionAffichageCore'
// Depuis le noyau PUR (`betaFlags`), jamais `betaFeatures` : ce fichier est un Client
// Component, et `betaFeatures` importe `pool`.
import { DEFAULT_BETA_FEATURES } from '@/lib/betaFlags'
import {
  computeActiveSpeciesData,
  computeFicheStats,
  computeSignaStats,
  computeTerrainStats,
} from '@/lib/export/territoireShareStats'
import { buildTerritoireShareUrl, type TerritoireShareBase } from '@/lib/export/territoireShareUrl'
import type { FilterState } from '@/types'
import type { ShareWorld, ShareFilterState } from './shareWorld'

/**
 * `ShareContext` — le tuyau React (story 14-2a). Le tronc `ShareExportModal` lit son
 * `ShareWorld` via `useShareWorld()`. `TerritoireShareProvider` est le SEUL endroit qui
 * importe `useAppStore` + `urlUtils` + `territoireConfig` : c'est là que vivent tous les
 * couplages territoire, hors du tronc (world-agnostic par construction).
 *
 * Note importante : ce module N'EST PAS le tronc — l'AC grep (`useAppStore|urlUtils|
 * territoireConfig` interdits) porte sur `ShareExportModal.tsx` uniquement.
 */

const ShareContext = createContext<ShareWorld | null>(null)

export function useShareWorld(): ShareWorld {
  const world = useContext(ShareContext)
  if (!world) {
    throw new Error('useShareWorld doit être utilisé dans un ShareProvider (TerritoireShareProvider / FicheShareProvider)')
  }
  return world
}

export function ShareProvider({ world, children }: { world: ShareWorld; children: React.ReactNode }) {
  return <ShareContext.Provider value={world}>{children}</ShareContext.Provider>
}

/**
 * Le contexte est-il présent dans l'arbre ? (stratégie A d'auto-enveloppe du tronc).
 * Garde alignée sur celle de `useShareWorld` (`!world`) : sinon un provider fournissant
 * `undefined` répondrait `true` ici et ferait throw le tronc là-bas, en accusant à tort
 * l'absence de provider.
 */
export function useHasShareWorld(): boolean {
  return !!useContext(ShareContext)
}

interface TerritoireShareProviderProps {
  type: string
  code: string
  nomZone?: string
  isOpen: boolean
  children: React.ReactNode
}

export function TerritoireShareProvider({ type, code, nomZone, isOpen, children }: TerritoireShareProviderProps) {
  // ─ Store ─
  const speciesData = useAppStore((s) => s.speciesData)
  const communeData = useAppStore((s) => s.communeData)
  const statsOrder = useAppStore((s) => s.statsOrder)
  // Story `backlog-sommaire-11b` (AC4) : l'ordre AFFICHÉ, pour l'export ; `statsOrder` reste l'URL.
  const statsOrderAffiche = useClesAfficheesTerritoire() as string[]
  const adminStatsLabels = useAppStore((s) => s.adminStatsLabels)
  const filters = useAppStore((s) => s.filters)
  const typesTerritoire = useAppStore((s) => s.typesTerritoire)
  const storeRemoveFilter = useAppStore((s) => s.removeFilter)
  // Les DEUX clés de composition sont lues : `share_config` (cible) et `share_menu` (legacy),
  // parce que la cascade de `getShareConfig` a besoin des deux pour trancher. Aucun autre
  // call-site ne doit les lire — c'est le helper qui sait, pas l'appelant (14-5, AC4).
  const adminShareConfig = useAppStore((s) => s.adminShareConfig)
  const adminShareMenu = useAppStore((s) => s.adminShareMenu)
  // Flags beta déjà RÉSOLUS serveur, hydratés par les RSC via initFromAdminConfig (D2).
  const adminBetaFeatures = useAppStore((s) => s.adminBetaFeatures)

  const { periodeDebut: periodeMin, periodeFin: periodeMax } = useMemo(
    () => computePeriodeFromSpecies(speciesData),
    [speciesData]
  )

  // hasActiveFilters — verbatim useShareExportState (exclut meta keys)
  const hasActiveFilters = useMemo(() => {
    return Object.entries(filters)
      .filter(([key]) => !isExcludableFilterKey(key))
      .some(([, val]) => val !== null)
  }, [filters])

  // filterSummary — verbatim useShareExportState (D3 : selectedAnnee masqué quand plage active)
  const filterSummary = useMemo(() => {
    const hasRange = filters.anneeDebut != null || filters.anneeFin != null
    return Object.entries(filters)
      .filter(([key, val]) => key !== 'activeFilters' && key !== 'excludeIncompleteYear' && key !== 'viewPresent' && val !== null)
      .filter(([key]) => !(hasRange && key === 'selectedAnnee'))
      .map(([key, val]) => {
        const label = FILTER_LABELS[key] ?? key
        // Rangs taxonomiques : libellés français (registre, `valeursLatines`), énumérés en entier.
        // Ce résumé alimente la ligne de contexte de Partager, le badge PNG et la fiche synthèse.
        const libelle = libellesValeursFiltre(key, val)
        const display = Array.isArray(libelle) ? libelle.join(', ') : String(libelle)
        return `${label} : ${display}`
      })
      .join(' · ')
  }, [filters])

  // shareMode — possédé par le provider (verbatim tronc :101-107)
  const [shareMode, setShareMode] = useState<'filtered' | 'full'>('filtered')
  useEffect(() => {
    if (isOpen) {
      setShareMode(hasActiveFilters ? 'filtered' : 'full')
    }
  }, [isOpen, hasActiveFilters])

  // Agrégateurs (fonctions pures du commit 1)
  const activeSpeciesData = useMemo(
    () => computeActiveSpeciesData(speciesData, filters, shareMode),
    [speciesData, filters, shareMode]
  )
  const ficheStats = useMemo(
    () => computeFicheStats(activeSpeciesData, periodeMax, filters),
    [activeSpeciesData, periodeMax, filters]
  )
  // Story backlog-sensibilite-11 (AC9) : les mois tramés des PDF suivent le signal `hachures`.
  const hachures = hachuresDiffusionVisible(useDiffusionAffichage())
  const signaStats = useMemo(
    () => computeSignaStats(activeSpeciesData, filters, { hachures }),
    [activeSpeciesData, filters, hachures]
  )
  const terrainStats = useMemo(
    () => computeTerrainStats(communeData, activeSpeciesData, undefined, { hachures }),
    [communeData, activeSpeciesData, hachures]
  )

  // Période corrigée pour les fiches — tient compte des filtres année (verbatim tronc :122-142)
  const fichePeriodeDebut = useMemo(() => {
    if (shareMode !== 'filtered') return periodeMin
    const { anneeDebut, anneeFin, selectedAnnee } = filters
    const hasRange = anneeDebut != null || anneeFin != null
    if (hasRange && anneeDebut != null) return anneeDebut
    if (!hasRange && selectedAnnee != null) {
      return Array.isArray(selectedAnnee) ? Math.min(...selectedAnnee) : selectedAnnee
    }
    return periodeMin
  }, [shareMode, filters, periodeMin])

  const fichePeriodeFin = useMemo(() => {
    if (shareMode !== 'filtered') return periodeMax
    const { anneeDebut, anneeFin, selectedAnnee } = filters
    const hasRange = anneeDebut != null || anneeFin != null
    if (hasRange && anneeFin != null) return anneeFin
    if (!hasRange && selectedAnnee != null) {
      return Array.isArray(selectedAnnee) ? Math.max(...selectedAnnee) : selectedAnnee
    }
    return periodeMax
  }, [shareMode, filters, periodeMax])

  const activeFicheFilterSummary = shareMode === 'filtered' ? filterSummary : ''

  // Libellés du segmented + phrase de contexte (14-3, D3) — le tronc les rendait EN DUR
  // (« Territoire filtré »/« Territoire entier »), y compris monté sur une fiche : c'est la
  // dette D7 de 14-2b. Un libellé qui nomme la surface est une donnée du world.
  const scopeLabels = useMemo(
    () => ({ filtered: 'Vue filtrée actuelle', full: 'Territoire entier' }),
    []
  )
  // `undefined` si aucun filtre actif (§4ter : « pas de faux choix »). Dérivé de `filterSummary`,
  // déjà calculé ci-dessus — pas d'une seconde lecture du store.
  const contextLine = useMemo(
    () => (hasActiveFilters ? `Le lien ouvrira ce territoire avec : ${filterSummary}` : undefined),
    [hasActiveFilters, filterSummary]
  )

  // Fabrication d'URL — base résolue (helper pur du commit 2)
  const urlBase: TerritoireShareBase = useMemo(
    () => ({ type, code, filters, statsOrder, shareMode }),
    [type, code, filters, statsOrder, shareMode]
  )
  const serializeLink = useCallback<ShareWorld['serializeLink']>(
    (args) => buildTerritoireShareUrl(urlBase, args),
    [urlBase]
  )
  const activeUrl = useMemo(() => {
    if (typeof window === 'undefined') return ''
    return buildTerritoireShareUrl(urlBase, { mode: 'quick' })
  }, [urlBase])

  // tabsPolicy résolue — et GATÉE beta (story 14-4, D3). C'est LE seul point de branchement
  // du gate : le tronc reçoit une policy déjà gatée et n'apprend jamais l'existence de
  // `beta_features`. Le rouvrir pour une politique transverse re-coupleraient la modale au
  // monde territoire, ce que 14-2a a payé cher pour éviter.
  //
  // Deux fallbacks qui divergent EXPRÈS (D7) : la composition est fail-OPEN (l'étape 3 de la
  // cascade rend les défauts tout-ON — un tenant dont la config n'a pas chargé garde ses
  // onglets), `DEFAULT_BETA_FEATURES` est fail-SAFE (cycle de vie — une capacité en test ne
  // s'expose jamais par accident).
  //
  // ⚠️ `getShareConfig` reçoit les DEUX clés brutes et tranche seul (cascade share_config >
  // shim share_menu > défauts). Ne jamais pré-arbitrer ici : le shim territoire est la branche
  // qui protège les instances en prod, il ne doit exister qu'à un seul endroit (AC4).
  const tabsPolicy = useMemo(() => {
    const composition = getShareConfig('territoire', {
      share_config: adminShareConfig,
      share_menu: adminShareMenu,
    })
    const beta = adminBetaFeatures ?? DEFAULT_BETA_FEATURES
    return {
      tabs: gateTabs(composition.tabs, beta),
      options: gateOptions(composition.options.partager, beta),
    }
  }, [adminShareConfig, adminShareMenu, adminBetaFeatures])

  const identity = useMemo(
    () => ({
      nomZone: nomZone ?? code,
      // Story backlog-territoires-5 (D5-8) : la liste résolue, jamais l'identifiant brut.
      typeLabel: libelleType(type, typesTerritoire ?? [], 'pluriel'),
      typeLabelSingular: libelleType(type, typesTerritoire ?? [], 'singulier'),
    }),
    [nomZone, code, type, typesTerritoire]
  )

  // Le contrat élargi (14-2b) expose `removeFilter?: (key: string) => void`. `strictFunctionTypes`
  // refuse d'y assigner directement le `(key: keyof FilterState) => void` du store (contravariance
  // du paramètre) : l'adaptateur restreint donc la clé ici, au seul endroit qui connaît le monde
  // territoire. Les clés reçues viennent d'un `Object.entries(filters)` du tronc — donc bien des
  // clés de `FilterState` côté territoire.
  const removeFilter = useCallback(
    (key: string) => storeRemoveFilter(key as keyof FilterState),
    [storeRemoveFilter]
  )
  const notify = useCallback<ShareWorld['notify']>((n) => useAppStore.getState().notify(n), [])
  const snapshotNow = useCallback(() => {
    const s = useAppStore.getState()
    return {
      statsOrder: s.statsOrder as string[],
      statsOrderAffiche: ordreAfficheTerritoireDepuis(s.statsOrder, s.adminLayoutTerritoire),
      filters: s.filters,
    }
  }, [])
  // Crédit de la carte d'un export (story backlog-carte-credits-3) : lu dans le store AU MOMENT de
  // la capture, comme `snapshotNow`, pour créditer le fond que la carte dessine à cet instant.
  const creditCarte = useCallback<NonNullable<ShareWorld['creditCarte']>>(
    (cible) => creditCarteDepuisEtat(useAppStore.getState(), cible),
    []
  )

  const snapshot = useCallback(
    () => ({ filters, statsOrder, filterSummary, hasActiveFilters }),
    [filters, statsOrder, filterSummary, hasActiveFilters]
  )

  const world: ShareWorld = useMemo(
    () => ({
      surface: 'territoire',
      identity,
      shareMode,
      setShareMode,
      scopeLabels,
      contextLine,
      snapshot,
      snapshotNow,
      serializeLink,
      activeUrl,
      stats: {
        activeSpeciesData,
        ficheStats,
        signaStats,
        terrainStats,
        periodeMin,
        periodeMax,
        fichePeriodeDebut,
        fichePeriodeFin,
        activeFicheFilterSummary,
      },
      tabsPolicy,
      speciesData,
      communeData,
      statsOrder,
      statsOrderAffiche,
      adminStatsLabels,
      // Cast localisé (14-2b) : une `interface` TS n'est pas implicitement assignable à
      // `Record<string, unknown>` (pas d'index signature implicite sur les interfaces), alors
      // qu'un `FilterState` satisfait bien le contrat `ShareFilterState` en pratique. Le cast
      // est confiné à l'adaptateur ; il n'élargit rien côté runtime.
      filters: filters as ShareFilterState,
      removeFilter,
      notify,
      creditCarte,
    }),
    // Deps COMPLÈTES (leçon 14-2a : un world figé au premier rendu ment en silence).
    [
      identity, shareMode, scopeLabels, contextLine, snapshot, snapshotNow, serializeLink, activeUrl,
      activeSpeciesData, ficheStats, signaStats, terrainStats, periodeMin, periodeMax,
      fichePeriodeDebut, fichePeriodeFin, activeFicheFilterSummary, tabsPolicy,
      speciesData, communeData, statsOrder, statsOrderAffiche, adminStatsLabels, filters, removeFilter, notify, creditCarte,
    ]
  )

  return <ShareContext.Provider value={world}>{children}</ShareContext.Provider>
}
