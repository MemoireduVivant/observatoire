// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `<StatInfoBox>` — cadre info PARTAGÉ extrait des 2 call-sites territoire `ZoneDashboards`
 * (story 19-16, AC1/AC2/AC7). Verrouille :
 *  - le rendu Méthode/Intérêt/axes selon `info` ;
 *  - `info === null` ⇒ rien rendu (pas de box vide, AC7) ;
 *  - la PARITÉ de libellé des 2 call-sites (`methodLabel` défaut « Méthode de calcul » = box chart ;
 *    override « Méthode » = box carte) ⇒ refactor STRICTEMENT neutre côté territoire (AC3) ;
 *  - le toggle au clic (D1) : clic n'importe où sur la box ⇒ `onClose`.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import StatInfoBox from '../StatInfoBox'
import type { StatInfo } from '@/lib/statsRegistry'

const INFO_SANS_AXES: StatInfo = {
  method: 'On compte les observations par mois.',
  insight: "Révèle la phénologie de l'espèce.",
}

const INFO_AVEC_AXES: StatInfo = {
  axes: { x: 'Mois', y: "Nombre d'observations" },
  method: 'Agrégation mensuelle.',
  insight: 'Saisonnalité des contacts.',
}

describe('StatInfoBox — story 19-16', () => {
  it('AC2 : rend titre + Méthode + Intérêt (libellé défaut « Méthode de calcul », box chart)', () => {
    render(<StatInfoBox info={INFO_SANS_AXES} title="Phénologie" onClose={() => {}} />)
    expect(screen.getByRole('heading', { level: 4, name: 'Phénologie' })).toBeInTheDocument()
    expect(screen.getByText('Méthode de calcul')).toBeInTheDocument()
    expect(screen.getByText('On compte les observations par mois.')).toBeInTheDocument()
    expect(screen.getByText('Intérêt')).toBeInTheDocument()
    expect(screen.getByText("Révèle la phénologie de l'espèce.")).toBeInTheDocument()
  })

  it('AC3 : `methodLabel="Méthode"` préserve le libellé historique de la box carte', () => {
    render(<StatInfoBox info={INFO_SANS_AXES} title="Carte des observations" onClose={() => {}} methodLabel="Méthode" />)
    expect(screen.getByText('Méthode')).toBeInTheDocument()
    expect(screen.queryByText('Méthode de calcul')).not.toBeInTheDocument()
  })

  it('AC2 : rend le bloc axes (Abscisse/Ordonnée) quand `info.axes` présent', () => {
    render(<StatInfoBox info={INFO_AVEC_AXES} title="Phénologie" onClose={() => {}} />)
    expect(screen.getByText('Abscisse')).toBeInTheDocument()
    expect(screen.getByText('Mois')).toBeInTheDocument()
    expect(screen.getByText('Ordonnée')).toBeInTheDocument()
    expect(screen.getByText("Nombre d'observations")).toBeInTheDocument()
  })

  it('AC2 : pas de bloc axes quand `info.axes` absent (parité box carte/cartePointages)', () => {
    render(<StatInfoBox info={INFO_SANS_AXES} title="Carte des observations" onClose={() => {}} />)
    expect(screen.queryByText('Abscisse')).not.toBeInTheDocument()
    expect(screen.queryByText('Ordonnée')).not.toBeInTheDocument()
  })

  it('AC7 : `info === null` ⇒ rien rendu (pas de box vide)', () => {
    const { container } = render(<StatInfoBox info={null} title="Phénologie" onClose={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('D1 : clic sur la box ⇒ `onClose` (toggle au clic)', () => {
    const onClose = vi.fn()
    render(<StatInfoBox info={INFO_SANS_AXES} title="Phénologie" onClose={onClose} />)
    fireEvent.click(screen.getByText('On compte les observations par mois.'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("réparation a11y — la croix a un nom accessible (« Fermer ») et déclenche onClose SANS dépendre du bubbling", () => {
    const onClose = vi.fn()
    render(<StatInfoBox info={INFO_SANS_AXES} title="Phénologie" onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalled()
  })
})
