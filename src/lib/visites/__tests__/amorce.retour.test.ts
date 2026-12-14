// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-4-etat-visiteur` (D4-1) : la vue de départ, du cookie de lancement à la
 * progression de l'onglet. Le cookie la porte une fois ; la progression la garde le temps de la
 * visite, à travers navigations et rechargements.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { detecterVisite, ecrireProgression, lireProgression } from '../amorce'
import { CLE_PROGRESSION, COOKIE_VISITE } from '../constantes'

const session = () => window.sessionStorage

function poserCookie(valeur: string) {
  document.cookie = `${COOKIE_VISITE}=${valeur}; Path=/`
}

beforeEach(() => {
  window.sessionStorage.clear()
  document.cookie = `${COOKIE_VISITE}=; Max-Age=0; Path=/`
})

describe('visites · amorce : la vue de départ (D4-1)', () => {
  it('le cookie `{ parcours, retour }` démarre le parcours et garde le retour', () => {
    poserCookie(encodeURIComponent(JSON.stringify({ parcours: 'moteur', retour: '/territoire/com/63113/?stats=a,b' })))
    const d = detecterVisite({ document, session, search: '' })
    expect(d.kind).toBe('demarrer')
    if (d.kind !== 'demarrer') return
    expect(d.progression).toMatchObject({ parcours: 'moteur', etape: 0, retour: '/territoire/com/63113/?stats=a,b' })
    // Lu une fois, puis supprimé.
    expect(document.cookie).not.toContain(COOKIE_VISITE)
  })

  it('le cookie à l’identifiant nu (sans vue de départ) démarre sans retour', () => {
    poserCookie('moteur')
    const d = detecterVisite({ document, session, search: '' })
    expect(d.kind === 'demarrer' && d.progression).toMatchObject({ parcours: 'moteur', etape: 0 })
    expect(d.kind === 'demarrer' && 'retour' in d.progression).toBe(false)
  })

  it.each([
    ['une adresse d’un autre site', 'https://ailleurs.example/'],
    ['un chemin à double barre', '//ailleurs.example/'],
    ['autre chose qu’une chaîne', 42],
  ])('un retour invalide (%s) est ignoré, la visite démarre quand même', (_l, retour) => {
    poserCookie(encodeURIComponent(JSON.stringify({ parcours: 'moteur', retour })))
    const d = detecterVisite({ document, session, search: '' })
    expect(d.kind).toBe('demarrer')
    expect(d.kind === 'demarrer' && 'retour' in d.progression).toBe(false)
  })

  it('un cookie illisible ne démarre rien', () => {
    poserCookie(encodeURIComponent('{"parcours":'))
    expect(detecterVisite({ document, session, search: '' }).kind).toBe('aucune')
  })

  it('la progression garde le retour d’un rechargement à l’autre', () => {
    ecrireProgression(session, { parcours: 'moteur', etape: 2, demarreeLe: 'x', retour: '/especes/?lr=nationale%3AVU' })
    expect(lireProgression(session)).toEqual({
      parcours: 'moteur',
      etape: 2,
      demarreeLe: 'x',
      retour: '/especes/?lr=nationale%3AVU',
    })
  })

  it('une progression au retour falsifié perd son retour, pas sa visite', () => {
    window.sessionStorage.setItem(
      CLE_PROGRESSION,
      JSON.stringify({ parcours: 'moteur', etape: 1, demarreeLe: '', retour: 'javascript:alert(1)' }),
    )
    expect(lireProgression(session)).toEqual({ parcours: 'moteur', etape: 1, demarreeLe: '' })
  })
})
