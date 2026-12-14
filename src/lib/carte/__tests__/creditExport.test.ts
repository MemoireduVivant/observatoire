// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-credits-3 (AC1, AC2, AC3) : le texte de crédit d'un export de carte.
 */
import { describe, expect, it } from 'vitest'
import { CREDITS_CATALOGUE, creditsDuFond, formaterCreditExport, formaterCreditsTexte } from '../creditsCarte'

describe('formaterCreditExport : une seule source, le formateur texte (AC1)', () => {
  it('un fond sans OpenStreetMap rend exactement formaterCreditsTexte(creditsDuFond(...))', () => {
    expect(formaterCreditExport('ign', {})).toBe(formaterCreditsTexte(creditsDuFond('ign', {})))
    expect(formaterCreditExport('ign', {})).toBe('© IGN, Plan IGN 2026 | Licence Ouverte 2.0')
  })

  it('la mention des contours suit le crédit du fond', () => {
    expect(formaterCreditExport('ign', {}, 'Contours : magOSM (ODbL)')).toBe(
      '© IGN, Plan IGN 2026 | Licence Ouverte 2.0 | Contours : magOSM (ODbL)',
    )
  })

  it('mention des contours absente ou blanche : rien ne suit, jamais une puce suivie de rien', () => {
    expect(formaterCreditExport('ign', {}, '   ')).toBe('© IGN, Plan IGN 2026 | Licence Ouverte 2.0')
    expect(formaterCreditExport('ign', {}, undefined)).toBe('© IGN, Plan IGN 2026 | Licence Ouverte 2.0')
  })

  it('fond inconnu sans mention : chaîne vide, aucun crédit inventé', () => {
    expect(formaterCreditExport('inconnu', {})).toBe('')
  })

  it('fond inconnu avec mention : la mention seule', () => {
    expect(formaterCreditExport('inconnu', {}, 'Contours : IGN')).toBe('Contours : IGN')
  })
})

describe('formaterCreditExport : le fond réellement capturé (AC2)', () => {
  it.each(Object.keys(CREDITS_CATALOGUE))('fond du catalogue %s : chaque mention du catalogue figure', (cle) => {
    const texte = formaterCreditExport(cle, {})
    for (const { label } of CREDITS_CATALOGUE[cle]) expect(texte).toContain(label)
  })

  it('fond custom : ses propres crédits, jamais son nom', () => {
    const config = {
      custom: [
        {
          key: 'topo',
          label: 'Fond topo maison',
          url: 'https://tuiles.exemple.org/{z}/{x}/{y}.png',
          credits: [{ label: '© Exemple SA' }],
        },
      ],
    }
    expect(formaterCreditExport('topo', config)).toBe('© Exemple SA')
  })
})

describe('formaterCreditExport : l’URL OpenStreetMap imprimée en clair (AC3)', () => {
  it('fond MapTiler : openstreetmap.org/copyright figure dans le texte', () => {
    expect(formaterCreditExport('outdoor-v2', {})).toBe(
      '© MapTiler | © OpenStreetMap contributors (openstreetmap.org/copyright)',
    )
  })

  // `osm-standard` a quitté le catalogue (backlog-fonds-libres-4) : Positron porte le même crédit OSM.
  it('fond Positron : l’URL figure', () => {
    expect(formaterCreditExport('positron', {})).toContain('openstreetmap.org/copyright')
  })

  it('fond custom dont un crédit pointe vers la page de copyright OSM : l’URL figure aussi', () => {
    const config = {
      custom: [
        {
          key: 'otm',
          credits: [
            { label: '© OpenStreetMap-Mitwirkende', href: 'https://www.openstreetmap.org/copyright' },
            { label: '© OpenTopoMap (CC-BY-SA)', href: 'https://opentopomap.org/' },
          ],
        },
      ],
    }
    expect(formaterCreditExport('otm', config)).toBe(
      '© OpenStreetMap-Mitwirkende (openstreetmap.org/copyright) | © OpenTopoMap (CC-BY-SA)',
    )
  })

  it('les autres liens ne sont pas imprimés (le texte reste court)', () => {
    expect(formaterCreditExport('outdoor-v2', {})).not.toContain('maptiler.com')
    expect(formaterCreditExport('ign', {})).not.toContain('etalab')
  })

  it('un hôte qui imite OpenStreetMap n’est pas pris pour lui', () => {
    const config = {
      custom: [{ key: 'faux', credits: [{ label: '© Faux', href: 'https://openstreetmap.org.exemple.com/copyright' }] }],
    }
    expect(formaterCreditExport('faux', config)).toBe('© Faux')
  })
})
