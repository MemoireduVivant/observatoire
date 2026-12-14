// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-4` : les aperçus de l'arbre du vivant sur l'écran Couleurs.
 * AC2 (deux aperçus, ancre la plus riche par défaut), AC4 (inertes et accessibles), AC5 (états,
 * un seul chargement), D4-7 (« Voir sur la page Espèces »).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { REGLAGES_ARBRE_DEFAUT } from '@/lib/especes/reglagesArbre'

const loadCatalogueEspeces = vi.fn()
vi.mock('@/utils/csvLoader', () => ({
  loadCatalogueEspeces: (...a: unknown[]) => loadCatalogueEspeces(...a),
}))

import { ApercuArbreCouleurs } from '../ApercuArbreCouleurs'
import { HERPETO } from './fixtures/catalogueHerpeto'

const RAMP = ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b']

const noms = (testId: string) =>
  Array.from(screen.getByTestId(testId).querySelectorAll('[data-node-key]')).map((g) => g.getAttribute('data-node-key'))

/** Les props React posées sur un nœud du DOM : la seule façon de voir un gestionnaire absent. */
function propsReact(el: Element): Record<string, unknown> {
  const cle = Object.keys(el).find((k) => k.startsWith('__reactProps'))!
  return (el as unknown as Record<string, Record<string, unknown>>)[cle]
}

beforeEach(() => {
  loadCatalogueEspeces.mockReset()
})

describe('deux aperçus (AC2)', () => {
  it('tout l’arbre, et l’intérieur de l’ancre la plus riche par défaut', async () => {
    loadCatalogueEspeces.mockResolvedValue(HERPETO)
    render(<ApercuArbreCouleurs ramp={RAMP} reglages={REGLAGES_ARBRE_DEFAUT} />)

    await waitFor(() => expect(screen.getByTestId('apercu-arbre-tout')).toBeInTheDocument())
    expect(noms('apercu-arbre-tout')).toEqual(expect.arrayContaining(['classe:Amphibia', 'ordre:Squamata']))

    const liste = screen.getByLabelText('À l’intérieur de :') as HTMLSelectElement
    expect(liste.value).toBe('classe:Amphibia')
    expect(noms('apercu-arbre-groupe')).toEqual(expect.arrayContaining(['ordre:Anura', 'ordre:Urodela']))
    expect(noms('apercu-arbre-groupe')).not.toContain('ordre:Squamata')
  })

  it('la liste est alphabétique, rang affiché ; changer d’ancre ne change que le second aperçu', async () => {
    loadCatalogueEspeces.mockResolvedValue(HERPETO)
    render(<ApercuArbreCouleurs ramp={RAMP} reglages={REGLAGES_ARBRE_DEFAUT} />)
    const liste = (await screen.findByLabelText('À l’intérieur de :')) as HTMLSelectElement
    expect(within(liste).getAllByRole('option').map((o) => o.textContent)).toEqual(['Amphibiens · classe', 'Squamates · ordre'])

    const avant = screen.getByTestId('apercu-arbre-tout').innerHTML
    fireEvent.change(liste, { target: { value: 'ordre:Squamata' } })
    expect(noms('apercu-arbre-groupe')).toEqual(expect.arrayContaining(['famille:Lacertidae', 'famille:Colubridae']))
    expect(noms('apercu-arbre-groupe')).not.toContain('ordre:Anura')
    expect(screen.getByTestId('apercu-arbre-tout').innerHTML).toBe(avant)
  })
})

describe('inertes et accessibles (AC4)', () => {
  it('aucun gestionnaire sur les segments, `inert`, masqués, décrits par un texte voisin', async () => {
    loadCatalogueEspeces.mockResolvedValue(HERPETO)
    render(<ApercuArbreCouleurs ramp={RAMP} reglages={REGLAGES_ARBRE_DEFAUT} />)
    await screen.findByLabelText('À l’intérieur de :')

    for (const id of ['apercu-arbre-tout', 'apercu-arbre-groupe']) {
      const cadre = screen.getByTestId(id)
      expect(cadre).toHaveAttribute('inert')
      expect(cadre).toHaveAttribute('aria-hidden', 'true')
      const segments = cadre.querySelectorAll('[data-node-key]')
      expect(segments.length).toBeGreaterThan(0)
      for (const g of segments) {
        const p = propsReact(g)
        for (const evt of ['onClick', 'onDoubleClick', 'onMouseEnter', 'onMouseMove', 'onMouseLeave']) {
          expect(p[evt], `${id} ${g.getAttribute('data-node-key')} ${evt}`).toBeUndefined()
        }
      }
    }
    expect(screen.getByText(/Aperçu de l’arbre du vivant avec les couleurs en cours de réglage/)).toBeInTheDocument()
  })

  it('la liste des ancres est un contrôle natif étiqueté, hors de la zone inerte', async () => {
    loadCatalogueEspeces.mockResolvedValue(HERPETO)
    render(<ApercuArbreCouleurs ramp={RAMP} reglages={REGLAGES_ARBRE_DEFAUT} />)
    const liste = await screen.findByRole('combobox', { name: 'À l’intérieur de :' })
    expect(liste.tagName).toBe('SELECT')
    expect(liste.closest('[inert]')).toBeNull()
  })
})

