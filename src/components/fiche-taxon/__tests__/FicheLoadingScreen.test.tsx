// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `<FicheLoadingScreen>` — écran de chargement bloquant unifié des fiches.
 *
 * Rôle du fichier : VERROU de non-régression de l'extraction du loader inline
 * historique de `TerritoirePageClient` vers un composant partagé (territoire +
 * espèce + taxon supra). Le snapshot fige le markup à l'octet : si quelqu'un
 * altère la carte/le spinner/la typo, le diff saute. Les assertions ciblées
 * documentent le contrat (titre figé, sous-titre porté par l'appelant).
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FicheLoadingScreen } from '../FicheLoadingScreen'

describe('FicheLoadingScreen — markup unifié', () => {
  it('rend le titre figé « Chargement des données... »', () => {
    render(<FicheLoadingScreen subtitle="Commune : Abbeville" />)
    expect(screen.getByText('Chargement des données...')).toBeTruthy()
  })

  it('rend la roue par `<Spinner>`, colorée par le jeton `--color-spinner` (story backlog-admin-18)', () => {
    const { container } = render(<FicheLoadingScreen subtitle="Commune : Abbeville" />)
    const roue = container.querySelector('.animate-spin.border-spinner')
    expect(roue).not.toBeNull()
    expect(roue?.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelector('[class*="amber"]')).toBeNull()
  })

  it('rend le sous-titre déjà formaté dans le paragraphe data-label-unified', () => {
    const { container } = render(<FicheLoadingScreen subtitle="Espèce : Pie bavarde" />)
    const p = container.querySelector('p.data-label-unified')
    expect(p?.textContent).toBe('Espèce : Pie bavarde')
  })

  it('sans sous-titre : le paragraphe existe quand même et contient une espace insécable (AC3)', () => {
    const { container } = render(<FicheLoadingScreen />)
    const p = container.querySelector('p.data-label-unified')
    expect(p).not.toBeNull()
    expect(p?.textContent).toBe('\u00a0')
  })

  it('même structure DOM avec ou sans sous-titre : seul le texte du paragraphe diffère (AC3)', () => {
    const normalise = (html: string) => html.replace(/(<p[^>]*>)[^<]*(<\/p>)/, '$1X$2')
    const avec = render(<FicheLoadingScreen subtitle="Embranchement : Cordés" />).container.innerHTML
    const sans = render(<FicheLoadingScreen />).container.innerHTML
    expect(normalise(sans)).toBe(normalise(avec))
    expect(sans).not.toBe(avec)
  })

  it('la racine annonce l\'attente : role="status", SANS aria-busy qui la rendrait muette (AC5, revue 2026-09-30)', () => {
    const { container } = render(<FicheLoadingScreen />)
    const racine = container.firstElementChild
    expect(racine?.getAttribute('role')).toBe('status')
    expect(racine?.hasAttribute('aria-busy')).toBe(false)
  })

  it('sous-titre vide ou blanc : la ligne reste réservée (espace insécable)', () => {
    for (const vide of ['', '   ']) {
      const { container } = render(<FicheLoadingScreen subtitle={vide} />)
      expect(container.querySelector('p.data-label-unified')?.textContent).toBe('\u00a0')
    }
  })

  it('la carte a une largeur FIXE : un nom long ne l\'élargit pas entre A/B et C', () => {
    const { container } = render(<FicheLoadingScreen />)
    const carte = container.querySelector('.modern-card')
    expect(carte?.className).toMatch(/\bw-full\b/)
    expect(carte?.className).toMatch(/\bmax-w-md\b/)
  })

  it('verrou snapshot du markup (extraction à l\'octet du loader territoire)', () => {
    const { container } = render(
      <FicheLoadingScreen subtitle="Parc naturel régional : PNR Baie de Somme Picardie Maritime" />,
    )
    expect(container.firstChild).toMatchSnapshot()
  })
})
