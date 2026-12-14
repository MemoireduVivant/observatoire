// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.6 — AC4 : l'icône de tri de `SpeciesTable` est **décorative**.
 *
 * ## Pourquoi un fichier DÉDIÉ, et pas trois lignes dans `SpeciesTable.test.tsx`
 *
 * `SpeciesTableSortIcon` y est **mocké** (`SpeciesTable.test.tsx:41-43`), et il l'est aussi
 * dans `ComparisonStatsGrid.test.tsx`. Le composant réel n'était monté **nulle part** avant
 * cette story : une assertion `aria-hidden` posée dans le fichier de la table porterait sur
 * le faux composant — verte, et fausse. C'est le mode d'échec que l'Epic 28 combat depuis sa
 * Phase 0, et ici il se serait produit sans qu'aucun test ne rougisse.
 *
 * ## Ce que ce fichier prouve
 *
 * Les **deux** branches du composant (inactive et active) rendent deux JSX distincts. Les
 * deux doivent porter `aria-hidden="true"` sur leur nœud racine : la sémantique du tri est
 * portée par `aria-sort` sur le `<th>`, jamais par l'icône
 * (`docs/accessibility.md` §5.3 « Tableau triable »).
 */
import React from 'react'
import { render } from '@testing-library/react'
import { describe, it, expect } from 'vitest'

import SpeciesTableSortIcon from '../SpeciesTableSortIcon'

/**
 * ⚠️ La racine est lue par `container.firstElementChild`, jamais par un `role` ni un
 * `getByTestId` : un nœud `aria-hidden` est **retiré de l'arbre d'accessibilité**, donc
 * introuvable par les requêtes de Testing Library qui passent par lui. Chercher par rôle ici
 * échouerait précisément parce que le composant est correct.
 */
function racineDe(ui: React.ReactElement): Element {
  const { container } = render(ui)
  return container.firstElementChild!
}

describe('SpeciesTableSortIcon : icone decorative (story 28-3.6, AC4)', () => {
  it('branche INACTIVE (la colonne n est pas celle du tri) : la racine porte aria-hidden', () => {
    const racine = racineDe(
      <SpeciesTableSortIcon field="group2Inpn" sortField="nombreObservations" sortDirection="desc" />
    )
    expect(racine.getAttribute('aria-hidden')).toBe('true')
  })

  it('branche ACTIVE descendante : la racine porte aria-hidden', () => {
    const racine = racineDe(
      <SpeciesTableSortIcon field="nombreObservations" sortField="nombreObservations" sortDirection="desc" />
    )
    expect(racine.getAttribute('aria-hidden')).toBe('true')
  })

  it('branche ACTIVE ascendante : la racine porte aria-hidden', () => {
    const racine = racineDe(
      <SpeciesTableSortIcon field="nombreObservations" sortField="nombreObservations" sortDirection="asc" />
    )
    expect(racine.getAttribute('aria-hidden')).toBe('true')
  })

  /**
   * ⚠️ Témoin : les deux branches rendent bien deux nœuds DIFFÉRENTS. Sans lui, un composant
   * qui aurait perdu sa branche active passerait les trois cas ci-dessus, et le fichier
   * prouverait `aria-hidden` sur un seul rendu en croyant en couvrir deux.
   */
  it('les deux branches rendent bien deux SVG distincts (temoin)', () => {
    const inactive = racineDe(
      <SpeciesTableSortIcon field="group2Inpn" sortField="nombreObservations" sortDirection="desc" />
    )
    const active = racineDe(
      <SpeciesTableSortIcon field="nombreObservations" sortField="nombreObservations" sortDirection="desc" />
    )
    expect(inactive.querySelectorAll('path').length).toBe(2)
    expect(active.querySelectorAll('path').length).toBe(1)
  })
})
