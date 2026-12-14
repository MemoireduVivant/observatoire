// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-10-etape-resultat` (D10-2 à D10-4) : les signaux `pret` lus par la visite,
 * et leur liaison.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useAppStore } from '@/store/useAppStore'
import { abonnerCartePeinte, lireCartePeinte, reinitialiserCartePeinte, signalerCartePeinte } from '@/lib/cartePeinte'
import { sourceDuSignal, territoireCharge } from '../signauxPret'
import { resoudreParcours } from '../liaisons'
import type { Parcours } from '../types'

const ETAT_INITIAL = useAppStore.getState()
const ctx = () => ({ store: useAppStore, cartePeinte: { lire: lireCartePeinte, abonner: abonnerCartePeinte } })

beforeEach(() => {
  useAppStore.setState(ETAT_INITIAL, true)
  reinitialiserCartePeinte()
})

describe('visites · signal territoire-charge (D10-3)', () => {
  it('faux pendant le chargement, vrai une fois les espèces arrivées ; un filtre posé ne le change pas', () => {
    const s = sourceDuSignal({ type: 'territoire-charge' }, ctx())
    expect(s.lire()).toBe(false)
    const rappel = vi.fn()
    const desabonner = s.abonner(rappel)
    useAppStore.setState({ communeDataLoading: false, speciesData: new Map() })
    expect(rappel).toHaveBeenCalled()
    expect(s.lire()).toBe(true)
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 5, source: 'test' })
    expect(territoireCharge(useAppStore.getState())).toBe(true)
    desabonner()
  })
})

describe('visites · signal carte-peinte (D10-4)', () => {
  it('vrai seulement pour le type de zone attendu', () => {
    const s = sourceDuSignal({ type: 'carte-peinte', typeZone: 'pnr' }, ctx())
    const rappel = vi.fn()
    s.abonner(rappel)
    signalerCartePeinte('com')
    expect(s.lire()).toBe(false)
    signalerCartePeinte('pnr')
    expect(s.lire()).toBe(true)
    expect(rappel).toHaveBeenCalledTimes(2)
  })

  it('le type de zone se résout sur les liaisons ; une liaison manquante rend le parcours non proposé', () => {
    const p: Parcours = {
      id: 'p',
      titre: 'P',
      dureeMin: 1,
      depart: '/territoires/',
      etapes: [
        { id: 'a', forme: 'bulle', action: 'Regardez.', attente: { type: 'jaiVu' }, pret: { type: 'carte-peinte', typeZone: '{{typeZone}}' } },
      ],
    }
    expect(resoudreParcours(p, { typeZone: 'pnr' })?.etapes[0]).toMatchObject({ pret: { type: 'carte-peinte', typeZone: 'pnr' } })
    expect(resoudreParcours(p, {})).toBeNull()
  })
})

describe('visites · signal filtre-client (backlog-visites-13, D13-6)', () => {
  it('toujours vrai : le filtre se calcule au rendu suivant, les deux images d’attendrePeint suffisent', () => {
    const s = sourceDuSignal({ type: 'filtre-client' }, ctx())
    expect(s.lire()).toBe(true)
    const desabonner = s.abonner(vi.fn())
    expect(typeof desabonner).toBe('function')
    desabonner()
  })
})
