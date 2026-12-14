// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `RepartitionMondeMap` — mini-carte du monde des pays d'observation (story 13-4,
 * **le héros** du bloc « En quelques mots »). MapLibre GL **sans tuiles** : style
 * minimal `{ background + source GeoJSON monde embarqué + fill data-driven + line }`,
 * aucune clé MapTiler, aucune requête réseau de tuile (AC1). Pattern repris de
 * `EspeceMap.tsx` (`'use client'`, MapLibre) mais **statique** (`interactive: false`)
 * → carte de lecture, pas de nested-interactive (AC5).
 *
 * Coloriage **binaire** (D3) : pays observé = vert thème (`#2d5016`), terre non
 * observée = gris clair, océan = fond neutre ; liseré blanc 0,5 px entre polygones
 * (sans lui, deux voisins observés fusionnent). L'a11y ne repose **pas** sur la
 * seule couleur : le couple chiffre + « pays » de la jauge (visible, non
 * `aria-hidden`) et l'`aria-label` de cette région (`formatPresencePays`) portent
 * l'info quantitative. Jointure ISO-2 GBIF ↔ `properties.iso2` (`repartitionGeo.ts`).
 *
 * `pays = []` → planisphère entièrement gris, **jamais** un crash (AC3) ; le
 * masquage de la ligne quand il n'y a pas de répartition est décidé côté 13-5.
 *
 * Sous la carte (story backlog-repartition-B) : une **jauge log** de position remplie
 * (`RepartitionJauge`, pleine largeur, DB1-5 révisés 2026-07-26) et l'**attribution
 * GBIF** sobre (crédit, pas bouclier — DB9). ⚠️ La **note ultramarin** (DB10) a été
 * **supprimée** par arbitrage PO le 2026-07-26 — ne pas la réintroduire sans
 * nouvelle décision. Le nombre affiché est `nbTerritoires(pays)` (exclut
 * `ZZ`/`KNOWN_UNMAPPED`, ≡ zones coloriées — DB8), PAS `nbPays` (le champ `nb_pays`
 * de la route reste inchangé).
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type * as maplibregl from 'maplibre-gl'
import { creerCarte } from '@/lib/carte/creerCarte'
import { estEchecDuWorker } from '@/lib/carte/echecDuWorker'
import CarteIndisponible from '@/components/carte/CarteIndisponible'
import type { CauseCarteIndisponible } from '@/components/carte/carteIndisponibleTextes'
import {
  WORLD_GEOJSON_URL,
  REPARTITION_COLORS,
  REPARTITION_MAP_HEIGHT_CLASSES,
  buildFillColorExpression,
  observedIso2Set,
  featureIso2Set,
  findUnmappedObservedCodes,
  nbTerritoires,
} from '@/lib/repartitionGeo'
import RepartitionJauge, { formatPresencePays } from './RepartitionJauge'
import type { RepartitionPays } from '@/lib/taxonRepartition'

const WORLD_SOURCE = 'repartition-world'
const FILL_LAYER = 'repartition-fill'
const LINE_LAYER = 'repartition-line'

// Bornes monde (exclut les calottes polaires extrêmes pour un cadrage net).
const WORLD_BOUNDS: maplibregl.LngLatBoundsLike = [
  [-180, -58],
  [180, 84],
]

export interface RepartitionMondeMapProps {
  /** Pays observés (ISO-2 + nb_occ) — issus de la route 13-2 via `useRepartition`. */
  pays: RepartitionPays[]
  /**
   * Nombre de codes GBIF bruts (= `pays.length`, `nb_pays` de la route). Conservé
   * pour compat de contrat, MAIS le libellé affiché dérive `nbTerritoires(pays)`
   * (exclut `ZZ`/`KNOWN_UNMAPPED`, ≡ territoires coloriés — story B, DB8).
   */
  nbPays: number
}

