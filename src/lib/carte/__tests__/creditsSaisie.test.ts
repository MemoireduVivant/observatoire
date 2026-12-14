// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-credits-2 (AC6, AC7) : ce que l'écran Cartes exige d'une saisie de crédits.
 */
import { describe, expect, it } from 'vitest'
import { blocageCreditsFonds, creditsAjoutables, fondSansCredit } from '../creditsSaisie'

const OSM = { label: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' }
const fond = { key: 'custom-1', name: 'OpenTopoMap', url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png' }

describe('creditsAjoutables : le formulaire « Ajouter un fond »', () => {
  it('rend les crédits rognés, sans les lignes laissées vides', () => {
    expect(creditsAjoutables([{ label: '  OSM ', href: ' https://www.openstreetmap.org/copyright ' }, { label: '', href: '' }])).toEqual([
      { label: 'OSM', href: 'https://www.openstreetmap.org/copyright' },
    ])
  })

  it('un lien vide n’est pas posé', () => {
    expect(creditsAjoutables([{ label: 'SRTM', href: '   ' }])).toEqual([{ label: 'SRTM' }])
  })

  it('null sans aucune mention : le bouton d’ajout reste inactif', () => {
    expect(creditsAjoutables([{ label: '', href: '' }])).toBeNull()
    expect(creditsAjoutables([])).toBeNull()
  })

  it('null si une ligne est invalide : lien non https, ou lien sans mention', () => {
    expect(creditsAjoutables([{ label: 'OSM', href: 'http://osm.org' }])).toBeNull()
    expect(creditsAjoutables([OSM, { label: '', href: 'https://x.org' }])).toBeNull()
  })
})

describe('fondSansCredit : l’avertissement non bloquant (AC7)', () => {
  it('vrai sans crédit, ou sans crédit valide', () => {
    expect(fondSansCredit(fond)).toBe(true)
    expect(fondSansCredit({ ...fond, credits: [] })).toBe(true)
    expect(fondSansCredit({ ...fond, credits: [{ label: '  ' }] })).toBe(true)
    expect(fondSansCredit({ ...fond, credits: [OSM] })).toBe(false)
  })
})

describe('blocageCreditsFonds : ce qui empêche d’enregistrer', () => {
  it('un fond existant sans crédit, inchangé, ne bloque pas (AC7)', () => {
    expect(blocageCreditsFonds([fond], [fond])).toBeNull()
  })

  it('un fond dont l’URL change exige au moins une mention (AC6)', () => {
    const modifie = { ...fond, url: 'https://autre.example/{z}/{x}/{y}.png' }
    expect(blocageCreditsFonds([fond], [modifie])).toMatch(/OpenTopoMap/)
    expect(blocageCreditsFonds([fond], [{ ...modifie, credits: [OSM] }])).toBeNull()
  })

  it('un fond neuf exige au moins une mention', () => {
    expect(blocageCreditsFonds([], [fond])).toMatch(/OpenTopoMap/)
    expect(blocageCreditsFonds(undefined, [{ ...fond, credits: [OSM] }])).toBeNull()
  })

  it('une mention vidée ou un lien non https bloque, même sur un fond inchangé', () => {
    expect(blocageCreditsFonds([fond], [{ ...fond, credits: [OSM, { label: '' }] }])).toMatch(/OpenTopoMap/)
    expect(blocageCreditsFonds([fond], [{ ...fond, credits: [{ label: 'OSM', href: 'http://osm.org' }] }])).toMatch(/OpenTopoMap/)
  })

  it('le message n’emploie pas de tiret séparateur', () => {
    const message = blocageCreditsFonds([], [fond]) ?? ''
    expect(message).not.toMatch(/[—–]/)
  })
})
