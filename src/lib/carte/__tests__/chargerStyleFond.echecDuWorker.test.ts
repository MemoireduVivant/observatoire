// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'échec du worker de MapLibre n'est pas un style distant illisible : le chargeur de fond le laisse
 * passer, sans basculer sur le style embarqué (qui dépend lui aussi du worker) ni le marquer comme
 * repris. La carte peut alors dire qu'elle n'a pas pu se charger. Erreurs de tuile et de style :
 * comportement d'avant.
 */
import { describe, expect, it, vi } from 'vitest'
import { chargerStyleFond, erreurDeFondReprise } from '../chargerStyleFond'

/** Une carte factice : enregistre les `setStyle` et rejoue les écouteurs `error`. */
function carteFactice() {
  const ecouteurs = new Set<(e: unknown) => void>()
  const styles: unknown[] = []
  return {
    styles,
    setStyle: vi.fn((style: unknown) => { styles.push(style) }),
    on: vi.fn((type: string, f: (e: unknown) => void) => { if (type === 'error') ecouteurs.add(f) }),
    off: vi.fn((type: string, f: (e: unknown) => void) => { if (type === 'error') ecouteurs.delete(f) }),
    erreur: (e: unknown) => [...ecouteurs].forEach((f) => f(e)),
  }
}

const echecDuWorker = () => ({ type: 'error', error: new Error('Worker failed to load. Check that the worker URL is correct.') })

describe('chargerStyleFond et l’échec du worker', () => {
  it('l’échec du worker : aucun repli sur le style embarqué, aucune marque de reprise', () => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, 'positron', {}, '')
    const e = echecDuWorker()

    carte.erreur(e)

    expect(carte.styles).toHaveLength(1)
    expect(erreurDeFondReprise(e)).toBe(false)
  })

  it('après l’échec du worker, un style distant illisible est encore repris', () => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, 'positron', {}, '')
    carte.erreur(echecDuWorker())
    const style = { type: 'error', error: new Error('Failed to fetch') }

    carte.erreur(style)

    expect(carte.styles).toHaveLength(2)
    expect(erreurDeFondReprise(style)).toBe(true)
  })

  it('comportement d’avant : une erreur de tuile passe, un style illisible est repris et marqué', () => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, 'positron', {}, '')
    const tuile = { type: 'error', error: new Error('404'), sourceId: 'openmaptiles' }
    carte.erreur(tuile)
    expect(carte.styles).toHaveLength(1)
    expect(erreurDeFondReprise(tuile)).toBe(false)

    const style = { type: 'error', error: new Error('Failed to fetch') }
    carte.erreur(style)
    expect(carte.styles).toHaveLength(2)
    expect(erreurDeFondReprise(style)).toBe(true)
  })
})
