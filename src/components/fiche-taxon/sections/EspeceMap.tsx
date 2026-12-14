// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import '@/lib/carte/workerMaplibre'
import { creerCarte } from '@/lib/carte/creerCarte'
import { estEchecDuWorker } from '@/lib/carte/echecDuWorker'
import CarteIndisponible from '@/components/carte/CarteIndisponible'
import type { CauseCarteIndisponible } from '@/components/carte/carteIndisponibleTextes'
import { VUE_INITIALE_NEUTRE } from '@/lib/carte/vueInitiale'
import {
  computeChoroplethScale,
  buildFillColorExpression,
  extendBoundsFromGeometry,
  toggleLayerVisibility,
  RAMPE_MAILLES,
} from '@/lib/carteMaillesEchelle'
import { MAPTILER_CONFIG } from '@/config/maptiler'
import { useFicheMaillesData } from '@/hooks/useFicheMaillesData'
import { serializeGeoFilters } from '@/lib/fiches/geoFilterParams'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import ObsPointTooltip from '@/components/carte/ObsPointTooltip'
import MaillesLegende from '@/components/carte/MaillesLegende'
import { CompteurDiffusionCarte } from '@/components/carte/CompteurDiffusionCarte'
import { MentionDiffusion } from '@/components/MentionDiffusion'
import type { FicheFilterState } from '@/lib/fiches/types'
import { marquerUneFois, MARQUE_CARTE_UTILISABLE } from '@/lib/perfMarks'
import { ESPECE_MAP_HEIGHT_CLASSES, ESPECE_MAP_COINS_CLASSES, propsBoiteCarte } from './especeMapHeight'
import { replierAttribution } from '@/lib/carte/replierAttribution'
import { CADRE_CARTE, RETRAIT_BORD_ECRAN } from '@/lib/carte/positionBasDeCarte'
import { brancherCurseurCouches } from '@/lib/carte/curseurCouches'
import { styleEmbarque } from '@/lib/basemapConfig'
import { chargerStyleFond, erreurDeFondReprise } from '@/lib/carte/chargerStyleFond'
import { useFondCarte } from '@/contexts/FondCarteContext'
import { useEpaisseurContours } from '@/contexts/EpaisseurContoursContext'
import { useCouleursContour } from '@/contexts/CouleursContourContext'
import { useGrilleMailles } from '@/contexts/GrilleMaillesContext'
import { PALIERS_CONTOUR_MAILLES, largeurContour } from '@/lib/polygonOutline'
import {
  CARTE_FICHE_LIBELLES,
  modeCarteFiche,
  type CarteFicheMode,
} from '@/lib/fiches/carteFicheDefaut'

/** Filtre vide par défaut (hors-contexte filtrable) — stable en référence. */
const EMPTY_FILTERS: FicheFilterState = { temporal: null, geographic: null }

const MAX_POINTS = 25000

/**
 * AC06-bis (B10/D4) — la RAISON du refus et sa SORTIE, en un seul endroit : le `title`
 * du bouton et le message visible disent la même phrase, sinon ils divergeront.
 *
 * ⛔ **La sortie annoncée n'est PAS le zoom, et ce n'est pas un détail de formulation.**
 * La story prescrivait « zoomez sur un secteur » ; vérification faite dans
 * `src/app/api/especes/[cd_ref]/points/route.ts`, cette route ne lit AUCUNE emprise
 * cartographique : elle sert `LIMIT 25001` sur l'espèce entière, et le zoom ne change
 * donc rigoureusement rien à la troncature. Écrire cette phrase aurait été le mensonge
 * d'interface exact que cette story existe pour retirer, réintroduit dans le message
 * qui s'excuse de le commettre. La période, elle, EST transmise à la route
 * (`parseGeoFilterParams` ⇒ clauses `an_obs`/`mois_obs`) : c'est une vraie sortie.
 */
const REFUS_POINTS_TEXTE =
  `Plus de ${MAX_POINTS.toLocaleString('fr-FR')} observations ici : restreignez la période pour afficher le détail.`
/**
 * Story `backlog-carte-fiche-sans-grille-maille` (D8) : sans grille de mailles, la troncature ne
 * replie plus (la répartition serait vide) ; la carte garde les points servis et le dit. ⛔ Aucun
 * ordre promis (« les premières… ») : la route n'en garantit pas.
 */
const POINTS_TRONQUES_TEXTE =
  `Plus de ${MAX_POINTS.toLocaleString('fr-FR')} observations : seule une partie est dessinée. Restreignez la période pour tout afficher.`
/** D9 : la fiche taxon supra n'a que la répartition ; sans grille, elle l'avoue. */
const REPARTITION_INDISPONIBLE_TEXTE = "La carte de répartition n'est pas disponible sur cet observatoire."
/**
 * ⛔ **L'échelle, l'expression de couleur et la légende ont QUITTÉ ce fichier** (B12b, AC16).
 * Elles vivent dans `@/lib/carteMaillesEchelle` et `@/components/carte/MaillesLegende`, PARTAGÉES
 * avec la carte du territoire — directive de défork du 2026-06-30 : « improve once, benefit
 * both ». Le rendu de cette fiche est **inchangé** : c'est une extraction, pas une réécriture.
 *
 * ⚠️ Les quatre correctifs de la revue adverse de B10 (le seuil égal au minimum, la borne haute
 * de la barre, le `formatRange` qui taisait le maximum, le plancher typographique) sont passés
 * avec le code, commentés à leur nouvel emplacement. Recopier plutôt qu'extraire aurait été
 * quatre occasions de les ré-appliquer à moitié.
 */

// Hauteur partagée loader/composant pour éviter les CLS.
// ⚠️ Elle vit désormais dans `especeMapHeight.ts`, un module SANS MapLibre (story 28-5.2) :
// le placeholder de la sentinelle de montage paresseux en a besoin, et l'importer d'ici
// ferait charger `maplibre-gl` en jsdom chez les onze fichiers qui mockent le loader.
// Ré-export : tous les importeurs historiques de ce fichier sont inchangés.
export { ESPECE_MAP_HEIGHT_CLASSES }

// ⛔ Ni `escapeHtml`, ni `setHTML`, ni `new maplibregl.Popup` ici — story
// backlog-popup-points-obs-cachees (AC-7/AC-8). Les deux popups MapLibre de ce fichier
// (points et maille 10 km) ont été remplacés par le panneau React PARTAGÉ avec le
// territoire (`@/components/carte/ObsPointTooltip`). Le popup lisait `e.features[0]` et
// jetait le reste de la pile : sur une base réelle, 29,4 % des observations étaient inatteignables
// au clic (jusqu'à 46 % sur les espèces communes, pile max mesurée 4 704 à une coordonnée
// STRICTEMENT identique). Une garde statique interdit le retour au `setHTML`.

