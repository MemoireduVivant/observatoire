// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { createContext, useContext } from 'react'
import { resolveMaxZoom, resolveMinZoom, type StoredMaxZooms } from '@/lib/especes/zoomLimits'
import type { RepresentationId } from '@/lib/representationsCatalog'

/**
 * Story 26-15 — **canal des bornes de zoom TENANT jusqu'aux cinq surfaces qui en ont un.** Provider
 * posé par `EspecesPageClient`, alimenté par la valeur **lue côté serveur**
 * (`readStoredMaxZooms(config.representations_config)`) ; chaque représentation zoomable consomme
 * la sienne, les deux autres ignorent.
 *
 * ⭐ **Décalque exact de `RadialDepthContext` (26-11)** — et les mêmes voies ont été écartées pour
 * les mêmes raisons : élargir `RepresentationProps` modifierait le contrat des 7 représentations
 * (axe INV-B) ; une prop forwardée par `RepresentationHost` l'obligerait à savoir *qui* en a besoin
 * (`if (repr === …)`, INV-A) ; lire `admin_config` côté client demanderait un `pool` qu'un Client
 * Component n'a pas, et un fetch de plus au montage — donc un FOUC.
 *
 * ⚠️ **Le contexte porte les valeurs STOCKÉES, pas les valeurs RÉSOLUES.** La résolution
 * (finitude, bornes, repli sur le défaut de la représentation) reste dans `resolveMaxZoom`, appelé
 * ici au plus près du rendu : il n'existe qu'un seul juge de ce qu'une valeur vaut, et il ne fait
 * pas confiance à son appelant. Pré-résoudre côté serveur donnerait deux endroits où la règle
 * pourrait diverger — et le second échouerait en silence.
 *
 * ⚠️ **Un plafond relatif reste DYNAMIQUE** (26-14) : ce que ce contexte transporte est un
 * *multiple du fit*, jamais un plafond absolu. La conversion vit dans `maxScaleFor`, appelée à
 * chaque cycle par `usePanZoom` — seul endroit à connaître la mesure du viewport.
 */
const MaxZoomContext = createContext<StoredMaxZooms>({})

/** Le recul STOCKÉ (`representations_config.min_zoom`), ou `undefined` : résolu par `useMinZoom`. */
const MinZoomContext = createContext<number | undefined>(undefined)

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin` : ex-`MaxZoomProvider`, renommé quand le canal
 * a porté deux bornes : le plafond par représentation (`maxZooms`) et le recul global (`minZoom`).
 *
 * ⚠️ **Deux contextes, pas un objet `{ maxZooms, minZoom }`** : un objet composé ici serait recréé à
 * chaque rendu, et les cinq consommateurs re-rendraient sur les deux montages sans qu'aucune valeur
 * ait changé. `maxZooms` garde l'identité que lui donne l'appelant (constante gelée par défaut),
 * `minZoom` est un scalaire.
 */
export function ZoomBoundsProvider({
  maxZooms,
  minZoom,
  children,
}: {
  maxZooms: StoredMaxZooms
  minZoom?: number
  children: React.ReactNode
}) {
  return (
    <MaxZoomContext.Provider value={maxZooms}>
      <MinZoomContext.Provider value={minZoom}>{children}</MinZoomContext.Provider>
    </MaxZoomContext.Provider>
  )
}

/**
 * Plafond de zoom de `repr`, en multiples du fit. Hors provider (représentation montée ailleurs que
 * sur `/especes`, tests d'intégration sans provider) ⇒ contexte vide ⇒ **défaut de la
 * représentation** : jamais un throw, jamais un zoom mort, jamais l'infini (D4, sens
 * `default_world` — le statu quo).
 */
export function useMaxZoom(repr: RepresentationId): number {
  return resolveMaxZoom(repr, useContext(MaxZoomContext)[repr])
}

/**
 * Story `backlog-arbre-vivant-plancher-dezoom` — **plancher de recul**, en multiples du fit, commun
 * aux cinq surfaces zoomables (une seule valeur, cf. `DEFAULT_MIN_ZOOM`).
 *
 * Story `backlog-arbre-vivant-plancher-dezoom-admin` : branché sur le réglage du tenant **sans
 * toucher aux cinq call-sites**. Le contexte porte la valeur STOCKÉE, `resolveMinZoom` la juge ici,
 * au plus près du rendu (un seul juge, comme `useMaxZoom`). Hors provider (pages territoire,
 * comparaison) ou valeur hors liste ⇒ `DEFAULT_MIN_ZOOM`.
 */
export function useMinZoom(): number {
  return resolveMinZoom(useContext(MinZoomContext))
}
