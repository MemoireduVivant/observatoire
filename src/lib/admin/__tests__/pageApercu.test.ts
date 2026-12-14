// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-15-reglages-affichage-admin` (AC10) : la page qu'ouvre un lien « Voir
 * l’effet… » de la carte « Affichage des sections ». Fonction pure, testée sur des réponses
 * simulées, replis compris.
 */
import { describe, it, expect } from 'vitest'
import { avecPreview } from '@/lib/previewLien'
import { ACCUEIL_APERCU, pagesApercuEspeces, pageApercuTerritoire } from '../pageApercu'

const commune = (insee: string, nb_obs: number) => ({ insee, nb_obs })
const espece = (cd_ref: number, nb_obs: number, cd_ref_famille: number | null) => ({ cd_ref, nb_obs, cd_ref_famille })

describe('Territoires : la commune la plus observée', () => {
  it('la commune qui compte le plus d’observations, quel que soit l’ordre de la réponse', () => {
    expect(pageApercuTerritoire([commune('80001', 12), commune('80021', 40), commune('80003', 7)], true)).toBe('/territoire/com/80021')
  })

  it('type commune non activé : l’accueil', () => {
    expect(pageApercuTerritoire([commune('80021', 40)], false)).toBe('/territoires')
  })

  it('lecture échouée ou vide : l’accueil', () => {
    expect(pageApercuTerritoire(null, true)).toBe('/territoires')
    expect(pageApercuTerritoire([], true)).toBe('/territoires')
  })

  it('un code commune illisible n’est jamais mis dans un chemin', () => {
    expect(pageApercuTerritoire([commune('../admin', 99)], true)).toBe('/territoires')
  })
})

describe('Espèces : la fiche espèce la plus observée et la fiche de sa famille', () => {
  it('une lecture sert les deux liens', () => {
    const catalogue = [espece(2, 10, 300), espece(5, 80, 186), espece(7, 3, null)]
    expect(pagesApercuEspeces(catalogue)).toEqual({ espece: '/espece/5', taxon: '/taxon/famille/186' })
  })

  it('`cd_ref_famille` nul : on descend le classement', () => {
    const catalogue = [espece(2, 10, 300), espece(5, 80, null), espece(7, 30, 412)]
    expect(pagesApercuEspeces(catalogue)).toEqual({ espece: '/espece/5', taxon: '/taxon/famille/412' })
  })

  it('aucune famille connue : l’accueil Espèces pour la fiche taxon seulement', () => {
    expect(pagesApercuEspeces([espece(5, 80, null)])).toEqual({ espece: '/espece/5', taxon: '/especes' })
  })

  it('lecture échouée ou vide : l’accueil Espèces pour les deux', () => {
    expect(pagesApercuEspeces(null)).toEqual({ espece: '/especes', taxon: '/especes' })
    expect(pagesApercuEspeces([])).toEqual({ espece: '/especes', taxon: '/especes' })
  })
})

describe('AC17 : aucun lien vers `/admin` ni absolu', () => {
  it('chaque chemin rendu est interne et accepté par `avecPreview`', () => {
    const chemins = [
      pageApercuTerritoire([commune('80021', 40)], true),
      ...Object.values(pagesApercuEspeces([espece(5, 80, 186)])),
      ...Object.values(ACCUEIL_APERCU),
    ]
    for (const chemin of chemins) {
      expect(chemin.startsWith('/')).toBe(true)
      expect(chemin.startsWith('//')).toBe(false)
      expect(chemin.startsWith('/admin')).toBe(false)
      expect(avecPreview(chemin, 'X')).not.toBe(chemin)
    }
  })
})
