// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
// Story BAS-1bis — porte des NAVIGATIONS IMPÉRATIVES (le décor du prospect doit survivre
// au clic). Hors instance de démonstration, `usePreviewHref()` est l'identité.
import { usePreviewHref } from '@/components/PreviewProvider'
import * as maplibregl from 'maplibre-gl'
import '@/lib/carte/workerMaplibre'
import { creerCarte } from '@/lib/carte/creerCarte'
import { estEchecDuWorker } from '@/lib/carte/echecDuWorker'
import CarteIndisponible from '@/components/carte/CarteIndisponible'
import type { CauseCarteIndisponible } from '@/components/carte/carteIndisponibleTextes'
import { VUE_INITIALE_NEUTRE } from '@/lib/carte/vueInitiale'
import { useAppStore } from '../store/useAppStore'
import { armerCartePeinte, signalerCartePeinte } from '@/lib/cartePeinte'
import { trouverType, typesTerritoireStatuQuo } from '../lib/typesTerritoire'
import { MAPTILER_CONFIG } from '../config/maptiler'
import { styleEmbarque, isBasemapDark, fondPorteBatiments3d } from '../lib/basemapConfig'
import { chargerStyleFond } from '../lib/carte/chargerStyleFond'
import ChoroplethLegend from './ChoroplethLegend'
import { CHOROPLETH_RAMPS, choroplethClasses } from '@/lib/choroplethColors'
import { CHOROPLETH_MAX_ZOOM, CHOROPLETH_FIT_MAX_ZOOM } from '@/lib/choroplethConstants'
import { PALIERS_CONTOUR_ZONES, couleurContourTheme, largeurContour, largeurSelection } from '@/lib/polygonOutline'
import { getAnalyse } from '@/lib/choropleth/analyses'
import { effectiveRampId, rampStopsFor } from '@/lib/choropleth/rampLibrary'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'
import { replierAttribution } from '@/lib/carte/replierAttribution'
import { CADRE_CARTE } from '@/lib/carte/positionBasDeCarte'
import { formaterAttributionGeoHtml } from '@/lib/carte/creditsCarte'
import { ControleOrientation } from '@/lib/carte/ControleOrientation'
import {
  ESTOMPAGE_LAYER_ID,
  ESTOMPAGE_OPACITE,
  ESTOMPAGE_SOURCE_ID,
  HILLSHADE_EXAGGERATION,
  HILLSHADE_LAYER_ID,
  TERRAIN_PITCH,
  TERRAIN_SOURCE_ID,
  isTerrainAvailable,
  reliefIncline,
  shouldRenderHillshade,
  sourceReliefResolue,
  specSourceEstompage,
  specSourceRelief,
  terrainExaggeration,
  type CleSourceRelief,
} from '@/lib/terrainSource'
import type { ChoroplethDim } from '@/lib/choroplethTaxo'
import type { BoiteCadrage } from '@/lib/zonage/cadrageEmprise'
import { Spinner } from '@/components/ui/Spinner'
import { creerElementMarqueur } from '@/lib/carte/marqueurZone'
import { brancherCurseurCouches } from '@/lib/carte/curseurCouches'
import { avecPreviewFetch } from '@/lib/previewFetch'
import { typeAvecZonesVides } from '@/lib/zonesAffichees'
import { chargerTableContours } from '@/lib/data/tableContours'
import { COUCHE_TUILE, type TableContours } from '@/lib/tuilesContoursContrat'
import {
  COUCHES_CONTOURS,
  OPACITE_SELECTION_TUILES,
  SOURCE_CONTOURS,
  aDesZonesGrisesTuiles,
  cadrageTuiles,
  choroplethFillColorExpression,
  codeSelectionnePour,
  etatsZones,
  gabaritTuiles,
  indexerTable,
  lireBboxZone,
  motifNonPeintureTuiles,
  specSourceContours,
  type IndexTable,
} from '@/lib/carte/contoursTuiles'

// Propagation home → territoire : mappe la dimension 1D du filtre choroplèthe vers le
// paramètre d'URL que `applyFiltersFromURL` sait replier en filtre territoire (group2/
// ordre/famille/cd_ref pour la cascade legacy ; selectedRegne/Phylum/Classe pour les
// rangs supra introduits par la recherche). Le lien territoire s'ouvre pré-filtré.
/**
 * Durée de la transition de couleur du choroplèthe, en ms — story
 * `backlog-rampes-librairie-et-selecteur` (ADR-09). **Jamais au-delà de 120 ms** : l'aperçu
 * à chaud repeint la carte à chaque cellule survolée, et une transition plus longue ferait
 * traîner les couleurs les unes sur les autres. Mise à 0 sous `prefers-reduced-motion`.
 */
const CHOROPLETH_RAMP_TRANSITION_MS = 120

// L'expression `step` du remplissage choroplèthe vit dans `contoursTuiles.ts` depuis la story
// `backlog-contours-4` (D4-8) : UNE fonction pour les deux appelants d'ici (construction de la
// couche, repeint à chaud du sélecteur de palettes). La recopier produirait deux `step` capables
// de diverger, visibles seulement pendant un survol.

/** Ce que le changement de fond reporte (D4-13) : la source des contours et ses quatre couches. */
const REPORT_CONTOURS = { sources: [SOURCE_CONTOURS], couches: [...COUCHES_CONTOURS] }

const CHORO_DIM_TO_URL_PARAM: Record<ChoroplethDim, string> = {
  groupe: 'group2',
  regne: 'selectedRegne',
  phylum: 'selectedPhylum',
  classe: 'selectedClasse',
  ordre: 'ordre',
  famille: 'famille',
  espece: 'cd_ref',
}

interface MapProps {
  fitBoundsBlocked?: boolean
  /**
   * Boîte de cadrage de l'emprise de l'instance, lue côté serveur (story
   * `backlog-territoires-3-emprise-instance`, D3-7). Présente, elle remplace la boîte englobante
   * des zones du type actif au cadrage et aux retours à l'emprise globale ; absente, la carte se
   * cadre comme avant. Le zoom sur une zone sélectionnée n'en dépend pas.
   */
  cadrageEmprise?: BoiteCadrage | null
  /**
   * Empreinte du réglage des zones montrées autour du territoire (story `backlog-territoires-6`,
   * D6-7), lue côté serveur : présente, les contours sont demandés avec `?accueil=1&se=…` et la
   * route retire les zones que le réglage cache ; absente (aucune emprise publiée), rien ne change.
   */
  empreinteZonesAccueil?: string | null
  /** L'accueil montre aussi les zones sans observation (story `backlog-zones-vides-2-communes`). */
  zonesVidesAccueil?: boolean
  /**
   * Version des contours en tuiles, lue côté serveur (story `backlog-contours-4`, D4-1). Non nulle :
   * la carte charge la table du type actif, puis ses tuiles. `null` (VM absente) : une carte sans
   * contours, sans aucune requête de table ; le serveur de la page l'a journalisé (story
   * `backlog-contours-7-retrait`, D7-4).
   */
  versionTuiles?: string | null
}

