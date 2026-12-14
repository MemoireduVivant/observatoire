// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le nom d'une espèce sous surcharge éditoriale, et la recherche qui trouve un nom secondaire
 * (story `backlog-noms-fr-1`, D1-6 et D1-8).
 *
 * Contrat d'août maintenu : aucun nom TaxRef ne disparaît. Sous surcharge, le premier segment
 * TaxRef rejoint les secondaires, et le nom surchargé n'y figure pas deux fois.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/nomsFr/nomsFr.genere', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/nomsFr/nomsFr.genere')>()
  return { ...reel, SURCHARGES_ESPECES_FR: { 10502: 'Lucane cerf-volant', 777: 'Nom éditorial' } }
})

import { nomFrancaisEspece, nomsVernaculairesSecondaires, segmentCorrespondant } from '../nomVernaculaire'

const LUCANE = 'Cerf-volant (mâle), Biche (femelle), Lucane, Lucane cerf-volant'
const CITRON = 'Citron (Le), Limon (Le), Piéride du Nerprun (La)'

describe('nomFrancaisEspece', () => {
  it('la surcharge l’emporte sur le premier segment TaxRef', () => {
    expect(nomFrancaisEspece(10502, LUCANE)).toBe('Lucane cerf-volant')
  })

  it('sans surcharge : le premier segment, article retiré', () => {
    expect(nomFrancaisEspece(54417, CITRON)).toBe('Citron')
  })

  it('sans cd_ref : le premier segment ; sans nom : null (l’appelant retombe sur le latin)', () => {
    expect(nomFrancaisEspece(null, CITRON)).toBe('Citron')
    expect(nomFrancaisEspece(undefined, null)).toBeNull()
    expect(nomFrancaisEspece(1, '')).toBeNull()
  })

  it('une surcharge vaut même quand TaxRef n’a aucun nom', () => {
    expect(nomFrancaisEspece(777, null)).toBe('Nom éditorial')
  })
})

describe('nomsVernaculairesSecondaires sous surcharge', () => {
  it('Lucanus cervus : « Cerf-volant (mâle) » rejoint les secondaires, le nom surchargé n’y est pas', () => {
    expect(nomsVernaculairesSecondaires(LUCANE, 10502)).toEqual(['Cerf-volant (mâle)', 'Biche (femelle)', 'Lucane'])
  })

  it('sans cd_ref, ou sans surcharge : segments 2..N, comme avant', () => {
    expect(nomsVernaculairesSecondaires(LUCANE)).toEqual(['Biche (femelle)', 'Lucane', 'Lucane cerf-volant'])
    expect(nomsVernaculairesSecondaires(CITRON, 54417)).toEqual(['Limon', 'Piéride du Nerprun'])
  })

  it('aucun nom TaxRef ne disparaît : principal + secondaires couvrent tous les segments', () => {
    const tous = [nomFrancaisEspece(10502, LUCANE), ...nomsVernaculairesSecondaires(LUCANE, 10502)]
    for (const nom of ['Cerf-volant (mâle)', 'Biche (femelle)', 'Lucane', 'Lucane cerf-volant']) {
      expect(tous).toContain(nom)
    }
  })
})

describe('segmentCorrespondant : le nom secondaire trouvé par la saisie (« aussi : X », D-N6)', () => {
  it('« piéride du ner » trouve « Piéride du Nerprun » sous « Citron », accents et casse indifférents', () => {
    expect(segmentCorrespondant(CITRON, 'piéride du ner', 54417, 'Gonepteryx rhamni')).toBe('Piéride du Nerprun')
    expect(segmentCorrespondant(CITRON, 'PIERIDE', 54417, 'Gonepteryx rhamni')).toBe('Piéride du Nerprun')
  })

  it('une saisie qui touche le principal ou le latin ne rend rien', () => {
    expect(segmentCorrespondant(CITRON, 'citr', 54417, 'Gonepteryx rhamni')).toBeNull()
    expect(segmentCorrespondant(CITRON, 'rhamni', 54417, 'Gonepteryx rhamni')).toBeNull()
  })

  it('sous surcharge, le premier segment TaxRef devient un secondaire trouvable', () => {
    expect(segmentCorrespondant(LUCANE, 'cerf-volant (m', 10502, 'Lucanus cervus')).toBe('Cerf-volant (mâle)')
    // « lucane » touche le principal surchargé : pas de troisième étage.
    expect(segmentCorrespondant(LUCANE, 'lucane', 10502, 'Lucanus cervus')).toBeNull()
  })

  it('saisie vide, ou aucun nom : null', () => {
    expect(segmentCorrespondant(CITRON, '  ', 54417)).toBeNull()
    expect(segmentCorrespondant(null, 'citron')).toBeNull()
  })
})
