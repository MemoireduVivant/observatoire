// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, beforeEach } from 'vitest'
import { useAppStore } from '../useAppStore'

/**
 * Story `backlog-choropleth-g2-opacite-et-retour-zoom` — AC2.
 *
 * ⚠️ Ce fichier verrouille une **dissymétrie volontaire entre deux setters** dont la confusion
 * est parfaitement silencieuse : les deux écrivent la même valeur d'opacité, la carte peint
 * pareil, aucun test de rendu ne bronche. Ce qui diverge, c'est le DROIT du seed admin à
 * écraser le réglage plus tard, sur un changement de métrique — c'est-à-dire le défaut même
 * que la story supprime, réapparu des mois après, à l'endroit où personne ne regarde.
 */
beforeEach(() => {
  useAppStore.setState({ choroplethOpacity: 1, choroplethOpacityTouched: false })
})

describe('setChoroplethOpacityByUser — le setter des contrôles VISITEUR', () => {
  it('écrit la valeur ET arme le drapeau', () => {
    useAppStore.getState().setChoroplethOpacityByUser(0.3)
    expect(useAppStore.getState().choroplethOpacity).toBe(0.3)
    expect(useAppStore.getState().choroplethOpacityTouched).toBe(true)
  })

  it('arme le drapeau même quand la valeur écrite est 0 (le geste de comparaison)', () => {
    // Le cas le plus facile à casser : un `if (v)` quelque part rendrait le geste à 0 %
    // « non touché », et le seed reprendrait la main au prochain changement de métrique.
    useAppStore.getState().setChoroplethOpacityByUser(0)
    expect(useAppStore.getState().choroplethOpacity).toBe(0)
    expect(useAppStore.getState().choroplethOpacityTouched).toBe(true)
  })

  it('arme le drapeau même si la valeur écrite est identique à la valeur courante', () => {
    // Reposer le curseur exactement où il était EST une interaction : le visiteur a manipulé.
    useAppStore.getState().setChoroplethOpacityByUser(1)
    expect(useAppStore.getState().choroplethOpacityTouched).toBe(true)
  })
})

describe('setChoroplethOpacity — le setter du SEED, qui ne doit jamais armer', () => {
  it('écrit la valeur SANS armer le drapeau', () => {
    useAppStore.getState().setChoroplethOpacity(0.6)
    expect(useAppStore.getState().choroplethOpacity).toBe(0.6)
    // ⚠️ S'il armait, le seed se verrouillerait lui-même au premier passage et le réglage
    // admin ne s'appliquerait PLUS JAMAIS — sur aucune instance, sans un message d'erreur.
    expect(useAppStore.getState().choroplethOpacityTouched).toBe(false)
  })

  it('ne DÉSARME pas non plus un drapeau déjà armé', () => {
    // Le seed continue de tourner après une interaction (il est simplement gaté en amont) ;
    // s'il remettait le drapeau à `false`, la garde d'AC2 tiendrait un seul changement de
    // métrique, puis lâcherait au suivant.
    useAppStore.getState().setChoroplethOpacityByUser(0.3)
    useAppStore.getState().setChoroplethOpacity(0.9)
    expect(useAppStore.getState().choroplethOpacityTouched).toBe(true)
  })
})

describe('choroplethZoomMasked — canal du masquage par le zoom (AC7)', () => {
  it('part à false : le bandeau répond à un geste, il n’accueille pas', () => {
    expect(useAppStore.getState().choroplethZoomMasked).toBe(false)
  })

  it('se règle dans les deux sens', () => {
    useAppStore.getState().setChoroplethZoomMasked(true)
    expect(useAppStore.getState().choroplethZoomMasked).toBe(true)
    useAppStore.getState().setChoroplethZoomMasked(false)
    expect(useAppStore.getState().choroplethZoomMasked).toBe(false)
  })
})
