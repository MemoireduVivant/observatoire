// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-arbre-couleurs-5 : la rampe des graphiques accordée aux couleurs de l'observatoire
 * (D5-2) et les mesures qui avertissent sans bloquer (D5-3).
 */
import { describe, it, expect } from 'vitest'
import {
  ARC_TEINTE,
  SEUIL_COUVERTURE,
  SEUIL_GRIS,
  avertissementsRampe,
  mesurerRampe,
  milieuDeRampe,
  rampeAccordee,
  stopsAccordes,
} from '../rampeAccordee'
import { clampChromaToGamut, hexToOklch } from '@/utils/oklch'
import { DEFAULT_THEME } from '@/lib/themeResolve'
import { DEFAULT_RAMP } from '@/hooks/useChartRamp'
import { generateCategoricalColors, hexToHsl } from '@/utils/colors'
import labo from './fixtures/prereglagesLaboCouleurs.json'

/** Écart angulaire absolu le plus court, en degrés. */
const ecart = (a: number, b: number) => Math.abs(((((b - a + 180) % 360) + 360) % 360) - 180)

/** Angle parcouru de `de` vers `vers` dans le sens `sens`, dans `[0, 360)`. */
const parcours = (de: number, vers: number, sens: 1 | -1) => ((((vers - de) * sens) % 360) + 360) % 360

