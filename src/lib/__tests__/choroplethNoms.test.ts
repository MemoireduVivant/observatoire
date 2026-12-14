// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les noms de la recherche du choroplèthe (story `backlog-noms-fr-2`, D2-2, D2-5) : la route rend
 * de la donnée latine, ce module la nomme. Un seul endroit traduit.
 */
import { describe, it, expect } from 'vitest'
import { libelleFiltreChoroplethe, ligneSuggestionChoroplethe } from '../choroplethNoms'
import { segmentsSurlignes } from '../surlignageRecherche'

const CITRON = 'Citron (Le), Limon (Le), Piéride du Nerprun (La)'

describe('ligneSuggestionChoroplethe : une ligne dit pourquoi elle est là', () => {
  it('« amphibiens » : la classe « Amphibiens », sous-ligne Amphibia (romain) · Chordés', () => {
    expect(ligneSuggestionChoroplethe('classe', { id: 'Amphibia', label: 'Amphibia', parent: 'Chordata' }, 'amphibiens')).toEqual({
      titre: 'Amphibiens',
      latin: { texte: 'Amphibia', italique: false },
      parent: 'Chordés',
      aussi: null,
    })
  })

  it('une espèce : le nom français en titre, le binôme en italique, la famille traduite si elle l’est', () => {
    expect(
      ligneSuggestionChoroplethe('espece', { id: 64169, label: 'Succinea putris', vern: 'Ambrette amphibie', parent: 'Succineidae' }, 'amphibi'),
    ).toEqual({ titre: 'Ambrette amphibie', latin: { texte: 'Succinea putris', italique: true }, parent: 'Succineidae', aussi: null })
    expect(ligneSuggestionChoroplethe('espece', { id: 1, label: 'Anas platyrhynchos', vern: 'Canard colvert', parent: 'Anatidae' }).parent).toBe('Anatidés')
  })

  it('trouvée par un nom secondaire : « aussi : Piéride du Nerprun » sous « Citron »', () => {
    const ligne = ligneSuggestionChoroplethe('espece', { id: 54417, label: 'Gonepteryx rhamni', vern: CITRON, parent: 'Pieridae' }, 'piéride du ner')
    expect(ligne.titre).toBe('Citron')
    expect(ligne.aussi).toBe('Piéride du Nerprun')
  })

  it('trouvée par le latin : pas de troisième étage (la sous-ligne porte le surlignage)', () => {
    const ligne = ligneSuggestionChoroplethe('espece', { id: 61281, label: 'Arvicola amphibius', vern: 'Campagnol fouisseur', parent: 'Cricetidae' }, 'amphibi')
    expect(ligne).toMatchObject({ titre: 'Campagnol fouisseur', aussi: null, latin: { texte: 'Arvicola amphibius', italique: true } })
  })

  it('sans nom français : le latin en titre, une fois, pas de latin en sous-ligne', () => {
    expect(ligneSuggestionChoroplethe('ordre', { id: 'Chelonii', label: 'Chelonii', parent: null })).toEqual({
      titre: 'Chelonii', latin: null, parent: null, aussi: null,
    })
    expect(ligneSuggestionChoroplethe('espece', { id: 9, label: 'Atheta fungi', vern: null, parent: 'Staphylinidae' }).titre).toBe('Atheta fungi')
  })

  it('un groupe INPN est déjà français : rendu tel quel', () => {
    expect(ligneSuggestionChoroplethe('groupe', { id: 'Oiseaux', label: 'Oiseaux' })).toEqual({ titre: 'Oiseaux', latin: null, parent: null, aussi: null })
  })
})

describe('libelleFiltreChoroplethe : le filtre posé s’affiche en français (D2-5)', () => {
  it('un supra se recalcule depuis son id : un lien ancien « Amphibia » s’affiche « Amphibiens »', () => {
    expect(libelleFiltreChoroplethe({ kind: 'supra', rang: 'classe', id: 'Amphibia', label: 'Amphibia' })).toBe('Amphibiens')
  })

  it('un supra sans nom français : son latin', () => {
    expect(libelleFiltreChoroplethe({ kind: 'supra', rang: 'ordre', id: 'Chelonii', label: 'Chelonii' })).toBe('Chelonii')
  })

  it('un groupe et une espèce gardent leur libellé (cosmétique, posé au choix)', () => {
    expect(libelleFiltreChoroplethe({ kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' })).toBe('Oiseaux')
    expect(libelleFiltreChoroplethe({ kind: 'espece', rang: 'espece', id: 54417, label: 'Citron' })).toBe('Citron')
  })
})

describe('segmentsSurlignes : la portion saisie, accents et casse indifférents', () => {
  it('surligne la portion d’origine, accents compris', () => {
    expect(segmentsSurlignes('Piéride du Nerprun', 'pieride du ner')).toEqual([
      { texte: 'Piéride du Ner', surligne: true },
      { texte: 'prun', surligne: false },
    ])
  })

  it('au milieu, et sans correspondance : un seul segment non surligné', () => {
    expect(segmentsSurlignes('Arvicola amphibius', 'AMPHIBI')).toEqual([
      { texte: 'Arvicola ', surligne: false },
      { texte: 'amphibi', surligne: true },
      { texte: 'us', surligne: false },
    ])
    expect(segmentsSurlignes('Citron', 'zzz')).toEqual([{ texte: 'Citron', surligne: false }])
    expect(segmentsSurlignes('Citron', '  ')).toEqual([{ texte: 'Citron', surligne: false }])
  })
})
