// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Store de l'étiquette tactile (story backlog-smartphone-10, T2, AC5, AC13).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useEtiquetteTactileStore, type Etiquette } from '../etiquetteTactileStore'

function etiquette(instance: string, valeur: string | number): Etiquette {
  return {
    cle: `${instance}|${valeur}`,
    instance,
    valeur,
    contenu: { color: '#111', label: String(valeur), value: 1, unit: 'obs' },
    action: null,
    voirFiltres: null,
    ancre: null,
  }
}

const etat = () => useEtiquetteTactileStore.getState()

describe('etiquetteTactileStore', () => {
  beforeEach(() => useEtiquetteTactileStore.setState({ ouverte: null }))

  it('ouvrir pose l\'étiquette', () => {
    etat().ouvrir(etiquette('a', 'Oiseaux'))
    expect(etat().ouverte?.cle).toBe('a|Oiseaux')
  })

  it('ouvrir la même clé ferme (P3-2)', () => {
    etat().ouvrir(etiquette('a', 'Oiseaux'))
    etat().ouvrir(etiquette('a', 'Oiseaux'))
    expect(etat().ouverte).toBeNull()
  })

  it('ouvrir une autre clé déplace l\'étiquette, du même graphique ou d\'un autre', () => {
    etat().ouvrir(etiquette('a', 'Oiseaux'))
    etat().ouvrir(etiquette('a', 'Insectes'))
    expect(etat().ouverte?.cle).toBe('a|Insectes')
    etat().ouvrir(etiquette('b', 5))
    expect(etat().ouverte?.cle).toBe('b|5')
  })

  it('fermer ferme ; fermerSi ne ferme que l\'étiquette de son instance', () => {
    etat().ouvrir(etiquette('a', 'Oiseaux'))
    etat().fermerSi('b')
    expect(etat().ouverte).not.toBeNull()
    etat().fermerSi('a')
    expect(etat().ouverte).toBeNull()
    etat().ouvrir(etiquette('a', 'Oiseaux'))
    etat().fermer()
    expect(etat().ouverte).toBeNull()
  })

  it('fermer sans étiquette ne notifie personne', () => {
    let appels = 0
    const desabonner = useEtiquetteTactileStore.subscribe(() => { appels++ })
    etat().fermer()
    etat().fermerSi('a')
    desabonner()
    expect(appels).toBe(0)
  })
})
