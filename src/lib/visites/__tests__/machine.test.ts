// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-1-moteur` (D1-3, AC3) : la machine d'étapes, pure.
 */
import { describe, it, expect } from 'vitest'
import { ETAT_INITIAL, etapeCourante, transition, type EtatVisite } from '../machine'
import type { Parcours } from '../types'

const PARCOURS: Parcours = {
  id: 'essai',
  titre: 'Essai',
  dureeMin: 2,
  depart: '/territoires/',
  etapes: [
    { id: 'a', forme: 'bulle', ancre: 'visite-test-1', action: 'Cliquez.', attente: { type: 'clic', ancre: 'visite-test-1' } },
    {
      id: 'b',
      forme: 'bulle',
      ancre: 'visite-test-2',
      action: 'Ouvrez la page.',
      attente: { type: 'route', chemin: '/especes/' },
      siPasse: { aller: '/especes/' },
    },
    { id: 'c', forme: 'bulle', ancre: 'visite-test-3', action: 'Regardez.', attente: { type: 'jaiVu' } },
  ],
}

const demarre = (index?: number) => transition(ETAT_INITIAL, { type: 'demarrer', parcours: PARCOURS, index })

describe('visites · machine (AC3)', () => {
  it('demarrer : cherche l’ancre de la première étape', () => {
    const e = demarre()
    expect(e).toEqual({ phase: 'recherche', parcours: PARCOURS, index: 0 })
    expect(etapeCourante(e)?.id).toBe('a')
  })

  it('demarrer à une étape enregistrée reprend là, et un index hors bornes repart de 0', () => {
    expect(demarre(2)).toMatchObject({ phase: 'recherche', index: 2 })
    expect(demarre(7)).toMatchObject({ phase: 'recherche', index: 0 })
    expect(demarre(-1)).toMatchObject({ phase: 'recherche', index: 0 })
    expect(demarre(1.5)).toMatchObject({ phase: 'recherche', index: 0 })
  })

  it('ancreTrouvee : l’étape s’affiche sur sa cible', () => {
    expect(transition(demarre(), { type: 'ancreTrouvee' })).toEqual({
      phase: 'etape', parcours: PARCOURS, index: 0, cible: 'ancre',
    })
  })

  it('ancreIntrouvable : l’étape s’affiche centrée, sans cible', () => {
    expect(transition(demarre(), { type: 'ancreIntrouvable' })).toMatchObject({
      phase: 'etape', index: 0, cible: 'introuvable',
    })
  })

  it('attenteRemplie : avance d’une étape', () => {
    const e = transition(transition(demarre(), { type: 'ancreTrouvee' }), { type: 'attenteRemplie' })
    expect(e).toEqual({ phase: 'recherche', parcours: PARCOURS, index: 1 })
  })

  it('attenteRemplie pendant la recherche de l’ancre : ignorée (l’attente n’est pas branchée)', () => {
    const e = demarre()
    expect(transition(e, { type: 'attenteRemplie' })).toBe(e)
  })

  it('passer sans siPasse : avance, sans navigation', () => {
    const e = transition(transition(demarre(), { type: 'ancreTrouvee' }), { type: 'passer' })
    expect(e).toEqual({ phase: 'recherche', parcours: PARCOURS, index: 1 })
  })

  it('passer avec siPasse : avance ET emmène le visiteur où l’étape le demandait', () => {
    const e = transition(transition(demarre(1), { type: 'ancreTrouvee' }), { type: 'passer' })
    expect(e).toEqual({ phase: 'recherche', parcours: PARCOURS, index: 2, aller: '/especes/' })
  })

  describe('passer avec siPasse.reprendreA (story `backlog-visites-5-v1-pnr`, D5-4, AC3)', () => {
    const SAUT: Parcours = {
      ...PARCOURS,
      etapes: [
        {
          id: '1.1',
          forme: 'bulle',
          ancre: 'visite-test-1',
          action: 'Choisissez.',
          attente: { type: 'clic', ancre: 'visite-test-1' },
          siPasse: { aller: '/territoire/pnr/X/', reprendreA: '1.3' },
        },
        { id: '1.2', forme: 'bulle', ancre: 'visite-test-2', action: 'Ouvrez.', attente: { type: 'route', chemin: '/territoire/pnr/X/' } },
        { id: '1.3', forme: 'bulle', ancre: 'visite-test-3', action: 'Cliquez.', attente: { type: 'jaiVu' } },
      ],
    }
    const depart = transition(ETAT_INITIAL, { type: 'demarrer', parcours: SAUT })

    it('passer sur 1.1 emmène à la page du parc ET reprend à 1.3', () => {
      const e = transition(transition(depart, { type: 'ancreTrouvee' }), { type: 'passer' })
      expect(e).toEqual({ phase: 'recherche', parcours: SAUT, index: 2, aller: '/territoire/pnr/X/' })
      expect(etapeCourante(e)?.id).toBe('1.3')
    })

    it('le geste attendu, lui, ne saute rien : 1.1 remplie mène à 1.2', () => {
      const e = transition(transition(depart, { type: 'ancreTrouvee' }), { type: 'attenteRemplie' })
      expect(etapeCourante(e)?.id).toBe('1.2')
    })

    it('une étape de reprise inconnue, ou déjà passée : on avance d’une seule étape', () => {
      for (const reprendreA of ['nulle-part', '1.1']) {
        const p: Parcours = {
          ...SAUT,
          etapes: SAUT.etapes.map((x, i) => (i === 0 && x.forme === 'bulle' ? { ...x, siPasse: { aller: '/a/', reprendreA } } : x)),
        }
        const e = transition(transition(ETAT_INITIAL, { type: 'demarrer', parcours: p }), { type: 'passer' })
        expect(e).toMatchObject({ phase: 'recherche', index: 1, aller: '/a/' })
      }
    })
  })

  it('passer pendant la recherche de l’ancre : avance aussi (un visiteur n’est jamais bloqué)', () => {
    expect(transition(demarre(), { type: 'passer' })).toMatchObject({ phase: 'recherche', index: 1 })
  })

  it('quitter à toute étape et dans toute phase active', () => {
    const etats: EtatVisite[] = [
      demarre(),
      transition(demarre(), { type: 'ancreTrouvee' }),
      transition(demarre(1), { type: 'ancreIntrouvable' }),
      demarre(2),
    ]
    for (const e of etats) {
      const q = transition(e, { type: 'quitter' })
      expect(q.phase).toBe('quittee')
    }
  })

  it('la dernière attente remplie termine la visite', () => {
    const e = transition(transition(demarre(2), { type: 'ancreTrouvee' }), { type: 'attenteRemplie' })
    expect(e).toEqual({ phase: 'terminee', parcours: PARCOURS })
    expect(etapeCourante(e)).toBeNull()
  })

  it('passer la dernière étape termine aussi', () => {
    expect(transition(demarre(2), { type: 'passer' })).toEqual({ phase: 'terminee', parcours: PARCOURS })
  })

  it('terminer : fin explicite depuis une phase active', () => {
    expect(transition(demarre(1), { type: 'terminer' })).toEqual({ phase: 'terminee', parcours: PARCOURS })
  })

  it('une visite finie ou quittée ne se rallume que par demarrer', () => {
    const fin = transition(demarre(2), { type: 'passer' })
    for (const type of ['ancreTrouvee', 'ancreIntrouvable', 'attenteRemplie', 'passer', 'quitter', 'terminer'] as const) {
      expect(transition(fin, { type })).toBe(fin)
      expect(transition(ETAT_INITIAL, { type })).toBe(ETAT_INITIAL)
    }
    expect(transition(fin, { type: 'demarrer', parcours: PARCOURS }).phase).toBe('recherche')
  })

  it('un parcours vide se termine dès le démarrage', () => {
    const vide: Parcours = { ...PARCOURS, etapes: [] }
    expect(transition(ETAT_INITIAL, { type: 'demarrer', parcours: vide })).toEqual({ phase: 'terminee', parcours: vide })
  })

  it('une étape carte (story 2) s’affiche sans chercher d’ancre', () => {
    const avecCarte: Parcours = {
      ...PARCOURS,
      etapes: [{ id: 'k', forme: 'carte', variante: 'chapitre' }, ...PARCOURS.etapes],
    }
    expect(transition(ETAT_INITIAL, { type: 'demarrer', parcours: avecCarte })).toEqual({
      phase: 'etape', parcours: avecCarte, index: 0, cible: 'aucune',
    })
  })

  // Story `backlog-visites-6-v2-herpeto` (D6-4) : une bulle sans ancre est centrée par nature.
  it('une bulle sans ancre s’affiche centrée sans chercher de cible (D6-4)', () => {
    const sansAncre: Parcours = {
      ...PARCOURS,
      etapes: [
        { id: 'r', forme: 'bulle', action: 'Revenez.', bouton: { libelle: 'Revenir', aller: '/especes/' }, attente: { type: 'route', chemin: '/especes/' } },
        ...PARCOURS.etapes,
      ],
    }
    const e = transition(ETAT_INITIAL, { type: 'demarrer', parcours: sansAncre })
    expect(e).toEqual({ phase: 'etape', parcours: sansAncre, index: 0, cible: 'aucune' })
    expect(transition(e, { type: 'attenteRemplie' })).toEqual({ phase: 'recherche', parcours: sansAncre, index: 1 })
  })
})

