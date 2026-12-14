// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les tables de largeurs en O(1) (story `backlog-sommaire-11a`, AC6, R6-9) : un cache exact des
 * règles qu'elles remplacent, d'identité stable au niveau du module.
 */
import { describe, expect, it } from 'vitest'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LARGEURS_TERRITOIRE, largeurTerritoire } from '@/lib/statsRegistry/largeurs'
import { FICHE_VISU_REGISTRY, ficheStatWidth } from '@/lib/fiches/registry'
import { LARGEURS_FICHE, largeurFiche } from '@/lib/fiches/largeurs'

const TEMOINS_INCONNUS = ['', 'cleInconnue', 'fiche.statutLr', 'sec-abcdef']

describe('LARGEURS_TERRITOIRE', () => {
  it('rend exactement STATS_REGISTRY.find(…)?.width, clé par clé, inconnues comprises', () => {
    for (const cle of [...STATS_REGISTRY.map((s) => s.key as string), ...TEMOINS_INCONNUS]) {
      expect(largeurTerritoire(cle), cle).toBe(STATS_REGISTRY.find((s) => s.key === cle)?.width)
    }
  })

  it('une table construite une fois : même référence à chaque import', async () => {
    const { LARGEURS_TERRITOIRE: encore } = await import('@/lib/statsRegistry/largeurs')
    expect(encore).toBe(LARGEURS_TERRITOIRE)
  })
})

describe('LARGEURS_FICHE', () => {
  it('rend exactement ficheStatWidth, clé par clé, inconnues comprises', () => {
    const cles = [...FICHE_VISU_REGISTRY.map((e) => e.key), ...STATS_REGISTRY.map((s) => s.key as string), ...TEMOINS_INCONNUS]
    for (const cle of cles) expect(largeurFiche(cle), cle).toBe(ficheStatWidth(cle))
  })

  it('une table construite une fois : même référence à chaque import', async () => {
    const { LARGEURS_FICHE: encore } = await import('@/lib/fiches/largeurs')
    expect(encore).toBe(LARGEURS_FICHE)
  })
})