/**
 * Alias historique de `CarteFicheMode` (story B10) : le type vit désormais dans
 * `carteFicheDefaut.ts`, avec le défaut qu'il gouverne. Tous les importeurs sont
 * inchangés.
 */
export type EspeceMapMode = CarteFicheMode

interface PointFeature {
  type: 'Feature'
  geometry: { type: 'Point'; coordinates: [number, number] }
  /** `d` = `date_min` au jour (`YYYY-MM-DD`), story backlog-popup-points-obs-cachees (AC-3). */
  properties: { id: number; a: number; m: number; d: string }
}

interface PointsPayload {
  type: 'FeatureCollection'
  features: PointFeature[]
  meta: {
    truncated: boolean
    returned: number
    limit: number
    /**
     * Story `backlog-sensibilite-5a` (D-R15) : observations diffusées du même périmètre et des
     * mêmes filtres qui ne se dessinent pas (grain autre que `precis`). Dit par
     * `CompteurDiffusionCarte` (story `backlog-sensibilite-7`, AC6). Absent d'une réponse ancienne.
     */
    nb_non_ponctuelles?: number
  }
}

interface MailleFeature {
  type: 'Feature'
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon
  /** `an_min`/`an_max` : période couverte (story B10, AC16). `null` si aucune année. */
  properties: { code: string; nb_obs: number; an_min: number | null; an_max: number | null }
}

interface MaillesPayload {
  type: 'FeatureCollection'
  features: MailleFeature[]
}

export interface EspeceMapProps {
  cdRef: number
  nomVern?: string | null
  lbNom: string
  nbObs: number
  nbCommunes: number
  urlMap?: EspeceMapMode
  /**
   * Story 9-7 (AC8) — mode mailles forcé pour la fiche taxon supra : masque le
   * toggle points/mailles, ne synchronise pas `?map=` et ne fetch jamais les
   * points (la couche supra n'a pas de vue points, UX §8). Backward-compatible :
   * absent ⇒ comportement espèce d'Epic 8 strictement inchangé.
   */
  maillesOnly?: boolean
  /** Endpoint mailles override (défaut `/api/especes/{cdRef}/mailles`). */
  maillesEndpoint?: string
  /** aria-label override (défaut = libellé espèce calculé). */
  ariaLabelOverride?: string
  /**
   * Story 17-6 — filtres actifs issus du store fiche (option 1 : prop explicite).
   * Absent ⇒ comportement stateless identique à 8-7 (AC-CARTE.10).
   */
  filters?: FicheFilterState
  /**
   * Story 18-37 — set de `cd_ref` filtrés (option B spike, LR/statut côté application).
   * Canal ADDITIONNEL (ne remplace PAS le temporel). `null`/absent ⇒ carte complète (17-6).
   * Jamais passé pour la fiche espèce (une seule espèce — sans objet).
   */
  cdRefs?: number[] | null
}

const POINTS_SOURCE = 'especes-points'
const MAILLES_SOURCE = 'especes-mailles'
const POINTS_LAYER_CLUSTERS = 'especes-clusters'
const POINTS_LAYER_CLUSTERS_COUNT = 'especes-cluster-count'
const POINTS_LAYER_UNCLUSTERED = 'especes-unclustered'
const MAILLES_LAYER_FILL = 'especes-mailles-fill'
const MAILLES_LAYER_LINE = 'especes-mailles-line'

