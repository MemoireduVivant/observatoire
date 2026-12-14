// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-4-accordeon-sections` : le store de l'accordéon (D4-3, AC4).
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { fragmentSectionOuverte, useAccordeonStore } from '@/store/accordeonStore'

const etat = () => useAccordeonStore.getState()

beforeEach(() => {
  useAccordeonStore.setState({ actif: false, ouverte: null, montees: new Set(), uneALaFois: true, toutMonter: false, exports: 0 })
})

describe('accordeonStore', () => {
  it('ouvrir pose la section et l’ajoute aux montées, sans muter l’ensemble précédent', () => {
    const avant = etat().montees
    etat().ouvrir('sec-aaaaaa')
    expect(etat().ouverte).toBe('sec-aaaaaa')
    expect([...etat().montees]).toEqual(['sec-aaaaaa'])
    expect(avant.size).toBe(0)
    etat().ouvrir('sec-bbbbbb')
    expect([...etat().montees]).toEqual(['sec-aaaaaa', 'sec-bbbbbb'])
  })

  it('rouvrir une section déjà montée garde le même ensemble', () => {
    etat().ouvrir('sec-aaaaaa')
    const montees = etat().montees
    etat().ouvrir('sec-aaaaaa')
    expect(etat().montees).toBe(montees)
  })

  it('initialiser ouvre, remet l’interrupteur sur « Une à la fois », garde montées les sections encore présentes', () => {
    etat().ouvrir('sec-aaaaaa')
    etat().ouvrir('sec-bbbbbb')
    etat().basculerInterrupteur()
    expect(etat().uneALaFois).toBe(false)
    etat().initialiser('sec-cccccc', ['sec-aaaaaa', 'sec-cccccc'])
    expect(etat().ouverte).toBe('sec-cccccc')
    expect([...etat().montees].sort()).toEqual(['sec-aaaaaa', 'sec-cccccc'])
    expect(etat().uneALaFois).toBe(true)
  })

  it('marquerMontees retient les sections rendues en « Toutes »', () => {
    etat().marquerMontees(['sec-aaaaaa', 'sec-bbbbbb'])
    const montees = etat().montees
    expect([...montees]).toEqual(['sec-aaaaaa', 'sec-bbbbbb'])
    etat().marquerMontees(['sec-aaaaaa'])
    expect(etat().montees).toBe(montees)
  })

  it('monterTout et relacher, compteur : la fin du premier export ne relâche pas le second', () => {
    etat().monterTout()
    etat().monterTout()
    etat().relacher()
    expect(etat().toutMonter).toBe(true)
    etat().relacher()
    expect(etat().toutMonter).toBe(false)
    etat().relacher()
    expect(etat().exports).toBe(0)
  })

  it('le fragment de partage : seulement accordéon actif et section ouverte', () => {
    expect(fragmentSectionOuverte()).toBe('')
    etat().ouvrir('sec-aaaaaa')
    expect(fragmentSectionOuverte()).toBe('')
    etat().publier(true)
    expect(fragmentSectionOuverte()).toBe('#sec-aaaaaa')
    etat().publier(false)
    expect(fragmentSectionOuverte()).toBe('')
  })
})
