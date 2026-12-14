// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-7` : le noyau de la sous-partie « Couleurs fixées » de l'écran
 * Couleurs. Ligne par épingle (couleur rendue, orpheline) et avertissement de ressemblance entre
 * ancres sœurs (D7-3, D7-4, D7-5).
 */
import { describe, it, expect } from 'vitest'
import { buildTreeSource } from '@/components/especes/treeSourceAdapter'
import { computeAggregates } from '@/lib/especes/buildTaxoTree'
import { arbreDeSource } from '@/lib/especes/arbreFiltre'
import { listerAncres } from '@/lib/especes/listerAncres'
import { REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from '@/lib/especes/reglagesArbre'
import { couleursFixees, SEUIL_RESSEMBLANCE } from '@/lib/especes/couleursFixees'
import { deltaEOk, hexToOklch, oklchToHex } from '@/utils/oklch'
import { espece } from '@/app/admin/couleurs/__tests__/fixtures/catalogueHerpeto'

const RAMP = ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b']

/** Trois classes sœurs sous Chordata (cd_ref 31, 32, 33), et un ordre sans classe. */
function catalogue() {
  const lignes = [
    espece(1, { classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae' }),
    espece(2, { classe: 'Amphibia', ordre: 'Urodela', famille: 'Salamandridae' }),
    espece(3, { classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae' }),
    espece(4, { classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae' }),
  ]
  const cdClasse: Record<string, number> = { Amphibia: 31, Aves: 32, Mammalia: 33 }
  return lignes.map((l) => ({ ...l, cd_ref_classe: l.classe ? cdClasse[l.classe] : null }))
}

function arbre() {
  const r = arbreDeSource(buildTreeSource(catalogue()))
  if (r) computeAggregates(r)
  return r
}

const avec = (epingles: Array<[number, string]>): ReglagesArbre => ({ ...REGLAGES_ARBRE_DEFAUT, epingles: new Map(epingles) })

describe('couleursFixees : une ligne par épingle, dans l’ordre stocké', () => {
  it('la couleur rendue garde la teinte choisie, l’orpheline n’a ni ancre ni couleur rendue', () => {
    const a = arbre()
    const ancres = listerAncres(a)
    const epingles = [
      { cd_ref: 999999, couleur: '#aa3300' },
      { cd_ref: 31, couleur: '#2f9e44' },
    ]
    const { lignes } = couleursFixees(a, ancres, RAMP, avec([[999999, '#aa3300'], [31, '#2f9e44']]), epingles)
    expect(lignes.map((l) => l.cdRef)).toEqual([999999, 31])
    expect(lignes[0]).toMatchObject({ ancre: null, rendue: null, couleur: '#aa3300' })
    expect(lignes[1].ancre?.cle).toBe('classe:Amphibia')
    const choisie = hexToOklch('#2f9e44')
    const rendue = hexToOklch(lignes[1].rendue!)
    expect(Math.abs(rendue.h - choisie.h)).toBeLessThan(2)
  })

  it('arbre absent (en chargement) : aucune ligne n’est déclarée orpheline', () => {
    const { lignes } = couleursFixees(null, null, RAMP, avec([[31, '#2f9e44']]), [{ cd_ref: 31, couleur: '#2f9e44' }])
    expect(lignes).toEqual([{ cdRef: 31, couleur: '#2f9e44', ancre: undefined, rendue: null }])
  })
})

describe('couleursFixees : ressemblance entre sœurs (D7-5)', () => {
  it('deux sœurs rendues presque pareilles : une paire, nommée une seule fois', () => {
    const a = arbre()
    const ancres = listerAncres(a)
    const epingles = [
      { cd_ref: 31, couleur: '#2f9e44' },
      { cd_ref: 32, couleur: '#2f9e45' },
    ]
    const { ressemblances, lignes } = couleursFixees(a, ancres, RAMP, avec([[31, '#2f9e44'], [32, '#2f9e45']]), epingles)
    const [x, y] = [hexToOklch(lignes[0].rendue!), hexToOklch(lignes[1].rendue!)]
    expect(deltaEOk(x, y)).toBeLessThan(SEUIL_RESSEMBLANCE)
    expect(ressemblances.map(([p, q]) => [p.cle, q.cle])).toEqual([['classe:Amphibia', 'classe:Aves']])
  })

  it('aucune épingle proche d’une sœur : aucun avertissement', () => {
    const a = arbre()
    const ancres = listerAncres(a)
    const { ressemblances } = couleursFixees(a, ancres, RAMP, avec([[31, '#2f9e44']]), [{ cd_ref: 31, couleur: '#2f9e44' }])
    expect(ressemblances).toEqual([])
  })

  it('une épingle proche d’une sœur LIBRE est signalée aussi', () => {
    const a = arbre()
    const ancres = listerAncres(a)
    // Aves reste libre ; on cherche une épingle d'Amphibia que la bande de clarté ramène sur elle.
    const aves = hexToOklch(couleursFixees(a, ancres, RAMP, REGLAGES_ARBRE_DEFAUT, []).rendues.get('classe:Aves')!)
    const proche = Array.from({ length: 101 }, (_, i) => oklchToHex(i / 100, aves.c, aves.h)).find((hex) => {
      const r = couleursFixees(a, ancres, RAMP, avec([[31, hex]]), [{ cd_ref: 31, couleur: hex }])
      return deltaEOk(hexToOklch(r.lignes[0].rendue!), aves) < SEUIL_RESSEMBLANCE
    })
    expect(proche).toBeDefined()
    const { ressemblances } = couleursFixees(a, ancres, RAMP, avec([[31, proche!]]), [{ cd_ref: 31, couleur: proche! }])
    expect(ressemblances.map(([p, q]) => [p.cle, q.cle])).toEqual([['classe:Amphibia', 'classe:Aves']])
  })

  it('deux ancres qui ne sont pas sœurs ne sont jamais comparées', () => {
    // Amphibia sous Chordata, Insecta sous Arthropoda : même couleur fixée, aucun avertissement.
    const lignes = [
      { ...espece(1, { classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae' }), cd_ref_classe: 31 },
      { ...espece(5, { classe: 'Insecta', ordre: 'Odonata', famille: 'Aeshnidae' }), phylum: 'Arthropoda', cd_ref_classe: 41 },
    ]
    const a = arbreDeSource(buildTreeSource(lignes))!
    computeAggregates(a)
    const ancres = listerAncres(a)
    const r = couleursFixees(a, ancres, RAMP, avec([[31, '#2f9e44'], [41, '#2f9e44']]), [
      { cd_ref: 31, couleur: '#2f9e44' },
      { cd_ref: 41, couleur: '#2f9e44' },
    ])
    expect(r.lignes.every((l) => l.ancre)).toBe(true)
    expect(r.ressemblances).toEqual([])
  })

  it('herpéto : un ordre sans classe est le frère des classes de son embranchement', () => {
    const lignes = [
      { ...espece(1, { classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae' }), cd_ref_classe: 31 },
      { ...espece(4, { ordre: 'Squamata', famille: 'Lacertidae' }), cd_ref_ordre: 51 },
    ]
    const a = arbreDeSource(buildTreeSource(lignes))!
    computeAggregates(a)
    const ancres = listerAncres(a)
    const r = couleursFixees(a, ancres, RAMP, avec([[31, '#2f9e44'], [51, '#2f9e44']]), [
      { cd_ref: 31, couleur: '#2f9e44' },
      { cd_ref: 51, couleur: '#2f9e44' },
    ])
    expect(r.ressemblances.map(([p, q]) => [p.nom, q.nom])).toEqual([['Amphibia', 'Squamata']])
  })
})
