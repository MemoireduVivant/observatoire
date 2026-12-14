// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-15 — **le canal runtime : de `admin_config` jusqu'à la prop `maxZoom` du viewport.**
 *
 * ⭐ Ce fichier ferme le dernier maillon que ni `maxZoomConfig2615` (la lecture de la clé) ni
 * `plafondZoomRelatif2614` (la garde statique des call-sites) ne couvrent : **ce que le hook rend
 * réellement**, provider posé ou non. Un contexte branché à l'envers — ou un `useMaxZoom` qui
 * oublierait de passer par `resolveMaxZoom` — laisserait les deux autres verts.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ZoomBoundsProvider, useMaxZoom } from '../ZoomBoundsContext'
import {
  DEFAULT_MAX_ZOOM_BY_REPR,
  MAX_ZOOM_CEILING,
  ZOOMABLE_REPRESENTATION_IDS,
  type StoredMaxZooms,
} from '@/lib/especes/zoomLimits'
import type { RepresentationId } from '@/lib/representationsCatalog'

function Sonde({ repr }: { repr: RepresentationId }) {
  return <span data-testid={`z-${repr}`}>{useMaxZoom(repr)}</span>
}

function lire(repr: RepresentationId): number {
  return Number(screen.getByTestId(`z-${repr}`).textContent)
}

function monter(values?: StoredMaxZooms) {
  const sondes = ZOOMABLE_REPRESENTATION_IDS.map((r) => <Sonde key={r} repr={r} />)
  render(values === undefined ? <>{sondes}</> : <ZoomBoundsProvider maxZooms={values}>{sondes}</ZoomBoundsProvider>)
}

describe('AC-6/AC-7 — hors provider : le défaut de 26-14, jamais un throw', () => {
  it('⭐ une représentation montée sans provider garde EXACTEMENT son plafond d’avant la story', () => {
    // C'est le cas des tests d'intégration `/especes` et de tout montage isolé : la story ne doit
    // rien changer pour eux (fail-open sur le STATU QUO, sens `default_world`).
    monter()
    for (const r of ZOOMABLE_REPRESENTATION_IDS) expect(lire(r), r).toBe(DEFAULT_MAX_ZOOM_BY_REPR[r])
  })
})

describe('AC-1/AC-2 — avec provider : la valeur tenant arrive, et elle seule', () => {
  it('⭐ chaque représentation lit SA valeur, pas celle de sa voisine', () => {
    const values = Object.fromEntries(ZOOMABLE_REPRESENTATION_IDS.map((r, i) => [r, 3 + i * 2]))
    monter(values)
    ZOOMABLE_REPRESENTATION_IDS.forEach((r, i) => expect(lire(r), r).toBe(3 + i * 2))
  })

  it('une valeur posée pour UNE repr laisse les autres à leur défaut', () => {
    monter({ treemap: MAX_ZOOM_CEILING })
    expect(lire('treemap')).toBe(MAX_ZOOM_CEILING)
    for (const r of ZOOMABLE_REPRESENTATION_IDS.filter((x) => x !== 'treemap')) {
      expect(lire(r), r).toBe(DEFAULT_MAX_ZOOM_BY_REPR[r])
    }
  })
})

describe('AC-6 — le hook ne fait pas confiance à ce qu’on lui donne', () => {
  it('⭐ une valeur hors bornes arrivée par le contexte ⇒ défaut, jamais clampée, jamais NaN', () => {
    // Un contexte alimenté par une écriture SQL directe (hors UI, hors Zod) est un chemin réel :
    // c'est pour ça que la résolution vit ICI, au plus près du rendu, et pas côté serveur.
    monter({ treemap: 400, tree: -1, icicle: Number.POSITIVE_INFINITY } as StoredMaxZooms)
    expect(lire('treemap')).toBe(DEFAULT_MAX_ZOOM_BY_REPR.treemap)
    expect(lire('tree')).toBe(DEFAULT_MAX_ZOOM_BY_REPR.tree)
    expect(lire('icicle')).toBe(DEFAULT_MAX_ZOOM_BY_REPR.icicle)
    for (const r of ZOOMABLE_REPRESENTATION_IDS) expect(Number.isFinite(lire(r)), r).toBe(true)
  })
})
