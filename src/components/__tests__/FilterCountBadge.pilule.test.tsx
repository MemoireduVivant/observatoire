// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Wrapper TERRITOIRE `FilterCountBadge` — garde « pas de bouton mort » sur la pilule (D7/AC7).
 *
 * Trouvé en revue adverse : le contrat écrit sur la prop `onClearAll?`
 * est « pas de callback ⇒ pas de pilule ⇒ pas de bouton mort ». Il était tenu à la lettre (le
 * cœur ne rend la pilule que si le callback existe) et FAUX en pratique côté territoire, sur le
 * chemin le PLUS fréquenté : un tenant qui configure une année par défaut atterrit avec
 * `anneeDebut = adminDefaultAnneeDebut`, donc une pastille « 1 » et une pilule — dont le clic
 * appelle `clearFilters`, qui RÉINJECTE cette même valeur. Rien ne bouge. Bouton vivant, sans
 * effet.
 *
 * ⚠️ Ces tests montent le VRAI cœur (`FilterCountBadgeView`) sous le VRAI wrapper : ils
 * vérifient la décision de FOURNIR le callback, pas une prop en isolation. Un test posé sur le
 * cœur seul serait aveugle à ce défaut — c'est le wrapper qui connaît `adminDefaultAnneeDebut`.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import { createMockStoreState, defaultFilters } from '@/test/mockStore'

const storeState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))

vi.mock('@/store/useAppStore', () => ({
  useAppStore: (selector?: (s: unknown) => unknown) =>
    selector ? selector(storeState.current) : storeState.current,
}))

// Le wrapper importe le store en chemin relatif ('../store/useAppStore') — même module résolu.
vi.mock('../../store/useAppStore', () => ({
  useAppStore: (selector?: (s: unknown) => unknown) =>
    selector ? selector(storeState.current) : storeState.current,
}))

import FilterCountBadge from '../FilterCountBadge'

const PILULE = 'button[aria-label="Effacer tous les filtres de la page"]'
const AFFECTED = ['anneeDebut', 'selectedGroupe', 'selectedRegne']

function setStore(overrides: Record<string, unknown>) {
  storeState.current = createMockStoreState(overrides)
}

beforeEach(() => {
  storeState.current = createMockStoreState()
})

describe('FilterCountBadge (territoire) — la pilule n\'apparaît que si le vidage change quelque chose', () => {
  it('borne admin SEULE et égale au défaut tenant ⇒ pastille visible, mais AUCUNE pilule', () => {
    // L'état d'atterrissage d'un tenant qui a posé `defaultYearStart`. `clearFilters`
    // réinjecterait exactement `2000` ⇒ le clic serait un no-op observable par personne.
    setStore({
      adminDefaultAnneeDebut: 2000,
      filters: { ...defaultFilters, anneeDebut: 2000 },
    })
    const { container } = render(<FilterCountBadge affectedByFilters={AFFECTED} />)
    // La ligne EST listée (le filtre est réel, il contraint bien le graphique)…
    expect(container.querySelector('button[aria-label="Supprimer le filtre Depuis"]')).not.toBeNull()
    // …mais la pilule ne s'affiche pas : elle n'aurait rien à effacer.
    expect(container.querySelector(PILULE)).toBeNull()
  })

  it('borne admin + UN filtre utilisateur ⇒ la pilule revient', () => {
    setStore({
      adminDefaultAnneeDebut: 2000,
      filters: { ...defaultFilters, anneeDebut: 2000, selectedGroupe: 'Oiseaux' },
    })
    const { container } = render(<FilterCountBadge affectedByFilters={AFFECTED} />)
    expect(container.querySelector(PILULE)).not.toBeNull()
  })

  it('borne DÉPLACÉE par le visiteur (≠ défaut tenant) ⇒ pilule, le vidage la ramènera au défaut', () => {
    setStore({
      adminDefaultAnneeDebut: 2000,
      filters: { ...defaultFilters, anneeDebut: 2015 },
    })
    const { container } = render(<FilterCountBadge affectedByFilters={AFFECTED} />)
    expect(container.querySelector(PILULE)).not.toBeNull()
  })

  it('sans défaut tenant (instance vierge), une borne posée par le visiteur donne la pilule', () => {
    setStore({
      adminDefaultAnneeDebut: null,
      filters: { ...defaultFilters, anneeDebut: 2015 },
    })
    const { container } = render(<FilterCountBadge affectedByFilters={AFFECTED} />)
    expect(container.querySelector(PILULE)).not.toBeNull()
  })

  it('la garde balaie TOUT le store, pas les seules lignes du popover (portée PAGE, D7)', () => {
    // `selectedMois` n'est PAS dans `affectedByFilters` ⇒ absent du popover. Le vidage le
    // supprimerait quand même (portée page) ⇒ le clic est utile ⇒ la pilule doit être là.
    setStore({
      adminDefaultAnneeDebut: 2000,
      filters: { ...defaultFilters, anneeDebut: 2000, selectedMois: [5] },
    })
    const { container } = render(<FilterCountBadge affectedByFilters={AFFECTED} />)
    expect(container.querySelector('button[aria-label="Supprimer le filtre Mois"]')).toBeNull()
    expect(container.querySelector(PILULE)).not.toBeNull()
  })

  it('`excludeIncompleteYear` ne rend JAMAIS la garde vraie (clearFilters le préserve)', () => {
    // Le compter rendrait la garde toujours vraie, donc inerte — et ferait réapparaître le
    // bouton mort du premier cas.
    setStore({
      adminDefaultAnneeDebut: 2000,
      filters: { ...defaultFilters, anneeDebut: 2000, excludeIncompleteYear: true, activeFilters: ['anneeDebut'] },
    })
    const { container } = render(<FilterCountBadge affectedByFilters={AFFECTED} />)
    expect(container.querySelector(PILULE)).toBeNull()
  })

  it('vue verrouillée ⇒ ni popover ni pilule, même avec des filtres à effacer', () => {
    setStore({
      isViewLocked: true,
      filters: { ...defaultFilters, selectedGroupe: 'Oiseaux' },
    })
    const { container } = render(<FilterCountBadge affectedByFilters={AFFECTED} />)
    expect(container.innerHTML).toBe('')
  })
})
