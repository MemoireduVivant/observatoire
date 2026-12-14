// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  OPACITY_DOMAIN_ADMIN,
  OPACITY_DOMAIN_VISITEUR,
  OPACITY_DEFAUT,
  clampOpacity,
  isOpacityMasked,
  opacityValueText,
  restoreOpacity,
  shouldSeedOpacity,
} from '../choroplethOpacity'

describe('choroplethOpacity — les deux domaines (D1, AC-NEG-3)', () => {
  it('le domaine VISITEUR descend à 0 (le geste de comparaison)', () => {
    expect(OPACITY_DOMAIN_VISITEUR.min).toBe(0)
    expect(OPACITY_DOMAIN_VISITEUR.max).toBe(1)
  })

  it('le domaine ADMIN garde son plancher à 0,5 — la dissymétrie EST le design', () => {
    // ⚠️ AC-NEG-3 : un admin ne doit pas pouvoir livrer une instance dont l'analyse est
    // invisible par défaut à TOUS ses visiteurs. Aligner ce plancher sur 0 « par symétrie »
    // est exactement la faute que cet AC négatif existe pour empêcher.
    expect(OPACITY_DOMAIN_ADMIN.min).toBe(0.5)
    expect(OPACITY_DOMAIN_ADMIN.max).toBe(1)
  })

  it('les deux domaines sont des objets DISTINCTS, pas un alias', () => {
    expect(OPACITY_DOMAIN_ADMIN).not.toBe(OPACITY_DOMAIN_VISITEUR)
    expect(OPACITY_DOMAIN_ADMIN.min).not.toBe(OPACITY_DOMAIN_VISITEUR.min)
  })
})

describe('shouldSeedOpacity (AC2a)', () => {
  it('sème quand le visiteur n’a pas touché le curseur et qu’un style existe', () => {
    expect(shouldSeedOpacity({ touched: false, hasStyle: true })).toBe(true)
  })

  it('ne sème JAMAIS quand le visiteur a touché le curseur', () => {
    expect(shouldSeedOpacity({ touched: true, hasStyle: true })).toBe(false)
  })

  it('ne sème pas sans style, touché ou non', () => {
    expect(shouldSeedOpacity({ touched: false, hasStyle: false })).toBe(false)
    expect(shouldSeedOpacity({ touched: true, hasStyle: false })).toBe(false)
  })
})

describe('clampOpacity (AC4)', () => {
  it('remonte au plancher du domaine admin une valeur sous-jacente (0,2 → 0,5)', () => {
    expect(clampOpacity(0.2, OPACITY_DOMAIN_ADMIN)).toBe(0.5)
  })

  it('rabat au plafond (1,5 → 1)', () => {
    expect(clampOpacity(1.5, OPACITY_DOMAIN_ADMIN)).toBe(1)
  })

  it('rend le défaut pour `undefined`', () => {
    expect(clampOpacity(undefined, OPACITY_DOMAIN_ADMIN)).toBe(OPACITY_DEFAUT)
  })

  it('rend le défaut pour toute valeur non finie (null, NaN, chaîne)', () => {
    // Une colonne `fill_opacity` absente ou illisible ne doit jamais peindre `NaN` :
    // MapLibre refuserait la propriété et la carte garderait SILENCIEUSEMENT l'opacité
    // précédente — un réglage admin qui semble ne pas prendre.
    expect(clampOpacity(null, OPACITY_DOMAIN_ADMIN)).toBe(OPACITY_DEFAUT)
    expect(clampOpacity(NaN, OPACITY_DOMAIN_ADMIN)).toBe(OPACITY_DEFAUT)
    expect(clampOpacity('0.7' as unknown as number, OPACITY_DOMAIN_ADMIN)).toBe(OPACITY_DEFAUT)
  })

  it('laisse passer une valeur déjà dans le domaine', () => {
    expect(clampOpacity(0.75, OPACITY_DOMAIN_ADMIN)).toBe(0.75)
  })

  it('0 est LÉGITIME dans le domaine visiteur et illégitime dans le domaine admin', () => {
    expect(clampOpacity(0, OPACITY_DOMAIN_VISITEUR)).toBe(0)
    expect(clampOpacity(0, OPACITY_DOMAIN_ADMIN)).toBe(0.5)
  })
})

describe('restoreOpacity (AC3, cas limite)', () => {
  it('restaure la valeur précédente exacte', () => {
    expect(restoreOpacity(0.3)).toBe(0.3)
    expect(restoreOpacity(1)).toBe(1)
  })

  it('remonte au défaut si la valeur précédente était elle-même 0', () => {
    // Sinon l'« aperçu » d'une carte déjà masquée ne révélerait rien au relâchement :
    // le bouton paraîtrait mort alors qu'il a parfaitement fonctionné.
    expect(restoreOpacity(0)).toBe(OPACITY_DEFAUT)
  })

  it('remonte au défaut sur une valeur précédente non finie', () => {
    expect(restoreOpacity(NaN)).toBe(OPACITY_DEFAUT)
  })

  it('⭐ rabat une valeur précédente HORS domaine visiteur (correctif de revue)', () => {
    // C'était le seul point d'entrée du module qui restituait sans borner. Le store n'a
    // AUCUNE borne (setters plats ; le clamp d'une valeur URL est différé à
    // `deferred-work:2211`) : le jour où `?opacity=1.4` arrive, l'aperçu mémoriserait puis
    // restituerait cette valeur, et `setPaintProperty` la refuserait en CONSERVANT
    // silencieusement l'opacité précédente — le mode d'échec que `clampOpacity` documente.
    expect(restoreOpacity(1.4)).toBe(1)
    expect(restoreOpacity(-0.3)).toBe(0)
  })
})

describe('isOpacityMasked (AC1)', () => {
  it('vrai à 0 seulement', () => {
    expect(isOpacityMasked(0)).toBe(true)
    expect(isOpacityMasked(0.05)).toBe(false)
    expect(isOpacityMasked(1)).toBe(false)
  })

  it('faux sur une valeur non finie — jamais « masqué » par accident', () => {
    // `NaN <= 0` est faux, mais une réécriture en `!(v > 0)` le rendrait vrai : la légende
    // annoncerait « analyse masquée » au-dessus d'une carte qui peint.
    expect(isOpacityMasked(NaN)).toBe(false)
  })
})

describe('opacityValueText (AC8)', () => {
  it('annonce « 0 % — analyse masquée », jamais « zéro » nu', () => {
    expect(opacityValueText(0)).toBe('0 % — analyse masquée')
  })

  it('annonce un pourcentage entier pour les autres valeurs', () => {
    expect(opacityValueText(0.3)).toBe('30 %')
    expect(opacityValueText(1)).toBe('100 %')
    expect(opacityValueText(0.55)).toBe('55 %')
  })
})
