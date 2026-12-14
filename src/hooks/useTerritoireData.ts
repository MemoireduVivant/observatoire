// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Hook orchestrateur des chargements `/api/territoires/*` pour une page territoire.
 *
 * Charge en parallèle (`Promise.all`) les 5 endpoints territoire (synthese, pheno,
 * taxonomie, statuts, stats), construit les Maps `communeData` / `speciesData`
 * via `dataJoiner`, peuple le store Zustand, et applique les filtres + l'ordre
 * `?stats=key1,...` depuis l'URL une fois les données disponibles.
 *
 * Utilise un seul `AbortController` pour annuler tous les fetches au démontage
 * ou au changement `(type, code)`.
 */

import { useEffect, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import {
  loadTerritoireSynthese,
  loadTerritoirePheno,
  loadTerritoireTaxonomie,
  loadTerritoireStatuts,
  loadTerritoireStats,
  type TerritoireStats,
} from '../utils/csvLoader'
import { joinCommuneData, joinSpeciesData } from '../utils/dataJoiner'
import { applyFiltersFromURL } from '../utils/urlUtils'
import type { SyntheseInsee, PhenoMoisInsee, Taxonomie, ListeRouge, Statut } from '../types'
import { gateListePreferee, type ResolvedStatutsConfig } from '../lib/statutsConfig'
import { useDiffusionAffichage } from '../contexts/DiffusionAffichageContext'
import { encartDiffusionVisible } from '../lib/diffusionAffichageCore'
import { estTypeGrille } from '../lib/typesTerritoire'

/**
 * Charge les données territoire et alimente le store Zustand.
 *
 * @param type - Type de territoire (`'com'` / `'znieff'` / `'ens'` / `'pnr'` / `'rnn'` / `'epci'` / `'mailles'`)
 * @param code - Code zone (INSEE pour communes, code GeoNature pour autres)
 * @param statutsConfig - `statuts_config` RÉSOLUE par la page serveur (story
 *   `backlog-lr-territoire-verdict-partage`, AC5) : sa Liste rouge préférée, gatée, décide de la
 *   Liste rouge de chaque espèce dans `joinSpeciesData`, et sa définition patrimoniale du verdict
 *   `patrimoniale` de chaque espèce (story `backlog-patrimoniale-definition-instance`).
 * @param regionRef - région de référence du tenant, normalisée par la page serveur.
 * @returns `{ loading, error, nomZone }` — `loading` reflète `communeDataLoading` du store ;
 *   `nomZone` est défini en deux passes (early via `loadTerritoireStats` puis confirmé après `Promise.all`)
 */
export function useTerritoireData(
  type: string,
  code: string,
  statutsConfig: ResolvedStatutsConfig,
  regionRef: readonly string[],
  // Faux sur une surface sans encart (intégration) : aucun filtre « ici » sans commande visible.
  avecEncart = true,
  // Le type est une grille (famille `grille`, story backlog-territoires-7, D7-3) : la page le tire de
  // la liste des types qu'elle reçoit en prop. Pas du store : la page appelle ce hook AVANT l'effet
  // qui y pose la liste. Sans argument (intégration), la famille d'un historique : `mailles` seul.
  grille: boolean = estTypeGrille(type, [])
) {
  // ⚠️ La préférence passe par `gateListePreferee`, jamais `carte.listePreferee` brute : une
  // liste que l'admin a masquée n'est pas honorée (règle S6).
  const listePreferee = gateListePreferee(statutsConfig)
  // Clé stable pour les dépendances de l'effet : un tableau neuf à chaque rendu relancerait
  // les cinq chargements.
  const cleRegion = regionRef.join('|')
  // Même raison pour la définition patrimoniale (un `Set` n'est pas comparable par référence
  // d'un rendu à l'autre une fois désérialisé).
  const clePatrimoniale = `${[...statutsConfig.patrimoniale.categoriesLr].sort().join(',')}|${statutsConfig.patrimoniale.protection}`
  const {
    updateCommuneData,
    setSpeciesData,
    setCommuneDataLoading,
    setSpeciesDataLoading,
    resetFiltersOnCommuneChange,
    communeDataLoading,
    communeData,
    speciesData,
    setFilter,
    setStatsFromURL,
  } = useAppStore()
  // Story backlog-sensibilite-11 (D11-9, AC14) : encart coupé ⇒ plus de filtre « Afficher ». Ni lu
  // dans l'URL, ni gardé dans le store (un filtre posé ailleurs, puis la page rechargée sous un
  // réglage neuf) : sans filtre posé, le lien de partage ne l'encode pas non plus.
  const diffusionFiltrable = encartDiffusionVisible(useDiffusionAffichage()) && avecEncart
  const selectedDiffusion = useAppStore((s) => s.filters.selectedDiffusion)
  useEffect(() => {
    if (!diffusionFiltrable && selectedDiffusion !== null) setFilter('selectedDiffusion', null)
  }, [diffusionFiltrable, selectedDiffusion, setFilter])

  const [error, setError] = useState<string | null>(null)
  const [nomZone, setNomZone] = useState<string | null>(null)

  useEffect(() => {
    resetFiltersOnCommuneChange()
  }, [type, code, resetFiltersOnCommuneChange])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    setCommuneDataLoading(true)
    setError(null)

    const run = async () => {
      try {
        // Lancer les stats en premier pour afficher le nom dès que possible dans l'écran de chargement.
        // Pour une grille (`mailles`, `m5`…), on saute l'appel : une maille n'a ni nom propre (le
        // code suffit comme nom) ni liste latérale, la liste des zones (21 915 mailles M5 sur
        // herpéto) n'aurait ici aucun usage. La vue `territoire_stats_summary` les porte pourtant
        // (la choroplèthe en dépend).
        const statsPromise: Promise<TerritoireStats[]> = grille
          ? Promise.resolve([])
          : loadTerritoireStats(type, signal)
        statsPromise.then((statsData: TerritoireStats[]) => {
          const zoneStat = statsData.find((s: TerritoireStats) => s.code === code)
          if (zoneStat?.nom && !signal.aborted) setNomZone(zoneStat.nom)
        }).catch(() => { /* fire-and-forget — l'erreur réelle est déjà catchée par Promise.all ci-dessous */ })

        const [
          syntheseData,
          phenoData,
          taxonomieData,
          statutsPayload,
          statsData,
        ] = await Promise.all([
          loadTerritoireSynthese(type, code, signal) as Promise<SyntheseInsee[]>,
          loadTerritoirePheno(type, code, signal) as Promise<PhenoMoisInsee[]>,
          loadTerritoireTaxonomie(type, code, signal) as Promise<Taxonomie[]>,
          loadTerritoireStatuts(type, code, signal),
          statsPromise,
        ])

        if (signal.aborted) return

        const listesRougesData: ListeRouge[] = statutsPayload.listesRouges ?? []
        const statutsData: Statut[] = statutsPayload.statuts ?? []

        const communeDataMap = joinCommuneData(syntheseData, phenoData)
        const speciesDataMap = joinSpeciesData(
          syntheseData,
          taxonomieData,
          listesRougesData,
          statutsData,
          regionRef,
          listePreferee,
          statutsConfig.patrimoniale
        )

        // Enrichir avec le nom de la zone depuis les stats
        const zoneStat = statsData.find((s: TerritoireStats) => s.code === code)
        const nom = zoneStat?.nom ?? code
        setNomZone(nom)

        const zoneDetail = communeDataMap.get(code)
        if (zoneDetail) {
          zoneDetail.nom = nom
          updateCommuneData(code, zoneDetail)
        }

        setSpeciesData(speciesDataMap)
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return
        if (!signal.aborted) {
          console.error('❌ Erreur lors du chargement des données territoire:', err)
          setError('Erreur lors du chargement des données')
        }
      } finally {
        if (!signal.aborted) {
          setCommuneDataLoading(false)
          setSpeciesDataLoading(false)
        }
      }
    }

    run()
    return () => { controller.abort() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, code, grille, listePreferee, cleRegion, clePatrimoniale])

  // Appliquer les filtres et stats depuis l'URL après chargement des données
  useEffect(() => {
    if (!communeDataLoading && communeData && speciesData) {
      applyFiltersFromURL(setFilter, setStatsFromURL, { diffusionFiltrable })
    }
  }, [setFilter, setStatsFromURL, communeDataLoading, communeData, speciesData, diffusionFiltrable])

  return {
    loading: communeDataLoading,
    error,
    nomZone,
  }
}
