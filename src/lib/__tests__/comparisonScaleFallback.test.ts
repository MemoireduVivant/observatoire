// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-comparaison-repli-echelle-idiome-unique` (lot B1) — AC2 / AC3 / AC4.
 *
 * Le comportement du repli n'était écrit nulle part : il était SÉDIMENTÉ en trois idiomes
 * inlinés dans 9 fichiers de présentation. Ces tests sont l'endroit où il est tranché, et
 * ils nomment le motif — pas seulement le résultat.
 */
import { describe, it, expect } from 'vitest'
import { resolveScaleMax, resolveScaleMaxNumerique } from '../comparisonScaleFallback'

describe('resolveScaleMax', () => {
  describe('AC2 — chemin nominal : `sharedMax` défini et > 0 gagne', () => {
    it('rend `sharedMax` quand il domine le local', () => {
      expect(resolveScaleMax(9000, 6500)).toBe(9000)
    })

    it('rend `sharedMax` même quand le local est plus grand — le partage fait autorité', () => {
      // Post-lot A le hook rend déjà `Math.max(partage, localMax)`, donc ce cas n'arrive
      // pas en production. Le helper ne doit pas pour autant réintroduire un `Math.max`
      // ici : deux planchers à deux étages, c'est deux endroits où le cliquet peut revenir.
      expect(resolveScaleMax(100, 250)).toBe(100)
    })
  })

  describe('AC3 — `sharedMax` absent et `localMax > 0` ⇒ `localMax`, PAS `\'auto\'`', () => {
    it('rend le max local, pour que l\'axe ne SAUTE pas puis ne revienne', () => {
      // Motif (D2) : `'auto'` laisse Nivo recalculer une échelle locale pendant un cycle,
      // donc l'axe bouge dans les deux sens. Un axe qui bouge est le signal « la donnée a
      // changé » — et ici elle n'a pas changé. `localMax` part de la donnée propre à la
      // colonne et ne fait grandir l'axe QUE vers l'échelle commune : un mouvement, un sens.
      expect(resolveScaleMax(undefined, 6500)).toBe(6500)
      expect(resolveScaleMax(undefined, 6500)).not.toBe('auto')
    })

    it('vaut aussi hors mode comparaison (pas de provider ⇒ le hook rend `undefined`)', () => {
      expect(resolveScaleMax(undefined, 12)).toBe(12)
    })
  })

  describe('AC4 — `sharedMax` absent ET `localMax === 0` ⇒ `\'auto\'`', () => {
    it('rend `\'auto\'` sur les deux colonnes vides — il n\'y a plus rien à partager', () => {
      // Seul cas où `'auto'` survit au lot B1, et le helper est le SEUL endroit qui en décide.
      expect(resolveScaleMax(undefined, 0)).toBe('auto')
    })
  })

  describe('valeurs inexploitables — même porte que le registre', () => {
    it('traite un `sharedMax` nul ou négatif comme absent', () => {
      // `registryMax` ne rend jamais `0` ; la garde `> 0` des 8 sites d'origine est
      // néanmoins conservée ici, pour que le helper reste vrai seul, sans son appelant.
      expect(resolveScaleMax(0, 40)).toBe(40)
      expect(resolveScaleMax(-3, 40)).toBe(40)
      expect(resolveScaleMax(0, 0)).toBe('auto')
    })

    it('traite un `sharedMax` non fini comme absent', () => {
      expect(resolveScaleMax(NaN, 40)).toBe(40)
      expect(resolveScaleMax(Infinity, 40)).toBe(40)
    })

    it('traite un `localMax` non fini comme vide', () => {
      // `Math.max(...[])` vaut `-Infinity` : un site qui perdrait son garde `if (!data.length)`
      // enverrait ça à d3. `'auto'` est la seule sortie honnête.
      expect(resolveScaleMax(undefined, NaN)).toBe('auto')
      expect(resolveScaleMax(undefined, -Infinity)).toBe('auto')
      expect(resolveScaleMax(undefined, -5)).toBe('auto')
    })
  })
})

describe('resolveScaleMaxNumerique — porte des échelles qui ne savent pas dire `\'auto\'`', () => {
  it('rend `sharedMax` quand il est exploitable (AC2)', () => {
    expect(resolveScaleMaxNumerique(400, 40, 10)).toBe(400)
  })

  it('rend `localMax` quand le partage est absent (AC3)', () => {
    expect(resolveScaleMaxNumerique(undefined, 40, 10)).toBe(40)
  })

  it('rend le PLANCHER — jamais `\'auto\'` — quand tout est vide (AC4 + AC6)', () => {
    // `'auto' * 1.2` vaut `NaN`, et `max: NaN` sous `min: 0.8` sur une échelle log d3
    // produit un domaine dégénéré. Ce cas est la raison d'être de cette seconde porte.
    expect(resolveScaleMaxNumerique(undefined, 0, 10)).toBe(10)
    expect(resolveScaleMaxNumerique(undefined, NaN, 10)).toBe(10)
  })

  it('ne rend jamais une valeur qui inverserait le domaine log de BumpStatutsLR', () => {
    // `min: 0.8` et `max: yMax * 1.2` ⇒ tout `yMax <= 0.667` inverse le domaine.
    const plancher = 10
    for (const [shared, local] of [[undefined, 0], [0, 0], [NaN, NaN], [undefined, -1]] as const) {
      expect(resolveScaleMaxNumerique(shared, local, plancher) * 1.2).toBeGreaterThan(0.8)
    }
  })
})
