// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type * as maplibregl from 'maplibre-gl'
import { creerCarte } from '@/lib/carte/creerCarte'
import { MAPTILER_CONFIG } from '@/config/maptiler'
import { avecPreviewFetch } from '@/lib/previewFetch'
import { styleEmbarque } from '@/lib/basemapConfig'
import { chargerStyleFond } from '@/lib/carte/chargerStyleFond'
import { fondCaptureHorsEcran } from '@/lib/carte/creditsCarte'
import { specSourceContours } from '@/lib/carte/contoursTuiles'
import { chargerContourZone } from '@/lib/data/tableContours'
import { COUCHE_TUILE } from '@/lib/tuilesContoursContrat'
import {
  FACTEUR_CONTOUR_DEFAUT,
  type FacteurContour,
  LARGEUR_SELECTION_EXPORT,
  PALIERS_CONTOUR_VOISINS_EXPORT,
  couleurContourTheme,
  largeurContour,
} from '@/lib/polygonOutline'

/**
 * Capture la carte d'observations live (ObsMap) en compositing le canvas WebGL
 * et les markers HTML donut-cluster superposés.
 * Nécessite que l'ObsMap soit monté avec preserveDrawingBuffer: true.
 * Retourne null si la map n'est pas trouvée ou si la capture échoue.
 */
export async function captureLiveMapWithOverlays(): Promise<string | null> {
  const mapEl = document.querySelector('[data-obsmap]') as HTMLElement | null
  if (!mapEl) return null
  // Carte en panne : son canevas, s'il existe, est vide. L'appelant passe alors à l'export de secours.
  if (mapEl.parentElement?.querySelector('[data-carte-indisponible]')) return null

  const webglCanvas = mapEl.querySelector('canvas') as HTMLCanvasElement | null
  if (!webglCanvas || webglCanvas.width === 0) return null

  // Canvas de sortie aux dimensions natives du canvas WebGL (déjà ×pixelRatio)
  const out = document.createElement('canvas')
  out.width = webglCanvas.width
  out.height = webglCanvas.height
  const ctx = out.getContext('2d')
  if (!ctx) return null

  // 1. Copier le contenu WebGL
  try {
    ctx.drawImage(webglCanvas, 0, 0)
  } catch {
    return null
  }

  // 2. Superposer les markers HTML donut-cluster
  const containerRect = mapEl.getBoundingClientRect()
  const scaleX = webglCanvas.width / (containerRect.width || 1)
  const scaleY = webglCanvas.height / (containerRect.height || 1)

  const markers = Array.from(mapEl.querySelectorAll('.maplibregl-marker'))
  // pool-concurrence-exempt: des images SVG chargées par le NAVIGATEUR, aucune requête à la base.
  // Le fichier entre dans le périmètre de la garde par une chaîne de TYPES (polygonOutline →
  // themeResolve → `import type` d'adminConfig), depuis backlog-admin-28.
  await Promise.all(
    markers.map(
      (markerEl) =>
        new Promise<void>((resolve) => {
          const svgEl = markerEl.querySelector('svg')
          if (!svgEl) { resolve(); return }

          const mRect = markerEl.getBoundingClientRect()
          const x = (mRect.left - containerRect.left) * scaleX
          const y = (mRect.top - containerRect.top) * scaleY
          const mw = mRect.width * scaleX
          const mh = mRect.height * scaleY

          const svgStr = new XMLSerializer().serializeToString(svgEl)
          const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr)
          const img = new Image()
          img.onload = () => { ctx.drawImage(img, x, y, mw, mh); resolve() }
          img.onerror = () => resolve()
          img.src = url
        })
    )
  )

  return out.toDataURL('image/jpeg', 0.92)
}

interface MapCaptureOptions {
  /** Type de territoire (com, znieff, ens, pnr, rnn, epci, mailles) */
  type: string
  /** Code du territoire sélectionné */
  code: string
  /** Largeur en pixels du canvas */
  width?: number
  /** Hauteur en pixels du canvas */
  height?: number
  /** Ratio pixel pour retina (défaut 2) */
  pixelRatio?: number
  /** Zoom maximum pour éviter un zoom excessif sur les petits territoires (défaut : aucun cap) */
  maxZoom?: number
  /**
   * Épaisseur des contours réglée par l'admin (story `backlog-admin-27`), un cran de
   * `FACTEURS_CONTOUR`. Ce module ne lit ni le store ni la config : l'appelant la lui passe.
   * Défaut 1, l'épaisseur d'avant le réglage. Ne joue que sur les voisins.
   */
  facteurContour?: FacteurContour
  /**
   * Couleur des contours des voisins, celle du thème du tenant (story `backlog-admin-28`). Le fond
   * de capture (`fondCaptureHorsEcran`) est clair : l'appelant passe le ton clair. Défaut : le
   * ton clair du thème par défaut, la couleur d'avant la story.
   */
  couleurContour?: string
}

