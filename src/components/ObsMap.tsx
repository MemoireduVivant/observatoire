// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useId, useRef, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import * as maplibregl from 'maplibre-gl'
import '@/lib/carte/workerMaplibre'
import { creerCarte } from '@/lib/carte/creerCarte'
import { estEchecDuWorker } from '@/lib/carte/echecDuWorker'
import CarteIndisponible from './carte/CarteIndisponible'
import type { CauseCarteIndisponible } from './carte/carteIndisponibleTextes'
import { VUE_INITIALE_NEUTRE } from '@/lib/carte/vueInitiale'
import { useAppStore } from '../store/useAppStore'
import { MAPTILER_CONFIG } from '../config/maptiler'
import { isBasemapDark, styleEmbarque, PREDEFINED_BASEMAPS, fondsParDefaut, fondServable } from '../lib/basemapConfig'
import { chargerStyleFond } from '../lib/carte/chargerStyleFond'
import { EXPORT_EXCLUDE_ATTR } from '../utils/exportCaptureFilter'
import { useChartRamp } from '../hooks/useChartRamp'
import { generateCategoricalColors } from '../utils/colors'
import { matchesSpeciesFilters } from '../utils/filterUtils'
import { isValueInFilter } from '../utils/filterHelpers'
import { GROUPE_KEYS } from '../utils/obsMapColors'
import { CLUSTER_MAX_ZOOM, GROUPE_SAFE_KEYS, GROUP2_SAFE_KEYS, buildClusterProperties, getClusterRadius, createDonutSVG, buildColorExpression, monthNameToNumber, type RawGeoJSON } from './ObsMapLayers'
import ObsPointTooltip from './carte/ObsPointTooltip'
import ObsMapControls from './ObsMapControls'
import { ObsMapCounterBadge, ObsMapTruncationBadge, ObsMapLoadingSpinner } from './ObsMapOverlays'
import { useObsMapData } from '../hooks/useObsMapData'
import { useEpaisseurContours } from '../contexts/EpaisseurContoursContext'
import { LARGEUR_CONTOUR_TERRITOIRE_PAGE, PALIERS_CONTOUR_MAILLES, couleurContourTheme, largeurContour } from '../lib/polygonOutline'
import { useGeoJsonDebounce } from '../hooks/useFicheMaillesData'
import TerritoireVolumineuxNotice from './TerritoireVolumineuxNotice'
import { normaliseDegrade } from '../lib/territoireVolumeCore'
import MaillesLegende from './carte/MaillesLegende'
import { CompteurDiffusionCarte } from './carte/CompteurDiffusionCarte'
import { useDiffusionAffichage } from '../contexts/DiffusionAffichageContext'
import { compteursCarteDiffusionVisible } from '../lib/diffusionAffichageCore'
import {
  carteTerritoireDefaut,
  CARTE_TERRITOIRE_LIBELLES,
  parseUrlMapTerritoire,
  type CarteTerritoireMode,
} from '../lib/carteTerritoireDefaut'
import { serializeTerritoireMaillesFiltres } from '../lib/territoireCarteFiltres'
import { replierAttribution } from '@/lib/carte/replierAttribution'
import { CADRE_CARTE, POSITION_BAS_GAUCHE } from '@/lib/carte/positionBasDeCarte'
import { formaterAttributionGeoHtml } from '@/lib/carte/creditsCarte'
import { lireBboxZone, specSourceContours } from '@/lib/carte/contoursTuiles'
import { brancherCurseurCouches } from '@/lib/carte/curseurCouches'
import { chargerContourZone, type ContourZone } from '@/lib/data/tableContours'
import { avecPreviewFetch } from '@/lib/previewFetch'
import { COUCHE_TUILE } from '@/lib/tuilesContoursContrat'
import type { BoiteCadrage } from '@/lib/zonage/cadrageEmprise'
import {
  computeChoroplethScale,
  buildFillColorExpression,
  extendBoundsFromGeometry,
  toggleLayerVisibility,
  RAMPE_MAILLES,
  type EchelleChoropleth,
} from '../lib/carteMaillesEchelle'

interface Props {
  type: string
  code: string
  /**
   * Mode demandé par l'URL (`?map=`), résolu côté SERVEUR par la page.
   *
   * ⚠️ **Côté serveur, et jamais par `useSearchParams()`** : c'est le patron de la fiche
   * (`EspeceMap`), et il évite de faire basculer l'arbre en rendu client pour lire un
   * paramètre que le serveur connaît déjà.
   *
   * Absent ⇒ le défaut du produit pour ce TYPE de territoire (`carteTerritoireDefaut`).
   */
  urlMap?: CarteTerritoireMode
}

/** Identifiants des couches de la vue RÉPARTITION. */
const MAILLES_SOURCE = 'territoire-mailles'
const MAILLES_LAYER_FILL = 'territoire-mailles-fill'
const MAILLES_LAYER_LINE = 'territoire-mailles-line'

/** Le contour de la zone en tuiles (story `backlog-contours-5-autres-surfaces`, D5-7). */
const ZONE_SOURCE_TUILES = 'zone-contours'

/**
 * La peinture du contour de la zone.
 * Largeur fixe, hors réglage (backlog-admin-27) : `zone-fill` est à 0,05 d'opacité, ce contour est
 * le seul repère du territoire de la page. Au cran 0, il disparaîtrait.
 */
const peintureZoneFill = (couleur: string) => ({ 'fill-color': couleur, 'fill-opacity': 0.05 })
const peintureZoneLine = (couleur: string) => ({ 'line-color': couleur, 'line-width': LARGEUR_CONTOUR_TERRITOIRE_PAGE, 'line-opacity': 0.8 })

/**
 * Pose le contour de la zone (story `backlog-contours-5-autres-surfaces`, D5-7), idempotente : retire
 * celui qui est posé, puis la source vectorielle et `zone-fill`, `zone-line` (les identifiants que
 * lit l'effet couleur), filtrées sur l'identifiant entier de la zone. Toujours SOUS les points. La
 * source `zone-boundary` du chemin GeoJSON est retirée avec lui (story `backlog-contours-7-retrait`).
 *
 * ⛔ `maxzoom` de la source = palier max de la table, jamais plus (D5-10) : MapLibre surzoome la
 * tuile du palier max jusqu'au zoom 18 ; au-delà, il demanderait des tuiles vides, et le contour
 * disparaîtrait au zoom 13.
 */
function poserContourZone(m: maplibregl.Map, contour: ContourZone, couleur: string) {
  for (const id of ['zone-line', 'zone-fill']) if (m.getLayer(id)) m.removeLayer(id)
  if (m.getSource(ZONE_SOURCE_TUILES)) m.removeSource(ZONE_SOURCE_TUILES)
  const avant = m.getLayer('unclustered-point') ? 'unclustered-point' : undefined
  m.addSource(ZONE_SOURCE_TUILES, specSourceContours(contour, contour.gabarit))
  const zone = {
    source: ZONE_SOURCE_TUILES,
    'source-layer': COUCHE_TUILE,
    // ⚠️ `['id']` est l'entier de la table, jamais le code : la tuile ne porte aucune propriété.
    filter: ['==', ['id'], contour.id] as maplibregl.FilterSpecification,
  }
  m.addLayer({ id: 'zone-fill', type: 'fill', ...zone, paint: peintureZoneFill(couleur) }, avant)
  m.addLayer({ id: 'zone-line', type: 'line', ...zone, paint: peintureZoneLine(couleur) }, avant)
}

interface MailleFeature {
  type: 'Feature'
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon
  /** ⚠️ Pas de période ici, contrairement à la fiche — décision écrite, relevé B12b §6. */
  properties: { code: string; nb_obs: number }
}

/**
 * La vue que porte l'adresse À CET INSTANT (`?map=`), passée par la whitelist.
 *
 * ⚠️ Lue dans `window.location`, jamais dans la prop `urlMap` : depuis que l'écriture passe par
 * `history.replaceState` (voir l'effet D9), le serveur ne re-rend plus la page à chaque bascule et
 * la prop garde la valeur servie au chargement. Seule l'adresse dit ce que la carte montre.
 */
function mapDeLAdresse(): CarteTerritoireMode | undefined {
  if (typeof window === 'undefined') return undefined
  return parseUrlMapTerritoire(new URLSearchParams(window.location.search).get('map'))
}

