// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau pur de `admin_config['zones_affichees']` (story `backlog-zones-vides-1-reglage`, AC1) :
 * repli au statu quo `observees` sur toute valeur absente ou illisible, assainisseur re-posté.
 */
import { describe, it, expect } from 'vitest'
import {
  ZONES_AFFICHEES_DEFAUT,
  ZONES_AFFICHEES_MODES,
  TYPES_AVEC_ZONES_VIDES,
  phraseZoneSansObservation,
  resolveZonesAffichees,
  sanitizeStoredZonesAffichees,
  typeAvecZonesVides,
} from '@/lib/zonesAffichees'

describe('resolveZonesAffichees', () => {
  it('absente : statu quo, les zones observées seules', () => {
    expect(resolveZonesAffichees(null)).toEqual({ mode: 'observees' })
    expect(resolveZonesAffichees(undefined)).toEqual({ mode: 'observees' })
    expect(ZONES_AFFICHEES_DEFAUT).toEqual({ mode: 'observees' })
  })

  it('les deux modes connus se lisent tels quels', () => {
    expect(resolveZonesAffichees({ mode: 'referentiel' })).toEqual({ mode: 'referentiel' })
    expect(resolveZonesAffichees({ mode: 'observees' })).toEqual({ mode: 'observees' })
  })

  it('mode inconnu ou illisible : statu quo', () => {
    expect(resolveZonesAffichees({ mode: 'tout' })).toEqual({ mode: 'observees' })
    expect(resolveZonesAffichees({ mode: 3 })).toEqual({ mode: 'observees' })
    expect(resolveZonesAffichees({})).toEqual({ mode: 'observees' })
    expect(resolveZonesAffichees('referentiel')).toEqual({ mode: 'observees' })
    expect(resolveZonesAffichees(['referentiel'])).toEqual({ mode: 'observees' })
  })

  it('le mode `departements` du cadrage du 2026-10-07, retiré le 2026-10-17, se lit au statu quo', () => {
    // Décision du 2026-10-17 : le bornage par un territoire est celui de l'emprise et
    // du seuil (`seuil_emprise`). Une valeur `departements` posée en psql ne borne rien.
    expect(resolveZonesAffichees({ mode: 'departements', departements: ['80'] })).toEqual({ mode: 'observees' })
    expect(resolveZonesAffichees({ mode: 'departements', departements: [] })).toEqual({ mode: 'observees' })
  })

  it('un membre inconnu est ignoré, le mode reste lu', () => {
    expect(resolveZonesAffichees({ mode: 'referentiel', departements: ['80'] })).toEqual({ mode: 'referentiel' })
  })

  it('rend une copie, jamais le défaut partagé', () => {
    const r = resolveZonesAffichees(null)
    expect(r).not.toBe(ZONES_AFFICHEES_DEFAUT)
  })

  it('deux modes exactement', () => {
    expect([...ZONES_AFFICHEES_MODES]).toEqual(['observees', 'referentiel'])
  })
})

describe('sanitizeStoredZonesAffichees (ce que l’écran re-poste)', () => {
  it('préserve l’absence', () => {
    expect(sanitizeStoredZonesAffichees(null)).toEqual({})
    expect(sanitizeStoredZonesAffichees({})).toEqual({})
  })

  it('garde un mode lisible, écarte un mode que le schéma refuserait', () => {
    expect(sanitizeStoredZonesAffichees({ mode: 'referentiel' })).toEqual({ mode: 'referentiel' })
    expect(sanitizeStoredZonesAffichees({ mode: 'departements', departements: ['80'] })).toEqual({})
  })

  it('écarte un membre inconnu (le schéma est strict)', () => {
    expect(sanitizeStoredZonesAffichees({ mode: 'observees', autre: 1 })).toEqual({ mode: 'observees' })
  })
})

describe('les types aux zones vides montrables (story backlog-zones-vides-3-autres-types)', () => {
  it('les sept types historiques, mailles comprises', () => {
    expect([...TYPES_AVEC_ZONES_VIDES]).toEqual(['com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles'])
  })

  it('un type générique (grille fine, département) n’en est pas : ses contours ne sont pas précalculés', () => {
    expect(typeAvecZonesVides('m5')).toBe(false)
    expect(typeAvecZonesVides('dep')).toBe(false)
  })
})

describe('phraseZoneSansObservation (AC1, AC8 de la story 2 avec le libellé du type)', () => {
  it.each([
    ['com', 'Warluzel', 'Aucune observation à Warluzel dans cette base'],
    ['znieff', 'MARAIS DE RABUAIS', 'Aucune observation dans la ZNIEFF « MARAIS DE RABUAIS » pour cette base'],
    ['ens', 'Bois de Vau', 'Aucune observation dans l’espace naturel sensible « Bois de Vau » pour cette base'],
    ['pnr', 'PNR Vexin français', 'Aucune observation dans le parc naturel régional « PNR Vexin français » pour cette base'],
    ['rnn', 'Marais d’Isle', 'Aucune observation dans la réserve naturelle nationale « Marais d’Isle » pour cette base'],
    ['epci', 'CC du Nogentais', 'Aucune observation dans l’intercommunalité « CC du Nogentais » pour cette base'],
    ['mailles', 'E033N699', 'Aucune observation dans la maille « E033N699 » pour cette base'],
  ])('%s', (type, nom, attendu) => {
    expect(phraseZoneSansObservation(type, nom)).toBe(attendu)
  })

  it('un type sans phrase propre : « la zone »', () => {
    expect(phraseZoneSansObservation('m5', 'E01N02')).toBe('Aucune observation dans la zone « E01N02 » pour cette base')
  })
})
