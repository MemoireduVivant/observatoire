// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Carte « Zones sans observation » (story `backlog-zones-vides-1-reglage`, AC4) : deux modes posés
 * dans le brouillon, avertissement sans contour de territoire, renvoi au seuil avec un contour.
 */
import React, { useState } from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ZONES_AFFICHEES_DEFAUT, type ZonesAffichees } from '@/lib/zonesAffichees'
import { ZonesSansObservationCard } from '../ZonesSansObservationCard'

function Hote({
  initial = { ...ZONES_AFFICHEES_DEFAUT },
  emprisePubliee = false,
  sansEffet = false,
}: {
  initial?: ZonesAffichees
  emprisePubliee?: boolean
  sansEffet?: boolean
}) {
  const [valeur, setValeur] = useState<ZonesAffichees>(initial)
  return (
    <>
      <ZonesSansObservationCard
        valeur={valeur}
        modifier={(f) => setValeur(f)}
        emprisePubliee={emprisePubliee}
        sansEffet={sansEffet}
      />
      <output data-testid="valeur">{JSON.stringify(valeur)}</output>
    </>
  )
}
const valeurCourante = () => JSON.parse(screen.getByTestId('valeur').textContent!) as ZonesAffichees

describe('ZonesSansObservationCard', () => {
  it('nomme ce que voit le visiteur, et coche le statu quo par défaut', () => {
    render(<Hote />)
    expect(screen.getByRole('heading', { name: 'Zones sans observation' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: /Montrer seulement les zones observées/ })).toHaveProperty('checked', true)
    expect(screen.getByRole('radio', { name: /Montrer aussi les zones sans observation/ })).toHaveProperty('checked', false)
  })

  it('pose et relit les deux modes dans le brouillon', () => {
    render(<Hote />)
    fireEvent.click(screen.getByRole('radio', { name: /Montrer aussi les zones sans observation/ }))
    expect(valeurCourante()).toEqual({ mode: 'referentiel' })
    expect(screen.getByRole('radio', { name: /Montrer aussi les zones sans observation/ })).toHaveProperty('checked', true)
    fireEvent.click(screen.getByRole('radio', { name: /Montrer seulement les zones observées/ }))
    expect(valeurCourante()).toEqual({ mode: 'observees' })
  })

  it('sans contour de territoire, le mode référentiel avertit que tout le référentiel sera montré', () => {
    render(<Hote initial={{ mode: 'referentiel' }} />)
    expect(screen.getByText(/toutes les zones du référentiel seront montrées, y compris hors de votre territoire/)).toBeTruthy()
  })

  it('sans contour, rien n’avertit au statu quo', () => {
    render(<Hote />)
    expect(screen.queryByText(/y compris hors de votre territoire/)).toBeNull()
  })

  it('avec un contour de territoire, renvoie au réglage des zones montrées autour du territoire', () => {
    render(<Hote initial={{ mode: 'referentiel' }} emprisePubliee />)
    expect(screen.queryByText(/y compris hors de votre territoire/)).toBeNull()
    expect(screen.getByText(/« Zones montrées autour du territoire »/)).toBeTruthy()
  })

  it('sans effet sur cet observatoire : le dit, et grise le choix', () => {
    render(<Hote sansEffet />)
    expect(screen.getByText(/Ce réglage n’a pas d’effet sur cet observatoire/)).toBeTruthy()
    // Le `fieldset` désactivé désactive ses champs sans poser leur propriété `disabled`.
    expect(screen.getByRole('radio', { name: /Montrer aussi les zones sans observation/ }).matches(':disabled')).toBe(true)
  })
})