export default function ObsMap({ type, code, urlMap }: Props) {
  const chartRamp = useChartRamp()
  // Story backlog-sensibilite-11 (AC11) : le compteur suit le signal `compteursCarte`.
  const compteurDiffusionVisible = compteursCarteDiffusionVisible(useDiffusionAffichage())
  const groupeColors = useMemo<Record<string, string>>(() => {
    const colors = generateCategoricalColors(GROUPE_KEYS.length, chartRamp)
    return Object.fromEntries(GROUPE_KEYS.map((key, i) => [key, colors[i] ?? chartRamp[0]]))
  }, [chartRamp])

  const mapContainer = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const markersRef = useRef<Map<number, maplibregl.Marker>>(new Map())
  const groupeColorsRef = useRef(groupeColors)
  groupeColorsRef.current = groupeColors
  const donutConfigRef = useRef<{ safeKeys: { original: string; safe: string }[]; colors: Record<string, string>; highlightGroup?: string | null }>({
    safeKeys: GROUPE_SAFE_KEYS, colors: groupeColors,
  })

  const [isMapReady, setIsMapReady] = useState(false)
  // La carte n'a pas pu être créée, ou son worker ne s'est pas chargé : le message prend sa place.
  // Le changement de fond la recrée ; seule une création réussie lève la cause « navigateur ».
  const [panne, setPanne] = useState<CauseCarteIndisponible | null>(null)
  // Story backlog-popup-points-obs-cachees (D6) — le panneau partagé COMPTE lui-même les
  // features après déduplication : plus de `total` transmis, donc plus de risque qu'un
  // compte annoncé diverge de la liste affichée.
  //
  // ⚠️ Corollaire depuis `backlog-clic-cluster-territoire` : ce panneau n'a plus qu'UN seul
  // ouvreur, le clic sur un point non clusterisé. Tout ce qu'on lui passe, il l'annonce — un
  // appelant qui lui donnerait un sous-ensemble lui ferait donc dire un sous-compte, sans
  // qu'aucun test ne rougisse. `pointExact` reste passé explicitement pour la même raison
  // (son défaut `true` ment par omission).
  const [obsPanel, setObsPanel] = useState<{ features: any[]; pointExact: boolean } | null>(null)
  // Panneau de MAILLE — un seul état pour deux contenus possibles, patron `EspeceMap` (D2 de B10).
  const [maillePanel, setMaillePanel] = useState<{ code: string; nbObs: number } | null>(null)
  const [pointCount, setPointCount] = useState(0)

  // ─── Mode de carte (story B12b) ───────────────────────────────────────────
  //
  // ⛔ **Le défaut vient d'un module dédié, jamais d'un littéral ici** : `carteTerritoireDefaut`
  // est le SEUL site de déclaration du défaut territoire, et la garde statique
  // `carteFicheDefautCablage.test.ts` interdit tout second site — y compris dans ce fichier.
  // ⚠️ `?map=` honore le VISITEUR ; il ne re-décide pas du périmètre par type (AC03).
  // ⛔ L'adresse d'abord, la prop ensuite : cette carte est montée DEUX fois à la fois (la page et
  // son plein écran, `ZoneDashboards`), et remontée quand la stat est masquée puis réaffichée. Une
  // instance qui démarrerait sur la prop servie repartirait sur la vue d'avant la bascule, puis
  // réécrirait l'adresse à l'envers.
  const [mode, setMode] = useState<CarteTerritoireMode>(() => mapDeLAdresse() ?? urlMap ?? carteTerritoireDefaut(type))
  const radiogroupId = useId()

  const { filters, mapStyle, setMapStyle, speciesData, adminBasemapsConfig, adminThemeConfig, adminMapConstraintsConfig, adminAttributionGeo } = useAppStore()
  // Épaisseur des contours réglée par l'admin (backlog-admin-27), posée par la page.
  const facteurContour = useEpaisseurContours()
  // Couleur des contours du thème selon le fond COURANT (backlog-admin-28, AC2). Une ref, pas une
  // dépendance de l'effet des mailles : changer de couleur ne doit pas reposer leurs données. Tenue
  // à jour par l'effet de recoloration, qui recolore aussi les mailles déjà posées.
  const couleurContourRef = useRef(
    couleurContourTheme(
      adminThemeConfig,
      isBasemapDark(mapStyle, adminBasemapsConfig?.dark_basemaps ?? ['satellite'], adminBasemapsConfig?.custom ?? []),
    ),
  )
  // Story A3 (AC11) — le contrôle d'attribution est remplacé quand la mention de source
  // des contours arrive (elle arrive APRÈS le montage : cf. l'effet dédié plus bas).
  const attributionCtrlRef = useRef<maplibregl.AttributionControl | null>(null)

  // ⛔ **AC05 — le gate est sur le CHARGEMENT, et c'est lui qui fait tout le gain.** Sur un
  // EPCI, un PNR ou une RNN ouverts sans paramètre, `/api/territoires/points` n'est **pas
  // appelée** : zéro requête, pas « une requête rapide ». Mesuré par B12a : 6 813 Ko de comptes
  // rendus pour en dessiner 12,4 %.
  const { rawPoints, isFetching, isTruncated, degrade } = useObsMapData(type, code, mode === 'points')

  // ─── Chargement des mailles (story B12b) ──────────────────────────────────
  //
  // ⚠️ Le cœur est PARTAGÉ avec la carte de fiche (`useGeoJsonDebounce`) : même debounce, même
  // `AbortController`, même dégradé gracieux. Seule la SÉRIALISATION diffère, parce que les
  // filtres du territoire vivent dans le store Zustand global et non dans un `FicheFilterState`.
  //
  // ⛔ **`selectedDate` porte des PAIRES année-mois**, que `?mois=` et `?annees=` ne savent pas
  // exprimer : un axe `dates` les transporte telles quelles. Sans lui, deux dates cliquées
  // devenaient quatre combinaisons et la carte peignait plus que le filtre ne retient — muet.
  const maillesQuery = useMemo(
    () => serializeTerritoireMaillesFiltres(type, code, filters, speciesData),
    [type, code, filters, speciesData],
  )
  const { geojson: maillesGeojson, isFetching: isMaillesFetching } = useGeoJsonDebounce({
    endpoint: '/api/territoires/mailles/',
    queryString: maillesQuery,
    enabled: mode === 'mailles',
  })
  const [maillesScale, setMaillesScale] = useState<EchelleChoropleth | null>(null)

  // ⛔ **L'état dégradé de la vue RÉPARTITION, et son absence aurait été le défaut le plus
  // discret de la story.** La route de mailles porte une ceinture de temps (D8) : quand elle
  // mord, elle rend une `FeatureCollection` vide mais NOMMÉE. Sans cette lecture, le visiteur
  // aurait obtenu une carte vide et **muette** — le symptôme exact qu'A5 a supprimé sur la route
  // `points`, réintroduit par la porte de la seconde route.
  // ⚠️ NORMALISÉ et jamais recopié verbatim : l'encart n'est sous aucun `DashboardErrorBoundary`,
  // un marqueur incomplet y ferait tomber la page (même raison que dans `useObsMapData`).
  const degradeMailles = useMemo(
    () => normaliseDegrade(maillesGeojson?.meta?.degrade),
    [maillesGeojson],
  )
  // Story `backlog-sensibilite-5b` (C2) : les observations du territoire diffusées à une maille
  // plus large que la grille servie, qui n'entrent dans aucune cellule. Porté par le conteneur de
  // la carte (`data-mailles-non-representees`) et dit par `CompteurDiffusionCarte` (story 7, AC6).
  // Absent tant que la route ne l'a pas servi : jamais un 0 inventé.
  const nbNonRepresenteesMailles = useMemo(() => {
    const n = maillesGeojson?.meta?.nb_non_representees
    return typeof n === 'number' && Number.isFinite(n) ? n : undefined
  }, [maillesGeojson])
  /** Territoires déjà cadrés en répartition — voir AC07 dans l'effet de rendu. */
  const fitDoneRef = useRef<Set<string>>(new Set())

  const availableBasemaps = useMemo(() => {
    if (!adminBasemapsConfig) {
      const cles = fondsParDefaut(MAPTILER_CONFIG.apiKey)
      return PREDEFINED_BASEMAPS.filter(b => cles.includes(b.key))
    }
    const labels = adminBasemapsConfig.labels ?? {}
    // backlog-fonds-libres-4 (AC4) : un fond MapTiler sans clé n'est pas proposé.
    const predefined = PREDEFINED_BASEMAPS
      .filter(b => adminBasemapsConfig.predefined.includes(b.key))
      .filter(b => fondServable(b.key, adminBasemapsConfig.api_keys, MAPTILER_CONFIG.apiKey))
      .map(b => ({ ...b, name: (labels as Record<string, string>)[b.key] ?? b.name }))
    const custom = adminBasemapsConfig.custom
      .map(c => ({ key: c.key, name: c.name }))
    return [...predefined, ...custom]
  }, [adminBasemapsConfig])

  // ─── Contour de la zone en tuiles (story backlog-contours-5-autres-surfaces) ───
  //
  // Pour tout type que la VM des contours sert (D5-1) : la table réduite à la zone donne son
  // identifiant, ses paliers et la version des tuiles (D5-3). Chargé UNE fois par `type:code` et par
  // montage : la carte est recréée à chaque changement de fond, et le contour, état de la page, est
  // reposé sur la carte neuve sans nouvelle requête (D5-7). `null` (VM absente, erreur, zone sans
  // donnée publique) : aucun contour, la carte ne cadre que sur ses points (story
  // `backlog-contours-7-retrait`, D7-4).
  const cleZone = `${type}:${code}`
  const [contourLu, setContourLu] = useState<{ cle: string; contour: ContourZone | null } | null>(null)
  const [boiteLue, setBoiteLue] = useState<{ cle: string; boite: BoiteCadrage } | null>(null)
  // ⚠️ Lus sous la clé de la zone affichée : un contour d'une zone précédente ne se pose jamais.
  const contourZone = contourLu?.cle === cleZone ? contourLu.contour : null
  const boiteZone = boiteLue?.cle === cleZone ? boiteLue.boite : null
  /** Les points ou les mailles ont cadré la carte : la zone ne recadre plus par-dessus (D5-8). */
  const cadreSurDonneesRef = useRef(false)
  /** La carte qui porte un contour, pour le retirer si la zone suivante n'en a pas. */
  const carteAvecContourRef = useRef<maplibregl.Map | null>(null)

  useEffect(() => {
    const controleur = new AbortController()
    const cle = `${type}:${code}`
    cadreSurDonneesRef.current = false
    const charger = async () => {
      const contour = await chargerContourZone(type, code, controleur.signal)
      if (controleur.signal.aborted) return
      setContourLu({ cle, contour })
      // D5-8 : le cadrage sur la zone vient de sa boîte, pour tout type servi. Sans contour, la
      // carte ne cadre que sur ses points.
      if (!contour) return
      try {
        const reponse = await fetch(
          avecPreviewFetch(`/api/territoires/bbox/?type=${encodeURIComponent(type)}&code=${encodeURIComponent(code)}`),
          { signal: controleur.signal },
        )
        if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`)
        const lue = lireBboxZone(await reponse.json())
        if (!lue) throw new Error('réponse illisible')
        if (!controleur.signal.aborted) setBoiteLue({ cle, boite: lue.boite })
      } catch (error) {
        if ((error as Error)?.name === 'AbortError' || controleur.signal.aborted) return
        // Le contour reste ; seul le cadrage sur la zone manque.
        console.error(`❌ Boîte de la zone ${type}/${code} illisible, pas de cadrage sur la zone :`, error)
      }
    }
    charger()
    return () => controleur.abort()
  }, [type, code])

  // ─── Filtrage client-side ───────────────────────────────────────────────────
  // Story backlog-sensibilite-7 (AC6) : UN prédicat (année, mois, cd_ref), partagé par les points
  // dessinés et par le compteur des observations non dessinées, ventilé au même grain. Deux copies
  // du filtre feraient compter au compteur ce que la carte retire, ou l'inverse.
  const passeFiltresPoint = useMemo(() => {
    const selectedMonthNums: number[] = filters.selectedMois
      ? (Array.isArray(filters.selectedMois)
        ? (filters.selectedMois as (string | number)[]).map(monthNameToNumber)
        : [monthNameToNumber(filters.selectedMois as string | number)])
      : []

    // Pré-calculer les cd_ref visibles via matchesSpeciesFilters (source unique de vérité)
    // Exclure selectedGroupe : highlight-filter (opacity réduite, pas masquage)
    let visibleCdRefs: Set<string> | null = null
    if (speciesData) {
      const filtersForSpecies = { ...filters, selectedGroupe: null }
      visibleCdRefs = new Set()
      speciesData.forEach((species, cdRef) => {
        if (matchesSpeciesFilters(species, filtersForSpecies)) {
          visibleCdRefs!.add(cdRef)
        }
      })
    }

    const currentYear = new Date().getFullYear()

    return (p: { a: number; m: number; r: string }): boolean => {
      // Filtres temporels (cohérents avec filterObservations)
      if (filters.excludeIncompleteYear && p.a >= currentYear) return false
      if (filters.anneeDebut  && p.a < filters.anneeDebut)  return false
      if (filters.anneeFin    && p.a > filters.anneeFin)    return false
      if (filters.selectedAnnee && !isValueInFilter(filters.selectedAnnee, p.a)) return false
      if (selectedMonthNums.length > 0 && !selectedMonthNums.includes(p.m)) return false
      if (filters.selectedDate) {
        const dates = Array.isArray(filters.selectedDate) ? filters.selectedDate : [filters.selectedDate]
        const matchesAny = dates.some((d: string) => {
          const year = parseInt(d.substring(0, 4))
          const month = parseInt(d.substring(5, 7))
          return p.a === year && p.m === month
        })
        if (!matchesAny) return false
      }

      // Filtres espèces (taxonomie, statuts) via set pré-calculé
      if (visibleCdRefs && !visibleCdRefs.has(p.r)) return false

      return true
    }
  }, [filters, speciesData])

  const filteredPoints = useMemo<RawGeoJSON>(() => {
    if (!rawPoints?.features) return { type: 'FeatureCollection', features: [] }
    const features = rawPoints.features.filter(f => passeFiltresPoint(f.properties))
    return { type: 'FeatureCollection', features }
  }, [rawPoints, passeFiltresPoint])

  // Story backlog-sensibilite-7 (AC6) : observations diffusées à une échelle plus large, non
  // dessinées, aux MÊMES filtres que les points. Ventilation absente (réponse ancienne) : le total
  // brut ; total absent : rien, jamais un 0 inventé.
  const nbNonDessinees = useMemo<number | undefined>(() => {
    const meta = rawPoints?.meta
    if (!meta) return undefined
    if (Array.isArray(meta.non_ponctuelles)) {
      return meta.non_ponctuelles.reduce((s, [a, m, r, n]) => (passeFiltresPoint({ a, m, r }) ? s + n : s), 0)
    }
    return typeof meta.nb_non_ponctuelles === 'number' ? meta.nb_non_ponctuelles : undefined
  }, [rawPoints, passeFiltresPoint])

  // ─── Groupes présents + drill-down group2 ─────────────────────────────────
  const presentGroups = useMemo(() => {
    if (!filteredPoints.features.length) return []
    const seen = new Set<string>()
    filteredPoints.features.forEach(f => seen.add(f.properties.groupe))
    return Array.from(seen).sort()
  }, [filteredPoints])

  const presentGroup2s = useMemo(() => {
    if (!filteredPoints.features.length) return []
    const seen = new Set<string>()
    filteredPoints.features.forEach(f => seen.add(f.properties.g2))
    return Array.from(seen).sort()
  }, [filteredPoints])

  const isDrillDown = presentGroups.length === 1

  const group2Colors = useMemo<Record<string, string>>(() => {
    if (!isDrillDown || presentGroup2s.length === 0) return {}
    const colors = generateCategoricalColors(presentGroup2s.length, chartRamp)
    return Object.fromEntries(
      presentGroup2s.map((key, i) => [key, colors[i]])
    )
  }, [isDrillDown, presentGroup2s, chartRamp])

  // Highlight-filter : nom du groupe sélectionné (pour opacity réduite sur les autres)
  const highlightGroup = typeof filters.selectedGroupe === 'string' ? filters.selectedGroupe : null

  // Met à jour le ref lu par updateDonutMarkers (closure map event handler)
  donutConfigRef.current = isDrillDown
    ? { safeKeys: GROUP2_SAFE_KEYS, colors: group2Colors, highlightGroup: null }
    : { safeKeys: GROUPE_SAFE_KEYS, colors: groupeColors, highlightGroup }

  // Clé d'initialisation — incrémentée pour forcer une recréation propre de la map
  const [mapKey, setMapKey] = useState(0)
  // Préserve le centre/zoom entre recréations (changement de fond de plan)
  const mapViewRef = useRef<{ center: maplibregl.LngLatLike; zoom: number } | null>(null)
  // Ref pour les contraintes de navigation — évite les closures périmées dans les effets fitBounds.
  // Sync via useEffect (jamais en render-phase : mutation pendant render casse Strict Mode + Concurrent rendering).
  const mapConstraintsRef = useRef(adminMapConstraintsConfig)
  useEffect(() => { mapConstraintsRef.current = adminMapConstraintsConfig }, [adminMapConstraintsConfig])

  /**
   * Story A3 (AC11) — le contrôle d'attribution, et la mention de source des CONTOURS.
   *
   * ⛔ **Effet DÉPENDANT, jamais un montage dans l'effet de création** : cette carte est un
   * ENFANT de la surface qui pose la valeur dans le store, et React exécute les effets des
   * enfants AVANT ceux du parent. Lue au montage, la valeur serait `null` pour toujours,
   * sans que rien ne le dise — même piège d'ordre que celui documenté pour
   * `PreviewProvider`. `removeControl`/`addControl` est le seul moyen de changer la valeur
   * d'un `AttributionControl` déjà monté.
   *
   * ⚠️ Cette carte trace le CONTOUR du territoire (`zone-contours`) : sur l'instance PNR
   * Livradois-Forez, c'est le polygone OpenStreetMap sous ODbL, dont l'attribution est
   * obligatoire. ⛔ Ce n'est pas l'attribution des observations (`seo.data_provider`).
   */
  useEffect(() => {
    if (!isMapReady || !map.current) return
    const m = map.current
    if (attributionCtrlRef.current) {
      try { m.removeControl(attributionCtrlRef.current) } catch { /* déjà retiré */ }
    }
    const ctrl = new maplibregl.AttributionControl({
      compact: true,
      customAttribution: formaterAttributionGeoHtml(adminAttributionGeo),
    })
    m.addControl(ctrl, 'bottom-right')
    attributionCtrlRef.current = ctrl
    // Story backlog-carte-credits-3 (AC5) : le PNG de la carte ne photographie pas ce « i », replié
    // donc muet ; le pied de `ChartExportCard` porte le crédit, lisible (`creditCarte` du host de
    // `ZoneDashboards`). L'un ne va pas sans l'autre : garde `creditCarteCablage.test.ts`.
    m.getContainer().querySelector('.maplibregl-ctrl-attrib')?.setAttribute(EXPORT_EXCLUDE_ATTR, '')
    // Story backlog-smartphone-1 (D1, D7) : repliée dès l'ouverture, quel que soit le fond ;
    // l'état est reflété sur le cadre, que lisent les surcouches de bas de carte.
    return replierAttribution(m, { cadre: m.getContainer().parentElement })
  }, [isMapReady, adminAttributionGeo])

  // ─── Initialisation de la carte ────────────────────────────────────────────
  useEffect(() => {
    if (!mapContainer.current || map.current) return

    let destroyed = false  // flag partagé avec les rAF schedulés dans load

    const mc = adminMapConstraintsConfig
    map.current = creerCarte({
      container: mapContainer.current,
      // Créée sur le style embarqué ; le fond est chargé juste après par `chargerStyleFond`
      // (backlog-fonds-libres-4). Un changement de fond recrée la carte (plus bas).
      style: styleEmbarque() as maplibregl.StyleSpecification,
      // Vue neutre, puis recadrage sur la zone ou les points (backlog-cartes-vue-initiale-neutre).
      center: mapViewRef.current?.center ?? VUE_INITIALE_NEUTRE.center,
      zoom: mapViewRef.current?.zoom ?? VUE_INITIALE_NEUTRE.zoom,
      attributionControl: false,
      canvasContextAttributes: { preserveDrawingBuffer: true },
      maxZoom: mc?.max_zoom ?? 18,
      ...(mc?.max_bounds_enabled && mc.max_bounds
        ? { maxBounds: mc.max_bounds as maplibregl.LngLatBoundsLike }
        : {}),
    })
    // Navigateur qui ne peut pas dessiner : rien n'est armé, les effets sortent sur une carte absente.
    if (!map.current) {
      setPanne('navigateur')
      return
    }
    // Créée au fond suivant : le navigateur dessine. Un worker mort le reste, la panne « chargement » aussi.
    setPanne((p) => (p === 'navigateur' ? null : p))

    // Le fond du tenant, clé admin puis clé d'environnement (`styleDuFond`, comme `Map.tsx`).
    // `diff: false` : le `load`, qui pose les couches ci-dessous, attend le fond lui-même.
    chargerStyleFond(map.current, mapStyle, adminBasemapsConfig, MAPTILER_CONFIG.apiKey, { diff: false })

    // ⚠️ Le contrôle d'attribution n'est PAS monté ici (story A3, AC11) : il l'est par
    // l'effet dédié plus bas, qui dépend de `adminAttributionGeo`. Le monter ici le
    // figerait à la valeur du premier rendu, c'est-à-dire « aucune mention ».
    map.current.addControl(new maplibregl.NavigationControl(), 'top-right')

    map.current.on('error', (e) => {
      if (!destroyed && estEchecDuWorker(e)) setPanne('chargement')
    })

    map.current.on('load', () => {
      const m = map.current!

      // ── Contour du territoire : posé par l'effet du contour (`poserContourZone`), sous les points,
      // dès que sa table est lue (D5-7). Plus de source `zone-boundary` vide en attendant (story
      // `backlog-contours-7-retrait`) : sans contour, aucune couche de zone.

      // ── Source points (clustering activé + compteurs par group1 et group2) ──
      //
      // ⚠️ `clusterMaxZoom` est BORNÉ SOUS LE PLAFOND RÉEL DE LA CARTE, il n'est pas le
      // littéral `14`. Depuis `backlog-clic-cluster-territoire`, le clic sur un amas ne
      // fait plus que zoomer : un amas doit donc TOUJOURS pouvoir se désagréger, sinon le
      // geste devient mort et les observations qu'il couvre deviennent inatteignables (le
      // territoire n'avait alors pas de vue mailles de repli, cf. AC-13 plus bas — depuis B12b il
      // en a une sur EPCI/PNR/RNN, mais l'argument tient : un amas doit rester désagrégeable EN
      // MODE POINTS, quel que soit ce que l'autre mode offre par ailleurs).
      //
      // Or `maxZoom` est administrable et descend jusqu'à 10 (`adminMapConstraintsConfig`,
      // `max_zoom` — `adminSchemas.ts`). Avec un plafond ≤ 14, tout amas visible au zoom
      // maximal a un `getClusterExpansionZoom` supérieur à ce plafond : `easeTo` est clampé
      // par MapLibre, la carte ne bouge plus, l'amas ne se scinde jamais. Silencieux, et
      // propre à chaque tenant qui abaisse ce réglage. `EspeceMap` — le modèle dont ce
      // handler tient sa parité — ne pose AUCUN `maxZoom` : elle n'a jamais porté ce risque.
      //
      // ⇒ Clusteriser un cran SOUS le plafond garantit qu'au zoom maximal il ne reste que
      // des points individuels, donc que le clic-point (et son panneau) reprend la main.
      m.addSource('obs-points', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterMaxZoom: Math.min(CLUSTER_MAX_ZOOM, m.getMaxZoom() - 1),
        clusterRadius: 40,
        clusterProperties: buildClusterProperties(),
      } as any)

      // Points individuels (dézoomés au-delà de clusterMaxZoom)
      m.addLayer({
        id: 'unclustered-point',
        type: 'circle',
        source: 'obs-points',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': buildColorExpression(groupeColors),
          'circle-radius': 6,
          'circle-opacity': 0.85,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#fff',
        },
      })

      // ── Donut markers pour clusters (throttlé via rAF) ──
      let rafPending = false
      function scheduleDonutUpdate() {
        if (rafPending) return
        rafPending = true
        requestAnimationFrame(() => {
          rafPending = false
          updateDonutMarkers()
        })
      }
      function updateDonutMarkers() {
        if (destroyed) return
        if (!m.getSource('obs-points') || !m.isSourceLoaded('obs-points')) return
        const { safeKeys, colors, highlightGroup: hlGroup } = donutConfigRef.current
        const bounds = m.getBounds()
        const features = m.querySourceFeatures('obs-points', { filter: ['has', 'point_count'] })

        // Déduplique par cluster_id (tuiles adjacentes)
        const clusters = new Map<number, (typeof features)[0]>()
        for (const f of features) {
          const id = f.properties!.cluster_id as number
          const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates
          if (!clusters.has(id) && bounds.contains([lng, lat])) clusters.set(id, f)
        }

        const activeIds = new Set<number>()

        clusters.forEach((f, id) => {
          activeIds.add(id)
          const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number]
          const pointCount = f.properties!.point_count as number
          const radius = getClusterRadius(pointCount)

          const groupCounts = safeKeys
            .map(({ original, safe }) => ({
              key: original,
              count: (f.properties![safe] as number) || 0,
            }))
            .filter(g => g.count > 0)

          if (markersRef.current.has(id)) {
            const existing = markersRef.current.get(id)!
            existing.setLngLat(coords)
            const el = existing.getElement()
            const newSVG = createDonutSVG(groupCounts, pointCount, radius, colors, hlGroup)
            if (el.innerHTML !== newSVG) el.innerHTML = newSVG
          } else {
            const el = document.createElement('div')
            el.innerHTML = createDonutSVG(groupCounts, pointCount, radius, colors, hlGroup)
            el.style.cursor = 'pointer'

            // Story backlog-clic-cluster-territoire (AC-4) — un cluster ZOOME, il ne déverse
            // pas. `easeTo` INCONDITIONNEL, aligné sur `EspeceMap` : c'est l'inversion de
            // parité n° 1 (`docs/parite-fiche-territoire.md`), la seule où l'espèce sert de
            // référence au territoire.
            //
            // ⛔ Ne pas restaurer la branche `else { getClusterLeaves(…) → setObsPanel }`,
            // même bornée. Le panneau COMPTE lui-même ce qu'il reçoit (la prop `total` a été
            // supprimée par `backlog-popup-points-obs-cachees`) : lui passer un tableau borné
            // lui ferait annoncer « 20 observations » sur un amas de 4 704. Le mensonge
            // d'en-tête que ces deux stories tuent, réintroduit par la porte de la garde —
            // et rien ne casserait. Garde : `__tests__/ObsMap.cluster.test.ts`.
            el.addEventListener('click', async (evt) => {
              evt.stopPropagation()
              try {
                const source = m.getSource('obs-points') as maplibregl.GeoJSONSource
                const expansionZoom = await source.getClusterExpansionZoom(id)
                // `evt.stopPropagation()` prive ce clic du handler de fermeture posé sur la
                // carte : sans cette ligne, un panneau ouvert sur un point resterait affiché,
                // au même endroit, pendant que la carte s'envole ailleurs — décrivant un lieu
                // qui n'est plus à l'écran. C'est une FERMETURE, jamais une ouverture : elle
                // ne crée aucun second contrat d'en-tête (garde `ObsMap.cluster.test.ts`).
                setObsPanel(null)
                if (destroyed) return
                // ⚠️ `getClusterExpansionZoom` ne REJETTE PAS sur un id périmé : supercluster
                // calcule `(id - points.length) % 32`, qui rend un nombre — négatif compris —
                // pour n'importe quel entier. Un clic sur un marker survivant à un
                // `setData` (filtre appliqué, ré-indexation encore en vol) dézoomerait donc
                // la carte au minimum au lieu de zoomer, sans lever la moindre erreur.
                // Le plancher `getZoom() + 1` neutralise ce cas ET garantit que le geste
                // progresse toujours ; le plafond respecte la contrainte admin.
                const cible = Math.min(
                  Math.max(Number.isFinite(expansionZoom) ? expansionZoom : 0, m.getZoom() + 1),
                  m.getMaxZoom(),
                )
                m.easeTo({ center: coords, zoom: cible })
              } catch (err) { console.error('Cluster click error:', err) }
            })

            const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
              .setLngLat(coords)
              .addTo(m)

            markersRef.current.set(id, marker)
          }
        })

        // Nettoyage des markers obsolètes
        markersRef.current.forEach((marker, id) => {
          if (!activeIds.has(id)) {
            marker.remove()
            markersRef.current.delete(id)
          }
        })
      }

      m.on('render', scheduleDonutUpdate)

      // ── Interactions ──

      m.on('click', 'unclustered-point', (e) => {
        const allFeatures = m.queryRenderedFeatures(e.point, { layers: ['unclustered-point'] })
        if (!allFeatures.length) return
        setObsPanel({ features: allFeatures as any[], pointExact: true })
      })

      // Clic sur la carte vide → fermer le panneau
      m.on('click', (e) => {
        const hit = m.queryRenderedFeatures(e.point, { layers: ['unclustered-point'] })
        if (!hit.length) setObsPanel(null)
      })

      brancherCurseurCouches(m, ['unclustered-point'])

      setIsMapReady(true)
    })

    return () => {
      destroyed = true  // neutralise les rAF encore en vol
      if (map.current) {
        mapViewRef.current = { center: map.current.getCenter(), zoom: map.current.getZoom() }
      }
      /* eslint-disable react-hooks/exhaustive-deps */
      markersRef.current.forEach(marker => marker.remove())
      markersRef.current.clear()
      /* eslint-enable react-hooks/exhaustive-deps */
      if (map.current) {
        map.current.remove()
        map.current = null
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapKey])

  // ─── Mettre à jour la couleur du contour quand le basemap change ───────────
  useEffect(() => {
    if (!isMapReady || !map.current) return
    const m = map.current

    const darkKeys = adminBasemapsConfig?.dark_basemaps ?? ['satellite']
    const customBasemaps = adminBasemapsConfig?.custom ?? []
    const isDark = isBasemapDark(mapStyle, darkKeys, customBasemaps)
    const polygonColor = couleurContourTheme(adminThemeConfig, isDark)
    // ⚠️ La couleur courante se tient AVANT la garde sur la couche : le contour se pose souvent après
    // le `load` (table lue ensuite), et sa pose lit cette ref. Gardée après, elle resterait à la
    // couleur initiale tant qu'aucune couche n'existe (story `backlog-contours-7-retrait`).
    couleurContourRef.current = polygonColor
    // backlog-admin-28 (AC2) : les mailles suivent le même ton que le contour du territoire.
    if (m.getLayer(MAILLES_LAYER_LINE)) m.setPaintProperty(MAILLES_LAYER_LINE, 'line-color', polygonColor)
    if (!m.getLayer('zone-line')) return

    m.setPaintProperty('zone-line', 'line-color', polygonColor)
    m.setPaintProperty('zone-fill', 'fill-color', polygonColor)
  }, [mapStyle, isMapReady, adminBasemapsConfig, adminThemeConfig])

  // ─── Poser le contour de la zone, sur chaque carte (D5-7) ───────────────────
  //
  // Au `load` de chaque carte (`isMapReady`), et à l'arrivée de la table si elle vient après. Lit la
  // couleur COURANTE (`couleurContourRef`), que l'effet ci-dessus tient à jour : une pose tardive ne
  // repeint pas à la couleur du premier `load`. Une zone suivante sans contour retire celui de la
  // zone précédente.
  useEffect(() => {
    if (!isMapReady || !map.current) return
    const m = map.current
    // Sans contour, rien à faire tant que cette carte n'en porte pas un d'une zone précédente.
    if (!contourZone && carteAvecContourRef.current !== m) return
    let annule = false
    const poser = () => {
      if (annule) return
      if (contourZone) {
        poserContourZone(m, contourZone, couleurContourRef.current)
        carteAvecContourRef.current = m
        return
      }
      for (const id of ['zone-line', 'zone-fill']) if (m.getLayer(id)) m.removeLayer(id)
      if (m.getSource(ZONE_SOURCE_TUILES)) m.removeSource(ZONE_SOURCE_TUILES)
      carteAvecContourRef.current = null
    }
    if (m.isStyleLoaded()) poser()
    else m.once('idle', poser)
    return () => {
      annule = true
      m.off('idle', poser)
    }
  }, [isMapReady, contourZone])

  // ─── Cadrer sur la zone (D5-8) ─────────────────────────────────────────────
  //
  // Les options et le dézoom du cadrage communal d'avant. ⚠️ Les points et les mailles gardent le
  // dernier mot, comme avant : une boîte arrivée après leur cadrage ne le défait pas.
  useEffect(() => {
    if (!isMapReady || !map.current || !boiteZone || cadreSurDonneesRef.current) return
    const m = map.current
    m.fitBounds(boiteZone, { padding: 40, maxZoom: 14, duration: 600 })
    m.once('moveend', () => {
      if (!map.current) return
      const dezoom = mapConstraintsRef.current?.obs_dezoom_levels ?? 2
      map.current.setMinZoom(Math.max(0, map.current.getZoom() - dezoom))
    })
  }, [isMapReady, boiteZone])

  // ─── Quand les couleurs ou le niveau de drill-down changent, forcer recréation ─
  useEffect(() => {
    markersRef.current.forEach(marker => marker.remove())
    markersRef.current.clear()
  }, [groupeColors, isDrillDown])

  // ─── Changer le fond de plan : recréer la map proprement ─────────────────────
  const prevMapStyleRef = useRef(mapStyle)
  useEffect(() => {
    if (prevMapStyleRef.current === mapStyle) return
    prevMapStyleRef.current = mapStyle
    setIsMapReady(false)
    setMapKey(k => k + 1)
    // La carte est DÉTRUITE et recréée : un panneau laissé ouvert flotterait au-dessus d'une
    // carte neuve, réponse d'un clic qui n'a plus de question.
    setObsPanel(null)
  }, [mapStyle])

  // ─── Mettre à jour la couleur des points quand la rampe ou le drill-down change ──
  useEffect(() => {
    if (!isMapReady || !map.current) return
    if (!map.current.getLayer('unclustered-point')) return
    const expr = isDrillDown && Object.keys(group2Colors).length > 0
      ? buildColorExpression(group2Colors, 'g2')
      : buildColorExpression(groupeColors, 'groupe')
    map.current.setPaintProperty('unclustered-point', 'circle-color', expr)
  }, [groupeColors, group2Colors, isDrillDown, isMapReady])

  // ─── Highlight-filter : opacity réduite sur les points non-matchants ────────
  useEffect(() => {
    if (!isMapReady || !map.current) return
    if (!map.current.getLayer('unclustered-point')) return
    if (highlightGroup) {
      map.current.setPaintProperty('unclustered-point', 'circle-opacity',
        ['case', ['==', ['get', 'groupe'], highlightGroup], 0.85, 0.3])
    } else {
      map.current.setPaintProperty('unclustered-point', 'circle-opacity', 0.85)
    }
  }, [highlightGroup, isMapReady])

  // ─── Mettre à jour les points filtrés sur la carte ─────────────────────────
  useEffect(() => {
    if (!isMapReady || !map.current) return
    const source = map.current.getSource('obs-points') as maplibregl.GeoJSONSource | undefined
    if (!source) return
    source.setData(filteredPoints as any)
    setPointCount(filteredPoints.features.length)
    // Le panneau répond à un clic sur les points d'ALORS. Filtrer (un mois, une année, un
    // groupe cliqué dans un graphique) remplace la source sous lui : sans ce reset il continue
    // d'annoncer un compte et de lister des observations que la carte ne montre plus — le
    // mensonge d'en-tête que la story `backlog-popup-points-obs-cachees` répare, réintroduit
    // par la porte du filtre. Ferme aussi `deferred-work` « obsPanel non clearé » : `type` et
    // `code` sont en amont de `filteredPoints`, changer de territoire passe donc par ici.
    setObsPanel(null)

    // Auto-fit sur l'emprise des points pour tous les types de territoire
    if (filteredPoints.features.length > 0) {
      const bounds = new maplibregl.LngLatBounds()
      filteredPoints.features.forEach(f => bounds.extend(f.geometry.coordinates as [number, number]))
      map.current.fitBounds(bounds, { padding: 60, maxZoom: 14, duration: 800 })
      cadreSurDonneesRef.current = true
      map.current.once('moveend', () => {
        if (!map.current) return
        const dezoom = mapConstraintsRef.current?.obs_dezoom_levels ?? 2
        map.current.setMinZoom(Math.max(0, map.current.getZoom() - dezoom))
      })
    }
  }, [filteredPoints, isMapReady, type])

  // ─── Rendu de la vue RÉPARTITION (story B12b) ──────────────────────────────
  //
  // ⚠️ Un effet DÉDIÉ, jamais un branchement dans l'effet des points : les deux vues ont des
  // sources, des couches et des cycles de vie distincts, et les mêler donnerait un effet dont
  // les dépendances seraient l'union des deux — donc un re-rendu de la carte de mailles à chaque
  // changement de points, et réciproquement.
  useEffect(() => {
    if (!isMapReady || mode !== 'mailles') return
    const m = map.current
    if (!m) return
    if (!maillesGeojson || !Array.isArray(maillesGeojson.features)) return

    // Garde anti-race style : `addSource`/`addLayer` exigent `isStyleLoaded()`. Le gate
    // `isMapReady` (événement `load`) ne suffit pas pour le PREMIER `addSource` quand la carte
    // s'ouvre d'emblée en répartition — l'effet entre en collision avec la fin de chargement du
    // style et MapLibre lève « Style is not done loading ». Patron `EspeceMap` / `Map.tsx`.
    let annule = false
    const appliquer = () => {
      if (annule) return
      rendreMailles(m)
    }
    if (m.isStyleLoaded()) appliquer()
    else m.once('idle', appliquer)
    return () => {
      annule = true
      m.off('idle', appliquer)
    }

    function rendreMailles(m: maplibregl.Map) {
      const payload = maillesGeojson as unknown as {
        type: 'FeatureCollection'
        features: MailleFeature[]
      }
      const echelle = computeChoroplethScale(payload.features.map((f) => f.properties.nb_obs))
      setMaillesScale(echelle)

      if (!m.getSource(MAILLES_SOURCE)) {
        m.addSource(MAILLES_SOURCE, { type: 'geojson', data: payload as any })
        m.addLayer({
          id: MAILLES_LAYER_FILL,
          type: 'fill',
          source: MAILLES_SOURCE,
          paint: {
            'fill-color': echelle
              ? buildFillColorExpression(echelle)
              : RAMPE_MAILLES[RAMPE_MAILLES.length - 1],
            'fill-opacity': 0.6,
          },
        })
        m.addLayer({
          id: MAILLES_LAYER_LINE,
          type: 'line',
          source: MAILLES_SOURCE,
          paint: {
            'line-color': couleurContourRef.current,
            'line-width': largeurContour(PALIERS_CONTOUR_MAILLES, facteurContour) as never,
            'line-opacity': 0.4,
          },
        })

        // Panneau au clic — le composant PARTAGÉ avec la fiche (`ObsPointTooltip`, `kind="maille"`).
        // ⚠️ Aucune période n'est passée : la requête du territoire n'en porte pas, et le
        // composant sait se taire (décision écrite, relevé B12b §6).
        m.on('click', MAILLES_LAYER_FILL, (e) => {
          const feat = e.features?.[0]
          if (!feat) return
          const props = feat.properties as { code?: string; nb_obs?: number } | null
          setMaillePanel({
            code: props?.code ?? '—',
            nbObs: typeof props?.nb_obs === 'number' ? props.nb_obs : 0,
          })
        })
        brancherCurseurCouches(m, [MAILLES_LAYER_FILL])
      } else {
        ;(m.getSource(MAILLES_SOURCE) as maplibregl.GeoJSONSource).setData(payload as any)
        if (echelle) {
          m.setPaintProperty(MAILLES_LAYER_FILL, 'fill-color', buildFillColorExpression(echelle))
          m.setPaintProperty(MAILLES_LAYER_LINE, 'line-width', largeurContour(PALIERS_CONTOUR_MAILLES, facteurContour) as never)
        }
      }

      toggleLayerVisibility(m, [MAILLES_LAYER_FILL, MAILLES_LAYER_LINE], true)

      // ⚠️ **Le cadrage n'a lieu QU'UNE FOIS par territoire** (AC07) : sans ce verrou, revenir à
      // la répartition après avoir exploré les observations détaillées ramènerait la carte à son
      // cadrage d'origine, c'est-à-dire perdrait le zoom et le centre que le visiteur a choisis.
      const cle = `${type}:${code}:mailles`
      if (payload.features.length > 0 && !fitDoneRef.current.has(cle)) {
        const bounds = new maplibregl.LngLatBounds()
        payload.features.forEach((f) => extendBoundsFromGeometry(bounds, f.geometry))
        if (!bounds.isEmpty()) {
          map.current?.fitBounds(bounds, { padding: 40, maxZoom: 12, duration: 400 })
          fitDoneRef.current.add(cle)
          cadreSurDonneesRef.current = true
        }
      }
    }
  }, [isMapReady, mode, maillesGeojson, type, code, facteurContour])

  // ─── Masquer les couches de l'autre vue ────────────────────────────────────
  //
  // ⛔ Les couches de POINTS ne sont pas détruites, elles sont masquées : les recréer à chaque
  // bascule reconstruirait l'index de clustering et referait perdre les gestionnaires de clic.
  // ⚠️ Les donuts, eux, sont des marqueurs DOM et non une couche : ils disparaissent d'eux-mêmes
  // parce que la source de points est vide en mode répartition (`filteredPoints` l'est quand le
  // hook est en veille), et `updateDonutMarkers` nettoie tout marqueur devenu orphelin.
  useEffect(() => {
    if (!isMapReady || !map.current) return
    const m = map.current
    const enPoints = mode === 'points'
    toggleLayerVisibility(m, ['unclustered-point'], enPoints)
    toggleLayerVisibility(m, [MAILLES_LAYER_FILL, MAILLES_LAYER_LINE], !enPoints)
    // Un panneau répond à un clic sur une couche : il n'a plus de sens dès que cette couche
    // disparaît. Sans ces deux resets, basculer laisserait une liste d'observations ouverte
    // au-dessus d'un choroplèthe qui ne la contient pas — l'en-tête qui ment sur ce qu'il y a
    // dessous, que `backlog-popup-points-obs-cachees` existe pour tuer.
    setObsPanel(null)
    setMaillePanel(null)
  }, [mode, isMapReady])

  // ─── `?map=` — lu et ÉCRIT, en parité stricte avec la fiche (D9) ───────────
  //
  // ⚠️ L'URL dit TOUJOURS ce que la carte montre, y compris quand c'est le défaut : taire le
  // défaut recréerait l'ambiguïté que B10 a retirée côté fiche (son AC08), à l'envers.
  // ⛔ `history.replaceState`, JAMAIS `router.replace`, comme `EspeceMap` : quand seule la
  // recherche change, Next 15.5 sert la navigation par sa branche de prefetch « aliasé »
  // (`aliased-prefetch-navigations.js`), qui ne recopie pas `shouldScroll`. `handleMutable` le
  // remet alors à `true`, et le `ScrollAndFocusHandler` ramène la page EN HAUT à chaque bascule :
  // `scroll: false` n'y change rien (reproduit en prod le 2026-10-16, commune 05039).
  // ⛔ Premier argument `null`, JAMAIS `window.history.state` : Next laisse passer sans le voir
  // tout état marqué `__NA` (le sien), et son URL canonique resterait sur l'ancienne vue. Avec
  // `null`, il recopie son état interne et pose la nouvelle URL par `ACTION_RESTORE`, qui ne
  // touche pas au défilement et ne va pas au serveur : plus aucun rendu serveur par bascule.
  // `useSearchParams` change alors, et c'est ce signal qui réaligne l'autre instance (plus bas).
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    if (params.get('map') === mode) return
    params.set('map', mode)
    try {
      // preview-lien-exempt: l'URL DÉRIVE de `window.location`, elle porte donc DÉJÀ le preview de
      // la requête courante (BAS-1bis, D8). ⛔ Ne PAS la décorer : le doublon `?preview=a&preview=b`
      // est refusé EN BLOC par le middleware et tuerait le preview sur cette page et les suivantes.
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}${window.location.hash}`)
    } catch {
      // Safari limite `replaceState` (~100 appels/30 s, atteignable en maintenant une flèche dans
      // la bascule) et jette `SecurityError`. La carte est déjà à jour ; l'adresse rattrapera à la
      // bascule suivante. Jamais une page tombée pour une barre d'adresse (patron d'`EspecesPageClient`).
    }
  }, [mode])

  // ─── `mode` — RÉ-ARMÉ à chaque territoire, RE-SYNCHRONISÉ quand l'URL change sous nos pieds ──
  //
  // ⛔ **`ObsMap` n'est JAMAIS remonté entre deux pages `/territoire/[type]/[code]`** (aucun
  // `key={type}:${code}}` sur ce composant — c'est d'ailleurs pourquoi `fitDoneRef`, plus haut,
  // doit être un `Set` accumulé plutôt qu'un booléen). Sans cet effet, `mode` restait celui
  // HÉRITÉ du territoire précédent après une navigation SPA (clic sur un lien interne), et
  // `urlMapAuMontage` (autrefois un `useRef` figé au tout premier rendu du composant) restait
  // ancré sur le TOUT PREMIER `?map=` jamais vu — jamais réévalué à la navigation suivante.
  // Scénario : un EPCI ouvert sans `?map=` (défaut `mailles`) puis une navigation vers une
  // commune (défaut `points`) laissait la carte figée en répartition, la bascule restant
  // invisible (`basculeVisible` la croyait toujours au premier territoire) — un pictogramme
  // sans aucun moyen d'en sortir. Cul-de-sac trouvé en revue adverse le 2026-09-16.
  //
  // ⚠️ `useSearchParams` n'est ici qu'un SIGNAL de changement : la valeur relue est celle de
  // `window.location`. Les mises à jour du routeur arrivent en transition, donc en retard sur
  // l'adresse ; relire l'adresse évite qu'un écho périmé (deux bascules rapprochées) ne ramène la
  // carte sur la vue d'avant, puis ne fasse rebondir les deux instances l'une sur l'autre.
  const signalAdresse = useSearchParams()?.get('map')
  const territoireCleRef = useRef(`${type}:${code}`)
  const [urlMapAuMontage, setUrlMapAuMontage] = useState(urlMap)
  useEffect(() => {
    const cle = `${type}:${code}`
    if (territoireCleRef.current !== cle) {
      // Nouveau territoire : re-décider le mode comme au tout premier montage sur CE territoire.
      territoireCleRef.current = cle
      setUrlMapAuMontage(urlMap)
      setMode(mapDeLAdresse() ?? urlMap ?? carteTerritoireDefaut(type))
      return
    }
    // Même territoire : l'adresse a changé sous nos pieds. Bascule faite par l'AUTRE instance (plein
    // écran), ou navigation arrière/avant.
    const actuelle = mapDeLAdresse()
    if (actuelle && actuelle !== mode) setMode(actuelle)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, code, urlMap, signalAdresse])

  // ⚠️ Le voile de chargement suit le mode : en répartition, `isFetching` (points) vaut `false`
  // par construction — le hook est en veille — et lire cette seule valeur montrerait une carte
  // « prête » pendant que les mailles sont encore en vol.
  const isLoading = (mode === 'points' ? isFetching : isMaillesFetching) || !isMapReady
  const enMailles = mode === 'mailles'

  /**
   * ⛔ **Le second terme lit `urlMapAuMontage` — gelé à l'ENTRÉE sur CE territoire, jamais la prop
   * `urlMap` vivante —, et la première version lisait la prop vivante, ce qui la rendait TOUJOURS
   * VRAIE.** Défaut trouvé en revue navigateur le 2026-09-16, sur la commune témoin : la bascule
   * s'y affichait, alors qu'AC25 exige une page strictement inchangée.
   *
   * Le cercle était le suivant : cette carte **écrit** `?map=` dans l'URL à chaque montage (D9,
   * « l'URL dit toujours ce que la carte montre ») ; la page se re-rend alors avec le paramètre ;
   * `urlMap` devient défini ; et le prédicat conclut que le visiteur l'a demandé. **L'affordance
   * s'auto-justifiait.** ⚠️ Rien ne cassait, aucun test ne rougissait — les tests montaient le
   * composant sans paramètre et ne rejouaient pas le re-rendu qui suit l'écriture.
   *
   * ⇒ `urlMapAuMontage` fige la valeur d'AVANT toute écriture — voir l'effet ci-dessus, qui le
   * regèle à chaque changement de territoire (`type`/`code`), pas seulement au tout premier rendu
   * du composant : c'est la seule valeur qui dise ce que le visiteur a réellement demandé.
   *
   * ⚠️ Depuis le 2026-10-16, l'écriture passe par `history.replaceState` et la page ne se re-rend
   * plus après elle. Le cercle ne se referme donc plus de lui-même, mais un rafraîchissement serveur
   * le rouvrirait. ⛔ Le prédicat lit la PROP, jamais `mapDeLAdresse()` : l'adresse porte l'écriture
   * D9, et l'affordance redeviendrait toujours vraie, dans le plein écran d'une commune d'abord.
   */
  // ⛔ Deux termes, et le second est ce qui empêche le cul-de-sac (voir le commentaire du rendu).
  const basculeVisible = carteTerritoireDefaut(type) === 'mailles' || urlMapAuMontage !== undefined
  // L'ordre du segment suit le défaut de la page — nommé une fois, lu une fois.
  const ordreBascule: readonly CarteTerritoireMode[] =
    carteTerritoireDefaut(type) === 'mailles' ? ['mailles', 'points'] : ['points', 'mailles']

  return (
    <div className={`relative w-full h-full ${CADRE_CARTE}`}>
      <div
        ref={mapContainer}
        data-obsmap="true"
        data-mailles-non-representees={enMailles ? nbNonRepresenteesMailles : undefined}
        className="w-full h-full rounded-xl overflow-hidden"
      />

      {/* En panne, le cadre ne garde que le conteneur et le message : ni contrôles, ni chargement. */}
      {panne ? (
        <CarteIndisponible cause={panne} className="rounded-xl" />
      ) : (
      <>
      {/* Badge compteur (R3-bis Phase D : extrait dans ObsMapOverlays).
          ⛔ MASQUÉ en mode dégradé (story A5) : aucun point n'est servi, donc `pointCount`
          vaut 0 et le badge écrirait « 0 observation » à côté d'un encart qui annonce
          « 509 447 observations ». Deux chiffres contradictoires à l'écran laissent le visiteur
          choisir, et il choisira le plus lisible des deux — le faux. C'est exactement le
          mensonge plausible que l'encart existe pour tuer. Revue adverse du 2026-09-13. */}
      {/* ─── Le coin HAUT-GAUCHE, empilé ────────────────────────────────────────────────
          ⚠️ Ces trois encarts visaient chacun une position absolue dans ce coin, et la bascule
          des deux représentations vise le même. On les EMPILE plutôt que de leur inventer des
          décalages : la hauteur de chacun dépend de son contenu, et aucun décalage fixe ne serait
          juste dans tous les cas — un compteur à cinq chiffres et un avertissement sur deux
          lignes ne poussent pas pareil. */}
      <div className="absolute top-3 left-3 z-10 flex flex-col gap-2 items-start max-w-[calc(100%-1.5rem)]">
        {/* ⛔ **La bascule n'apparaît PAS sur les types hors périmètre tant que rien ne l'a
            demandée** (AC25) : sur une commune, une ZNIEFF ou un ENS, la vue de répartition est
            un pictogramme de deux à quatre carrés de 100 km² — offrir un bouton qui y mène serait
            offrir un mauvais choix, et la page doit rester strictement celle d'avant la story.

            ⛔ **Mais dès qu'un `?map=` a été honoré, elle DOIT être là, quel que soit le type** :
            sans elle, une commune ouverte en `?map=mailles` serait un cul-de-sac — la répartition
            affichée, et aucun moyen d'en sortir. C'est le pire des trois états de dégradation, et
            B10 l'a déjà payé une fois (son AC06-bis : « un bouton qui cesse de répondre sans un
            mot »). Le prédicat est donc « ce type la sert, OU le visiteur l'a demandée ». */}
        {!isLoading && basculeVisible && (
          // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- radiogroup à tabindex mouvant : le radio actif (`<button role="radio">`) porte le focus, le groupe écoute ←/→ qui en remontent
          <div
            role="radiogroup"
            aria-label="Mode d'affichage de la carte"
            id={radiogroupId}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
              e.preventDefault()
              setMode(mode === 'points' ? 'mailles' : 'points')
            }}
            className="flex bg-white/95 rounded-lg shadow-md overflow-hidden text-xs sm:text-sm font-medium"
          >
            {/* ⚠️ L'ordre suit le DÉFAUT DE CETTE PAGE : ce que la carte montre à l'ouverture
                vient en premier. Un contrôle dont la position active saute d'un bout à l'autre du
                segment selon le type de territoire désignerait mal ce qu'il gouverne. */}
            {ordreBascule.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                tabIndex={mode === m ? 0 : -1}
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 transition-colors ${mode === m ? 'bg-[var(--color-primary)] text-(--color-on-primary)' : 'text-gray-700 hover:bg-gray-100'}`}
              >
                {CARTE_TERRITOIRE_LIBELLES[m]}
              </button>
            ))}
          </div>
        )}

        {/* ⛔ **AC18 — le badge est MASQUÉ en vue répartition, et ce n'est pas un raccourci.** Il
            compte les features de la source affichée ; en répartition ce sont des MAILLES, donc il
            annoncerait « 23 observations » sur un territoire qui en compte 202 235. Et sommer
            leurs compteurs n'est pas davantage possible : **41,9 % des observations du lot SiRF ne
            sont pas ponctuelles**, donc une observation appartient légitimement à plusieurs
            mailles et compte une fois dans chacune — 217 189 pour 202 235 observations distinctes,
            mesuré par B12a (trouvaille T-6). Le compte PAR maille est exact et le panneau au clic
            le donne ; leur SOMME n'est un nombre d'observations dans aucun cas.
            ⚠️ Masqué aussi en mode dégradé (story A5) : aucun point n'est servi, donc le badge
            écrirait « 0 observation » à côté d'un encart qui en annonce 509 447. */}
        {!isLoading && !degrade && !enMailles && (
          <ObsMapCounterBadge
            pointCount={pointCount}
            hasActiveFilters={filters.activeFilters.length > 0}
            positionClass="relative"
          />
        )}

        {/* Avertissement troncature LIMIT 25 000 — propre à la vue points (la répartition ne
            tronque rien : elle rend la TOTALITÉ des observations, agrégées). */}
        {!isLoading && !enMailles && isTruncated && <ObsMapTruncationBadge positionClass="relative" />}
        {/* Stories backlog-sensibilite-7 (AC6) puis -11 (AC11) : les observations diffusées à une
            échelle plus large, dites (même à 0) dès que la route a servi le chiffre, sauf si
            l'admin a coupé le signal `compteursCarte`. */}
        {compteurDiffusionVisible && (
          <CompteurDiffusionCarte n={isLoading ? undefined : enMailles ? nbNonRepresenteesMailles : nbNonDessinees} vue={mode} />
        )}
      </div>

      {/* Territoire trop volumineux, ou requête coupée par la ceinture (story A5).
          ⛔ L'encart est posé PAR-DESSUS la carte, qui reste affichée avec ses contours :
          la retirer donnerait un trou blanc, et le visiteur ne saurait même plus où il est.
          Aucun point n'est servi, et le texte dit qu'aucun échantillon ne les remplace. */}
      {!isLoading && (enMailles ? degradeMailles : degrade) && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 pointer-events-none">
          <div className="pointer-events-auto">
            <TerritoireVolumineuxNotice degrade={(enMailles ? degradeMailles : degrade)!} surface="la carte" />
          </div>
        </div>
      )}

      {/* Légende groupes + sélecteur fond de plan (R3-bis Phase D : extrait dans ObsMapControls) */}
      {/* ⚠️ En vue RÉPARTITION, la légende du choroplèthe et le sélecteur de fond de plan visent
          le MÊME coin bas-gauche. On les EMPILE dans un conteneur commun plutôt que de décaler
          l'un des deux d'une valeur magique : la hauteur de la légende dépend du nombre de
          classes, celle des contrôles du nombre de groupes présents, et aucun décalage fixe ne
          serait juste dans les deux cas.
          ⚠️ `flex-col-reverse` : la légende reste au plus près du bas, comme sur la fiche.
          ⛔ `bottom-14`, au-dessus de la rangée de l'attribution (backlog-mobile-8, D1/D6) : la
          pile fait presque toute la largeur d'une carte de téléphone, et à `bottom-3` elle
          recouvrait la mention dépliée et le bouton (i). Même hauteur que `ObsMapControls` seul. */}
      {!isLoading && enMailles && (
        <div className={`${POSITION_BAS_GAUCHE} flex flex-col-reverse gap-2 items-start max-w-[calc(100%-1.5rem)]`}>
          <MaillesLegende scale={maillesScale} positionClass="relative" />
          <ObsMapControls
            presentGroups={presentGroups}
            presentGroup2s={presentGroup2s}
            isDrillDown={isDrillDown}
            groupeColors={groupeColors}
            group2Colors={group2Colors}
            availableBasemaps={availableBasemaps}
            mapStyle={mapStyle}
            setMapStyle={setMapStyle}
            positionClass="relative"
          />
        </div>
      )}
      {!isLoading && !enMailles && (
        <ObsMapControls
          presentGroups={presentGroups}
          presentGroup2s={presentGroup2s}
          isDrillDown={isDrillDown}
          groupeColors={groupeColors}
          group2Colors={group2Colors}
          availableBasemaps={availableBasemaps}
          mapStyle={mapStyle}
          setMapStyle={setMapStyle}
        />
      )}

      {/* Panneau d'observations — composant PARTAGÉ avec la carte de fiche
          (`src/components/carte/ObsPointTooltip.tsx`, story backlog-popup-points-obs-cachees). */}
      {/* Panneau de MAILLE — le même composant partagé, en `kind="maille"`.
          ⛔ **Aucune période n'est passée**, et c'est une décision écrite (relevé B12b §6) : la
          servir imposait une jointure sur la table des observations **sur le chemin par défaut**,
          mesurée à **+ 58,3 %** de buffers, pour une ligne de texte qui n'apparaît qu'au clic.
          Le composant se tait alors de lui-même (`plageDeLaMaille` rend `null`). */}
      {maillePanel && (
        <ObsPointTooltip
          kind="maille"
          code={maillePanel.code}
          nbObs={maillePanel.nbObs}
          anMin={null}
          anMax={null}
          onClose={() => setMaillePanel(null)}
        />
      )}

      {obsPanel && (
        <ObsPointTooltip
          kind="observations"
          features={obsPanel.features}
          pointExact={obsPanel.pointExact}
          // AC-13 — la vue POINTS du territoire n'a pas de repli automatique : chez elle la troncature
          // à 25 000 coexiste avec les points, et le compte client cesse alors d'être le
          // compte réel. C'est la seule brèche que le partage du panneau ouvrait.
          truncated={isTruncated}
          groupeColors={groupeColors}
          onClose={() => setObsPanel(null)}
        />
      )}

      {/* Spinner de chargement (R3-bis Phase D : extrait dans ObsMapOverlays) */}
      {isLoading && <ObsMapLoadingSpinner isMapReady={isMapReady} />}
      </>
      )}
    </div>
  )
}
