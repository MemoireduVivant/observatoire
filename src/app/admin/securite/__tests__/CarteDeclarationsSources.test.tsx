// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-sensibilite-8 (AC3) : la carte des déclarations, en lecture seule, dans ses trois
 * états. Elle parle à un administrateur : « non diffusées » suffit, jamais « sensible » ni « masqué ».
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { CarteDeclarationsSources } from '../CarteDeclarationsSources'
import type { EtatResumeCouche } from '@/lib/sensibilite/resumeCouche'

const MOTS_INTERDITS = /sensible|masqu|cach|id_source/i

const ok: EtatResumeCouche = {
  etat: 'ok',
  calculeLe: new Date('2026-10-11T12:05:00Z'),
  sources: [
    { idSource: 3, traitement: 'publique_deja_diffusable', nonDiffusees: 0 },
    { idSource: 7, traitement: null, nonDiffusees: 1200 },
    { idSource: null, traitement: null, nonDiffusees: 1 },
  ],
}

describe('CarteDeclarationsSources', () => {
  it('ok : une ligne par source, « Non déclaré » avec le nombre d’observations non diffusées', () => {
    const { container } = render(<CarteDeclarationsSources etat={ok} />)
    expect(container.querySelector('[data-etat-declarations="ok"]')).not.toBeNull()
    const ligne7 = container.querySelector('[data-source="7"]') as HTMLElement
    expect(within(ligne7).getByText('Source n° 7')).toBeDefined()
    expect(ligne7.textContent).toMatch(/Non déclaré : 1\s200 observations non diffusées/)
    expect(container.querySelector('[data-source="3"]')!.textContent).toContain('Données déjà publiques, diffusées telles quelles')
    expect(container.querySelector('[data-source="non_inscrite"]')!.textContent).toMatch(/Source non inscrite.*1 observation non diffusée$/)
    expect(screen.getByText(/2 sources sans déclaration/)).toBeDefined()
    expect(screen.getByText('Données préparées le 11/10/2026 à 14:05')).toBeDefined()
    expect(container.querySelector('button')).toBeNull()
  })

  it('ok sans source à signaler : « Chaque source est déclarée »', () => {
    render(<CarteDeclarationsSources etat={{ ...ok, sources: [ok.sources[0]] }} />)
    expect(screen.getByText('Chaque source est déclarée.')).toBeDefined()
  })

  it('absente : couche pas encore construite ; indisponible : illisible pour le moment', () => {
    const a = render(<CarteDeclarationsSources etat={{ etat: 'absente' }} />)
    expect(a.container.querySelector('[data-etat-declarations="absente"]')!.textContent).toMatch(/Couche de diffusion pas encore construite/)
    a.unmount()
    const i = render(<CarteDeclarationsSources etat={{ etat: 'indisponible' }} />)
    expect(i.container.querySelector('[data-etat-declarations="indisponible"]')!.textContent).toMatch(/Illisible pour le moment/)
  })

  it.each([ok, { etat: 'absente' } as const, { etat: 'indisponible' } as const])('aucun mot interdit à l’écran (%#)', (etat) => {
    const { container } = render(<CarteDeclarationsSources etat={etat} />)
    expect(container.textContent).not.toMatch(MOTS_INTERDITS)
  })
})
