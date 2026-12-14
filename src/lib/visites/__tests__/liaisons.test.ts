// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-1-moteur` (D1-10, D1-13) : liaisons d'instance et stockage dégradé.
 */
import { describe, it, expect } from 'vitest'
import { resoudreChemin, resoudreParcours } from '../liaisons'
import { ecrireProgression, lireProgression, noterVisiteFaite, vueSansVisite } from '../amorce'
import type { Parcours } from '../types'

describe('visites · liaisons (D1-10)', () => {
  const L = { especeFilRouge: '61714', page: 'territoires' }

  it('remplace les liaisons', () => {
    expect(resoudreChemin('/espece/{{especeFilRouge}}/', L)).toBe('/espece/61714/')
    expect(resoudreChemin('/{{ page }}/', L)).toBe('/territoires/')
    expect(resoudreChemin('/especes/', L)).toBe('/especes/')
  })

  it('une liaison absente ou vide : null', () => {
    expect(resoudreChemin('/espece/{{absente}}/', L)).toBeNull()
    expect(resoudreChemin('/espece/{{vide}}/', { vide: '' })).toBeNull()
    // Un nom hérité d'Object n'est pas une liaison.
    expect(resoudreChemin('/{{constructor}}/', L)).toBeNull()
  })

  it('⛔ un chemin qui sort du site : null (il finirait dans un en-tête Location)', () => {
    expect(resoudreChemin('//ailleurs.example/', L)).toBeNull()
    expect(resoudreChemin('/{{x}}', { x: '/ailleurs.example' })).toBeNull()
    expect(resoudreChemin('https://ailleurs.example/', L)).toBeNull()
    expect(resoudreChemin('/a\\b', L)).toBeNull()
  })

  it('resoudreParcours : départ, attente route et siPasse résolus ; une seule liaison manquante le rend non proposé', () => {
    const p: Parcours = {
      id: 'p',
      titre: 'P',
      dureeMin: 1,
      depart: '/{{page}}/',
      etapes: [
        {
          id: 'a',
          forme: 'bulle',
          ancre: 'visite-test-1',
          action: 'x',
          attente: { type: 'route', chemin: '/espece/{{especeFilRouge}}/' },
          siPasse: { aller: '/espece/{{especeFilRouge}}/' },
        },
      ],
    }
    const r = resoudreParcours(p, L)
    expect(r?.depart).toBe('/territoires/')
    expect(r?.etapes[0]).toMatchObject({
      attente: { chemin: '/espece/61714/' },
      siPasse: { aller: '/espece/61714/' },
    })
    expect(resoudreParcours(p, { page: 'territoires' })).toBeNull()
  })

  // Story `backlog-visites-5-v1-pnr` (D5-1, D5-4, D5-6) : la clé d'une ancre, la reprise d'un
  // « Passer » et l'adresse d'un bouton de carte passent aussi par les liaisons.
  it('resoudreParcours : clés d’ancre résolues (bulle, attente, ancrePetit), reprendreA gardé', () => {
    const p: Parcours = {
      id: 'p',
      titre: 'P',
      dureeMin: 1,
      depart: '/{{page}}/',
      etapes: [
        {
          id: 'a',
          forme: 'bulle',
          ancre: 'territoire.patrimoniale-fiche',
          cle: '{{especeFilRouge}}',
          action: 'x',
          attente: { type: 'clic', ancre: 'accueil.type-option', cle: '{{type}}' },
          ancrePetit: { ancre: 'accueil.zone-fiche', cle: '{{zone}}' },
          siPasse: { aller: '/{{page}}/', reprendreA: 'c' },
        },
      ],
    }
    const r = resoudreParcours(p, { ...L, type: 'pnr', zone: 'PNR_X' })
    expect(r?.etapes[0]).toEqual({
      ...p.etapes[0],
      cle: '61714',
      attente: { type: 'clic', ancre: 'accueil.type-option', cle: 'pnr' },
      ancrePetit: { ancre: 'accueil.zone-fiche', cle: 'PNR_X' },
      siPasse: { aller: '/territoires/', reprendreA: 'c' },
    })
    // Une clé sans sa liaison : le parcours n'est pas proposé, jamais une ancre `{{zone}}` cherchée en vain.
    expect(resoudreParcours(p, { ...L, type: 'pnr' })).toBeNull()
  })

  it('resoudreParcours : l’adresse d’un bouton de carte, interne ou sortante, est résolue', () => {
    const p: Parcours = {
      id: 'p',
      titre: 'P',
      dureeMin: 1,
      depart: '/{{page}}/',
      etapes: [
        {
          id: 'fin',
          forme: 'carte',
          variante: 'recompense',
          titre: 'Fin',
          corps: 'Fin.',
          boutons: [
            { libelle: 'Suite', href: '{{suite}}' },
            { libelle: 'Fixe', href: 'https://example.org/', nouvelOnglet: true },
            { libelle: 'Plus tard', href: '' },
            { libelle: 'Quitter', action: 'quitter' },
          ],
        },
      ],
    }
    const r = resoudreParcours(p, { ...L, suite: 'https://autre.example/visite/x/' })
    expect(r?.etapes[0]).toMatchObject({
      boutons: [
        { libelle: 'Suite', href: 'https://autre.example/visite/x/' },
        { libelle: 'Fixe', href: 'https://example.org/', nouvelOnglet: true },
        { libelle: 'Plus tard', href: '' },
        { libelle: 'Quitter', action: 'quitter' },
      ],
    })
    expect(resoudreParcours(p, L)).toBeNull()
    // Une liaison qui mènerait à un `javascript:` n'est pas une adresse de carte.
    expect(resoudreParcours(p, { ...L, suite: 'javascript:alert(1)' })).toBeNull()
  })
})

