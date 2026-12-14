// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les cinq cartes affichées, montées comme sur leur page, pour les tests d'une carte indisponible.
 * Chaque test les rend dans la barrière des graphiques, avec un voisin : une erreur qui remonterait
 * ferait voir le repli ou ôterait le voisin. Le fichier de test pose ses `vi.mock` avant de
 * l'importer, dont `storeSimule` pour le store.
 */
import type { ReactNode } from 'react'
import { vi } from 'vitest'
import { render } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { etatStore } from './storeSimule'
import Map from '@/components/Map'
import ObsMap from '@/components/ObsMap'
import EspeceMap from '@/components/fiche-taxon/sections/EspeceMap'
import RepartitionMondeMap from '@/components/especes/RepartitionMondeMap'
import ApercuFondCarte from '@/components/admin/ApercuFondCarte'

export interface SurfaceCarte {
  nom: string
  element: () => ReactNode
  /** Le texte de l'écran de chargement de la surface, s'il en a un. */
  chargement: RegExp | null
  admin?: boolean
}

export const SURFACES: SurfaceCarte[] = [
  { nom: 'carte d’accueil', element: () => <Map />, chargement: /Chargement de la carte/ },
  { nom: 'carte des observations', element: () => <ObsMap type="com" code="80021" />, chargement: /Chargement de la carte/ },
  { nom: 'carte d’occurrence', element: () => <EspeceMap cdRef={60630} lbNom="Lutra lutra" nbObs={10} nbCommunes={2} />, chargement: /Mise à jour/ },
  { nom: 'répartition mondiale', element: () => <RepartitionMondeMap pays={[]} nbPays={0} />, chargement: null },
  { nom: 'aperçu d’un fond dans l’admin', element: () => <ApercuFondCarte url="https://tuiles.exemple.org/{z}/{x}/{y}.png" credits={[]} />, chargement: null, admin: true },
]

export function rendreAvecVoisin(element: ReactNode) {
  return render(
    <>
      <DashboardErrorBoundary statKey="carte">{element}</DashboardErrorBoundary>
      <p>Graphique voisin</p>
    </>,
  )
}

class ResizeObserverFactice {
  observe() {}
  unobserve() {}
  disconnect() {}
}

/** Avant chaque test : état du store, adresse, `ResizeObserver` et `fetch` simulés (aucune route ne répond). */
export function preparerSurfaces(): void {
  etatStore.courant = createMockStoreState({ activeTerritoireType: 'com', mapStyle: 'positron' })
  window.history.replaceState(null, '', '/')
  vi.stubGlobal('ResizeObserver', ResizeObserverFactice)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } })))
}
