// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-cliquables-4 (AC1) : la main sur la racine d'un graphique, datum par datum.
 *
 * Un curseur posé en JS se lit en jsdom (`style.cursor`), au contraire d'une règle CSS : c'est ce qui
 * rend cette preuve possible. L'événement est un objet minimal, comme celui que Nivo relaie.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { ATTR_RACINE_CURSEUR, surEntreeDatum, surSortieDatum } from '../curseurGraphique'
import { ATTR_RACINE_ETIQUETTE } from '@/lib/responsive/etiquetteTactile'
import { CURSOR_CLICKABLE, CURSOR_INERT } from '@/components/dashboards/representations/gestureAffordance'

const SVG = 'http://www.w3.org/2000/svg'

function racineAvecForme() {
  const racine = document.createElement('div')
  racine.setAttribute(ATTR_RACINE_ETIQUETTE, '')
  const svg = document.createElementNS(SVG, 'svg')
  const forme = document.createElementNS(SVG, 'rect')
  svg.appendChild(forme)
  racine.appendChild(svg)
  document.body.appendChild(racine)
  return { racine, forme }
}

describe('curseurGraphique (backlog-cliquables-4, AC1)', () => {
  beforeEach(() => { document.body.innerHTML = '' })

  it('entrée sur un datum cliquable : la racine passe à la main', () => {
    const { racine, forme } = racineAvecForme()
    surEntreeDatum({ currentTarget: forme, target: forme }, true)
    expect(racine.style.cursor).toBe(CURSOR_CLICKABLE)
  })

  it('entrée sur un datum inerte : la flèche, même après une main', () => {
    const { racine, forme } = racineAvecForme()
    surEntreeDatum({ currentTarget: forme }, true)
    surEntreeDatum({ currentTarget: forme }, false)
    expect(racine.style.cursor).toBe(CURSOR_INERT)
  })

  it('sortie : le curseur est rendu à la feuille de style (`\'\'`)', () => {
    const { racine, forme } = racineAvecForme()
    surEntreeDatum({ currentTarget: forme }, true)
    surSortieDatum({ currentTarget: forme })
    expect(racine.style.cursor).toBe('')
  })

  it('`currentTarget` remis à `null` par React après la distribution : la cible sert de repli', () => {
    const { racine, forme } = racineAvecForme()
    surEntreeDatum({ currentTarget: null, target: forme }, true)
    expect(racine.style.cursor).toBe(CURSOR_CLICKABLE)
  })

  it('aucun effet sans racine trouvée, ni sans événement exploitable', () => {
    const orpheline = document.createElementNS(SVG, 'rect')
    document.body.appendChild(orpheline)
    expect(() => surEntreeDatum({ currentTarget: orpheline }, true)).not.toThrow()
    expect(orpheline.style.cursor).toBe('')
    expect(document.body.style.cursor).toBe('')
    expect(() => surEntreeDatum(undefined, true)).not.toThrow()
    expect(() => surSortieDatum({ currentTarget: null, target: null })).not.toThrow()
    // Une cible qui n'est pas un élément (fenêtre, nœud texte) ne casse rien.
    expect(() => surEntreeDatum({ currentTarget: window as unknown as EventTarget }, true)).not.toThrow()
  })

  it('un élément imbriqué dans deux racines prend la plus proche', () => {
    const exterieure = document.createElement('div')
    exterieure.setAttribute(ATTR_RACINE_ETIQUETTE, '')
    const { racine, forme } = racineAvecForme()
    exterieure.appendChild(racine)
    document.body.appendChild(exterieure)
    surEntreeDatum({ currentTarget: forme }, true)
    expect(racine.style.cursor).toBe(CURSOR_CLICKABLE)
    expect(exterieure.style.cursor).toBe('')
  })

  it('une représentation sans étiquette tactile porte sa propre racine de curseur', () => {
    const cadre = document.createElement('div')
    cadre.setAttribute(ATTR_RACINE_CURSEUR, '')
    const forme = document.createElementNS(SVG, 'circle')
    cadre.appendChild(forme)
    document.body.appendChild(cadre)
    surEntreeDatum({ currentTarget: forme }, true)
    expect(cadre.style.cursor).toBe(CURSOR_CLICKABLE)
    surSortieDatum({ currentTarget: forme })
    expect(cadre.style.cursor).toBe('')
  })
})
