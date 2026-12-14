// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-5 — la feuille de filtres des FICHES (espèce et taxon) avec ses écrans
 * de choix : territoire (simple), mois et Liste rouge (multiples), pied D6 lu sur le pied de la
 * feuille (`piedFeuille`, porteur du hook du bandeau en production). Store fiche RÉEL.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import FilterSheetFooter from '@/components/filters/FilterSheetFooter'
import type { Gabarit } from '@/hooks/useGabarit'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'

let gabaritCourant: Gabarit | null = 'petit'
vi.mock('@/hooks/useGabarit', () => ({ useGabarit: () => gabaritCourant }))

import FicheFiltres from '../FicheFiltres'

const TERRITOIRES: AvailableTerritoire[] = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain' },
  { type_territoire: 'znieff', code_zone: 'Z001', nom_zone: 'Marais de Berck' },
]

function rendre(avecPied = true) {
  return render(
    <FicheStoreProvider>
      <FicheFiltres
        availableTerritoires={TERRITOIRES}
        availableMonths={[3, 6, 9]}
        availableYears={[2010, 2025]}
        availableListeRouge={['LC', 'VU']}
        piedFeuille={avecPied ? ({ onClose, onClearAll }) => <FilterSheetFooter nbObs={87} onClose={onClose} onClearAll={onClearAll} /> : undefined}
      />
    </FicheStoreProvider>,
  )
}

const ouvrir = () => fireEvent.click(screen.getByTestId('filter-sheet-trigger'))
const ecran = () => screen.getByTestId('ecran-de-choix')

beforeEach(() => { gabaritCourant = 'petit' })

describe('AC2 — des lignes, aucun combobox dans la feuille', () => {
  it('« Territoire : Tous », « Mois d’observation : Tous », « Listes rouges : Toutes »', () => {
    rendre()
    ouvrir()
    const dlg = screen.getByRole('dialog')
    expect(within(dlg).queryAllByRole('combobox')).toHaveLength(0)
    expect(within(dlg).getByRole('button', { name: 'Territoire : Tous' })).toBeInTheDocument()
    expect(within(dlg).getByRole('button', { name: "Mois d'observation : Tous" })).toBeInTheDocument()
    expect(within(dlg).getByRole('button', { name: 'Listes rouges : Toutes' })).toBeInTheDocument()
  })
})

describe('AC4 — simple revient, multiple reste ; mêmes écritures', () => {
  it('territoire : choisi, appliqué (pastille), retour au menu, ligne mise à jour', () => {
    rendre()
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Territoire : Tous' }))
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'berck' } })
    fireEvent.click(within(ecran()).getByRole('option', { name: 'Marais de Berck' }))
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(screen.getByRole('button', { name: 'Territoire : Marais de Berck' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Retirer le filtre territoire Marais de Berck/ })).toBeInTheDocument()
  })

  it('mois : coches, l’écran reste, son pied dit le nombre du pied de la feuille (D6)', () => {
    rendre()
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: "Mois d'observation : Tous" }))
    expect(within(ecran()).queryByRole('combobox')).toBeNull()
    fireEvent.click(within(ecran()).getByRole('option', { name: 'Juin' }))
    expect(within(ecran()).getByRole('option', { name: 'Juin' })).toHaveAttribute('aria-selected', 'true')
    expect(within(ecran()).getByRole('button', { name: 'Retour · 87 observations' })).toBeInTheDocument()
    fireEvent.click(within(ecran()).getByRole('button', { name: 'Retour · 87 observations' }))
    expect(screen.getByRole('button', { name: "Mois d'observation : Juin" })).toBeInTheDocument()
  })

  it('⛔ sans pied porteur du nombre : « Retour » nu', () => {
    rendre(false)
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Listes rouges : Toutes' }))
    const retours = within(ecran()).getAllByRole('button', { name: /Retour/ }).map((b) => b.textContent)
    expect(retours.every((t) => t === 'Retour')).toBe(true)
  })
})
