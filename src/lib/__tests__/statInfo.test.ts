// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { getStatInfoOverrides } from '@/lib/statInfo'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
})

describe('getStatInfoOverrides — indexation par (world, stat_key) (story 19-15, AC10)', () => {
  it('range chaque ligne dans la slice de son monde', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { world: 'territoire', stat_key: 'phenologie', abscisse: 'Mois', ordonnee: null, methode: null, interet: null },
        { world: 'fiche', stat_key: 'phenologie', abscisse: null, ordonnee: null, methode: 'Texte fiche', interet: null },
        { world: 'territoire', stat_key: 'groupes', abscisse: null, ordonnee: null, methode: 'Méthode terr', interet: null },
      ],
    } as never)

    const result = await getStatInfoOverrides()

    expect(result.territoire['phenologie']).toEqual({ abscisse: 'Mois' })
    expect(result.fiche['phenologie']).toEqual({ methode: 'Texte fiche' })
    expect(result.territoire['groupes']).toEqual({ methode: 'Méthode terr' })
    // Isolation : la clé promue `phenologie` ne collisionne PAS entre les deux mondes.
    expect(result.fiche['groupes']).toBeUndefined()
  })

  it('exclut les lignes sans aucun champ non-nul', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ world: 'territoire', stat_key: 'groupes', abscisse: null, ordonnee: null, methode: null, interet: null }],
    } as never)

    const result = await getStatInfoOverrides()
    expect(result.territoire['groupes']).toBeUndefined()
  })

  it('une valeur world inattendue retombe sur territoire (défense en profondeur)', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ world: 'autre', stat_key: 'groupes', abscisse: null, ordonnee: null, methode: 'M', interet: null }],
    } as never)

    const result = await getStatInfoOverrides()
    expect(result.territoire['groupes']).toEqual({ methode: 'M' })
  })

  it('erreur DB (table/colonne absente) ⇒ slices vides des deux mondes (fallback gracieux)', async () => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('relation does not exist'), { code: '42P01' }))

    const result = await getStatInfoOverrides()
    expect(result).toEqual({ territoire: {}, fiche: {} })
  })
})