export default function Map({ fitBoundsBlocked = false, cadrageEmprise = null, empreinteZonesAccueil = null, zonesVidesAccueil = false, versionTuiles = null }: MapProps) {
  // Story A3 (AC11) — le contrôle d'attribution est remplacé quand la mention du tenant
  // arrive (elle arrive APRÈS le montage : cf. l'effet dédié plus bas).
  const attributionCtrlRef = useRef<maplibregl.AttributionControl | null>(null)
  const mapContainer = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const router = useRouter()
  const avecPreviewHref = usePreviewHref()
  // ID unique par instance (`useId`) — défensif. Depuis la story
  // backlog-perf-accueil-payload (F5), la home ne monte plus qu'UNE seule `<Map>` à la
  // fois (montage conditionnel par breakpoint dans HomePageClient), donc plus de
  // duplicate-id-aria simultané. `useId` reste néanmoins la bonne pratique : id stable,
  // unique, réutilisable si `<Map>` est un jour rendu plusieurs fois ailleurs.
  const keyboardInstructionsId = useId()

  const {
    selectedCommune,
    selectedZone,
    show3D,
    terrain3d,
    // Story backlog-fonds-libres-8 : `layersConfig.relief`, la source d'altitude choisie.
    layersConfig,
    showCommunes,
    mapStyle,
    setSelectedCommune,
    setSelectedZone,
    setMapLoading,
    activeTerritoireType,
    typesTerritoire,
    adminBasemapsConfig,
    adminThemeConfig,
    adminMapConstraintsConfig,
    // Story A3 (AC11) — mention de source des CONTOURS, posée par le tenant.
    adminAttributionGeo,
    choroplethEnabled,
    choroplethMetric,
    choroplethData,
    choroplethLoading,
    choroplethColorConfig,
    // Story backlog-admin-26 : épaisseur des contours des zones, réglée par l'admin.
    choroplethOutlineWidthFactor,
    choroplethFiltre,
    choroplethOpacity,
    choroplethRamp,
    choroplethRampPreview,
  } = useAppStore()

  // ⚠️ Aperçu à chaud (ADR-09) : traverser la grille à la souris repeint la carte à chaque
  // cellule. Une transition de couleur animée produirait alors un STROBOSCOPE — d'où
  // `duration: 0` sous `prefers-reduced-motion`, et jamais plus de 120 ms sinon.
  const reducedMotion = usePrefersReducedMotion()
  const rampTransitionMs = reducedMotion ? 0 : CHOROPLETH_RAMP_TRANSITION_MS
  // Lu au clic par le contrôle d'orientation, construit une seule fois (story
  // backlog-carte-orientation-nord-inclinaison, D6) : une valeur capturée serait périmée.
  const reducedMotionRef = useRef(reducedMotion)
  reducedMotionRef.current = reducedMotion

  const markerRef = useRef<maplibregl.Marker | null>(null)
  const activeTerritoireTypeRef = useRef(activeTerritoireType)
  // Ref pour le filtre choroplèthe 1D (évite les closures périmées dans les handlers)
  const choroplethFiltreRef  = useRef(choroplethFiltre)
  // Gate du tout premier fitBounds après mount — utilisé pour différer le zoom
  // pendant l'affichage du popup éditorial (HomePageClient passe la prop).
  const fitBoundsBlockedRef = useRef(fitBoundsBlocked)
  const initialFitDoneRef = useRef(false)
  // Boîte de l'emprise de l'instance (story backlog-territoires-3), lue par les cadrages : une ref,
  // comme le gate ci-dessus, pour que les effets de cadrage ne dépendent pas de la prop.
  const cadrageEmpriseRef = useRef(cadrageEmprise)
  // Lue par la ré-hydratation après un changement de fond (`once('styledata')`), dont la fermeture
  // date du rendu qui a changé le style (story backlog-fonds-libres-10, AC5).
  const show3DRef = useRef(show3D)
  show3DRef.current = show3D
  // Le cadrage initial retenu pendant le popup éditorial, rejoué à sa fermeture : une fonction, qui
  // relit la boîte de la table au moment de servir.
  const pendingFitRef = useRef<(() => void) | null>(null)
  // Minuterie du filet `styledata` de la source `communes` (cf. effet d'initialisation).
  const restaurationCommunesRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [isMapLoaded, setIsMapLoaded] = useState(false)
  // La carte n'a pas pu être créée, ou son worker ne s'est pas chargé : le message prend sa place.
  const [panne, setPanne] = useState<CauseCarteIndisponible | null>(null)

  // ─── Contours en tuiles (story `backlog-contours-4`) ──────────────────────────────────
  //
  // Le seul chemin des contours depuis la story `backlog-contours-7-retrait` : la carte pose des
  // tuiles, ou rien (une instance sans VM, une table en échec). Plus de mode à suivre : une source
  // `communes` posée est une source vectorielle, et `tableContours` dit quel type elle dessine.
  const versionTuilesRef = useRef(versionTuiles)
  versionTuilesRef.current = versionTuiles
  /** La table du type dessiné en tuiles, et son index (D4-3, D4-10). Un état aussi : les effets de sélection en dépendent. */
  const tableContoursRef = useRef<TableContours | null>(null)
  const indexTableRef = useRef<IndexTable | null>(null)
  const [tableContours, setTableContours] = useState<TableContours | null>(null)
  /** Le gabarit de la source vectorielle posée : même gabarit, rien à refaire (D4-5). */
  const gabaritPoseRef = useRef<string | null>(null)
  /** Le clic et le curseur des tuiles, armés une fois par instance de carte. */
  const clicTuilesArmeRef = useRef(false)
  /** Le zoom minimal a été relevé au palier min d'une table (D4-14) : à rendre quand rien n'est posé. */
  const minZoomReleveRef = useRef(false)
  /** La zone sélectionnée au passage précédent : la désélection seule recadre (D4-10). */
  const selectionPrecedenteRef = useRef<string | null>(null)
  // Incrémenté à chaque pose de la source 'communes' : réveille l'effet du choroplèthe, qui abandonne
  // tant qu'elle n'existe pas (les données de l'analyse arrivent souvent avant la table).
  const [communeSourceVersion, setCommuneSourceVersion] = useState(0)
  /**
   * La garde de peinture (AC1) a-t-elle refusé de poser la couche ? Transmis à
   * `<ChoroplethLegend>` — story `backlog-choropleth-h-cycle-de-vie-couche`.
   *
   * ⚠️ **Un état, pas une ref** : la légende doit se **re-rendre** quand le verdict change.
   * Une ref ne déclenche aucun re-render, et la légende resterait figée sur son dernier état
   * — c'est-à-dire qu'elle continuerait de décrire une rampe que plus rien n'applique.
   *
   * ⚠️ Écrit inconditionnellement à chaque passage de l'effet : React bail-out sur une valeur
   * identique (`Object.is`), donc pas de re-render en régime établi, et surtout pas de boucle.
   */
  const [choroplethPaintBlocked, setChoroplethPaintBlocked] = useState(false)
  /** Au moins une zone peinte en gris d'absence : la légende n'en parle que dans ce cas. */
  const [choroplethZonesGrises, setChoroplethZonesGrises] = useState(false)

  // Maintenir les refs à jour avec les valeurs courantes du store
  useEffect(() => {
    activeTerritoireTypeRef.current = activeTerritoireType
  }, [activeTerritoireType])

  useEffect(() => { choroplethFiltreRef.current  = choroplethFiltre  }, [choroplethFiltre])
  useEffect(() => { fitBoundsBlockedRef.current  = fitBoundsBlocked  }, [fitBoundsBlocked])
  useEffect(() => { cadrageEmpriseRef.current = cadrageEmprise }, [cadrageEmprise])

  // Construit la query string de propagation choroplèthe (filtre 1D → paramètre
  // territoire) depuis la ref anti-stale-closure. Le territoire cible s'ouvre pré-filtré
  // sur la dimension active (une seule, le modèle 1D ayant remplacé la cascade).
  const buildChoroplethQuery = (): string => {
    const f = choroplethFiltreRef.current
    if (!f) return ''
    const params = new URLSearchParams()
    params.set(CHORO_DIM_TO_URL_PARAM[f.rang], String(f.id))
    return `?${params.toString()}`
  }

  // Initialisation de la carte
  useEffect(() => {
    if (!mapContainer.current || map.current) return


    const mc = adminMapConstraintsConfig
    map.current = creerCarte({
      container: mapContainer.current,
      // Créée sur le style embarqué, puis le fond est chargé par `chargerStyleFond`, seul à poser
      // `transformStyle` (crédits du catalogue, repli embarqué : backlog-fonds-libres-4).
      style: styleEmbarque() as maplibregl.StyleSpecification,
      center: VUE_INITIALE_NEUTRE.center,
      zoom: VUE_INITIALE_NEUTRE.zoom,
      pitch: 0,
      bearing: 0,
      attributionControl: false,
      minZoom: mc?.min_zoom_accueil ?? 4,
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

    // `diff: false` : l'événement `load` attend le fond lui-même, comme quand il était passé au
    // constructeur ; les couches posées au `load` ne courent pas devant lui.
    chargerStyleFond(map.current, mapStyle, adminBasemapsConfig, MAPTILER_CONFIG.apiKey, { diff: false })

    // ⚠️ Le contrôle d'attribution n'est PAS monté ici : il l'est par l'effet dédié
    // ci-dessous, qui dépend de `adminAttributionGeo`. Le monter ici le figerait à la
    // valeur du premier rendu — c'est-à-dire `null` (cf. le commentaire de cet effet).

    map.current.on('load', () => {
      setIsMapLoaded(true)
      // Le useEffect [activeTerritoireType, isMapLoaded] prend le relais
    })

    // ⚠️ Filet de sécurité de la source `communes`. `setStyle` procède par DIFF asynchrone
    // (fetch du JSON de style) et retire du style courant toute source et couche absentes du
    // nouveau, `communes` comprise. Si la table arrive AVANT la fin du diff, le
    // `once('styledata')` du changement de style est consommé par les `styledata` qu'émettent
    // `addSource`/`addLayer` eux-mêmes : la couche est rejouée trop tôt, puis le diff l'efface.
    // Symptôme : bon cadrage, contours absents, un rafraîchissement les rend.
    // Différé d'un tick : on ne mute pas le style au milieu de la boucle de commandes du diff.
    // Idempotent : source présente ⇒ rien à faire, donc pas de boucle.
    map.current.on('styledata', () => {
      if (restaurationCommunesRef.current !== null) return
      restaurationCommunesRef.current = setTimeout(() => {
        restaurationCommunesRef.current = null
        const m = map.current
        // Pas de garde sur `swapStyleRef` : il reste levé jusqu'au callback de 100 ms du
        // changement de style, et ignorer l'événement ici perdrait la pose (le diff peut
        // finir avant). Un style non chargé rejouera `styledata` à sa fin.
        if (!m || !m.isStyleLoaded() || m.getSource('communes')) return
        // L'écrivain unique repose la source et ses états (D4-5) ; sans table, il ne fait rien.
        try {
          poserContoursRef.current()
        } catch (error) {
          console.error('❌ Restauration des contours en tuiles après changement de style:', error)
        }
      }, 0)
    })

    map.current.on('error', (e) => {
      console.error('❌ Erreur MapLibre:', e)
      if (estEchecDuWorker(e)) setPanne('chargement')
    })

    // Nettoyage
    return () => {
      if (restaurationCommunesRef.current !== null) {
        clearTimeout(restaurationCommunesRef.current)
        restaurationCommunesRef.current = null
      }
      if (map.current) {
        map.current.remove()
        map.current = null
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * Story A3 (AC11) — le contrôle d'attribution, et la mention de source des CONTOURS.
   *
   * ⛔ **Pourquoi un effet DÉPENDANT, et non un montage dans l'effet de création.** Cette
   * carte est un ENFANT de la surface qui pose la valeur dans le store, et React exécute
   * les effets des enfants AVANT ceux du parent : au montage de la carte, le store porte
   * encore `null`. Un `customAttribution` lu là serait figé à « aucune mention », pour
   * toujours, et rien ne le dirait — même piège d'ordre que celui documenté pour
   * `PreviewProvider`. `removeControl`/`addControl` est le seul moyen de changer la valeur
   * d'un `AttributionControl` déjà monté ; il ne joue qu'à l'arrivée de la valeur.
   *
   * ⚠️ `undefined` sur la quasi-totalité des instances, et c'est l'état NORMAL : MapLibre
   * n'ajoute alors aucune ligne. Seules les instances dont les contours viennent d'une
   * source à attribution obligatoire en posent une — ODbL pour le PNR Livradois-Forez,
   * dont le polygone vient d'OpenStreetMap via magOSM. ⛔ Ce n'est PAS l'attribution des
   * observations (`seo.data_provider`) : deux sources, deux licences.
   */
  useEffect(() => {
    if (!isMapLoaded || !map.current) return
    const m = map.current
    if (attributionCtrlRef.current) {
      try { m.removeControl(attributionCtrlRef.current) } catch { /* déjà retiré */ }
    }
    const ctrl = new maplibregl.AttributionControl({
      compact: true, // Attribution compacte avec bouton "i"
      customAttribution: formaterAttributionGeoHtml(adminAttributionGeo),
    })
    m.addControl(ctrl, 'bottom-right')
    attributionCtrlRef.current = ctrl
    // Story backlog-smartphone-1 (D1, D7) : repliée dès l'ouverture, quel que soit le fond ; un
    // changement de fond (`setStyle`) ne la redéplie pas, rien à remonter. L'état est reflété
    // sur le cadre (`data-attribution`), que lit la légende.
    return replierAttribution(m, { cadre: m.getContainer().parentElement })
  }, [isMapLoaded, adminAttributionGeo])

  // Story backlog-territoires-5 (D5-11) : un type servi de la liste résolue (types de la base
  // compris), jamais `getTerritoireConfig`, qui ne connaît que les 7 historiques. Booléen dérivé :
  // la couche se recharge quand le type devient servi (liste arrivée après le type), pas à
  // chaque nouvelle identité de la liste.
  const typeActifServi = activeTerritoireType === 'com' || Boolean(trouverType(activeTerritoireType, typesTerritoire ?? typesTerritoireStatuQuo())?.servi)

  // Chargement des contours du type actif (au chargement initial et à chaque changement de type)
  useEffect(() => {
    if (!isMapLoaded) return
    if (markerRef.current) { markerRef.current.remove(); markerRef.current = null }
    if (!typeActifServi) return

    const controller = new AbortController()
    let couperPeinte: (() => void) | null = null
    const chargerContours = async () => {
      try {
        setMapLoading(true)
        // D7-4 : sans version (VM absente), aucune requête de table, une carte sans contours ; le
        // serveur de la page l'a journalisé, le navigateur se tait.
        if (!versionTuilesRef.current) {
          sansContours()
          return
        }
        let table: TableContours | null = null
        try {
          // Un seul nouvel essai sur une erreur autre que le 404 nommé (`chargerTableContours`).
          table = await chargerTableContours(activeTerritoireType, versionTuilesRef.current, controller.signal)
        } catch (error) {
          if ((error as Error)?.name === 'AbortError' || controller.signal.aborted) return
          sansContours()
          console.error(`❌ Contours en tuiles indisponibles pour le type ${activeTerritoireType}, carte sans contours :`, error)
          return
        }
        if (controller.signal.aborted) return
        // 404 `contours-absents` : la VM a disparu, ou ne sert pas ce type. En silence (D7-4).
        if (!table || !map.current) {
          sansContours()
          return
        }
        installerTable(table)
        // Story backlog-visites-10-etape-resultat (D10-4) : armé AVANT la pose de la source, pour que
        // l'`idle` qui suit soit celui de la NOUVELLE carte. Un fait neutre : qui l'écoute (la visite
        // guidée) n'est pas connu ici.
        couperPeinte = armerCartePeinte(map.current, {
          source: 'communes',
          typeZone: activeTerritoireType,
          surPeinte: signalerCartePeinte,
        })
        poserContours()
        const cadrerTable = () => cadrerSurEnsemble(cadrageTuiles(cadrageEmpriseRef.current, tableContoursRef.current))
        if (fitBoundsBlockedRef.current && !initialFitDoneRef.current) {
          // Popup éditorial visible : le cadrage est rejoué après sa fermeture.
          pendingFitRef.current = cadrerTable
        } else {
          cadrerTable()
          initialFitDoneRef.current = true
          pendingFitRef.current = null
        }
      } catch (error) {
        // Filet : la pose de la source ou le cadrage ne doivent jamais finir en rejet non attrapé.
        if (controller.signal.aborted) return
        sansContours()
        console.error(`❌ Pose des contours en tuiles impossible pour le type ${activeTerritoireType}, carte sans contours :`, error)
      } finally {
        // Faux aussi quand il n'y a rien à poser : un spinner éternel sur une instance sans VM
        // serait pire que la carte vide (`e2e/bas/chargement-orbes.spec.ts` le lit).
        if (!controller.signal.aborted) setMapLoading(false)
      }
    }
    chargerContours()
    return () => { controller.abort(); couperPeinte?.() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTerritoireType, isMapLoaded, typeActifServi])

  // Replay le fitBounds initial différé quand le popup éditorial est fermé
  // (HomePageClient passe fitBoundsBlocked à false 1500ms après dismiss).
  useEffect(() => {
    if (
      !fitBoundsBlocked
      && pendingFitRef.current
      && !initialFitDoneRef.current
      && map.current
    ) {
      pendingFitRef.current()
      initialFitDoneRef.current = true
      pendingFitRef.current = null
    }
  }, [fitBoundsBlocked])

  // Story backlog-choropleth-e (E5) — couleur du contour `communes-line` par métrique.
  // Quand le choroplèthe est actif, le contour de l'analyse courante prend la couleur admin
  // custom du TON courant (clair/sombre) ; sinon (ou contour null) repli sur le contour
  // global `theme.polygon_color_{ton}` (comportement actuel, AC7). Lit l'état LIVE
  // (`getState`) pour rester correct dans le chemin de RECONSTRUCTION (styledata), où la
  // closure de rendu serait périmée.
  // ⚠️ NE concerne QUE `communes-line`. `communes-line-selected` (#cd853f, surbrillance de
  // sélection figée WCAG 1.4.11) est HORS PÉRIMÈTRE (E8) — ne jamais le toucher ici.
  const resolveCommunesLineColor = (isDark: boolean): string => {
    const st = useAppStore.getState()
    const style = st.choroplethEnabled ? st.choroplethColorConfig?.[st.choroplethMetric] : undefined
    const custom = isDark ? style?.outline_color_dark : style?.outline_color_light
    return custom ?? couleurContourTheme(st.adminThemeConfig, isDark)
  }

  /**
   * Les trois couches des contours (remplissage transparent du clic, contour, contour de sélection) :
   * chacune lit la couche MVT (`source-layer`), et la sélection passe par l'état (D4-9). Le
   * choroplèthe est posé à part, par son effet.
   */
  const ajouterCouchesContours = () => {
    if (!map.current) return
    // Couche de remplissage transparent pour la détection des clics sur tout le polygone
    map.current.addLayer({
      id: 'communes-fill',
      type: 'fill',
      source: 'communes',
      'source-layer': COUCHE_TUILE,
      layout: {
        'visibility': showCommunes ? 'visible' : 'none'
      },
      paint: {
        'fill-color': '#000000',
        'fill-opacity': 0
      }
    })

    // Couche de contour - couleur adaptée au fond de plan
    const darkKeys = adminBasemapsConfig?.dark_basemaps ?? ['satellite']
    const customBasemapsForDark = adminBasemapsConfig?.custom ?? []
    const isDark = isBasemapDark(mapStyle, darkKeys, customBasemapsForDark)
    // E5 — contour par métrique (repli theme si null / choroplèthe off). Cf. resolveCommunesLineColor.
    const lineColor = resolveCommunesLineColor(isDark)
    map.current.addLayer({
      id: 'communes-line',
      type: 'line',
      source: 'communes',
      'source-layer': COUCHE_TUILE,
      layout: {
        'visibility': showCommunes ? 'visible' : 'none'
      },
      paint: {
        'line-color': lineColor,
        // Story backlog-admin-26 : épaisseur réglée par l'admin (cran de `FACTEURS_CONTOUR`).
        // ⚠️ Lue LIVE par `getState()` : au changement de fond, `setStyle` puis cette fonction
        // refont la couche, et une valeur capturée par fermeture serait périmée.
        'line-width': largeurContour(PALIERS_CONTOUR_ZONES, useAppStore.getState().choroplethOutlineWidthFactor) as never,
        'line-opacity': 0.8
      }
    })

    // Couche de contour pour la sélection - au-dessus
    map.current.addLayer({
      id: 'communes-line-selected',
      type: 'line',
      source: 'communes',
      'source-layer': COUCHE_TUILE,
      // Aucun filtre : l'état `selectionnee` porte l'opacité (D4-9), pour tous les types.
      layout: {
        'visibility': showCommunes ? 'visible' : 'none'
      },
      paint: {
        // `#cd853f` (chart_ramp[2], non-AA texte) volontairement préservé : contour
        // polygone ≥ 2px = élément graphique non-textuel (WCAG 2.1 SC 1.4.11 → 3:1).
        // Cohérent avec la rampe graphique catégorielle exposée par `useChartRamp`.
        // Story `backlog-a11y-quinn-trous-v010` (AC2) : l'accent UI texte `--color-accent`
        // est passé à `#a76528` (4.67:1) ; les contours map restent sur la rampe graphique.
        'line-color': '#cd853f',
        // ⚠️ Fixe, hors réglage admin (backlog-admin-26, décision 4) : toujours strictement plus
        // épaisse que le contour ordinaire, à tout cran (`polygonOutline.test.ts`, AC4).
        'line-width': largeurSelection() as never,
        'line-opacity': OPACITE_SELECTION_TUILES as never
      }
    })

  }

  /**
   * Prend la table d'un type : elle devient le dictionnaire des identifiants de tuile (D4-3) et règle
   * le zoom minimal sur son premier palier (D4-14 : sous lui, une source vectorielle ne dessine rien).
   */
  const installerTable = (table: TableContours) => {
    tableContoursRef.current = table
    indexTableRef.current = indexerTable(table)
    selectionPrecedenteRef.current = null
    setTableContours(table)
    const m = map.current
    if (m) {
      const plancher = useAppStore.getState().adminMapConstraintsConfig?.min_zoom_accueil ?? 4
      m.setMinZoom(Math.max(plancher, table.paliers.min))
      minZoomReleveRef.current = true
    }
  }

  /** Retire la source des contours et ses couches, choroplèthe compris, dans l'ordre inverse. */
  const retirerContours = () => {
    const m = map.current
    if (!m) return
    for (const id of [...COUCHES_CONTOURS].reverse()) {
      if (m.getLayer(id)) m.removeLayer(id)
    }
    if (m.getSource(SOURCE_CONTOURS)) m.removeSource(SOURCE_CONTOURS)
    gabaritPoseRef.current = null
  }

  /**
   * Rien à dessiner pour ce type (D7-4) : une instance sans VM, une table absente ou en échec. La
   * source d'un type précédent part, ses états avec ; le zoom minimal revient au réglage de l'admin.
   */
  const sansContours = () => {
    retirerContours()
    tableContoursRef.current = null
    indexTableRef.current = null
    setTableContours(null)
    if (minZoomReleveRef.current && map.current) {
      map.current.setMinZoom(useAppStore.getState().adminMapConstraintsConfig?.min_zoom_accueil ?? 4)
      minZoomReleveRef.current = false
    }
  }

  /**
   * ⭐ L'ÉCRIVAIN UNIQUE DE LA GÉOMÉTRIE (D4-5) : seul à poser ou retirer la source
   * `communes` et ses couches. Idempotent : source vectorielle du même gabarit, couches présentes,
   * rien. Autre type ou autre version : tout part et une source NEUVE est posée, jamais `setTiles`
   * (spike D6a : la région `84` prendrait l'état du département `84` ; D6b : deux images grises).
   * Les états sont reposés dans le même tick, avant que MapLibre ne rende (spike D6c : 0 image grise).
   */
  const poserContours = () => {
    const m = map.current
    const table = tableContoursRef.current
    if (!m || !table) return
    const avecVides = zonesVidesAccueil && typeAvecZonesVides(table.type)
    const gabarit = gabaritTuiles({
      type: table.type,
      v: table.v,
      empreinte: empreinteZonesAccueil,
      avecVides,
      origine: window.location.origin,
    })
    const posee = m.getSource(SOURCE_CONTOURS)
    if (
      posee?.type === 'vector'
      && gabaritPoseRef.current === gabarit
      && ['communes-fill', 'communes-line', 'communes-line-selected'].every((id) => m.getLayer(id))
    ) return
    if (posee) retirerContours()

    m.addSource(SOURCE_CONTOURS, specSourceContours(table, gabarit))
    gabaritPoseRef.current = gabarit
    ajouterCouchesContours()
    armerClicTuiles()
    reposerEtats()
    // ⚠️ La CRÉATION de la source réveille l'effet du choroplèthe (D4-7) : il abandonne tant qu'elle
    // n'existe pas, et n'a aucune autre raison de se rejouer ensuite. C'est le cas NOMINAL du défaut
    // admin (story backlog-choropleth-d) : les données de la VM pré-agrégée arrivent avant la table,
    // et la carte restait vide sous une légende correctement affichée.
    setCommuneSourceVersion(v => v + 1)
  }
  const poserContoursRef = useRef<() => void>(() => {})
  poserContoursRef.current = poserContours

  /**
   * ⭐ LA SEULE ÉCRITURE D'ÉTATS (D4-6). Efface tous les états de la source, puis pose d'un coup la
   * sélection et, si le choroplèthe est peignable (même garde que sa couche, D4-7), la valeur `v`
   * de chaque zone de la table (`0` aux zones absentes de la réponse : vrai zéro). Lit l'état LIVE
   * (`getState`) : appelée aussi depuis des fermetures de changement de fond. Synchrone, jamais dans
   * un `requestAnimationFrame`.
   */
  const reposerEtats = () => {
    const m = map.current
    const table = tableContoursRef.current
    if (!m || !table || !m.getSource(SOURCE_CONTOURS)) return
    const st = useAppStore.getState()
    const analyse = getAnalyse(st.choroplethMetric)
    const valeur = (d: { code: string }) => analyse.valeur(d as never)
    const peignable = Boolean(st.choroplethEnabled && !st.choroplethLoading
      && motifNonPeintureTuiles(table, st.choroplethData, valeur) === null)
    const etats = etatsZones(table, {
      codeSelectionne: codeSelectionnePour(table.type, st.selectedCommune, st.selectedZone),
      donnees: peignable ? st.choroplethData : null,
      valeur,
    })
    m.removeFeatureState({ source: SOURCE_CONTOURS, sourceLayer: COUCHE_TUILE })
    for (const { id, etat } of etats) {
      m.setFeatureState({ source: SOURCE_CONTOURS, sourceLayer: COUCHE_TUILE, id }, etat)
    }
  }
  const reposerEtatsRef = useRef<() => void>(() => {})
  reposerEtatsRef.current = reposerEtats

  /**
   * Le clic (D4-10) : l'identifiant entier de la feature, traduit par la table. Une
   * feature de tuile est un morceau de zone ; elle ne sert qu'à son `id`. Armé une fois par carte :
   * les couches se recréent à chaque type, l'écouteur délégué reste.
   */
  const armerClicTuiles = () => {
    const m = map.current
    if (!m || clicTuilesArmeRef.current) return
    clicTuilesArmeRef.current = true
    m.on('click', 'communes-fill', (e) => {
      const table = tableContoursRef.current
      const id = e.features?.[0]?.id
      // La table d'un type que la sidebar a déjà quitté : le clic attend le nouveau type.
      if (!table || typeof id !== 'number' || table.type !== activeTerritoireTypeRef.current) return
      const zone = indexTableRef.current?.parId.get(id)
      if (!zone) return
      if (table.type !== 'com') setSelectedZone({ type: table.type, code: zone.code, nom: zone.nom })
      else setSelectedCommune(zone.code)
    })
    brancherCurseurCouches(m, ['communes-fill'])
  }

  // Le zoom sur une zone sélectionnée : la boîte que sert `/api/territoires/bbox/` (D4-10). Une feature
  // de tuile est découpée à la tuile, sa géométrie ne donne ni l'emprise ni le centre de la zone.
  const zoomerSurBoite = (bounds: maplibregl.LngLatBoundsLike) => {
    map.current?.fitBounds(bounds, { 
      padding: 100,
      maxZoom: 14
    })
  }

  // Le marqueur (bouton « i », ou « 0 observation » sur une zone sans observation, story
  // backlog-zones-vides-2-communes), au point intérieur que sert `/api/territoires/bbox/` (D4-10,
  // D4-11) : il reste dans la zone, même concave. `feature` ne sert qu'à `sans_obs`.
  const poserMarqueur = (feature: { properties?: Record<string, unknown> | null }, center: [number, number], navigateUrl: string) => {
    if (!map.current) return
    if (markerRef.current) { markerRef.current.remove(); markerRef.current = null }

    const el = creerElementMarqueur(feature, () => router.push(avecPreviewHref(navigateUrl)))

    markerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat(center)
      .addTo(map.current)
  }

  /**
   * Sélection, zoom et marqueur (D4-9, D4-10), depuis la carte, la liste ou la recherche de la
   * sidebar. Les états sont reposés (le contour de
   * la zone sélectionnée s'allume) ; la boîte et le point viennent de `/api/territoires/bbox/`, une
   * requête par sélection, annulée si la sélection change. La désélection recadre sur l'emprise
   * publiée ou celle de la table (D4-12) ; un premier passage sans sélection ne recadre pas, le
   * chargement du type s'en est chargé.
   */
  useEffect(() => {
    if (!isMapLoaded || !map.current || !tableContours) return
    reposerEtatsRef.current()
    const table = tableContours
    const code = codeSelectionnePour(table.type, selectedCommune, selectedZone)
    const precedente = selectionPrecedenteRef.current
    selectionPrecedenteRef.current = code
    if (markerRef.current) { markerRef.current.remove(); markerRef.current = null }

    if (!code) {
      if (precedente) cadrerSurEnsemble(cadrageTuiles(cadrageEmpriseRef.current, table), 1000)
      return
    }

    const zone = indexTableRef.current?.parCode.get(code)
    const controller = new AbortController()
    let onMoveEnd: (() => void) | null = null
    const lire = async () => {
      try {
        const reponse = await fetch(
          avecPreviewFetch(`/api/territoires/bbox/?type=${encodeURIComponent(table.type)}&code=${encodeURIComponent(code)}`),
          { signal: controller.signal },
        )
        if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`)
        const lue = lireBboxZone(await reponse.json())
        if (!lue) throw new Error('réponse illisible')
        if (controller.signal.aborted || !map.current) return
        const url = `/territoire/${table.type}/${encodeURIComponent(code)}${buildChoroplethQuery()}`
        onMoveEnd = () => poserMarqueur({ properties: { sans_obs: zone?.sans_obs === true } }, lue.point, url)
        map.current.once('moveend', onMoveEnd)
        zoomerSurBoite(lue.boite)
      } catch (error) {
        if ((error as Error)?.name === 'AbortError' || controller.signal.aborted) return
        // La sélection reste ; seuls le zoom et le marqueur manquent.
        console.error(`❌ Boîte de la zone ${table.type}/${code} illisible, pas de zoom :`, error)
      }
    }
    lire()
    return () => {
      controller.abort()
      if (onMoveEnd) map.current?.off('moveend', onMoveEnd)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCommune, selectedZone, isMapLoaded, tableContours])

  // Le cadrage d'ensemble : l'emprise de l'instance quand elle est déclarée (story
  // backlog-territoires-3, D3-7), sinon la boîte des zones observées que porte la table (D4-12).
  const cadrerSurEnsemble = (bounds: maplibregl.LngLatBoundsLike | null, duration = 1200) => {
    if (!map.current || !bounds) return
    map.current.fitBounds(bounds, {
      padding: 50,
      maxZoom: CHOROPLETH_FIT_MAX_ZOOM,
      duration,
      essential: true,
    })
  }

  // Mise à jour du style de carte
  useEffect(() => {
    if (map.current && isMapLoaded) {
      // ⚠️ **Démonter le terrain AVANT le swap de style**, jamais le laisser survivre dedans
      // (story `backlog-carte-terrain-3d`). `setStyle` reconstruit la projection ; si le
      // terrain est encore posé, MapLibre exécute sa passe de profondeur (`terrainDepth`) sur
      // une projection pas encore disponible et jette `Cannot read properties of undefined
      // (reading 'shaderPreludeCode')` dans la boucle de rendu.
      // ⚠️ **Le défaut est quasi indétectable** : l'exception ne tombe QU'UNE FOIS, la carte
      // s'en remet, toutes les frames suivantes sont correctes, et le rendu final est
      // parfait. Rien ne le signale — sauf une remontée d'erreurs en production.
      // ⚠️ Il n'apparaît que si le relief est allumé AVANT le swap, c'est-à-dire quand un
      // tenant l'active PAR DÉFAUT : le `setStyle` du bootstrap (arrivée de
      // `adminBasemapsConfig`) court alors après un terrain déjà posé. Un visiteur qui coche
      // le toggle à la main n'y expose jamais — d'où l'invisibilité en recette.
      // Le terrain est remis par `applyTerrain()` dans le `once('styledata')` ci-dessous.
      if (map.current.getTerrain()) {
        if (map.current.getLayer(HILLSHADE_LAYER_ID)) map.current.removeLayer(HILLSHADE_LAYER_ID)
        map.current.setTerrain(null)
      }
      // ⚠️ Levé AVANT `setStyle` et abaissé dans le `once('styledata')` ci-dessous : c'est ce
      // drapeau, et non `isStyleLoaded()`, qui ferme la fenêtre où `applyTerrain` poserait un
      // terrain sur un style condamné (mesuré : 1 ms d'écart au chargement, cf. `applyTerrain`).
      swapStyleRef.current = true
      // Le fond du tenant : `styleDuFond`, partagé avec la carte des fiches (backlog-carte-credits-4,
      // AC1), chargé par le seul `chargerStyleFond` (backlog-fonds-libres-4).
      // D4-13 : la source des contours et ses couches passent dans le nouveau style, leurs états avec
      // (rien à reporter si aucune n'est posée).
      chargerStyleFond(map.current, mapStyle, adminBasemapsConfig, MAPTILER_CONFIG.apiKey, { reporter: REPORT_CONTOURS })

      // Recréer les couches après changement de style, en respectant le type actif
      map.current.once('styledata', () => {
        setTimeout(() => {
          // Rien si le report a gardé la source ; les états, reposés quoi qu'il arrive (un diff qui
          // retombe en reconstruction les perd, spike D1d). Idempotent, 5 ms pour 30 000 zones.
          poserContoursRef.current()
          reposerEtatsRef.current()
          // ⚠️ Le relief REJOINT ce chemin, il n'en crée pas un second (story
          // `backlog-carte-terrain-3d`, D7). `setStyle` détruit sources et couches — donc la
          // source `raster-dem` ET le terrain. Sans cette ligne : le visiteur active le
          // relief, change de fond de plan, le relief disparaît, **et la case reste cochée**.
          // ⚠️ `once('styledata')` est le point d'accroche SÛR, et il l'est parce qu'il est
          // `once` : `on('styledata')` se déclenche à chaque mutation de style — y compris
          // celles que ce `setTimeout` provoque lui-même en ré-ajoutant les couches — d'où
          // ré-entrance, `addSource` sur source existante, exception, voire boucle.
          // ⚠️ Le drapeau tombe ICI, et pas plus tôt : c'est le seul instant où le nouveau
          // style est réellement en place. L'abaisser dès `styledata` rouvrirait la fenêtre.
          swapStyleRef.current = false
          applyTerrain()
          // Les bâtiments 3D rejoignent le même chemin (story backlog-fonds-libres-10, différé
          // BATIMENTS-3D-PERDUS-AU-CHANGEMENT-DE-FOND) : sans cette ligne, case cochée, passer de
          // Positron à Liberty effaçait les bâtiments. Sur un fond sans couche `building`,
          // `add3DLayer` ne fait rien, et la case est grisée dans le panneau.
          if (show3DRef.current && map.current && !map.current.getLayer('building-3d')) {
            try { add3DLayer() } catch { /* style pas prêt : la couche sera reposée au prochain changement */ }
          }
        }, 100)
      })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapStyle, isMapLoaded, adminBasemapsConfig])

  // Gestion de la visibilité des communes
  useEffect(() => {
    if (map.current && map.current.getLayer('communes-line')) {
      const visibility = showCommunes ? 'visible' : 'none'
      map.current.setLayoutProperty('communes-fill', 'visibility', visibility)
      map.current.setLayoutProperty('communes-line', 'visibility', visibility)
      map.current.setLayoutProperty('communes-line-selected', 'visibility', visibility)
    }
  }, [showCommunes])

  // Gestion du layer choroplèthe
  useEffect(() => {
    if (!map.current || !map.current.getSource('communes')) {
      // Pas de source ⇒ rien n'est peint, et la légende ne peut pas le déduire du store :
      // c'est la course du bootstrap (données de la VM pré-agrégée en avance sur la table des
      // contours) où la légende s'affichait au-dessus d'une carte vide. Le retour à `false`
      // est assuré par le bump de `communeSourceVersion` posé à la CRÉATION de la source
      // (`fdcb0d8a`) — sans lui, la légende resterait muette pour de bon.
      //
      // ⚠️ **Conditionné, PAS inconditionnel** (revue adverse du 2026-08-02). `paintSuppressed`
      // est le rang 2 du réducteur : le lever ici sans condition court-circuite `loading`
      // (rang 4), `error` (rang 5) ET `empty` (rang 6), c'est-à-dire les trois états que
      // `-g1` vient de construire. Trois écrans en sortaient :
      //  - table en vol ⇒ squelette de chargement remplacé par du silence, exactement ce
      //    que la branche suivante prend soin de ne pas faire, commis par la porte d'à côté ;
      //  - table en échec (ou instance sans VM) ⇒ la source n'arrive JAMAIS, donc aucun bump :
      //    le drapeau resterait levé pour toute la session et le bandeau « Réessayer » de `-g1`
      //    deviendrait structurellement inatteignable ;
      //  - vrai zéro (`[]`) ⇒ la légende se tait au lieu de dire « aucune observation ».
      // On ne bloque donc QUE le cas où la légende mentirait vraiment : une réponse non vide
      // est arrivée, elle n'est plus en vol, et il n'y a aucune carte pour la porter.
      const bloqueSansCarte = Boolean(
        choroplethEnabled && !choroplethLoading && choroplethData && choroplethData.length > 0,
      )
      setChoroplethPaintBlocked(bloqueSansCarte)
      // AC6 — ce chemin était le SEUL blocage sans capteur : le motif `'sans-geometries'`
      // existe pour cette famille et n'était jamais atteint ici, alors que c'est justement
      // la course du bootstrap que le commentaire ci-dessus invoque pour se justifier.
      if (bloqueSansCarte && process.env.NODE_ENV !== 'production') {
        console.warn(
          `[choroplèthe] layer non posé — sans-geometries `
          + `(source 'communes' absente, lignes servies: ${choroplethData?.length ?? 0})`,
        )
      }
      return
    }

    const removeLayer = () => {
      if (map.current?.getLayer('communes-choropleth')) {
        map.current.removeLayer('communes-choropleth')
      }
    }

    // Masquer la choroplèthe quand un territoire est sélectionné (zoom sur polygone)
    // ou quand la choroplèthe est désactivée / données absentes.
    if (!choroplethEnabled || !choroplethData || choroplethLoading || selectedCommune || selectedZone) {
      removeLayer()
      // ⚠️ `false`, PAS `true` — et ce n'est pas un oubli. La légende sait déjà lire ces
      // quatre causes dans le store (`hidden`, `loading`, sélection), et `paintSuppressed`
      // est évalué AVANT `loading` dans le réducteur : lever le drapeau ici remplacerait le
      // squelette de chargement par du silence, à chaque changement de filtre.
      setChoroplethPaintBlocked(false)
      return
    }

    const metric = choroplethMetric
    // ⚠️ La colonne peinte vient du REGISTRE des analyses (story
    // backlog-choroplethe-analyses-generiques) : le ternaire `metric === 'obs'` qui vivait
    // ici aurait peint une troisième analyse avec les chiffres de la deuxième — carte
    // fausse, aucun type en défaut.
    const analyse = getAnalyse(metric)

    // Classification quantile (5 classes) — méthode recommandée pour données asymétriques
    // ⚠️ `(d) => analyse.valeur(d)` et non `.map(analyse.valeur)` : `Array.map` passe
    // (élément, index, tableau). La première entrée de registre qui gagnera un second
    // paramètre recevrait silencieusement l'index de la zone.
    const values = choroplethData.map((d) => analyse.valeur(d))
    // ⚠️ Indexé sur `analyse.id` et NON sur `metric` brut : `getAnalyse` replie sur la
    // première analyse quand le store porte l'id d'une analyse retirée du registre — mais
    // `CHOROPLETH_RAMPS[metric]` serait alors `undefined` et `[...undefined]` jetterait,
    // dans le scénario exact que ce repli prétend couvrir.
    const cfg = choroplethColorConfig?.[analyse.id]
    // Story E — rampe multi-stop = source de vérité. Repli sur CHOROPLETH_RAMPS (5 stops)
    // quand la config admin n'est pas chargée.
    const rampTenant = cfg?.ramp?.length ? cfg.ramp : [...CHOROPLETH_RAMPS[analyse.id]]
    // ⚠️ Story backlog-rampes-librairie-et-selecteur — calque de session du VISITEUR par
    // -dessus la rampe tenant, résolu par le point UNIQUE `rampStopsFor` (partagé avec la
    // légende et le swatch de la sidebar). L'aperçu à chaud l'emporte sur le choix confirmé.
    const ramp = rampStopsFor(rampTenant, effectiveRampId(choroplethRamp, choroplethRampPreview))
    // ⚠️ `choroplethClasses` est le calcul de RÉFÉRENCE : la légende de la carte et le
    // swatch de la sidebar lisent la MÊME fonction. Ce qui est peint ici fait foi ; le
    // recopier ailleurs est ce qui a fait mentir le swatch (cf. story
    // backlog-couches-panneau-cosmetique). `minClasses: 1` — une classe unique se peint au
    // contraste maximal avec le gris d'absence (cas spécial porté par `resampleRamp`).
    const { breaks: effectiveBreaks, colors } = choroplethClasses(values, ramp, 1)

    // Story `backlog-contours-4` (D4-6, D4-7) : aucune écriture de la géométrie, les valeurs passent
    // par `feature-state`.
    //
    // ⭐ AC1, INVARIANT DE PEINTURE : **une couche qui n'a pas de données ne se peint pas.** La
    // couche n'existe que si la garde la laisse passer : sinon le `step` sortirait sur le gris
    // d'absence pour des zones dont on ne sait rien, et le visiteur lirait, sous une légende aux
    // seuils justes, « aucune observation sur tout le territoire ». Un échec de jointure n'est
    // pas un zéro (D2) : c'est un silence, et un silence peint en gris devient un mensonge. Pas
    // de « gris par défaut en attendant » : sur réseau lent, le transitoire a la même apparence
    // que le permanent. La garde vit dans `motifNonPeintureTuiles` (ses quatre motifs).
    const table = tableContoursRef.current
    const valeur = (d: { code: string }) => analyse.valeur(d as never)
    const motif = motifNonPeintureTuiles(table, choroplethData, valeur)
    if (motif !== null || !table) {
      removeLayer()
      // La légende se tait plutôt que de décrire une rampe que plus rien n'applique (`-g1` D1).
      //
      // ⚠️ **`sans-reponse` EXCEPTÉ** (revue adverse du 2026-08-02). Ici `choroplethData` ne
      // peut être que `[]` : le `null` est sorti à la branche précédente. Or `[]` est le **VRAI
      // ZÉRO** : `loadChoroplethFiltered` rend un tableau vide quand le taxon filtré n'a aucune
      // observation sur le territoire, et la légende le VERBALISE (état `empty`, AC4). Lever le
      // drapeau ici rendrait l'état `empty` inatteignable dans le seul cas où il existe.
      setChoroplethPaintBlocked(motif !== 'sans-reponse')
      // AC6, capteur de développement : il nomme la cause d'une légende muette. Zéro bruit en
      // production.
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          `[choroplèthe] layer non posé — ${motif} `
          + `(zones de la table: ${table?.zones.length ?? 0}, lignes servies: ${choroplethData?.length ?? 0}, analyse: ${analyse.id})`,
        )
      }
      return
    }
    // ⚠️ Pas de bump de `communeSourceVersion` ici : il réveille cet effet-ci, qui l'a dans ses
    // dépendances. Un bump serait une auto-notification, donc une boucle de rendu infinie
    // (« Maximum update depth exceeded »).
    reposerEtats()
    setChoroplethPaintBlocked(false)
    setChoroplethZonesGrises(
      aDesZonesGrisesTuiles(table, choroplethData, valeur, zonesVidesAccueil && typeAvecZonesVides(table.type)),
    )

    removeLayer()
    map.current.addLayer(
      {
        id: 'communes-choropleth',
        type: 'fill',
        source: 'communes',
        'source-layer': COUCHE_TUILE,
        // ⚠️ Ce seuil est un CHOIX PRODUIT (au-delà, une zone remplit l'écran et la lecture
        // cesse d'être comparative) ; le clamp des `fitBounds` en DÉRIVE — jamais l'inverse.
        // `maxzoom` est EXCLUSIF (le layer n'est pas rendu à `zoom >= maxzoom`), donc un
        // cadrage posé PILE ici éteint l'analyse : si `CHOROPLETH_FIT_MAX_ZOOM` vous paraît
        // bizarrement sous le seuil et que la tentation vient de l'aligner dessus, c'est
        // le bug qu'on vient de réparer.
        maxzoom: CHOROPLETH_MAX_ZOOM,
        paint: {
          'fill-color': choroplethFillColorExpression(colors, effectiveBreaks) as any,
          // ⚠️ Transition de couleur bornée (story backlog-rampes-…-selecteur, ADR-09) :
          // l'aperçu à chaud repeint à chaque cellule survolée. 0 ms sous reduced-motion.
          'fill-color-transition': { duration: rampTransitionMs },
          // AC2 (backlog-choropleth-c) : opacité pilotée par le store. Valeur posée à la
          // construction du layer ; les changements PENDANT que le layer existe passent par
          // l'effet setPaintProperty ci-dessous (pas de rebuild du layer à chaque cran du
          // curseur). `choroplethOpacity` volontairement HORS des deps de cet effet.
          'fill-opacity': choroplethOpacity,
        },
      },
      'communes-line'
    )
  // ⚠️ `choroplethRamp`/`choroplethRampPreview` volontairement HORS des deps, comme
  // `choroplethOpacity` : un changement de palette passe par l'effet `setPaintProperty`
  // ci-dessous. Reconstruire le layer à chaque cellule survolée ferait CLIGNOTER la carte
  // pendant l'aperçu à chaud — exactement ce que l'aperçu sert à éviter.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choroplethEnabled, choroplethData, choroplethMetric, choroplethLoading, choroplethColorConfig, activeTerritoireType, isMapLoaded, communeSourceVersion, selectedCommune, selectedZone])

  // AC2 — ajuste l'opacité du layer choroplèthe SANS le reconstruire (curseur fluide).
  // Séparé de l'effet de construction ci-dessus : `choroplethOpacity` n'y est pas en deps
  // pour éviter un removeLayer/addLayer à chaque cran. Ici on ne fait que muter la peinture
  // si le layer existe déjà ; sinon la valeur initiale du paint ci-dessus a déjà fait le job.
  useEffect(() => {
    if (map.current?.getLayer('communes-choropleth')) {
      map.current.setPaintProperty('communes-choropleth', 'fill-opacity', choroplethOpacity)
    }
  }, [choroplethOpacity])

  /**
   * Repaint de la PALETTE sans reconstruire le layer — story
   * `backlog-rampes-librairie-et-selecteur` (AC9). Jumeau de l'effet d'opacité ci-dessus, et
   * pour la même raison : survoler la grille de palettes déclenche un changement par
   * cellule ; un `removeLayer`/`addLayer` à chaque fois ferait clignoter la carte.
   *
   * ⚠️ Recalcule `colors` par le MÊME `choroplethClasses` que la construction (le nombre de
   * classes dépend des DONNÉES, pas de `ramp.length`) — et par la même expression `step`.
   * Deux calculs auraient divergé, et seulement pendant un survol : indétectable en revue.
   */
  useEffect(() => {
    if (!map.current?.getLayer('communes-choropleth')) return
    if (!choroplethEnabled || !choroplethData) return
    const analyse = getAnalyse(choroplethMetric)
    const cfg = choroplethColorConfig?.[analyse.id]
    const rampTenant = cfg?.ramp?.length ? cfg.ramp : [...CHOROPLETH_RAMPS[analyse.id]]
    const ramp = rampStopsFor(rampTenant, effectiveRampId(choroplethRamp, choroplethRampPreview))
    const values = choroplethData.map((d) => analyse.valeur(d))
    const { breaks, colors } = choroplethClasses(values, ramp, 1)
    map.current.setPaintProperty(
      'communes-choropleth',
      'fill-color-transition',
      { duration: rampTransitionMs },
    )
    map.current.setPaintProperty(
      'communes-choropleth',
      'fill-color',
      choroplethFillColorExpression(colors, breaks) as never,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choroplethRamp, choroplethRampPreview, rampTransitionMs])

  // Story backlog-choropleth-e (E5) — répercute le contour `communes-line` par métrique SANS
  // reconstruire la couche : enable/désactive le choroplèthe, switch de métrique, chargement
  // de la config admin, changement de basemap (ton). Le chemin de RECONSTRUCTION (styledata →
  // poserContours) est couvert séparément via resolveCommunesLineColor(getState()).
  useEffect(() => {
    if (!map.current?.getLayer('communes-line')) return
    const darkKeys = adminBasemapsConfig?.dark_basemaps ?? ['satellite']
    const customBasemapsForDark = adminBasemapsConfig?.custom ?? []
    const isDark = isBasemapDark(mapStyle, darkKeys, customBasemapsForDark)
    map.current.setPaintProperty('communes-line', 'line-color', resolveCommunesLineColor(isDark))
  }, [choroplethEnabled, choroplethMetric, choroplethColorConfig, mapStyle, adminThemeConfig, adminBasemapsConfig])

  // Story backlog-admin-26 (AC7) : répercute l'épaisseur réglée par l'admin SANS reconstruire la
  // couche, que le choroplèthe soit actif ou non (c'est la même couche). Le chemin de
  // reconstruction (`poserContours`) relit le store par `getState()`.
  useEffect(() => {
    if (!map.current?.getLayer('communes-line')) return
    map.current.setPaintProperty(
      'communes-line',
      'line-width',
      largeurContour(PALIERS_CONTOUR_ZONES, choroplethOutlineWidthFactor) as never,
    )
  }, [choroplethOutlineWidthFactor])

  // Re-fetch sur changement de type : entièrement géré par `useChoroplethData`
  // (deux useEffect séparés filtré/non-filtré, deps incluant activeTerritoireType).
  // L'effet historique de Map.tsx était redondant — supprimé pour éviter le double fetch.

  // Trouve le nom de la source qui contient le source-layer "building"
  const getBuildingSourceName = (): string | null => {
    if (!map.current) return null
    const layers = map.current.getStyle()?.layers || []
    for (const layer of layers) {
      if ('source-layer' in layer && layer['source-layer'] === 'building' && layer.source) {
        return layer.source as string
      }
    }
    return null
  }

  // Ajoute la couche bâtiments 3D avec la bonne source
  const add3DLayer = () => {
    if (!map.current) return
    // Un fond sans bâtiments (ou personnalisé) n'en dessine pas : la case du panneau est grisée et éteinte.
    if (!fondPorteBatiments3d(mapStyle)) return
    const buildingSource = getBuildingSourceName()
    if (!buildingSource) return
    map.current.addLayer({
      id: 'building-3d',
      source: buildingSource,
      'source-layer': 'building',
      filter: ['has', 'render_height'],
      type: 'fill-extrusion',
      minzoom: 15,
      paint: {
        'fill-extrusion-color': '#aaa',
        'fill-extrusion-height': [
          'interpolate', ['linear'], ['zoom'],
          15, 0, 15.05, ['get', 'render_height']
        ],
        'fill-extrusion-base': [
          'interpolate', ['linear'], ['zoom'],
          15, 0, 15.05, ['get', 'render_min_height']
        ],
        'fill-extrusion-opacity': 0.6
      }
    })
  }

  // ─── Relief 3D (story `backlog-carte-terrain-3d`) ─────────────────────────────────────
  //
  // ⚠️ **Fonction unique, appelée par DEUX chemins** : l'effet du toggle ci-dessous, et la
  // RÉ-HYDRATATION après changement de fond de plan (D7). Elle lit l'état LIVE (`getState`)
  // parce que le second chemin s'exécute dans une closure `once('styledata')` dont les
  // valeurs de rendu seraient périmées — même patron que `resolveCommunesLineColor`.
  //
  // ⚠️ **`setTerrain` ne survit PAS à `setStyle`** : changer de fond détruit sources ET
  // couches, donc la source `raster-dem` et le terrain avec. Sans cette ré-application, le
  // visiteur active le relief, change de fond, le relief disparaît — **et la case reste
  // cochée**. Aucun test ne l'attrape par défaut.
  const applyTerrain = () => {
    if (!map.current) return
    const st = useAppStore.getState()
    // La source d'altitude servie (story backlog-fonds-libres-8) : le choix de l'admin, ou le
    // défaut d'usine qui suit la clé MapTiler. `null` : aucune source, le relief se démonte.
    const cleRelief = sourceReliefResolue(st.layersConfig?.relief, MAPTILER_CONFIG.apiKey)

    // ⚠️ **Ne JAMAIS poser le terrain sur un style dont le remplacement est déjà demandé.**
    //
    // Sans ce drapeau, MapLibre exécute sa passe de profondeur (`terrainDepth`) pendant le
    // swap, sur une projection pas encore construite, et jette dans la boucle de rendu :
    // `Cannot read properties of undefined (reading 'shaderPreludeCode')` — `shaderPreludeCode`
    // étant un accesseur de la PROJECTION.
    //
    // ⚠️ **`isStyleLoaded()` ne suffit PAS, et c'est tout le piège** : mesuré au chargement,
    // `applyTerrain` s'exécute **1 ms après** l'appel à `setStyle()`, et `isStyleLoaded()`
    // répond encore `true` — le swap n'a pas commencé. La garde du dessous ne rattrape que le
    // passage SUIVANT, trop tard : le terrain est déjà posé sur le style condamné.
    //
    // ⚠️ **Défaut quasi indétectable** : l'exception ne tombe QU'UNE FOIS, la carte s'en
    // remet, toutes les frames suivantes sont correctes et le rendu final est parfait. Rien
    // ne le signale, sauf une remontée d'erreurs en production.
    //
    // ⚠️ Et il n'apparaît QUE si un tenant allume le relief **par défaut** — c'est alors le
    // `setStyle` du bootstrap (arrivée de `adminBasemapsConfig`) qui croise `applyTerrain`.
    // Activer le toggle à la main n'y expose jamais : mesuré, 0 erreur sur ce chemin. C'est
    // pourquoi la recette manuelle ne pouvait pas le voir.
    if (swapStyleRef.current) return

    if (!map.current.isStyleLoaded()) {
      if (terrainDiffereRef.current) return
      terrainDiffereRef.current = true
      map.current.once('idle', () => {
        terrainDiffereRef.current = false
        applyTerrain()
      })
      return
    }

    // ⚠️ ORDRE OBLIGATOIRE, et il compte DEUX fois : les COUCHES (ombrage, estompage) puis le
    // TERRAIN doivent lâcher leur source avant qu'on la retire. Retirer une source encore
    // référencée, par un layer ou par le terrain, jette une exception.
    const demonter = () => {
      if (!map.current) return
      if (map.current.getLayer(HILLSHADE_LAYER_ID)) map.current.removeLayer(HILLSHADE_LAYER_ID)
      if (map.current.getLayer(ESTOMPAGE_LAYER_ID)) map.current.removeLayer(ESTOMPAGE_LAYER_ID)
      if (map.current.getTerrain()) map.current.setTerrain(null)
      if (map.current.getSource(TERRAIN_SOURCE_ID)) map.current.removeSource(TERRAIN_SOURCE_ID)
      if (map.current.getSource(ESTOMPAGE_SOURCE_ID)) map.current.removeSource(ESTOMPAGE_SOURCE_ID)
      sourceReliefPoseeRef.current = null
    }

    if (!st.terrain3d || !cleRelief) {
      demonter()
      return
    }

    // ⚠️ La source a changé alors que le relief est posé (story backlog-fonds-libres-8, AC5) :
    // la config tenant arrive APRÈS le chargement (défaut d'usine puis choix de l'admin), ou
    // l'admin change de source. Sans ce démontage, l'ancienne source resterait servie, ou un
    // `addSource` sur l'id existant jetterait.
    const sourcePosee = map.current.getSource(TERRAIN_SOURCE_ID) || map.current.getSource(ESTOMPAGE_SOURCE_ID)
    if (sourcePosee && sourceReliefPoseeRef.current !== cleRelief) demonter()

    // L'estompage IGN (story backlog-fonds-libres-9) : une image d'ombrage posée à plat. Ni
    // terrain, ni exagération, ni ombrage calculé ; le même garde-fou sous analyse.
    if (!reliefIncline(cleRelief)) {
      if (!map.current.getSource(ESTOMPAGE_SOURCE_ID)) {
        // La déclaration vit dans le noyau : tuiles WMTS, `tileSize`, `maxzoom: 15`, crédit (R10).
        map.current.addSource(ESTOMPAGE_SOURCE_ID, specSourceEstompage())
        sourceReliefPoseeRef.current = cleRelief
      }
      applyEstompage(st.choroplethEnabled)
      return
    }

    // ⚠️ `getSource` d'abord : `addSource` sur une source existante JETTE. C'est le piège de
    // la ré-entrance que D7 signale — et la raison pour laquelle le point d'accroche est
    // `once('styledata')` (gardé par construction) et jamais un `on('styledata')`, qui se
    // déclenche à chaque mutation de style, y compris celles qu'on provoque nous-mêmes en
    // ré-ajoutant les couches choroplèthe.
    if (!map.current.getSource(TERRAIN_SOURCE_ID)) {
      // ⚠️ La déclaration vit dans le noyau (`specSourceRelief`) : `url` vers le TileJSON, JAMAIS
      // `tiles: […]` + `tileSize` codé en dur (M1), l'encodage de la source, et le crédit du
      // catalogue passé par le formateur (R10).
      map.current.addSource(TERRAIN_SOURCE_ID, specSourceRelief(cleRelief))
      sourceReliefPoseeRef.current = cleRelief
    }
    map.current.setTerrain({
      source: TERRAIN_SOURCE_ID,
      // ⚠️ Verrouillée à 1 sous analyse active (garde-fou UX) : l'ombrage d'un versant
      // assombrit une commune en pente, et sur une rampe séquentielle plus foncé = plus de
      // valeur. Le relief raconterait une histoire quantitative qu'il n'a pas.
      exaggeration: terrainExaggeration(st.choroplethEnabled),
    })
    applyHillshade(st.choroplethEnabled)
  }

  /**
   * Ombrage du relief — **la lumière sans laquelle le maillage ne se VOIT pas**.
   *
   * ⚠️ Sur un fond en aplats de couleur (« MapTiler Clair », le défaut), un MNT déformé ne
   * produit aucun indice de volume : la géométrie bouge, rien ne l'ombre, l'œil lit une carte
   * plate. Vérifié le 2026-08-03 — même vue, même exagération, même pitch : sans ombrage la
   * Matheysine est plate, avec ombrage (ou sur fond satellite, qui porte sa propre lumière)
   * le relief est immédiat. Le premier jet de la story n'ajoutait jamais cette couche.
   *
   * ⚠️ **Sous une analyse, on la retire** (`shouldRenderHillshade`) : c'est le garde-fou qui
   * empêche le relief de mentir sur la donnée. La décision vit dans le noyau pur, pas ici.
   *
   * ⚠️ **`beforeId` n'est pas cosmétique** : la couche doit passer SOUS les territoires. Sur le
   * chemin de ré-hydratation, `applyTerrain` s'exécute APRÈS `poserContours` ; sans ancre,
   * l'ombrage se poserait au-dessus du choroplèthe et en grisrait toutes les couleurs.
   */
  const applyHillshade = (analyseActive: boolean) => {
    if (!map.current) return
    if (map.current.getLayer(HILLSHADE_LAYER_ID)) map.current.removeLayer(HILLSHADE_LAYER_ID)
    if (!shouldRenderHillshade(true, analyseActive)) return
    const ancre = ancreSousTerritoires()
    map.current.addLayer(
      {
        id: HILLSHADE_LAYER_ID,
        type: 'hillshade',
        source: TERRAIN_SOURCE_ID,
        paint: { 'hillshade-exaggeration': HILLSHADE_EXAGGERATION },
      },
      ancre,
    )
  }

  /**
   * Couche d'estompage IGN (story backlog-fonds-libres-9) : la lumière est déjà dans l'image.
   *
   * ⚠️ Même garde-fou que l'ombrage (`shouldRenderHillshade`) : un versant assombri se lit comme
   * une valeur plus forte sur une rampe séquentielle. Sous une analyse, la couche part, la source
   * reste ; elle revient quand l'analyse s'arrête. Même ancre aussi : SOUS les territoires.
   */
  const applyEstompage = (analyseActive: boolean) => {
    if (!map.current) return
    if (map.current.getLayer(ESTOMPAGE_LAYER_ID)) map.current.removeLayer(ESTOMPAGE_LAYER_ID)
    if (!shouldRenderHillshade(true, analyseActive)) return
    map.current.addLayer(
      {
        id: ESTOMPAGE_LAYER_ID,
        type: 'raster',
        source: ESTOMPAGE_SOURCE_ID,
        paint: { 'raster-opacity': ESTOMPAGE_OPACITE },
      },
      ancreSousTerritoires(),
    )
  }

  /** La première couche de territoires posée : l'ombrage et l'estompage passent dessous. */
  const ancreSousTerritoires = () =>
    ['communes-fill', 'communes-line', 'communes-choropleth'].find((id) => map.current?.getLayer(id))

  // ⚠️ Le pitch n'est manœuvré qu'aux TRANSITIONS du toggle, jamais à chaque passage de
  // l'effet : sans cette ref, basculer le choroplèthe (qui change l'exagération) re-volerait
  // la caméra d'un visiteur ayant redressé la vue à la main.
  const terrainPrecedentRef = useRef(false)

  // Pitch d'AVANT l'activation, mémorisé **uniquement quand c'est nous qui avons incliné**.
  // `null` = « rien emprunté, donc rien à rendre ». C'est ce qui distingue la restitution
  // d'une seconde imposition : un visiteur déjà plus incliné que `TERRAIN_PITCH` n'a rien
  // prêté, et décocher ne doit pas lui remettre la carte à plat.
  // Story backlog-carte-orientation-nord-inclinaison (D5) : l'emprunt est aussi ANNULÉ, par le
  // clic « Remettre à plat » (règle A) et par un geste du visiteur sur l'inclinaison (règle B).
  const pitchEmprunteRef = useRef<number | null>(null)

  // Le pitch vers lequel une animation du relief est en vol, `null` sinon (D6) : le clic sur le
  // nord la reprend, sinon son `easeTo` figerait le relief à mi-course.
  const pitchCibleRef = useRef<number | null>(null)

  // Le contrôle « flèche du nord » + « Remettre à plat », monté par l'effet dédié.
  const controleOrientationRef = useRef<ControleOrientation | null>(null)

  // ⚠️ Un SEUL report en vol à la fois : sans ce drapeau, chaque passage de l'effet pendant
  // le bootstrap empilerait un `once('idle')` de plus, et le terrain serait ré-appliqué
  // autant de fois qu'il y a eu de passages — `addSource` sur source existante y compris.
  const terrainDiffereRef = useRef(false)

  // ⚠️ « Un remplacement de style est demandé, pas encore terminé. » Levé juste avant
  // `setStyle`, abaissé dans le `once('styledata')` qui reconstruit les couches — c'est
  // exactement la fenêtre pendant laquelle poser un terrain jette en boucle de rendu.
  const swapStyleRef = useRef(false)

  // La source d'altitude actuellement posée sous `TERRAIN_SOURCE_ID` (story backlog-fonds-libres-8,
  // AC5) : c'est elle qui dit s'il faut la remplacer quand le choix change.
  const sourceReliefPoseeRef = useRef<CleSourceRelief | null>(null)

  // Re-déclenche l'effet du relief quand la source servie change, pas à chaque nouvel objet
  // `layersConfig`.
  const cleReliefServie = sourceReliefResolue(layersConfig?.relief, MAPTILER_CONFIG.apiKey)

  useEffect(() => {
    if (!isMapLoaded || !map.current) return
    applyTerrain()

    const precedent = terrainPrecedentRef.current
    terrainPrecedentRef.current = terrain3d
    if (terrain3d === precedent || !isTerrainAvailable(useAppStore.getState().layersConfig?.relief)) return

    // L'estompage se lit à plat (story backlog-fonds-libres-9) : rien à incliner, donc rien
    // d'emprunté. Au décochage, la restitution ci-dessous ne rend que ce qui a été pris.
    if (terrain3d && !reliefIncline(sourceReliefResolue(useAppStore.getState().layersConfig?.relief, MAPTILER_CONFIG.apiKey))) {
      pitchEmprunteRef.current = null
      return
    }

    const manoeuvrer = (pitch: number) => {
      if (reducedMotion) { map.current?.jumpTo({ pitch }); return }
      map.current?.easeTo({ pitch, duration: 900, essential: true })
      // ⚠️ Posée APRÈS l'`easeTo`, jamais avant : s'il interrompt une animation en vol, MapLibre
      // émet le `moveend` de celle-ci pendant l'appel, et ce `moveend` vide la cible. Jamais
      // posée sous `jumpTo` : rien n'est en vol, et son `moveend` synchrone est déjà passé.
      pitchCibleRef.current = pitch
    }

    // ⚠️ **Un MNT à `pitch: 0` est quasi invisible** (D9) — `setTerrain` ne produit alors
    // qu'une déformation planaire. Ne PAS raisonner par analogie avec `buildings3d`, qui est
    // spectaculaire à plat parce qu'une `fill-extrusion` a des faces latérales qui s'ombrent :
    // un MNT drapé n'en a pas. Sans l'inclinaison, le toggle ne tient pas sa promesse.
    if (terrain3d) {
      // ⚠️ On n'ABAISSE jamais un pitch déjà supérieur : le visiteur qui s'est incliné plus
      // fort que nous a raison contre nous — et il n'y a alors **rien d'emprunté**, donc rien
      // à rendre plus tard. Les deux faits sont le même fait : d'où l'écriture de la ref ici.
      if (map.current.getPitch() >= TERRAIN_PITCH) { pitchEmprunteRef.current = null; return }
      pitchEmprunteRef.current = map.current.getPitch()
      manoeuvrer(TERRAIN_PITCH)
      return
    }

    // ⚠️ **Le relief REND la caméra qu'il a empruntée** — D9 disait l'inverse (« jamais
    // restauré, la caméra appartient à l'utilisateur dès qu'il l'a touchée ») et c'était le
    // défaut remonté le 2026-08-04 : décocher laissait une carte inclinée SANS relief, avec la
    // mention « Vue inclinée » en légende (elle suit le pitch, pas le toggle — `useMapPitched`),
    // et **aucune affordance** pour revenir à plat, le geste `Ctrl`+glisser n'étant pas
    // découvrable. L'argument de D9 tenait pour un pitch que le visiteur a posé lui-même ; il ne
    // tenait pas pour celui que NOUS avons imposé. C'est exactement ce que la ref sépare.
    // ⚠️ Restitution INCONDITIONNELLE dès lors qu'il y a eu emprunt : ne pas la subordonner à
    // « le pitch vaut-il encore TERRAIN_PITCH ? ». Décocher pendant l'`easeTo` de 900 ms laisse
    // un pitch intermédiaire, et cette garde y rejouerait le défaut d'origine.
    // L'emprunt peut en revanche avoir été ANNULÉ avant le décochage (story
    // backlog-carte-orientation-nord-inclinaison, D5) : par le clic « Remettre à plat » (règle A)
    // ou par un geste du visiteur sur l'inclinaison (règle B). Voir l'effet du contrôle ci-dessous.
    const aRendre = pitchEmprunteRef.current
    pitchEmprunteRef.current = null
    if (aRendre === null) return
    manoeuvrer(aRendre)
    // ⚠️ `applyTerrain` est volontairement HORS des dépendances : la fonction est recréée à
    // chaque rendu, l'inclure relancerait l'effet en boucle. Elle lit l'état LIVE (`getState`),
    // donc elle n'est jamais périmée — c'est précisément pourquoi elle a été écrite ainsi.
    // Les dépendances listées sont les seules qui doivent RE-DÉCLENCHER : `choroplethEnabled`
    // pour l'exagération (garde-fou UX), pas pour le pitch — que la ref de transition protège.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terrain3d, isMapLoaded, choroplethEnabled, reducedMotion, cleReliefServie])

  // ─── Retrouver le nord, remettre à plat (story backlog-carte-orientation-nord-inclinaison) ───
  //
  // Le contrôle ne connaît que la caméra (D1) : ce que la carte sait du relief lui est injecté
  // ici, à côté de l'effet qui incline au cochage. Les deux sens du couplage relief ↔ caméra
  // sont ainsi écrits dans le même fichier.
  useEffect(() => {
    if (!isMapLoaded || !map.current) return
    const m = map.current

    // D4 + D5 règle A. ⚠️ L'ordre compte : vider l'emprunt AVANT de décocher. Le décochage
    // déclenche l'effet du relief alors que la caméra est encore inclinée (l'animation vers 0
    // vient de partir) ; avec l'emprunt intact, il lancerait la restitution par-dessus la mise à
    // plat, et la carte se réinclinerait toute seule.
    // ⚠️ Lu par `getState()` : le contrôle est construit une fois, une valeur capturée serait
    // périmée. L'estompage se lit à plat (`reliefIncline` faux) : la mise à plat ne le décoche pas.
    const remettreAPlat = () => {
      pitchEmprunteRef.current = null
      const st = useAppStore.getState()
      if (st.terrain3d && reliefIncline(sourceReliefResolue(st.layersConfig?.relief, MAPTILER_CONFIG.apiKey))) {
        st.setTerrain3D(false)
      }
    }

    const controle = new ControleOrientation({
      onRemiseAPlat: remettreAPlat,
      mouvementReduit: () => reducedMotionRef.current,
      pitchCible: () => pitchCibleRef.current,
    })
    m.addControl(controle, 'top-right')
    controleOrientationRef.current = controle

    // D5 règle B : un geste du visiteur sur l'inclinaison annule l'emprunt, la caméra est
    // redevenue la sienne. MapLibre pose `originalEvent` sur tout événement né d'un geste
    // (souris, tactile, clavier, inertie comprise), jamais sur un `easeTo`/`jumpTo` du code :
    // les manœuvres du relief et du contrôle n'annulent rien.
    // ⛔ Ne PAS remplacer par « rendre seulement si la caméra est encore à TERRAIN_PITCH » : cette
    // garde a été révoquée le 2026-08-04 (cf. le commentaire de la restitution ci-dessus). La
    // règle tranche sur QUI a bougé la caméra, jamais sur OÙ elle se trouve.
    const onPitchStart = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) pitchEmprunteRef.current = null
    }
    // D6 : la cible d'une animation du relief ne vaut que tant qu'elle est en vol.
    const onMoveEnd = () => { pitchCibleRef.current = null }
    m.on('pitchstart', onPitchStart)
    m.on('moveend', onMoveEnd)

    return () => {
      m.off('pitchstart', onPitchStart)
      m.off('moveend', onMoveEnd)
      try { m.removeControl(controle) } catch { /* carte déjà détruite */ }
      controleOrientationRef.current = null
    }
  }, [isMapLoaded])

  // D4 : le libellé de « Remettre à plat » annonce la désactivation du relief quand un relief
  // qui incline est actif. Après l'effet de montage (même dépendance `isMapLoaded`, ordre de
  // déclaration) : le contrôle existe quand cet effet s'exécute.
  useEffect(() => {
    controleOrientationRef.current?.setReliefActif(terrain3d && reliefIncline(cleReliefServie))
  }, [terrain3d, cleReliefServie, isMapLoaded])

  // Gestion de la 3D
  useEffect(() => {
    if (map.current && isMapLoaded) {
      if (map.current.getLayer('building-3d')) {
        map.current.removeLayer('building-3d')
      }
      if (show3D) {
        add3DLayer()
      } else {
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show3D, isMapLoaded])

  // Initialiser les bâtiments 3D au chargement de la carte si show3D est true
  useEffect(() => {
    if (isMapLoaded && show3D && map.current && !map.current.getLayer('building-3d')) {
      add3DLayer()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMapLoaded])

  return (
    <div className={`relative w-full h-full ${CADRE_CARTE}`}>
      {/* AC4 story backlog-cleanup-a11y-residuel — instructions clavier MapLibre.
          MapLibre rend ses contrôles dans le DOM mais ne décrit pas les raccourcis
          natifs (Tab pour focus, flèches pour pan, +/- pour zoom). On expose ces
          instructions via un nœud sr-only lié au container par `aria-describedby`
          pour annonce VoiceOver / NVDA quand le focus arrive sur la carte. */}
      <span id={keyboardInstructionsId} className="sr-only">
        Carte interactive. Utilisez la touche Tab pour atteindre les contrôles, les
        flèches pour déplacer la vue, les touches + et − pour zoomer.
      </span>
      <div
        ref={mapContainer}
        className="w-full h-full rounded-2xl overflow-hidden"
        role="region"
        aria-label="Carte des observations"
        aria-describedby={panne ? `${keyboardInstructionsId}-panne` : keyboardInstructionsId}
      />

      {/* En panne, le cadre ne garde que le conteneur, décrit par le message : ni légende, ni chargement. */}
      {panne ? (
        <CarteIndisponible cause={panne} id={`${keyboardInstructionsId}-panne`} className="rounded-2xl" />
      ) : (
      <>
      {/* Légende choroplèthe.
          ⚠️ `mapRef` + `mapReady` (story backlog-choropleth-g1, AC6) : la légende s'abonne
          elle-même au zoom pour dire le masquage au-delà du seuil. Le second n'est PAS
          redondant — une ref ne déclenche aucun re-render, donc sans lui l'abonnement ne
          serait jamais posé (la ref est encore `null` au premier rendu). Les deux props
          restent OPTIONNELLES côté légende : `a11y-sweep.test.tsx` la rend sans props. */}
      <ChoroplethLegend
        mapRef={map}
        mapReady={isMapLoaded}
        paintBlocked={choroplethPaintBlocked}
        zonesGrises={choroplethZonesGrises}
      />

      {/* Loading overlay */}
      {!isMapLoaded && (
        <div className="absolute inset-0 rounded-2xl flex items-center justify-center" style={{
          background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.95), rgba(255, 255, 255, 0.9))',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255, 255, 255, 0.2)'
        }}>
          <div className="text-center p-8">
            <Spinner taille={64} surface="carte-accueil" className="mx-auto mb-6" />
            <p className="data-label-unified font-bold text-lg">Chargement de la carte...</p>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  )
} 
