// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le plan des titres (story `backlog-sommaire-13a-titres-dans-la-page-rendu`, AC13) : `TitreBloc`
 * rend `h{niveau}`, ses sous-titres sont relatifs ; contexte absent = niveau 2 (plan inchangé hors
 * mode page).
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NIVEAU_TITRE_DANS_UNE_SECTION, NiveauTitreProvider, TitreBloc } from '../NiveauTitreContext'

const niveau = (nom: string) => Number(screen.getByRole('heading', { name: nom }).tagName.slice(1))

describe('AC13, TitreBloc', () => {
  it('sans contexte : h2, et h3 pour un sous-titre (le plan d’aujourd’hui)', () => {
    render(<><TitreBloc>Bloc</TitreBloc><TitreBloc decalage={1}>Item</TitreBloc></>)
    expect(niveau('Bloc')).toBe(2)
    expect(niveau('Item')).toBe(3)
  })

  it('dans une section : h3, et h4 pour un sous-titre', () => {
    render(
      <NiveauTitreProvider value={NIVEAU_TITRE_DANS_UNE_SECTION}>
        <TitreBloc>Bloc</TitreBloc>
        <TitreBloc decalage={1}>Item</TitreBloc>
      </NiveauTitreProvider>,
    )
    expect(niveau('Bloc')).toBe(3)
    expect(niveau('Item')).toBe(4)
  })

  it('jamais au-delà de h6 ; les attributs passent', () => {
    render(<NiveauTitreProvider value={5}><TitreBloc decalage={3} id="t" className="c">Profond</TitreBloc></NiveauTitreProvider>)
    const h = screen.getByRole('heading', { name: 'Profond' })
    expect(h.tagName).toBe('H6')
    expect(h.id).toBe('t')
    expect(h.className).toBe('c')
  })
})