export default function EspeceMap({
  cdRef,
  nomVern,
  lbNom,
  nbObs,
  nbCommunes,
  urlMap,
  maillesOnly = false,
  maillesEndpoint,
  ariaLabelOverride,
  filters,
  cdRefs = null,
}: EspeceMapProps) {
  // Fond du tenant, résolu par la page (backlog-carte-credits-4, AC1).
  const fond = useFondCarte()
  // Épaisseur des contours réglée par l'admin (backlog-admin-27), posée par `FicheTaxon`.
  const facteurContour = useEpaisseurContours()
  // Couleur des contours du thème du tenant, au ton du fond de la fiche (backlog-admin-28, AC3).
  const couleursContour = useCouleursContour()
  const couleurContour = fond.sombre ? couleursContour.sombre : couleursContour.claire
  // La base sert-elle la grille de mailles (backlog-carte-fiche-sans-grille-maille, D4) ? Valeur de
  // page, fixe pour la vie de la carte. Hors fournisseur : `true`, le statu quo.
  const grilleServie = useGrilleMailles()
  // D9 : fiche taxon supra sans grille. Rien à charger ni à dessiner ; ⛔ pas de `return` anticipé
  // ici (règle des hooks) : le booléen éteint les deux hooks, puis le rendu se branche en fin.
  const carteIndisponible = maillesOnly && !grilleServie
  // Pattern Map.tsx / ObsMap.tsx : ref sur le div qui reçoit le canvas MapLibre
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState(false)
  // La carte n'a pas pu être créée, ou son worker ne s'est pas chargé : le message prend sa place,
  // et le pas sur `mapError`.
  const [panne, setPanne] = useState<CauseCarteIndisponible | null>(null)
  // ─── Mode initial (story B10, AC01-AC04) ──────────────────────────────────
  // ⛔ `maillesOnly` n'est PAS le défaut d'AC04 et cette branche n'est PAS devenue
  // tautologique (D1) : elle porte une INTERDICTION (toggle masqué, `?map=` non
  // synchronisé, points jamais chargés — story 9-7 AC8), quand `CARTE_FICHE_DEFAUT`
  // porte une PRÉFÉRENCE, que `?map=` renverse en un clic. Ne pas la « simplifier ».
  const modeInitial: EspeceMapMode = maillesOnly
    ? 'mailles' // carte-defaut-exempt: interdiction 9-7 AC8, pas le défaut d'AC04 (B10/D1)
    : modeCarteFiche(urlMap, grilleServie)
  const [mode, setMode] = useState<EspeceMapMode>(modeInitial)
  const [pointsTruncated, setPointsTruncated] = useState(false)
  // Panneau au clic — un seul état, deux contenus possibles (D2 : jamais deux composants).
  const [panneau, setPanneau] = useState<
    | { kind: 'observations'; features: PointFeature[] }
    | { kind: 'maille'; code: string; nbObs: number; anMin: number | null; anMax: number | null }
    | null
  >(null)
  const [toastVisible, setToastVisible] = useState(false)
  const [maillesScale, setMaillesScale] = useState<ReturnType<typeof computeChoroplethScale>>(null)
  const radiogroupId = useId()
  // Instructions clavier MapLibre liées à la région carte par aria-describedby
  // (pattern Map.tsx) — story prep-postepic9-2-a11y AC1.
  const keyboardInstructionsId = useId()
  // AC06-bis — la raison du refus est LIÉE au bouton qu'elle explique : un `title` n'est
  // lu ni au clavier ni au doigt, et c'est précisément par là qu'on atteint ce bouton.
  const refusPointsId = useId()
  // D8 : le texte de troncature sans grille, lié à la région carte.
  const pointsTronquesId = useId()
  const fallbackInitiatedRef = useRef(false)
  const fitDoneRef = useRef<Set<string>>(new Set())

  // ─── Hook re-fetch GeoJSON debouncé (story 17-6) ────────────────────────────
  const prefersReducedMotion = usePrefersReducedMotion()
  const activeFilters = filters ?? EMPTY_FILTERS
  const maillesUrl = maillesEndpoint ?? `/api/especes/${cdRef}/mailles/`
  const pointsUrl = `/api/especes/${cdRef}/points/`

  // ⚠️ **AC18 — le gate n'attend PLUS `mapReady`, et c'est la seconde vague qu'il supprime.**
  // `mapReady` est l'événement `load` de MapLibre : style téléchargé, parsé, glyphs prêts.
  // Y suspendre la REQUÊTE mettait la donnée en file DERRIÈRE le style, alors que les deux
  // ne se disputent rien — le fetch ne touche pas la carte, et l'effet de rendu porte déjà
  // sa propre garde `mapReady` (il se redéclenche quand elle bascule, elle est dans ses
  // dépendances). Les mailles arrivent donc AVEC le fond de plan au lieu d'après lui.
  // ⛔ Aucune requête n'est gaspillée si la carte ne monte jamais : la section entière est
  // montée au défilement (`MontageAuDefilement`, story 28-5.2), donc ce composant n'existe
  // pas tant que le visiteur ne l'approche pas.
  const { geojson: maillesGeojson, isFetching: isMaillesFetching } = useFicheMaillesData({
    endpoint: maillesUrl,
    filters: activeFilters,
    enabled: mode === 'mailles' && !carteIndisponible,
    cdRefs,
  })

  // ⛔ AC05 — `mode === 'points'` est un gate de CHARGEMENT, pas d'affichage : au premier
  // affichage d'une fiche sans `?map=`, le mode vaut `CARTE_FICHE_DEFAUT` et cette route
  // n'est PAS appelée. Zéro requête, pas « une requête rapide ». C'est la raison d'être de
  // la story : l'inversion du défaut ne déplace pas un coût, elle supprime un appel.
  const { geojson: pointsGeojson, isFetching: isPointsFetching, truncated: pointsTruncatedFromHook } = useFicheMaillesData({
    endpoint: pointsUrl,
    filters: activeFilters,
    enabled: mode === 'points' && !maillesOnly,
  })

  const isMapFetching = mode === 'mailles' ? isMaillesFetching : isPointsFetching
  // D8 : sans grille, la troncature se lit sur la RÉPONSE courante, pas sur l'état de repli : une
  // période qui reste trop large garde le texte, une période qui passe sous le seuil l'efface.
  const pointsTronquesSansGrille = !grilleServie && mode === 'points' && pointsTruncatedFromHook

  // Story backlog-sensibilite-7 (AC6, AC4) : ce que la route du mode affiché a servi, aux mêmes
  // filtres (ils partent dans la requête). Points : diffusées non dessinées ; mailles : non
  // représentées à cette échelle, si la route le sert. Absent : rien, jamais un 0 inventé.
  const nbDiffusionCarte = (() => {
    const n = mode === 'points' ? pointsGeojson?.meta?.nb_non_ponctuelles : maillesGeojson?.meta?.nb_non_representees
    return typeof n === 'number' && Number.isFinite(n) ? n : undefined
  })()

  const computedAriaLabel = useMemo(() => {
    const name = nomVern && nomVern.trim().length > 0 ? nomVern : lbNom
    return `Carte de distribution de ${name} : ${nbObs.toLocaleString('fr-FR')} observations sur ${nbCommunes.toLocaleString('fr-FR')} communes`
  }, [nomVern, lbNom, nbObs, nbCommunes])
  const ariaLabel = ariaLabelOverride ?? computedAriaLabel

  // ─── Init MapLibre — pattern identique à ObsMap/Map.tsx ─────────────────────
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    let destroyed = false

    const map = creerCarte({
      container: containerRef.current,
      // Créée sur le style embarqué ; le fond est chargé juste après (backlog-fonds-libres-4).
      style: styleEmbarque() as maplibregl.StyleSpecification,
      // Vue neutre, puis recadrage sur les points ou les mailles (backlog-cartes-vue-initiale-neutre).
      center: VUE_INITIALE_NEUTRE.center,
      zoom: VUE_INITIALE_NEUTRE.zoom,
      attributionControl: false,
      // preserveDrawingBuffer nécessaire pour les exports canvas (pattern ObsMap)
      canvasContextAttributes: { preserveDrawingBuffer: true },
    })
    // Navigateur qui ne peut pas dessiner : rien n'est armé, les effets sortent sur une carte absente.
    if (!map) {
      setPanne('navigateur')
      return
    }

    // Le fond du tenant, par le résolveur partagé avec la carte du territoire (`styleDuFond`,
    // backlog-carte-credits-4, AC1). Il était codé en dur (`streets-v2` MapTiler) : un tenant au Plan
    // IGN ou à un fond custom voyait ses fiches sur un autre fond que son territoire.
    // `diff: false` : le `load` attend le fond lui-même. ⚠️ Appelé AVANT `map.on('error')` ci-dessous,
    // qui lit `erreurDeFondReprise` : l'ordre d'enregistrement fait l'ordre d'appel.
    chargerStyleFond(map, fond.cle, { api_keys: fond.apiKeys, custom: fond.custom }, MAPTILER_CONFIG.apiKey, { diff: false })

    // attribution-geo-exempt: cette carte ne dessine AUCUN contour de territoire. Elle rend
    // les points d'observation et les mailles, qui viennent du référentiel `ref_geo` copié
    // (IGN via GeoNature), jamais de la source externe d'un périmètre (story A3). Le crédit
    // de son FOND, lui, est posé par `chargerStyleFond` depuis le catalogue (backlog-fonds-libres-4). ⚠️ À rouvrir le jour où elle tracerait un périmètre de
    // territoire, ou si le référentiel géographique d'un tenant venait lui aussi d'une source
    // à attribution obligatoire : il faudrait alors lui descendre `seo.geo_attribution`.
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
    // Story backlog-smartphone-1 (D1) : repliée dès l'ouverture, quel que soit le fond. Montée
    // avant le style, la mention ne se déplie qu'à l'arrivée des sources : l'utilitaire l'attend.
    const nettoyerAttribution = replierAttribution(map, { cadre: map.getContainer().parentElement })
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')

    map.on('load', () => {
      if (destroyed) return
      if (mapRef.current === map) setMapReady(true)
    })

    // Clic sur la carte vide → fermer le panneau (parité `ObsMap`).
    //
    // ⚠️ **Ce handler est dispatché AVANT ceux des couches, pas après.** MapLibre appelle ses
    // écouteurs dans l'ordre d'ENREGISTREMENT (`Evented.fire` itère `_listeners[type]`, et
    // `on(type, layerId, …)` n'est qu'un écouteur `click` délégué) ; celui-ci est posé à
    // l'init, les handlers de couche à la création des couches, donc plus tard. Le
    // comportement est correct parce qu'on RE-INTERROGE la carte ici, sans rien attendre des
    // autres : un clic qui a touché un point donne `hit` non vide et ne ferme rien, puis le
    // handler de couche ouvre le panneau.
    // ⛔ Ne PAS « simplifier » en drapeau posé par les handlers de couche : il serait toujours
    // faux au moment où on le lit, et le panneau se refermerait à l'instant où il s'ouvre.
    //
    // Les couches sont filtrées sur leur existence réelle — en mode mailles les couches de
    // points n'ont pas encore été créées, et interroger une couche absente lève côté MapLibre.
    map.on('click', (e) => {
      const layers = [POINTS_LAYER_UNCLUSTERED, MAILLES_LAYER_FILL].filter((id) => map.getLayer(id))
      const hit = layers.length > 0 ? map.queryRenderedFeatures(e.point, { layers }) : []
      if (hit.length === 0) setPanneau(null)
    })

    map.on('error', (e) => {
      console.error('[EspeceMap] MapLibre error:', e?.error ?? e)
      // Style distant illisible : la carte a basculé sur le style embarqué, elle reste lisible.
      if (destroyed || erreurDeFondReprise(e) || mapRef.current !== map) return
      if (estEchecDuWorker(e)) setPanne('chargement')
      else setMapError(true)
    })

    mapRef.current = map

    return () => {
      destroyed = true
      nettoyerAttribution()
      map.remove()
      mapRef.current = null
    }
    // `fond` est une valeur de page, fixe pour la vie de la carte : la carte n'est pas recréée.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ─── SITE UNIQUE du marqueur « première carte utilisable » (story B1, AC09/AC14) ───
   *
   * ⛔ **Ce n'est PAS `map.on('load')`, et la nuance n'est pas académique** : `load` dit
   * que le style est analysé et que les ressources du STYLE sont chargées. À cet instant
   * il reste, pour la carte de cette fiche, l'appel `/points` ou `/mailles`, son décodage,
   * `addSource`, `addLayer` et un cycle de rendu. Dater `load` mesurerait le fond de carte
   * MapTiler et le publierait comme « la carte est utilisable » — c'est-à-dire la même
   * classe de mensonge que `first_chart_ms`, qui datait un `<svg>` pour « le contenu ».
   *
   * ⛔ **Un effet DÉDIÉ, et non un appel glissé dans `renderPoints` et `renderMailles`.**
   * La couche servie par défaut dépend du mode (B10 sert les mailles d'emblée sur les gros
   * taxons) : marquer dans les deux branches donnerait DEUX sites pour une métrique, et le
   * jour où l'une d'elles est réécrite, ce mode-là cesserait d'être daté sans que rien ne
   * rougisse. Ici, un seul `idle` écoute, et il ne conclut que si une couche de DONNÉES
   * existe réellement — peu importe laquelle l'a posée.
   *
   * ⚠️ `idle` de MapLibre = « plus rien à charger ni à rendre pour la vue courante ».
   * C'est le premier instant où ce que le visiteur regarde est ce que la carte a à dire. */
  useEffect(() => {
    if (!mapReady) return
    const map = mapRef.current
    if (!map) return
    const surIdle = () => {
      if (!map.getLayer(POINTS_LAYER_UNCLUSTERED) && !map.getLayer(MAILLES_LAYER_FILL)) return
      marquerUneFois(MARQUE_CARTE_UTILISABLE)
      map.off('idle', surIdle)
    }
    map.on('idle', surIdle)
    return () => { map.off('idle', surIdle) }
  }, [mapReady])

  // Re-sync mode quand urlMap prop change (back/forward navigateur). Sans grille, `?map=mailles`
  // reste en points (AC8 de backlog-carte-fiche-sans-grille-maille) : `modeCarteFiche` juge.
  useEffect(() => {
    if (maillesOnly) return // mode mailles figé (fiche taxon supra)
    if (!urlMap) return
    const voulu = modeCarteFiche(urlMap, grilleServie)
    if (voulu !== mode) {
      setMode(voulu)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlMap])

  // Reset pointsTruncated et fitBounds gate au changement d'espèce
  useEffect(() => {
    setPointsTruncated(false)
    fitDoneRef.current = new Set()
  }, [cdRef])

  // ⛔ **AC06-bis — sans cet effet, le message MENT.** Il annonce une sortie (« restreignez la
  // période ») que l'état refusait de rouvrir : `pointsTruncated` n'était remis à `false`
  // qu'au changement d'ESPÈCE, si bien qu'une fiche ayant tronqué une fois gardait son bouton
  // refusé pour le reste de la visite, quel que soit le filtre posé ensuite. Le visiteur
  // suivait l'instruction affichée et n'obtenait rien — un cul-de-sac muet, avec un panneau
  // de direction au-dessus.
  //
  // ⚠️ La clé est la CHAÎNE sérialisée, pas l'objet : elle ne dépend d'aucune promesse de
  // stabilité de référence de l'appelant, et c'est exactement ce que la route reçoit.
  const cleFiltres = serializeGeoFilters(activeFilters).toString()
  useEffect(() => {
    setPointsTruncated(false)
  }, [cleFiltres])

  // Le panneau répond à un clic sur une couche donnée : il n'a plus de sens dès que cette
  // couche disparaît — ni dès que sa DONNÉE est remplacée. Sans ce reset, basculer
  // points → mailles laisserait une liste d'observations ouverte au-dessus d'un choroplèthe
  // qui ne la contient pas.
  //
  // ⚠️ `pointsGeojson` / `maillesGeojson` sont dans les dépendances, et ce n'est pas du zèle :
  // le re-fetch filtré (17-6) remplace la source sans toucher ni au mode ni au `cdRef`. Un
  // visiteur qui clique une pile de 12 puis pose un filtre temporel gardait un panneau
  // annonçant « 12 observations » et listant des dates que la carte ne montre plus — un
  // en-tête qui ment sur ce qu'il y a en dessous, c'est-à-dire le défaut même que cette story
  // répare, réintroduit par la porte du filtre.
  useEffect(() => {
    setPanneau(null)
  }, [mode, cdRef, pointsGeojson, maillesGeojson])

  // ─── Sync URL with mode ──────────────────────────────────────────────────────
  useEffect(() => {
    if (maillesOnly) return // pas de `?map=` sur la fiche taxon supra
    if (typeof window === 'undefined') return
    if (fallbackInitiatedRef.current) {
      fallbackInitiatedRef.current = false
      return
    }
    const params = new URLSearchParams(window.location.search)
    const currentMap = params.get('map')
    if (currentMap === mode) return
    // ⛔ AC08 (B10/D3) — plus d'exception pour le mode « par défaut ». La ligne retirée ici
    // (`mode === 'points' && currentMap === null`) taisait le défaut dans l'URL ; la garder
    // après l'inversion aurait recréé la même ambiguïté, à l'envers. Après B10, TOUTE URL
    // portant une carte de fiche dit ce qu'elle montre.
    params.set('map', mode)
    // Le fragment (`#<section>` de l'accordéon, story backlog-bandeau-4) est gardé, comme `ObsMap`.
    const url = `${window.location.pathname}?${params.toString()}${window.location.hash}`
    // preview-lien-exempt: l'URL DÉRIVE de `window.location` — elle porte donc DÉJÀ le
    // preview de la requête courante (BAS-1bis, D8, vérifié par lecture). ⛔ Ne PAS la
    // décorer : le doublon `?preview=a&preview=b` est refusé EN BLOC par le middleware
    // (`getAll().length !== 1`) et tuerait le preview sur la page ET toutes les suivantes.
    // ⛔ `history.replaceState`, JAMAIS `router.replace` : la page espèce est un Server Component
    // qui lit `searchParams.map`, donc une navigation Next relance son rendu serveur et réaffiche
    // `loading.tsx` à la place de la fiche. La page s'effondre, le navigateur ramène le visiteur
    // en haut (une fois, au premier montage de la carte), et `scroll: false` n'y change rien.
    // ⛔ Premier argument `null`, JAMAIS `window.history.state` (corrigé le 2026-10-16, parité avec
    // `ObsMap`) : Next laisse passer sans le voir tout état marqué `__NA` (le sien), et son URL
    // canonique resterait sur l'ancienne vue. Avec `null`, il recopie son état interne et pose la
    // nouvelle URL par `ACTION_RESTORE`, sans aller au serveur ni toucher au défilement.
    try {
      // preview-lien-exempt: l'URL DÉRIVE de `window.location` (voir la valve plus haut), jamais décorée.
      window.history.replaceState(null, '', url)
    } catch {
      // Safari limite `replaceState` (~100 appels/30 s) et jette `SecurityError`. La carte est déjà
      // à jour ; l'adresse rattrapera à la bascule suivante. Jamais une page tombée pour elle.
    }
  }, [mode, maillesOnly])

  // Toast auto-dismiss après 5s
  useEffect(() => {
    if (!toastVisible) return
    const id = window.setTimeout(() => setToastVisible(false), 5000)
    return () => window.clearTimeout(id)
  }, [toastVisible])

  // ─── Fallback auto-mailles si troncature points (AC-CARTE.8) ────────────────
  // ⛔ Sans grille, pas de repli (D8) : il mènerait à la carte vide que cette story supprime. Les
  // points tronqués restent, et `pointsTronquesSansGrille` le dit sous la carte.
  useEffect(() => {
    if (!pointsTruncatedFromHook || !grilleServie) return
    setPointsTruncated(true)
    fallbackInitiatedRef.current = true
    setToastVisible(true)
    setMode('mailles')
  }, [pointsTruncatedFromHook, grilleServie])

  // ─── Render points → MapLibre (données issues du hook, story 17-6) ──────────
  useEffect(() => {
    if (maillesOnly) return
    if (!mapReady || mode !== 'points') return
    if (!pointsGeojson || !Array.isArray(pointsGeojson.features)) return
    const map = mapRef.current
    if (!map) return

    // Garde anti-race style (cf. effet mailles ci-dessous) — défère le premier
    // addSource si map.isStyleLoaded() est encore false.
    let cancelled = false
    const apply = () => {
      if (cancelled) return
      renderPoints(map)
    }
    if (map.isStyleLoaded()) {
      apply()
    } else {
      map.once('idle', apply)
    }
    return () => {
      cancelled = true
      map.off('idle', apply)
    }

    function renderPoints(map: maplibregl.Map) {
    const payload = pointsGeojson as PointsPayload

    if (!map.getSource(POINTS_SOURCE)) {
      map.addSource(POINTS_SOURCE, {
        type: 'geojson',
        data: payload,
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 40,
      })
      map.addLayer({
        id: POINTS_LAYER_CLUSTERS,
        type: 'circle',
        source: POINTS_SOURCE,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#2d5016',
          'circle-radius': [
            'step',
            ['get', 'point_count'],
            14,
            10, 18,
            100, 24,
            500, 30,
          ],
          'circle-opacity': 0.85,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#fff',
        },
      })
      map.addLayer({
        id: POINTS_LAYER_CLUSTERS_COUNT,
        type: 'symbol',
        source: POINTS_SOURCE,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': '{point_count_abbreviated}',
          // Police servie par OpenFreeMap ET par MapTiler (la police par défaut, « Open Sans », est en
          // 404 chez OpenFreeMap : les comptes des grappes disparaissaient sur Positron).
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
        },
        paint: { 'text-color': '#fff' },
      })
      map.addLayer({
        id: POINTS_LAYER_UNCLUSTERED,
        type: 'circle',
        source: POINTS_SOURCE,
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': '#2d5016',
          'circle-radius': 5,
          'circle-opacity': 0.85,
          'circle-stroke-width': 1,
          'circle-stroke-color': '#fff',
        },
      })

      map.on('click', POINTS_LAYER_CLUSTERS, (e) => {
        const features = map.queryRenderedFeatures(e.point, {
          layers: [POINTS_LAYER_CLUSTERS],
        })
        const clusterId = features[0]?.properties?.cluster_id as number | undefined
        if (clusterId === undefined) return
        const source = map.getSource(POINTS_SOURCE) as maplibregl.GeoJSONSource
        source.getClusterExpansionZoom(clusterId).then((zoom) => {
          const geom = features[0].geometry as GeoJSON.Point
          map.easeTo({ center: geom.coordinates as [number, number], zoom })
        }).catch(() => { /* swallow */ })
      })

      // AC-1 — TOUTE la pile, pas `e.features[0]`.
      // ⚠️ Le filtre `layers` n'est pas décoratif : sans lui, l'appel remonte aussi les
      // features des mailles et de tout ce qui est visible sous le curseur.
      // La déduplication sur `properties.id` (nécessaire : une feature à cheval sur une
      // frontière de tuile peut revenir deux fois) est portée par le PANNEAU, pas ici —
      // une seule vérité pour les deux mondes (D6.3).
      map.on('click', POINTS_LAYER_UNCLUSTERED, (e) => {
        const pile = map.queryRenderedFeatures(e.point, {
          layers: [POINTS_LAYER_UNCLUSTERED],
        })
        if (!pile.length) return
        setPanneau({ kind: 'observations', features: pile as unknown as PointFeature[] })
      })

      brancherCurseurCouches(map, [POINTS_LAYER_UNCLUSTERED, POINTS_LAYER_CLUSTERS])
    } else {
      ;(map.getSource(POINTS_SOURCE) as maplibregl.GeoJSONSource).setData(payload)
    }

    toggleLayerVisibility(map, [POINTS_LAYER_CLUSTERS, POINTS_LAYER_CLUSTERS_COUNT, POINTS_LAYER_UNCLUSTERED], true)
    toggleLayerVisibility(map, [MAILLES_LAYER_FILL, MAILLES_LAYER_LINE], false)

    const fitKey = `${cdRef}:points`
    if (payload.features.length > 0 && !fitDoneRef.current.has(fitKey)) {
      const bounds = new maplibregl.LngLatBounds()
      payload.features.forEach((f) => bounds.extend(f.geometry.coordinates as [number, number]))
      map.fitBounds(bounds, { padding: 40, maxZoom: 12, duration: 400 })
      fitDoneRef.current.add(fitKey)
    }
    } // fin renderPoints
  }, [mapReady, mode, maillesOnly, cdRef, pointsGeojson])

  // ─── Render mailles → MapLibre (données issues du hook, story 17-6) ─────────
  useEffect(() => {
    if (!mapReady || mode !== 'mailles') return
    if (!maillesGeojson || !Array.isArray(maillesGeojson.features)) return
    const map = mapRef.current
    if (!map) return

    // Garde anti-race : addSource/addLayer exigent map.isStyleLoaded() === true.
    // Le gate `mapReady` (event 'load') ne suffit pas pour le PREMIER addSource en
    // mode mailles forcé (fiche taxon supra) : l'effet se déclenche en collision
    // avec la fin de chargement du style → "Style is not done loading". On défère
    // alors via once('idle') (pattern Map.tsx:523).
    let cancelled = false
    const apply = () => {
      if (cancelled) return
      renderMailles(map)
    }
    if (map.isStyleLoaded()) {
      apply()
    } else {
      map.once('idle', apply)
    }
    return () => {
      cancelled = true
      map.off('idle', apply)
    }

    function renderMailles(map: maplibregl.Map) {
    const payload = maillesGeojson as MaillesPayload
    const values = payload.features.map((f) => f.properties.nb_obs)
    const scale = computeChoroplethScale(values)
    setMaillesScale(scale)

    if (!map.getSource(MAILLES_SOURCE)) {
      map.addSource(MAILLES_SOURCE, {
        type: 'geojson',
        data: payload,
      })
      map.addLayer({
        id: MAILLES_LAYER_FILL,
        type: 'fill',
        source: MAILLES_SOURCE,
        paint: {
          'fill-color': scale ? buildFillColorExpression(scale) : RAMPE_MAILLES[RAMPE_MAILLES.length - 1],
          'fill-opacity': 0.6,
        },
      })
      map.addLayer({
        id: MAILLES_LAYER_LINE,
        type: 'line',
        source: MAILLES_SOURCE,
        paint: {
          'line-color': couleurContour,
          'line-width': largeurContour(PALIERS_CONTOUR_MAILLES, facteurContour) as never,
          'line-opacity': 0.4,
        },
      })

      // AC-7 — même châssis que la pile de points : c'est la seule façon pour que le fond
      // opaque, la croix qui ne chevauche rien, Escape et le masquage à l'impression
      // soient vrais sur la fiche taxon supra, dont c'est la SEULE étiquette de carte.
      map.on('click', MAILLES_LAYER_FILL, (e) => {
        const feat = e.features?.[0]
        if (!feat) return
        const props = feat.properties as
          | { code?: string; nb_obs?: number; an_min?: number | null; an_max?: number | null }
          | null
        setPanneau({
          kind: 'maille',
          code: props?.code ?? '—',
          nbObs: typeof props?.nb_obs === 'number' ? props.nb_obs : 0,
          // AC16 — ⚠️ `typeof` et non `?? null` : une source GeoJSON MapLibre peut rendre un
          // champ absent OU non numérique, et une année qui n'en est pas une produirait « de
          // NaN à NaN » dans le panneau. Le composant se tait sur `null`.
          anMin: typeof props?.an_min === 'number' ? props.an_min : null,
          anMax: typeof props?.an_max === 'number' ? props.an_max : null,
        })
      })
      brancherCurseurCouches(map, [MAILLES_LAYER_FILL])
    } else {
      ;(map.getSource(MAILLES_SOURCE) as maplibregl.GeoJSONSource).setData(payload)
      if (scale) {
        map.setPaintProperty(MAILLES_LAYER_FILL, 'fill-color', buildFillColorExpression(scale))
        map.setPaintProperty(MAILLES_LAYER_LINE, 'line-width', largeurContour(PALIERS_CONTOUR_MAILLES, facteurContour) as never)
      }
    }

    toggleLayerVisibility(map, [MAILLES_LAYER_FILL, MAILLES_LAYER_LINE], true)
    toggleLayerVisibility(map, [POINTS_LAYER_CLUSTERS, POINTS_LAYER_CLUSTERS_COUNT, POINTS_LAYER_UNCLUSTERED], false)

    const fitKey = `${cdRef}:mailles`
    if (payload.features.length > 0 && !fitDoneRef.current.has(fitKey)) {
      const bounds = new maplibregl.LngLatBounds()
      payload.features.forEach((f) => {
        extendBoundsFromGeometry(bounds, f.geometry)
      })
      if (!bounds.isEmpty()) {
        map.fitBounds(bounds, { padding: 40, maxZoom: 10, duration: 400 })
        fitDoneRef.current.add(fitKey)
      }
    }
    } // fin renderMailles
  }, [mapReady, mode, cdRef, maillesGeojson, facteurContour, couleurContour])

  // ─── Toggle handlers ─────────────────────────────────────────────────────────
  const handleSelectMode = (next: EspeceMapMode) => {
    if (next === 'points' && pointsTruncated) return
    setMode(next)
    setToastVisible(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const next = mode === 'points' ? 'mailles' : 'points'
    handleSelectMode(next)
  }

  const pointsDisabled = pointsTruncated

  // ─── Rendu — pattern identique à ObsMap/Map.tsx ──────────────────────────────
  // Outer : relative w-full h-[...] (wrapper de positionnement, SANS role — il
  //         héberge des contrôles interactifs en overlay)
  // Inner : w-full h-full sm:rounded-xl overflow-hidden (cible MapLibre — DOIT avoir
  //         w-full h-full ; porte role="region"+aria-label, PAS role="img")
  // Overlays : absolute, positionnés par rapport au wrapper outer
  //
  // Story prep-postepic9-2-a11y AC1 — l'alt de la carte (intention 8-7 AC10) est
  // désormais porté par une RÉGION labellisée (`role="region"` + aria-label +
  // aria-describedby), pas par `role="img"`. Le wrapper `role="img"` hérité
  // imbriquait un canvas focusable + le radiogroup + le bouton toast → violation
  // axe `nested-interactive` (une image n'a pas de descendants interactifs). Le
  // pattern de référence est Map.tsx:716 (région landmark, pas image).
  return (
    // backlog-smartphone-13 (D4) — hauteur ET débord par `propsBoiteCarte()`, comme les deux
    // placeholders : sous 640 px, dans sa section sans cadre, la carte va au bord de l'écran.
    <div
      {...propsBoiteCarte(CADRE_CARTE)}
      data-testid="espece-map"
    >
      {/* D9 (backlog-carte-fiche-sans-grille-maille) : fiche taxon supra sans grille. Même boîte
          (hauteur, débord), aucun conteneur MapLibre : l'effet d'init trouve `containerRef` vide
          et ne crée rien. La section, son titre et son ancre `fiche.carte` sont portés par le parent. */}
      {carteIndisponible ? (
        <div
          className={`w-full h-full ${ESPECE_MAP_COINS_CLASSES} flex items-center justify-center bg-gray-50 px-4 text-center text-sm text-gray-700`}
        >
          <p>{REPARTITION_INDISPONIBLE_TEXTE}</p>
        </div>
      ) : (
      <>
      {/* Instructions clavier MapLibre (sr-only) liées à la région par
          aria-describedby — annonce VoiceOver/NVDA au focus carte (pattern Map.tsx). */}
      <span id={keyboardInstructionsId} className="sr-only">
        Carte interactive. Utilisez la touche Tab pour atteindre les contrôles, les
        flèches pour déplacer la vue, les touches + et − pour zoomer.
      </span>

      {/* Cible MapLibre — région labellisée (w-full h-full obligatoire, cf. ObsMap/Map.tsx).
          Story 17-6 UX A7 : désaturation ~0.6 pendant re-fetch ; transition skippée si
          prefers-reduced-motion (AC-CARTE.5). */}
      <div
        ref={containerRef}
        role="region"
        aria-label={ariaLabel}
        aria-describedby={panne ? `${keyboardInstructionsId}-panne` : pointsTronquesSansGrille ? `${keyboardInstructionsId} ${pointsTronquesId}` : keyboardInstructionsId}
        className={`w-full h-full ${ESPECE_MAP_COINS_CLASSES} overflow-hidden`}
        style={isMapFetching
          ? { filter: 'saturate(0.6)', transition: prefersReducedMotion ? undefined : 'filter 0.2s' }
          : { transition: prefersReducedMotion ? undefined : 'filter 0.2s' }}
      />

      {/* En panne, le cadre ne garde que le conteneur, décrit par le message : ni voile, ni bascule. */}
      {panne ? (
        <CarteIndisponible cause={panne} id={`${keyboardInstructionsId}-panne`} className={ESPECE_MAP_COINS_CLASSES} />
      ) : (
      <>
      {/* Story 17-6 UX A7 : voile + indicateur discret pendant re-fetch. */}
      {isMapFetching && (
        <>
          <div
            aria-hidden="true"
            className={`absolute inset-0 ${ESPECE_MAP_COINS_CLASSES} z-10 pointer-events-none`}
            style={{ backgroundColor: 'rgba(255,255,255,0.30)' }}
          />
          <div
            role="status"
            aria-live="polite"
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 bg-white/90 rounded-lg px-3 py-1.5 text-xs text-gray-600 shadow-sm pointer-events-none"
          >
            Mise à jour…
          </div>
        </>
      )}

      {/* Fallback si style MapLibre non chargeable */}
      {mapError && (
        <div
          role="alert"
          className={`absolute inset-0 flex items-center justify-center ${ESPECE_MAP_COINS_CLASSES} bg-gray-50 text-sm text-gray-700 px-4 text-center`}
        >
          Carte indisponible. Vérifiez votre connexion ou réessayez plus tard.
        </div>
      )}

      {/* Toggle segmented control — radio group WAI-ARIA.
          Masqué en mode mailles forcé (fiche taxon supra, AC8), et sans grille de mailles
          (backlog-carte-fiche-sans-grille-maille, D6) : un radiogroup à une option n'est pas un contrôle. */}
      {!maillesOnly && grilleServie && (
      // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- radiogroup à tabindex mouvant : le radio actif (`<button role="radio">`) porte le focus, le groupe écoute ←/→ qui en remontent
      <div
        role="radiogroup"
        aria-label="Mode d'affichage de la carte"
        id={radiogroupId}
        /**
         * ⛔ **La description est portée par le GROUPE, pas seulement par le bouton refusé** —
         * correctif de revue adverse du 2026-09-15. Le raisonnement d'AC06-bis (« un `title`
         * n'est lu ni au clavier ni au doigt ») était juste, mais le remède retenu souffrait du
         * même défaut : quand le refus est actif, `mode` vaut toujours `'mailles'` (c'est le
         * repli qui l'a posé, et `handleSelectMode` interdit d'en sortir), donc le bouton
         * « Observations détaillées » porte `tabIndex={-1}` en PERMANENCE — le tabindex mouvant
         * du radiogroup fait qu'aucun utilisateur clavier ne peut le focaliser, et son
         * `aria-describedby` n'est donc jamais annoncé. Une flèche ←/→ appelle un
         * `handleSelectMode` qui `return` : aucun mouvement, aucune annonce, aucun son.
         * Sur le groupe, la raison est lue à l'ENTRÉE dans le contrôle, c'est-à-dire avant le
         * geste qui échouera.
         */
        aria-describedby={pointsDisabled ? refusPointsId : undefined}
        onKeyDown={handleKeyDown}
        className={`absolute top-3 left-3 ${RETRAIT_BORD_ECRAN} flex bg-white/95 rounded-lg shadow-md overflow-hidden text-xs sm:text-sm font-medium z-10`}
      >
        {/* AC17 (D7) — l'ordre suit le DÉFAUT : « Répartition » d'abord, puisque c'est ce que
            la carte montre à l'ouverture. Un contrôle dont la position active saute d'un
            bout à l'autre du segment à la première lecture désigne mal ce qu'il gouverne. */}
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'mailles'}
          tabIndex={mode === 'mailles' ? 0 : -1}
          onClick={() => handleSelectMode('mailles')}
          className={`px-3 py-1.5 transition-colors ${mode === 'mailles' ? 'bg-[var(--color-primary)] text-(--color-on-primary)' : 'text-gray-700 hover:bg-gray-100'}`}
        >
          {CARTE_FICHE_LIBELLES.mailles}
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'points'}
          aria-disabled={pointsDisabled || undefined}
          aria-describedby={pointsDisabled ? refusPointsId : undefined}
          title={pointsDisabled ? REFUS_POINTS_TEXTE : undefined}
          tabIndex={mode === 'points' ? 0 : -1}
          onClick={() => handleSelectMode('points')}
          className={`px-3 py-1.5 transition-colors ${mode === 'points' ? 'bg-[var(--color-primary)] text-(--color-on-primary)' : 'text-gray-700 hover:bg-gray-100'} ${pointsDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          {CARTE_FICHE_LIBELLES.points}
        </button>
      </div>
      )}

      {/* AC06-bis — le refus a une RAISON et une SORTIE, à l'écran, avant le clic.
          ⛔ Jamais un `title` seul : il n'existe ni au clavier ni au doigt, c'est-à-dire
          exactement là où ce bouton est atteint. Un bouton qui cesse de répondre sans un mot
          est le pire des trois états de dégradation du produit.
          ⚠️ Pas de `role="status"` : le toast de bascule en porte déjà un et parle au même
          instant ; deux régions vives qui se chevauchent ne se lisent ni l'une ni l'autre.
          Ce texte-ci est PERMANENT tant que le refus dure, et lié par `aria-describedby`. */}
      {!maillesOnly && pointsDisabled && (
        <p
          id={refusPointsId}
          className={`absolute top-14 left-3 ${RETRAIT_BORD_ECRAN} z-10 max-w-[14rem] bg-white/95 rounded-lg shadow-md px-3 py-2 text-xs text-gray-700`}
        >
          {REFUS_POINTS_TEXTE}
        </p>
      )}

      {/* D8 (backlog-carte-fiche-sans-grille-maille) : sans grille, la troncature n'a pas de repli :
          le texte est PERMANENT tant que la réponse est tronquée, lié à la région carte par
          `aria-describedby`. Ni toast, ni bouton refusé : il n'y a plus de bascule. */}
      {pointsTronquesSansGrille && (
        <p
          id={pointsTronquesId}
          className={`absolute top-3 left-3 ${RETRAIT_BORD_ECRAN} z-10 max-w-[14rem] bg-white/95 rounded-lg shadow-md px-3 py-2 text-xs text-gray-700`}
        >
          {POINTS_TRONQUES_TEXTE}
        </p>
      )}

      {/* Toast auto-fallback */}
      {toastVisible && (
        <div
          role="status"
          aria-live="polite"
          className="absolute top-3 right-16 max-w-xs bg-white/95 rounded-lg shadow-md px-3 py-2 text-xs text-gray-700 z-10 flex items-start gap-2"
        >
          {/* Le toast dit ce qui VIENT DE SE PASSER ; le message sous la bascule dit ce
              qu'on peut y faire. Deux rôles, deux durées de vie : ne pas les fusionner.
              ⛔ Le vocabulaire suit la bascule (D7) : « répartition », jamais « mailles »,
              sinon l'aveu nomme un mode que le contrôle juste à côté n'affiche plus. */}
          <span className="flex-1">
            Trop d&apos;observations pour la vue détaillée, affichage en répartition.
          </span>
          <button
            type="button"
            onClick={() => setToastVisible(false)}
            aria-label="Fermer la notification"
            className="text-gray-400 hover:text-gray-700 font-bold leading-none"
          >
            ×
          </button>
        </div>
      )}

      {/* Panneau au clic — composant PARTAGÉ avec la carte territoire (`ObsMap`).
          AC-13 : `truncated` est passé explicitement. Avec une grille, il vaut toujours `false`
          sur ce chemin (la bascule auto en mailles s'en charge, D1) ; sans grille, la vue
          points PEUT être tronquée (backlog-carte-fiche-sans-grille-maille, D8) et le panneau
          le sait. C'est le composant qui porte la garantie ; l'appelant dit la vérité qu'il connaît. */}
      {panneau?.kind === 'observations' && (
        <ObsPointTooltip
          kind="observations"
          features={panneau.features}
          truncated={pointsTruncated || pointsTronquesSansGrille}
          onClose={() => setPanneau(null)}
        />
      )}
      {panneau?.kind === 'maille' && (
        <ObsPointTooltip
          kind="maille"
          code={panneau.code}
          nbObs={panneau.nbObs}
          anMin={panneau.anMin}
          anMax={panneau.anMax}
          onClose={() => setPanneau(null)}
        />
      )}

      {/* ─── Légende de la RÉPARTITION — composant PARTAGÉ avec la carte territoire ────────
          (`@/components/carte/MaillesLegende`, story B12b/AC16). ⛔ Extraite et non recopiée :
          la revue adverse de B10 y a laissé quatre correctifs, dont une légende qui mentait sur
          **96,4 %** des fiches. Un second exemplaire les aurait ré-appliqués à la main — ou pas.

          ⚠️ Le prédicat de rendu est porté par le COMPOSANT (« pas de classes ⇒ pas d'encart »),
          il reste unique pour l'encart et son contenu. Ici on ne décide que du MODE. */}
      {mode === 'mailles' && <MaillesLegende scale={maillesScale} />}

      {/* Story backlog-sensibilite-7 : compteur (AC6, hors clé, même à 0) et mention (AC4, si la
          fiche porte une observation non précise : `nb_non_ponctuelles > 0`). Au-dessus de la
          rangée de l'attribution. */}
      <div className="absolute bottom-14 right-3 z-10 max-w-[18rem] flex flex-col gap-1 items-end">
        <CompteurDiffusionCarte n={isMapFetching ? undefined : nbDiffusionCarte} vue={mode} />
        <MentionDiffusion visible={!isMapFetching && mode === 'points' && (nbDiffusionCarte ?? 0) > 0} className="rounded-lg bg-white/90 px-2 py-1 shadow" />
      </div>
      </>
      )}
      </>
      )}
    </div>
  )
}

/**
 * ⛔ **`formatRange`, `toggleLayerVisibility` et `extendBoundsFromGeometry` ont quitté ce
 * fichier** (B12b, AC16) : ils vivent dans `@/lib/carteMaillesEchelle`, partagés avec la carte du
 * territoire. Leur logique est inchangée, leurs commentaires sont partis avec elles.
 */

export { MAX_POINTS as ESPECE_MAP_MAX_POINTS }