describe('états et chargement unique (AC5)', () => {
  it('chargement, puis erreur sans bloquer l’écran', async () => {
    let rejeter: (e: Error) => void = () => {}
    loadCatalogueEspeces.mockReturnValue(new Promise((_, r) => (rejeter = r)))
    render(<ApercuArbreCouleurs ramp={RAMP} reglages={REGLAGES_ARBRE_DEFAUT} />)
    expect(screen.getByTestId('apercu-arbre-message')).toHaveTextContent('Chargement de l’aperçu…')
    rejeter(new Error('500'))
    await waitFor(() =>
      expect(screen.getByTestId('apercu-arbre-message')).toHaveTextContent(
        'L’aperçu n’a pas pu être chargé. Vos réglages s’enregistrent quand même.',
      ),
    )
  })

  it('catalogue vide : un message, aucun dessin', async () => {
    loadCatalogueEspeces.mockResolvedValue([])
    render(<ApercuArbreCouleurs ramp={RAMP} reglages={REGLAGES_ARBRE_DEFAUT} />)
    await waitFor(() =>
      expect(screen.getByTestId('apercu-arbre-message')).toHaveTextContent('Aucune espèce observée pour l’instant.'),
    )
    expect(screen.queryByTestId('apercu-arbre-tout')).toBeNull()
  })

  it('changer la rampe et les réglages ne relit pas le catalogue', async () => {
    loadCatalogueEspeces.mockResolvedValue(HERPETO)
    const { rerender } = render(<ApercuArbreCouleurs ramp={RAMP} reglages={REGLAGES_ARBRE_DEFAUT} />)
    await screen.findByLabelText('À l’intérieur de :')
    rerender(<ApercuArbreCouleurs ramp={[...RAMP].reverse()} reglages={{ ...REGLAGES_ARBRE_DEFAUT, mode: 'lignee', tirage: 3 }} />)
    rerender(<ApercuArbreCouleurs ramp={RAMP} reglages={{ ...REGLAGES_ARBRE_DEFAUT, tirage: 4 }} />)
    expect(loadCatalogueEspeces).toHaveBeenCalledTimes(1)
  })
})

describe('« Voir sur la page Espèces » (D4-7)', () => {
  it('absent hors bac à sable', async () => {
    loadCatalogueEspeces.mockResolvedValue(HERPETO)
    render(<ApercuArbreCouleurs ramp={RAMP} reglages={REGLAGES_ARBRE_DEFAUT} />)
    await screen.findByLabelText('À l’intérieur de :')
    expect(screen.queryByRole('button', { name: 'Voir sur la page Espèces' })).toBeNull()
  })

  it('ouvre l’onglet dans le clic et le passe à l’écran ; un blocage est dit', async () => {
    loadCatalogueEspeces.mockResolvedValue(HERPETO)
    const onglet = { opener: {} } as unknown as Window
    const open = vi.spyOn(window, 'open').mockReturnValueOnce(onglet).mockReturnValueOnce(null)
    const onVoir = vi.fn()
    render(<ApercuArbreCouleurs ramp={RAMP} reglages={REGLAGES_ARBRE_DEFAUT} onVoirSurLaPage={onVoir} />)
    const bouton = screen.getByRole('button', { name: 'Voir sur la page Espèces' })

    fireEvent.click(bouton)
    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(onVoir).toHaveBeenCalledWith(onglet)
    expect(onglet.opener).toBeNull()

    fireEvent.click(bouton)
    expect(onVoir).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('Le navigateur a bloqué l’ouverture de la page')
    open.mockRestore()
  })
})