/** Les propriétés d'AC1, pour une paire d'entrées. */
function verifierAc1(primaire: string, accent: string) {
  const rampe = rampeAccordee(primaire, accent)
  expect(rampe).toHaveLength(7)
  for (const c of rampe) expect(c).toMatch(/^#[0-9a-f]{6}$/)
  expect(rampeAccordee(primaire, accent)).toEqual(rampe)

  const p = hexToOklch(primaire)
  const a = hexToOklch(accent)
  const teintes = rampe.map((c) => hexToOklch(c).h)
  if (p.c >= SEUIL_GRIS) expect(ecart(teintes[0], p.h)).toBeLessThanOrEqual(15)

  // L'arc va de la 1re à la 7e teinte, dans le sens de la 1re vers la 2e.
  const sens: 1 | -1 = parcours(teintes[0], teintes[1], 1) < 180 ? 1 : -1
  const arc = parcours(teintes[0], teintes[6], sens)
  if (a.c >= SEUIL_GRIS) {
    // Tolérance d'arrondi des hex des deux côtés : un accent pris pour départ peut tomber à 359,9°.
    const versAccent = parcours(teintes[0], a.h, sens)
    expect(versAccent > 359 ? 0 : versAccent).toBeLessThanOrEqual(arc + 1)
  }

  expect(mesurerRampe(rampe).couverture).toBeGreaterThanOrEqual(SEUIL_COUVERTURE)

  // Aucune couleur hors gamut AVANT l'arrondi en hex : la chroma est déjà à la frontière ou dedans.
  for (const s of stopsAccordes(primaire, accent)) expect(clampChromaToGamut(s.l, s.c, s.h)).toBe(s.c)
  return rampe
}

describe('rampeAccordee (AC1)', () => {
  it('thème par défaut : 7 hex, déterministe, départ sur la principale, accent sur l’arc, ≥ 180°, dans le gamut', () => {
    verifierAc1(milieuDeRampe(DEFAULT_THEME.primary_ramp as string[]), DEFAULT_THEME.accent_color as string)
  })

  it('un arc de ARC_TEINTE degrés, sept teintes régulières', () => {
    const teintes = stopsAccordes('#4a7c59', '#a76528').map((s) => s.h)
    const pas = ARC_TEINTE / 6
    for (let i = 1; i < 7; i++) expect(ecart(teintes[i - 1], teintes[i])).toBeCloseTo(pas, 6)
  })

  it('les clartés alternent dans la bande 0,50 à 0,68', () => {
    const l = stopsAccordes('#4a7c59', '#a76528').map((s) => s.l)
    for (const v of l) {
      expect(v).toBeGreaterThanOrEqual(0.5)
      expect(v).toBeLessThanOrEqual(0.68)
    }
    for (let i = 1; i < 7; i++) expect(l[i]).not.toBe(l[i - 1])
  })

  it('l’arc part vers l’accent par le plus court chemin, dans les deux sens', () => {
    // Principale verte (~150°), accent rouge (~30°) : sens décroissant ; accent bleu (~260°) : croissant.
    const versRouge = stopsAccordes('#2d6a4f', '#c0392b').map((s) => s.h)
    expect(parcours(versRouge[0], versRouge[1], -1)).toBeLessThan(180)
    const versBleu = stopsAccordes('#2d6a4f', '#3050c0').map((s) => s.h)
    expect(parcours(versBleu[0], versBleu[1], 1)).toBeLessThan(180)
  })

  it('jamais une rampe de boue : une principale et un accent bruns donnent des teintes variées', () => {
    const rampe = verifierAc1('#8a5a20', '#8c3b1a')
    const m = mesurerRampe(rampe)
    expect(m.saturationFaible).toEqual([])
    expect(m.couverture).toBeGreaterThanOrEqual(SEUIL_COUVERTURE)
  })
})

describe('rampeAccordee : cas limites (AC2)', () => {
  it('principale grise : l’arc part de l’accent', () => {
    const rampe = verifierAc1('#808080', '#a76528')
    expect(ecart(hexToOklch(rampe[0]).h, hexToOklch('#a76528').h)).toBeLessThanOrEqual(15)
  })

  it('accent gris : l’arc part de la principale, sens croissant', () => {
    const rampe = verifierAc1('#4a7c59', '#777777')
    const teintes = rampe.map((c) => hexToOklch(c).h)
    expect(parcours(teintes[0], teintes[1], 1)).toBeLessThan(180)
  })

  it('les deux grises : arc depuis 0° par convention, couverture tenue, aucune couleur terne', () => {
    const stops = stopsAccordes('#808080', '#777777')
    expect(stops[0].h).toBe(0)
    const rampe = verifierAc1('#808080', '#777777')
    expect(mesurerRampe(rampe).saturationFaible).toEqual([])
  })

  it('principale égale à l’accent : l’arc part de leur teinte, sens croissant', () => {
    const rampe = verifierAc1('#a76528', '#a76528')
    const teintes = rampe.map((c) => hexToOklch(c).h)
    expect(parcours(teintes[0], teintes[1], 1)).toBeLessThan(180)
  })

  it('thème par défaut : résultat figé', () => {
    const rampe = rampeAccordee(milieuDeRampe(DEFAULT_THEME.primary_ramp as string[]), DEFAULT_THEME.accent_color as string)
    expect(rampe).toMatchSnapshot('rampe accordée du thème par défaut')
  })
})

describe('milieuDeRampe', () => {
  it('rend la couleur du milieu, l’inférieure pour un compte pair', () => {
    expect(milieuDeRampe(['#000001', '#000002', '#000003', '#000004', '#000005'])).toBe('#000003')
    expect(milieuDeRampe(['#000001', '#000002', '#000003', '#000004'])).toBe('#000002')
    expect(milieuDeRampe(['#000001'])).toBe('#000001')
  })
})

describe('mesurerRampe (AC3)', () => {
  it('DEFAULT_RAMP : aucun échec', () => {
    const m = mesurerRampe(DEFAULT_RAMP)
    expect(m.voisinesProches).toEqual([])
    expect(m.saturationFaible).toEqual([])
    expect(m.couverture).toBeGreaterThanOrEqual(SEUIL_COUVERTURE)
    expect(avertissementsRampe(m)).toEqual([])
  })

  it('sept gris : tous les échecs', () => {
    const gris = ['#808080', '#808080', '#868686', '#868686', '#8c8c8c', '#8c8c8c', '#909090']
    const m = mesurerRampe(gris)
    expect(m.voisinesProches.length).toBeGreaterThan(0)
    expect(m.saturationFaible).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(m.couverture).toBe(0)
    expect(avertissementsRampe(m)).toHaveLength(3)
  })

  it('voisines identiques : la paire est nommée, le reste passe', () => {
    const rampe = [...DEFAULT_RAMP]
    rampe[3] = rampe[2]
    const m = mesurerRampe(rampe)
    expect(m.voisinesProches).toEqual([[2, 3]])
    expect(avertissementsRampe(m)).toEqual(['Deux couleurs voisines se ressemblent beaucoup : la 3 et la 4.'])
  })

  it('les phrases au pluriel', () => {
    expect(
      avertissementsRampe({ voisinesProches: [[0, 1], [4, 5]], saturationFaible: [0, 1, 4], couverture: 200 }),
    ).toEqual([
      'Des couleurs voisines se ressemblent beaucoup : la 1 et la 2, la 5 et la 6.',
      'Les couleurs 1, 2 et 5 sont ternes : elles se distinguent mal dans les graphiques.',
    ])
  })

  it('un gris de bruit n’élargit pas la couverture', () => {
    // Deux verts proches et un quasi-gris dont la teinte est du bruit : la couverture reste étroite.
    expect(mesurerRampe(['#2d6a4f', '#40916c', '#808081']).couverture).toBeLessThan(30)
  })
})

describe('les 14 préréglages du labo couleurs (AC5)', () => {
  it.each(labo.prereglages.map((p) => [p.id, p.primaire, p.accent]))('%s : AC1 tenu, aucune mesure en échec', (_id, primaire, accent) => {
    const rampe = verifierAc1(primaire, accent)
    expect(avertissementsRampe(mesurerRampe(rampe))).toEqual([])
    // Garde ANTI-BOUE (c) de `useChartRamp.test.ts` : l'échantillonnage réel reste saturé.
    for (const c of generateCategoricalColors(12, rampe)) expect(hexToHsl(c).s).toBeGreaterThanOrEqual(0.25)
  })

  it('la fixture compte les 14 préréglages', () => {
    expect(labo.prereglages).toHaveLength(14)
  })
})