describe('visites · machine : la préparation d’une étape résultat (backlog-visites-10-etape-resultat, D10-2, AC2)', () => {
  const RESULTAT: Parcours = {
    ...PARCOURS,
    etapes: [
      { id: 'geste', forme: 'bulle', ancre: 'visite-test-1', action: 'Choisissez mai.', attente: { type: 'store', id: 'mois-mai-pose' } },
      {
        id: 'resultat',
        forme: 'bulle',
        ancre: 'visite-test-2',
        action: 'Regardez la page.',
        attente: { type: 'jaiVu' },
        pret: { type: 'territoire-charge' },
        siPasse: { aller: '/especes/' },
      },
      { id: 'centree', forme: 'bulle', action: 'Lisez.', attente: { type: 'jaiVu' }, pret: { type: 'territoire-charge' } },
    ],
  }
  const depart = (index?: number) => transition(ETAT_INITIAL, { type: 'demarrer', parcours: RESULTAT, index })
  const affichee = (e: EtatVisite) => transition(e, { type: 'ancreTrouvee' })

  it('le geste rempli mène en préparation, jamais directement à l’étape suivante', () => {
    const e = transition(affichee(depart()), { type: 'attenteRemplie' })
    expect(e).toEqual({ phase: 'preparation', parcours: RESULTAT, index: 1 })
    expect(etapeCourante(e)?.id).toBe('resultat')
  })

  it('pret : la cible est cherchée ; une bulle sans ancre s’affiche centrée', () => {
    expect(transition(depart(1), { type: 'pret' })).toEqual({ phase: 'recherche', parcours: RESULTAT, index: 1 })
    expect(transition(depart(2), { type: 'pret' })).toEqual({ phase: 'etape', parcours: RESULTAT, index: 2, cible: 'aucune' })
  })

  it('en préparation, ni attenteRemplie, ni ancreTrouvee, ni passer ne bougent l’étape', () => {
    const e = depart(1)
    expect(transition(e, { type: 'attenteRemplie' })).toBe(e)
    expect(transition(e, { type: 'ancreTrouvee' })).toBe(e)
    expect(transition(e, { type: 'passer' })).toBe(e)
  })

  it('quitter reste possible en préparation', () => {
    expect(transition(depart(1), { type: 'quitter' })).toEqual({ phase: 'quittee', parcours: RESULTAT, index: 1 })
  })

  it('pret hors préparation : ignoré', () => {
    const e = affichee(depart())
    expect(transition(e, { type: 'pret' })).toBe(e)
  })

  it('un « Passer » qui navigue vers une étape résultat : la navigation est portée par la préparation, une seule fois', () => {
    const SAUT: Parcours = {
      ...RESULTAT,
      etapes: [
        { ...RESULTAT.etapes[0], siPasse: { aller: '/territoire/pnr/X/' } } as Parcours['etapes'][number],
        ...RESULTAT.etapes.slice(1),
      ],
    }
    const e = transition(transition(transition(ETAT_INITIAL, { type: 'demarrer', parcours: SAUT }), { type: 'ancreTrouvee' }), { type: 'passer' })
    expect(e).toEqual({ phase: 'preparation', parcours: SAUT, index: 1, aller: '/territoire/pnr/X/' })
    expect(transition(e, { type: 'pret' })).toEqual({ phase: 'recherche', parcours: SAUT, index: 1 })
  })
})

describe('visites · machine : relancer la recherche d’une cible disparue (backlog-visites-13, D13-5)', () => {
  const affichee = (index: number) => transition(demarre(index), { type: 'ancreTrouvee' })

  it('rechercher l’étape affichée : sa cible est recherchée de nouveau', () => {
    expect(transition(affichee(1), { type: 'rechercher', index: 1 })).toEqual({ phase: 'recherche', parcours: PARCOURS, index: 1 })
  })

  it('une relance en retard ne défait jamais une avance : autre index ou autre phase, ignorée', () => {
    // Mesure du 2026-10-29 : l'étape « ouvrez la page du parc » remplie par sa route, puis relancée
    // par l'effet de route encore lié à l'ancien index, revenait en arrière et attendait 8 s.
    const avancee = transition(affichee(1), { type: 'attenteRemplie' })
    expect(transition(avancee, { type: 'rechercher', index: 1 })).toBe(avancee)
    const enRecherche = demarre(1)
    expect(transition(enRecherche, { type: 'rechercher', index: 1 })).toBe(enRecherche)
  })
})
