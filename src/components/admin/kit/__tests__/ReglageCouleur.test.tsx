// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-20 (gabarit du lot 20, 18, 19) : le composant commun de réglage d'une couleur
 * d'interface. Sélecteur, champ hex, « Rétablir la couleur par défaut » qui RETIRE le champ (jamais
 * une valeur par défaut écrite en base), sans aperçu propre.
 */
import React, { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ReglageCouleur } from '../ReglageCouleur'

const DEFAUT = '#6b7280'

function monter(valeur: string | undefined = undefined, extra: Partial<React.ComponentProps<typeof ReglageCouleur>> = {}) {
  const onChange = vi.fn()
  const onRetablir = vi.fn()
  render(
    <ReglageCouleur
      libelle="Statistiques non affichées"
      valeur={valeur}
      defaut={DEFAUT}
      onChange={onChange}
      onRetablir={onRetablir}
      {...extra}
    />,
  )
  return { onChange, onRetablir }
}

const selecteur = () => screen.getByLabelText('Statistiques non affichées : sélecteur') as HTMLInputElement
const hex = () => screen.getByLabelText('Statistiques non affichées : code hexadécimal') as HTMLInputElement
const retablir = () => screen.getByRole('button', { name: 'Rétablir la couleur par défaut' })

describe('ReglageCouleur', () => {
  it('champ absent : le sélecteur et le champ hex montrent le défaut, « Rétablir » est inactif', () => {
    monter()
    expect(selecteur().value).toBe(DEFAUT)
    expect(hex().value).toBe(DEFAUT)
    expect(retablir()).toBeDisabled()
  })

  it('champ posé : la valeur est montrée, « Rétablir » est actif', () => {
    monter('#374151')
    expect(selecteur().value).toBe('#374151')
    expect(hex().value).toBe('#374151')
    expect(retablir()).not.toBeDisabled()
  })

  it('le sélecteur écrit la couleur choisie', () => {
    const { onChange } = monter()
    fireEvent.change(selecteur(), { target: { value: '#112233' } })
    expect(onChange).toHaveBeenCalledWith('#112233')
  })

  it('le champ hex n’écrit qu’un hex à 6 chiffres, normalisé en minuscules', () => {
    const { onChange } = monter()
    fireEvent.change(hex(), { target: { value: '#12' } })
    fireEvent.change(hex(), { target: { value: 'gris' } })
    fireEvent.change(hex(), { target: { value: '#abc' } })
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.change(hex(), { target: { value: '#AABBCC' } })
    expect(onChange).toHaveBeenCalledWith('#aabbcc')
  })

  it('une saisie incomplète reste dans le champ, et un départ du champ rend la valeur en vigueur', () => {
    monter('#374151')
    fireEvent.change(hex(), { target: { value: '#12' } })
    expect(hex().value).toBe('#12')
    expect(hex()).toHaveAttribute('aria-invalid', 'true')
    fireEvent.blur(hex())
    expect(hex().value).toBe('#374151')
    expect(hex()).not.toHaveAttribute('aria-invalid')
  })

  it('« Rétablir » appelle onRetablir, jamais onChange avec le défaut', () => {
    const { onChange, onRetablir } = monter('#374151')
    fireEvent.click(retablir())
    expect(onRetablir).toHaveBeenCalledOnce()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('le champ hex suit une valeur changée de l’extérieur (« Rétablir », sélecteur)', () => {
    function Hote() {
      const [v, setV] = useState<string | undefined>('#374151')
      return <ReglageCouleur libelle="Statistiques non affichées" valeur={v} defaut={DEFAUT} onChange={setV} onRetablir={() => setV(undefined)} />
    }
    render(<Hote />)
    fireEvent.change(selecteur(), { target: { value: '#112233' } })
    expect(hex().value).toBe('#112233')
    fireEvent.click(retablir())
    expect(hex().value).toBe(DEFAUT)
    expect(selecteur().value).toBe(DEFAUT)
  })

  it('rend la note qu’on lui passe à côté du réglage (avertissement de la story)', () => {
    monter('#9ca3af', { note: <p>Libellé peu lisible</p> })
    expect(screen.getByText('Libellé peu lisible')).toBeDefined()
  })
})