describe('visites · liaisons du préchargement (backlog-visites-13, retours du 2026-10-30)', () => {
  const avec = (code: string): Parcours => ({
    id: 'p',
    titre: 'P',
    dureeMin: 1,
    depart: '/territoires/',
    etapes: [
      {
        id: 'a',
        forme: 'bulle',
        action: 'Regardez.',
        attente: { type: 'jaiVu' },
        precharger: { type: 'territoire', typeZone: '{{typeVitrine}}', code },
      },
    ],
  })

  it('le type de zone et le code sont résolus', () => {
    const r = resoudreParcours(avec('{{territoireVitrine}}'), { typeVitrine: 'pnr', territoireVitrine: 'PNR_X' })
    expect(r?.etapes[0]).toMatchObject({ precharger: { type: 'territoire', typeZone: 'pnr', code: 'PNR_X' } })
  })

  it('une liaison manquante rend le parcours non proposé, jamais un préchargement faux', () => {
    expect(resoudreParcours(avec('{{absente}}'), { typeVitrine: 'pnr' })).toBeNull()
  })
})

describe('visites · stockage dégradé (D1-13)', () => {
  const qui_leve = () => {
    throw new Error('SecurityError')
  }

  it('un stockage qui lève ne fait jamais tomber la visite', () => {
    expect(lireProgression(qui_leve)).toBeNull()
    expect(() => ecrireProgression(qui_leve, { parcours: 'p', etape: 0, demarreeLe: '' })).not.toThrow()
    expect(() => noterVisiteFaite(qui_leve, 'p')).not.toThrow()
  })

  it('une progression malformée est ignorée', () => {
    const s = (v: string) => () => ({ getItem: () => v }) as unknown as Storage
    expect(lireProgression(s(JSON.stringify({ parcours: '../x', etape: 0 })))).toBeNull()
    expect(lireProgression(s(JSON.stringify({ parcours: 'p', etape: -1 })))).toBeNull()
    expect(lireProgression(s(JSON.stringify({ parcours: 'p', etape: 1 })))).toEqual({ parcours: 'p', etape: 1, demarreeLe: '' })
  })

  it('vueSansVisite : lock, présentation, preview', () => {
    expect(vueSansVisite('')).toBe(false)
    expect(vueSansVisite('?stats=a,b')).toBe(false)
    expect(vueSansVisite('?lock=1')).toBe(true)
    expect(vueSansVisite('?lock=0')).toBe(false)
    expect(vueSansVisite('?view=present')).toBe(true)
    expect(vueSansVisite('?preview=xyz')).toBe(true)
  })
})