/**
 * Capture une image de carte MapLibre avec le territoire sélectionné mis en valeur
 * et les territoires voisins en contours subtils.
 * Rend une carte offscreen, attend le chargement complet, puis exporte le canvas en data URL.
 */
/**
 * Lit les labels des groupes présents dans la légende live d'ObsMap.
 * Retourne un tableau vide si l'ObsMap n'est pas monté.
 */
export function readObsMapPresentGroupLabels(): string[] {
  const mapEl = document.querySelector('[data-obsmap]') as HTMLElement | null
  if (!mapEl) return []
  return Array.from(mapEl.querySelectorAll('[data-obsmap-legend-label]'))
    .map((el) => el.textContent?.trim() ?? '')
    .filter(Boolean)
}

export async function captureMapImage(options: MapCaptureOptions): Promise<string> {
  const {
    type,
    code,
    width = 400,
    height = 300,
    pixelRatio = 2,
    maxZoom,
    facteurContour = FACTEUR_CONTOUR_DEFAUT,
    couleurContour = couleurContourTheme(null, false),
  } = options

  // Lue à l'appel : le style chargé et le crédit de l'export (`creditCarte('horsEcran')`) lisent
  // le même fond, `outdoor-v2` avec clé, Liberty sans (backlog-fonds-libres-7).
  const cleMaptilerEnv = MAPTILER_CONFIG.apiKey

  // 1. Charger la bbox du territoire sélectionné
  // ⚠️ `type` et `code` sont interpolés SANS `encodeURIComponent` (antérieur à BAS-2, vérifié
  // une fois : ce sont des valeurs de whitelist serveur, pas des saisies). Le `&preview=` que la
  // porte ajoute vient APRÈS, percent-encodé par `avecPreview`.
  const bboxRes = await fetch(avecPreviewFetch(`/api/territoires/bbox/?type=${type}&code=${code}`))
  if (!bboxRes.ok) throw new Error('Impossible de charger la bbox')

  const bbox = await bboxRes.json() as {
    minLng: number; minLat: number; maxLng: number; maxLat: number
  }

  // 2. Les contours en tuiles (story `backlog-contours-5-autres-surfaces`, D5-9) : la tuile couvre
  // toute la vue, ni bbox élargie ni route de géométrie. La zone se désigne par son identifiant
  // entier, la tuile ne porte aucune propriété. `null` (VM absente, erreur, zone sans donnée
  // publique) : l'image part cadrée sur la zone, sans couches de zone (story
  // `backlog-contours-7-retrait`, D7-4 : la route `precise` qui servait de repli est retirée).
  const contour = await chargerContourZone(type, code)

  // 2. Créer un container offscreen
  const container = document.createElement('div')
  container.style.width = `${width}px`
  container.style.height = `${height}px`
  container.style.position = 'absolute'
  container.style.left = '-9999px'
  container.style.top = '-9999px'
  document.body.appendChild(container)

  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error('Timeout capture carte (15s)'))
      }, 15000)

      // ⚠️ **L'export est 2D, VOLONTAIREMENT** — story `backlog-carte-terrain-3d` (D10).
      // Cette map est recréée OFFSCREEN : elle ne connaît ni le pitch de la carte visible, ni
      // `terrain3d`, ni `show3D`. Une carte affichée en relief incliné s'exportera donc à plat.
      //
      // ⚠️ **C'est un choix, pas un oubli, et l'inverse serait pire.** Rendre la capture fidèle
      // n'est pas « quelques lignes » : il faudrait attendre `idle` ET le chargement des tuiles
      // DEM avant le rendu — sinon on capture un relief à moitié résolu de façon **non
      // déterministe**, c'est-à-dire une image qui ment une fois sur trois sans qu'on sache
      // laquelle — et `pitch ≠ 0` change le cadrage, donc le `fitBounds` ci-dessous. Demi-story
      // à part entière (T3 du lot), posée et non planifiée. Une capture volontairement 2D vaut
      // mieux qu'une capture qui ment en silence.
      //
      // Créée sur le style embarqué, puis le fond est chargé par `chargerStyleFond` : le style vient
      // du catalogue et ses crédits sont posés par `transformStyle`, que le constructeur ne connaît
      // pas (backlog-fonds-libres-4 et 7).
      const map = creerCarte({
        container,
        style: styleEmbarque() as maplibregl.StyleSpecification,
        bounds: [
          [bbox.minLng, bbox.minLat],
          [bbox.maxLng, bbox.maxLat],
        ] as maplibregl.LngLatBoundsLike,
        fitBoundsOptions: { padding: 40, ...(maxZoom !== undefined ? { maxZoom } : {}) },
        interactive: false,
        attributionControl: false,
        canvasContextAttributes: { preserveDrawingBuffer: true },
        pixelRatio,
      })
      // Sans carte, l'export part sans image : l'appelant a déjà son avertissement. Minuterie levée.
      if (!map) {
        clearTimeout(timeoutId)
        reject(new Error("La carte de l'export n'a pas pu être créée : le navigateur ne peut pas la dessiner."))
        return
      }

      // `diff: false` : le style embarqué est abandonné avant d'avoir chargé, et `load` attend le
      // fond lui-même ; les couches ci-dessous ne courent pas devant lui.
      chargerStyleFond(map, fondCaptureHorsEcran(cleMaptilerEnv), null, cleMaptilerEnv, { diff: false })

      map.once('load', () => {
        if (contour) {
          // Tous les territoires du même type, en tuiles : la zone par son identifiant entier
          // (`['id']`), jamais par son code. `source-layer` obligatoire : sans lui, MapLibre lève à
          // `addLayer` d'une source vectorielle.
          map.addSource('territoires', specSourceContours(contour, contour.gabarit))

          // Couche fill subtile pour les voisins (fond léger)
          map.addLayer({
            id: 'territoires-fill',
            type: 'fill',
            source: 'territoires',
            'source-layer': COUCHE_TUILE,
            paint: {
              'fill-color': [
                'case',
                ['==', ['id'], contour.id],
                'rgba(45, 80, 22, 0.18)',   // Territoire sélectionné : vert forêt
                'rgba(0, 0, 0, 0)',          // Voisins : transparent
              ],
              'fill-opacity': 1,
            },
          })

          // Contours subtils pour tous les territoires voisins
          map.addLayer({
            id: 'territoires-line',
            type: 'line',
            source: 'territoires',
            'source-layer': COUCHE_TUILE,
            filter: ['!=', ['id'], contour.id],
            paint: {
              'line-color': couleurContour,
              'line-width': largeurContour(PALIERS_CONTOUR_VOISINS_EXPORT, facteurContour) as never,
              'line-opacity': 0.3,
            },
          })

          // Contour fort pour le territoire sélectionné
          map.addLayer({
            id: 'territoire-selected-line',
            type: 'line',
            source: 'territoires',
            'source-layer': COUCHE_TUILE,
            filter: ['==', ['id'], contour.id],
            paint: {
              // `#cd853f` (chart_ramp[2], non-AA texte) volontairement préservé : contour
              // polygone ≥ 3px = élément graphique non-textuel (WCAG 2.1 SC 1.4.11 → 3:1).
              // Cohérence visuelle avec `Map.tsx` (live) — story `backlog-a11y-quinn-trous-v010` (AC2).
              'line-color': '#cd853f',
              // Fixe, hors réglage (backlog-admin-27) : c'est la sélection de l'image.
              'line-width': LARGEUR_SELECTION_EXPORT,
              'line-opacity': 1.0,
            },
          })
        }

        // Attendre le rendu complet avant la capture
        map.once('idle', () => {
          clearTimeout(timeoutId)
          try {
            const canvas = map.getCanvas()
            const result = canvas.toDataURL('image/png')
            map.remove()
            resolve(result)
          } catch (err) {
            map.remove()
            reject(err)
          }
        })
      })

      const surErreur = (e: maplibregl.ErrorEvent & { sourceId?: string }) => {
        // D5-9 : une tuile de contours en échec (pool saturé, 503) laisse un trou, l'image part ;
        // `idle` vient quand même. Toute autre erreur fait échouer la capture, comme avant.
        if (e.sourceId === 'territoires') {
          console.error('❌ Tuile de contours en échec, image exportée sans elle :', e.error)
          map.once('error', surErreur)
          return
        }
        clearTimeout(timeoutId)
        map.remove()
        reject(new Error(`Erreur MapLibre: ${e.error?.message ?? 'inconnue'}`))
      }
      map.once('error', surErreur)
    })

    return dataUrl
  } finally {
    document.body.removeChild(container)
  }
}
