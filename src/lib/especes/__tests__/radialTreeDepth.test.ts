// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T4 / AC-R9) — profondeur tenant de la Couronne : parse, mesure, clamp.
 *
 * Les 5 premiers cas d'AC-R9 vivent ici (les cas 6 et 7 — whitelists et écriture réellement
 * persistée — sont dans `src/app/api/__tests__/admin-config-radial-depth.test.ts`, parce qu'ils
 * portent sur la ROUTE, pas sur le résolveur).
 */
import { describe, it, expect } from 'vitest'
import {
  RADIAL_DEPTHS,
  DEFAULT_RADIAL_DEPTH,
  RADIAL_DEPTH_LEVEL,
  RADIAL_DEPTH_LABEL,
  MAX_MOUNTED_NODES,
  parseRadialDepth,
  getRadialDepth,
  measureSkeletons,
  resolveRadialDepth,
  effectiveRadialDepth,
} from '../radialTreeDepth'
import {
  CATALOGUE_REEL,
  CATALOGUE_GONFLE,
  CATALOGUE_EXTREME,
  SQUELETTE,
} from './fixtures/catalogueShape'

describe('AC-R9 (1) — aucune ligne DB ⇒ le DÉFAUT `famille`, zéro migration', () => {
  it.each([undefined, null, {}, { available: ['tree'] }, { available: [], default: 'tree' }])(
    'raw = %j ⇒ famille',
    (raw) => {
      expect(getRadialDepth(raw)).toBe('famille')
    }
  )

  it('le défaut nommé EST `famille` (arbitrage porteur 2026-07-27, contre `ordre`)', () => {
    expect(DEFAULT_RADIAL_DEPTH).toBe('famille')
  })
})

describe('AC-R9 (2) — valeur invalide ⇒ `famille`, JAMAIS de throw', () => {
  /**
   * ⚠️ `7` et `3` sont dans la liste **exprès** : ADR-26-16 interdit l'entier précisément parce
   * qu'il « invite à taper 7 et à ne rien comprendre au résultat ». Un `3` qui serait accepté comme
   * `'classe'` par indulgence rendrait l'interdiction décorative.
   */
  it.each([7, 3, 0, -1, 'genre', 'espece', 'Famille', '', null, [], {}, true, NaN])(
    'default_depth = %j ⇒ famille',
    (v) => {
      expect(() => getRadialDepth({ radial: { default_depth: v } })).not.toThrow()
      expect(getRadialDepth({ radial: { default_depth: v } })).toBe('famille')
      expect(parseRadialDepth(v)).toBe('famille')
    }
  )

  it('`radial` non-objet ⇒ famille (jamais de lecture de propriété sur un scalaire)', () => {
    expect(getRadialDepth({ radial: 'famille' })).toBe('famille')
    expect(getRadialDepth({ radial: null })).toBe('famille')
    expect(getRadialDepth({ radial: 5 })).toBe('famille')
  })

  it('les 3 presets valides sont lus tels quels', () => {
    for (const d of RADIAL_DEPTHS) {
      expect(getRadialDepth({ radial: { default_depth: d } })).toBe(d)
    }
  })
})

describe('⭐ D6 — la propriété vit sous l’id du RADIAL, jamais sous `galaxie`', () => {
  /**
   * ADR-26-16 a été écrite au round 3, quand le radial REMPLAÇAIT la Galaxie ; le round 4 a
   * renversé ce point (ADR-26-19). Un réglage rangé sous `galaxie` configurerait une repr sans
   * profondeur réglable, pendant que celle qui en a une lirait une clé absente : **silencieux, et
   * faux dans les deux sens**. Ce test est le seul endroit qui empêche l'ADR d'être suivie à la
   * lettre plutôt qu'à l'intention.
   */
  it('un `default_depth` rangé sous `galaxie` est IGNORÉ (repli sur le défaut)', () => {
    expect(getRadialDepth({ galaxie: { default_depth: 'classe' } })).toBe('famille')
  })

  it('…et celui rangé sous `radial` est bien lu, dans le même payload', () => {
    expect(
      getRadialDepth({ galaxie: { default_depth: 'classe' }, radial: { default_depth: 'ordre' } })
    ).toBe('ordre')
  })
})

