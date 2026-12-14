// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-zones-taxons-sans-espece` : la règle unique du second chiffre d'une zone,
 * « esp. » ou « taxon(s) ». Une ligne par scénario de la matrice I/O de la story.
 */
import { describe, it, expect } from 'vitest'
import { libelleCompteEspeces } from '../compteZone'

describe('libelleCompteEspeces', () => {
  it('zone ordinaire : le compte d’espèces, même si `nb_taxons` traînait', () => {
    expect(libelleCompteEspeces({ nb_obs: 55, nb_esp: 8 })).toEqual({ valeur: 8, unite: 'esp.' })
    expect(libelleCompteEspeces({ nb_obs: 55, nb_esp: 8, nb_taxons: 12 })).toEqual({ valeur: 8, unite: 'esp.' })
  })

  it('zone au genre seul : « 1 taxon », au singulier', () => {
    expect(libelleCompteEspeces({ nb_obs: 1, nb_esp: 0, nb_taxons: 1 })).toEqual({ valeur: 1, unite: 'taxon' })
  })

  it('plusieurs taxons supra : « 3 taxons », au pluriel', () => {
    expect(libelleCompteEspeces({ nb_obs: 4, nb_esp: 0, nb_taxons: 3 })).toEqual({ valeur: 3, unite: 'taxons' })
  })

  it('zone vide du référentiel : « 0 esp. », inchangé', () => {
    expect(libelleCompteEspeces({ nb_obs: 0, nb_esp: 0 })).toEqual({ valeur: 0, unite: 'esp.' })
    expect(libelleCompteEspeces({ nb_obs: 0, nb_esp: 0, nb_taxons: 2 })).toEqual({ valeur: 0, unite: 'esp.' })
  })

  it('complément absent (requête en échec) ou nul : « 0 esp. » comme avant', () => {
    expect(libelleCompteEspeces({ nb_obs: 1, nb_esp: 0 })).toEqual({ valeur: 0, unite: 'esp.' })
    expect(libelleCompteEspeces({ nb_obs: 1, nb_esp: 0, nb_taxons: 0 })).toEqual({ valeur: 0, unite: 'esp.' })
  })

  it('comptes en chaîne (pilote `pg`) : comparés par valeur', () => {
    expect(libelleCompteEspeces({ nb_obs: '4', nb_esp: '0', nb_taxons: '3' })).toEqual({ valeur: 3, unite: 'taxons' })
    expect(libelleCompteEspeces({ nb_obs: '55', nb_esp: '8' })).toEqual({ valeur: 8, unite: 'esp.' })
  })
})