// `nbPays` reste dans l'interface (contrat ClientLoader/duo inchangé) mais n'est plus
// déstructuré : le libellé dérive `nbTerritoires(pays)` (story B, DB8), pas `pays.length`.
export default function RepartitionMondeMap({ pays }: RepartitionMondeMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState(false)
  // La carte n'a pas pu être créée, ou son worker ne s'est pas chargé : le message prend sa place,
  // et le pas sur `mapError`.
  const [panne, setPanne] = useState<CauseCarteIndisponible | null>(null)
  const messagePanneId = useId()

  // Set observé stable — recalculé seulement quand la liste de pays change.
  const observed = useMemo(() => observedIso2Set(pays), [pays])
  const fillExpression = useMemo(() => buildFillColorExpression(observed), [observed])

  // Nombre de territoires COLORIÉS (exclut ZZ/KNOWN_UNMAPPED — story B, DB8).
  const nbTerr = useMemo(() => nbTerritoires(pays), [pays])
  const presence = formatPresencePays(nbTerr)
  const ariaLabel = `Carte de répartition mondiale, ${presence.charAt(0).toLowerCase()}${presence.slice(1)}`

  // ─── Init MapLibre — style SANS tuiles (AC1) ────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    let destroyed = false
    let resizeObserver: ResizeObserver | null = null

    const map = creerCarte({
      container: containerRef.current,
      // Style minimal offline : background + GeoJSON embarqué (lazy via l'URL) +
      // fill data-driven + liseré. Zéro source de tuiles, zéro clé MapTiler.
      style: {
        version: 8,
        sources: {
          [WORLD_SOURCE]: { type: 'geojson', data: WORLD_GEOJSON_URL },
        },
        layers: [
          {
            id: 'repartition-bg',
            type: 'background',
            paint: { 'background-color': REPARTITION_COLORS.background },
          },
          {
            id: FILL_LAYER,
            type: 'fill',
            source: WORLD_SOURCE,
            paint: { 'fill-color': fillExpression as maplibregl.DataDrivenPropertyValueSpecification<string> },
          },
          {
            id: LINE_LAYER,
            type: 'line',
            source: WORLD_SOURCE,
            paint: {
              'line-color': REPARTITION_COLORS.stroke,
              'line-width': 0.5, // line-width-exempt: frontières de pays, pas un polygone du tenant
            },
          },
        ],
      },
      bounds: WORLD_BOUNDS,
      fitBoundsOptions: { padding: 0 },
      attributionControl: false,
      // Le monde ne se duplique PAS horizontalement (story 18-19) : sans ce flag,
      // MapLibre répète le planisphère côte à côte au cadrage `fitBounds` → rendu
      // peu pro. `fitBounds(WORLD_BOUNDS)` reste l'unique source de cadrage (PAS de
      // `maxBounds` : redondant avec `interactive: false` et `fighter` au resize).
      renderWorldCopies: false,
      // Mini-carte de lecture : statique, pas de pan/zoom, pas de canvas focusable
      // (AC5 — pas de nested-interactive, ≠ EspeceMap interactif).
      interactive: false,
    })
    // Navigateur qui ne peut pas dessiner : rien n'est armé, les effets sortent sur une carte absente.
    if (!map) {
      setPanne('navigateur')
      return
    }

    map.on('load', () => {
      if (destroyed) return
      if (mapRef.current === map) {
        // Défense a11y : neutralise un éventuel tabindex sur le canvas (la carte
        // ne doit pas être focusable — c'est une image labellisée, pas un contrôle).
        map.getCanvas().setAttribute('tabindex', '-1')
        setMapReady(true)

        // Story 18-19 : le conteneur dérive sa hauteur de sa largeur (`aspect-[3/2]`),
        // recalculée au resize/breakpoint. Le canvas MapLibre, dimensionné une fois au
        // `load`, ne suit PAS ⇒ carte étirée/tronquée. On câble un `ResizeObserver` sur
        // le conteneur → `map.resize()` + re-`fitBounds` (couvre aussi le 1er paint d'un
        // conteneur monté à 0px). Créé APRÈS `load`, déconnecté au unmount (pas de leak).
        if (containerRef.current && typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            if (destroyed || mapRef.current !== map) return
            map.resize()
            map.fitBounds(WORLD_BOUNDS, { padding: 0, animate: false })
          })
          resizeObserver.observe(containerRef.current)
        }
      }
    })

    map.on('error', (e) => {
      console.error('[RepartitionMondeMap] MapLibre error:', e?.error ?? e)
      if (destroyed || mapRef.current !== map) return
      if (estEchecDuWorker(e)) setPanne('chargement')
      else setMapError(true)
    })

    mapRef.current = map

    return () => {
      destroyed = true
      resizeObserver?.disconnect()
      resizeObserver = null
      map.remove()
      mapRef.current = null
    }
    // Init une seule fois : `fillExpression` initial sert au premier paint ; la
    // sync ultérieure (taxon différent) est portée par l'effet de re-coloriage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Re-coloriage quand les pays changent (taxon différent) ─────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map || !map.getLayer(FILL_LAYER)) return
    map.setPaintProperty(
      FILL_LAYER,
      'fill-color',
      fillExpression as maplibregl.DataDrivenPropertyValueSpecification<string>
    )
  }, [mapReady, fillExpression])

  // ─── Garde-fou DEV (AC-A5, story backlog-repartition-A) ─────────────────────
  // En dev/E2E uniquement, signale les codes GBIF servis SANS feature GeoJSON ni
  // entrée KNOWN_UNMAPPED : un faux négatif silencieux (feature manquante) est le
  // défaut que le swap de couche vient de corriger — on ne se laisse pas la porte
  // pour le réintroduire. Muet en prod (fetch évité + gate dans le helper). Le fetch
  // dev double la source déjà chargée par MapLibre, mais reste hors prod.
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' || observed.size === 0) return
    let cancelled = false
    // preview-fetch-exempt: asset GeoJSON **statique**, hors `/api` (BAS-2, D10) — il ne lit
    // aucune configuration, et ce diagnostic ne s'exécute même pas en production.
    fetch(WORLD_GEOJSON_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((geojson) => {
        if (cancelled || !geojson) return
        findUnmappedObservedCodes(observed, featureIso2Set(geojson))
      })
      .catch(() => {
        /* dev-only diagnostic : un échec de fetch n'a pas à polluer la console */
      })
    return () => {
      cancelled = true
    }
  }, [observed])

  return (
    <figure className="m-0">
      <div className={`relative w-full ${REPARTITION_MAP_HEIGHT_CLASSES}`} data-testid="repartition-monde-map">
        {/* Cible MapLibre — région labellisée (pattern EspeceMap, role=region). */}
        <div
          ref={containerRef}
          role="region"
          aria-label={ariaLabel}
          aria-describedby={panne ? messagePanneId : undefined}
          className="w-full h-full rounded-xl overflow-hidden bg-[var(--repartition-bg,#f8fafc)]"
        />

        {/* En panne, le message de la carte, qui décrit la région ; sinon le repli si l'asset GeoJSON
            ne charge pas (404, réseau) : pas de carte cassée. */}
        {panne ? (
          <CarteIndisponible cause={panne} id={messagePanneId} className="rounded-xl" />
        ) : mapError && (
          <div
            role="alert"
            className="absolute inset-0 flex items-center justify-center rounded-xl bg-gray-50 text-sm text-gray-600 px-4 text-center"
          >
            Répartition mondiale indisponible.
          </div>
        )}
      </div>

      {/* Jauge-repère log de position, pleine largeur SOUS la carte (story B, DB1-5). */}
      <RepartitionJauge nbTerritoires={nbTerr} />

      {/* Attribution + note ultramarin — pied de carte (story B, DB9/DB10). */}
      <figcaption className="mt-3 space-y-1">
        {/* Crédit de source SOBRE (pas un bouclier défensif — DB9). Lien discret GBIF. */}
        <p className="text-xs text-gray-500">
          Répartition d’après les données d’occurrence{' '}
          <a
            href="https://www.gbif.org"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-gray-700"
          >
            GBIF
          </a>
          .
        </p>
      </figcaption>
    </figure>
  )
}