describe('measureSkeletons — les 3 comptes, mesurés sur L’INSTANCE (jamais une base en dur)', () => {
  it('reproduit les squelettes du §2.8 : 40 · 161 · 913', () => {
    expect(measureSkeletons(CATALOGUE_REEL)).toEqual({
      classe: SQUELETTE.classe,
      ordre: SQUELETTE.ordre,
      famille: SQUELETTE.famille,
    })
  })

  it('la racine `Vivant` n’est comptée dans aucun squelette (§2.8 compte des taxons)', () => {
    const s = measureSkeletons({ name: 'Vivant', level: 0, children: [{ name: 'R', level: 1 }] })
    expect(s).toEqual({ classe: 1, ordre: 1, famille: 1 })
  })

  it('catalogue absent ⇒ zéros, jamais un throw', () => {
    expect(measureSkeletons(null)).toEqual({ classe: 0, ordre: 0, famille: 0 })
  })
})

describe('AC-R9 (3)(4)(5) — le clamp DESCEND à la lecture, il ne throw pas', () => {
  it('(3) `famille` + catalogue réel (913) ⇒ résolu `famille`', () => {
    expect(effectiveRadialDepth({ radial: { default_depth: 'famille' } }, CATALOGUE_REEL)).toBe('famille')
  })

  it('(4) `famille` + fixture GONFLÉE (> 2 500 au rang Famille) ⇒ rabattu sur `ordre`', () => {
    expect(effectiveRadialDepth({ radial: { default_depth: 'famille' } }, CATALOGUE_GONFLE)).toBe('ordre')
  })

  it('(5) fixture EXTRÊME (même `ordre` crève) ⇒ `classe`, PLANCHER', () => {
    expect(effectiveRadialDepth({ radial: { default_depth: 'famille' } }, CATALOGUE_EXTREME)).toBe('classe')
  })

  it('plancher DUR : même un squelette Classe hors budget rend `classe` (jamais une couronne vide)', () => {
    expect(resolveRadialDepth('famille', { classe: 99999, ordre: 99999, famille: 99999 })).toBe('classe')
  })

  it('⭐ le clamp ne REMONTE jamais : `classe` demandé sur une petite base reste `classe`', () => {
    // On respecte l'intention du tenant ; on ne « corrige » pas vers le haut sous prétexte qu'il
    // resterait de la place. Un admin qui a choisi la silhouette a choisi la silhouette.
    expect(effectiveRadialDepth({ radial: { default_depth: 'classe' } }, CATALOGUE_REEL)).toBe('classe')
    expect(effectiveRadialDepth({ radial: { default_depth: 'ordre' } }, CATALOGUE_REEL)).toBe('ordre')
  })

  it('AUCUN gate à l’écriture : `{famille}` sur une base qui crève reste LÉGAL et n’est jamais réparé', () => {
    // Doctrine `default_world` : la valeur stockée est une INTENTION, la profondeur montée un EFFET.
    // Le raw n'est pas réécrit — seule la résolution bouge. Motif décisif : la base grossit APRÈS
    // le réglage, et un gate d'écriture ne verrait jamais ça.
    const raw = { radial: { default_depth: 'famille' } }
    expect(getRadialDepth(raw)).toBe('famille') // l'intention, intacte
    expect(effectiveRadialDepth(raw, CATALOGUE_GONFLE)).toBe('ordre') // l'effet, rabattu
    expect(raw).toEqual({ radial: { default_depth: 'famille' } }) // rien n'a été muté
  })
})

describe('constantes — budget et paliers', () => {
  it('MAX_MOUNTED_NODES = 2500, exporté et nommé (AC-R1)', () => {
    expect(MAX_MOUNTED_NODES).toBe(2500)
  })

  it('⭐ le budget laisse passer Coleoptera (2 003) — c’est ce pour quoi il a été dimensionné', () => {
    // La formulation morte « < 2000 » était violée de 3 unités par ce clic parfaitement légitime.
    expect(2003).toBeLessThan(MAX_MOUNTED_NODES)
    // …et refuse Insecta (7 896), le seul nœud du catalogue réel qui ne s'avale pas d'un coup.
    expect(7896).toBeGreaterThan(MAX_MOUNTED_NODES)
  })

  it('les 3 presets portent un rang et un libellé en langue naturelle', () => {
    expect(RADIAL_DEPTH_LEVEL).toEqual({ classe: 3, ordre: 4, famille: 5 })
    expect(RADIAL_DEPTH_LABEL).toEqual({ classe: 'Silhouette', ordre: 'Structure', famille: 'Vivant' })
    for (const d of RADIAL_DEPTHS) expect(RADIAL_DEPTH_LABEL[d].length).toBeGreaterThan(0)
  })
})
