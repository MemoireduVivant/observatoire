// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-14a` (AC10, AC11) : les réglages inconnus d'un monde, nommés pour l'admin.
 * Les chemins viennent du résolveur lui-même, jamais écrits à la main.
 */
import { describe, it, expect } from 'vitest'
import { catalogueDuMonde, resolveLayoutConfig } from '@/lib/layoutConfig'
import { enumerer, listeInconnus, nommerInconnus } from '../layoutInconnus'

const E = catalogueDuMonde('espece')
const HISTORIQUE = { stats_config: undefined, visu_config: undefined }

function inconnusDe(stored: unknown) {
  return resolveLayoutConfig('espece', stored, HISTORIQUE).inconnus
}

describe('nommerInconnus', () => {
  const stored = {
    version: 1,
    mondes: {
      espece: {
        carrousel: true,
        blocs: [
          { type: 'stat', cle: E[0], epingle: true },
          { type: 'galerie' },
          {
            type: 'section',
            id: 'sec-aaaaaa',
            titre: 'Faune',
            icone: 'Bird',
            style: { couleur: 'accent', motif: 'raye' },
            blocs: [{ type: 'stat', cle: E[1] }, { type: 'frise' }],
          },
        ],
        presentation: { disposition: 'mosaique', densite: 'forte', sommaire: { repli: true } },
      },
    },
  }

  it('nomme en clair chaque inconnu calculable, en relisant la valeur stockée', () => {
    const n = nommerInconnus(inconnusDe(stored), stored, (cle) => (cle === E[0] ? 'Chiffres clés' : undefined))
    expect(n.enClair).toEqual([
      'le champ « carrousel » du rangement',
      'le champ « epingle » du graphique « Chiffres clés »',
      'un bloc de type « galerie » hors section',
      'le champ « icone » de la section « Faune »',
      'le style « motif » de la section « Faune »',
      'un bloc de type « frise » dans la section « Faune »',
      'le réglage d’affichage « densite »',
      'la disposition « mosaique »',
      'le réglage « repli » du sommaire',
    ])
    expect(n.nonNommes).toBe(0)
    // Les chemins bruts, tous, pour « Détail technique ».
    expect(n.chemins).toEqual(inconnusDe(stored))
  })

  it('une version inconnue ne se nomme jamais en clair : chemin brut seulement', () => {
    const v2 = { version: 2, mondes: {} }
    const n = nommerInconnus(inconnusDe(v2), v2)
    expect(n).toEqual({ enClair: [], nonNommes: 1, chemins: ['version'] })
    expect(listeInconnus(n)).toBe('')
  })

  it('un graphique sans libellé se nomme par sa clé ; une section sans titre lisible le dit', () => {
    const s = { version: 1, mondes: { espece: { blocs: [{ type: 'stat', cle: E[0], x: 1 }] } } }
    expect(nommerInconnus(inconnusDe(s), s).enClair).toEqual([`le champ « x » du graphique « ${E[0]} »`])
    expect(nommerInconnus(['mondes.espece.blocs[0].x'], { version: 1, mondes: { espece: { blocs: [{ type: 'section', titre: 3 }] } } }).enClair).toEqual([
      'le champ « x » d’une section sans titre',
    ])
  })
})

describe('listeInconnus et enumerer', () => {
  it('accorde la liste et renvoie au détail technique ce qui ne se nomme pas', () => {
    expect(enumerer(['a'])).toBe('a')
    expect(enumerer(['a', 'b', 'c'])).toBe('a, b et c')
    expect(listeInconnus({ enClair: ['la disposition « mosaique »'], nonNommes: 1, chemins: [] })).toBe(
      'la disposition « mosaique » et d’autres réglages, nommés dans le détail technique',
    )
  })
})
