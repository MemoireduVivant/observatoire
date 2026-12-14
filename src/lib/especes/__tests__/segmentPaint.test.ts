// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-1` : la couleur PEINTE d'un segment est opaque et calculée par une
 * fonction pure, et le libellé lit cette couleur-là (D1-1, D1-3, D1-5, D1-8).
 *
 * ⭐ Ce fichier mesure ce que l'écran montre, pas ce que le code supposait : la Mosaïque empile ses
 * tuiles (parents d'abord), et le contraste d'un libellé se juge contre la PILE composée, pas contre
 * une couche posée sur le fond de page. La pile Lacertidés ci-dessous est relevée au navigateur sur
 * l'instance herpéto le 2026-10-26 (attributs `fill` des quatre `rect`, pixel rendu `#4d3b10`).
 */
import { describe, it, expect } from 'vitest'
import { colorForNode } from '../partitionLayout'
import { compositeOver, contrastRatio, getContrastTextColor, hexToRgb } from '@/utils/colors'
import { SEUIL_LISIBILITE } from '@/lib/themeResolve'
import { DEFAULT_RAMP } from '@/hooks/useChartRamp'
import {
  couleurLibelle,
  couleurLibelleHalo,
  couleurPeinte,
  DIMMED_LABEL_OPACITY,
  DIMMED_OPACITY,
  ETEINT_COULEUR,
  ETEINT_LABEL,
  ETEINT_OPACITY,
  LABEL_HALO,
  PAGE_BACKGROUND,
} from '../segmentPaint'

/** Écart maximal par canal entre deux `#rrggbb`. */
function ecartCanal(a: string, b: string): number {
  const x = hexToRgb(a)
  const y = hexToRgb(b)
  return Math.max(Math.abs(x.r - y.r), Math.abs(x.g - y.g), Math.abs(x.b - y.b))
}

/** Peint une pile (parents d'abord) comme la Mosaïque : chaque couche sur la couleur déjà peinte. */
function peindrePile(fills: string[], opacite: number): string[] {
  const peintes: string[] = []
  let dessous = PAGE_BACKGROUND
  for (const f of fills) {
    dessous = couleurPeinte(f, opacite, dessous)
    peintes.push(dessous)
  }
  return peintes
}

/** Plancher D1-8 : jamais moins lisible que ce que la couleur permet, plafonné à 4,5. */
function plancher(peinte: string): number {
  return Math.min(SEUIL_LISIBILITE, contrastRatio(getContrastTextColor(peinte), peinte))
}

/** Générateur à graine fixe (mulberry32) : 500 couleurs hors rampe, reproductibles. */
function couleursAleatoires(n: number, graine: number): string[] {
  let s = graine >>> 0
  const suivant = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return Array.from({ length: n }, () =>
    `#${Math.floor(suivant() * 0x1000000).toString(16).padStart(6, '0')}`,
  )
}

/** Cardinalité mesurée de `contrasteLabels.test.ts` : 7 niveaux × 31 index de classe × 6 rangs de fratrie. */
function remplissagesRampe(): string[] {
  const out: string[] = []
  for (let level = 0; level <= 6; level++)
    for (let classeIndex = -1; classeIndex <= 29; classeIndex++)
      for (let siblingIndex = 0; siblingIndex <= 5; siblingIndex++)
        out.push(colorForNode({ level, classeIndex, siblingIndex }, DEFAULT_RAMP, 'fill'))
  return out
}

const PILE_LACERTIDES = ['#221600', '#332400', '#463200', '#463200'] // Animalia > Chordata > Squamata > Lacertidae

describe('AC1, couleurPeinte, fonction pure', () => {
  it('opacité 1 rend la teinte, opacité 0 rend le fond', () => {
    expect(couleurPeinte('#B18400', 1, PAGE_BACKGROUND)).toBe('#b18400')
    expect(couleurPeinte('#b18400', 0, PAGE_BACKGROUND)).toBe(PAGE_BACKGROUND)
    expect(couleurPeinte('#b18400', 0, '#123456')).toBe('#123456')
  })

  it('est le compositing `source-over` du navigateur', () => {
    expect(couleurPeinte('#37581c', DIMMED_OPACITY, PAGE_BACKGROUND)).toBe('#95a689')
  })
})

describe('AC3, la Mosaïque peinte opaque reproduit la pile du navigateur', () => {
  it('pile Lacertidés estompée : `#4c3b0f` (mesure M4), à ±1 par canal', () => {
    const peintes = peindrePile(PILE_LACERTIDES, DIMMED_OPACITY)
    expect(ecartCanal(peintes[3], '#4c3b0f')).toBeLessThanOrEqual(1)
    // Le pixel réellement rendu, relevé au canvas : la pile tient aussi contre lui.
    expect(ecartCanal(peintes[3], '#4d3b10')).toBeLessThanOrEqual(1)
  })
})

describe('AC4, Lacertidés lisible', () => {
  it('le libellé est blanc (ou pré-mélangé) et tient 4,5:1 sur la couleur peinte', () => {
    const peinte = peindrePile(PILE_LACERTIDES, DIMMED_OPACITY)[3]
    expect(getContrastTextColor(peinte)).toBe('#ffffff')
    expect(contrastRatio('#ffffff', peinte)).toBeGreaterThan(10.5) // mesuré 10,86:1
    for (const estompe of [false, true]) {
      const texte = couleurLibelle(peinte, estompe)
      expect(contrastRatio(texte, peinte)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('⛔ le défaut d\'avant : le texte noir choisi sur UNE couche tombait à 1,49:1', () => {
    // Ancre anti-tautologie : l'ancien calcul supposait le segment posé seul sur la page, puis
    // délavait le texte à `DIMMED_LABEL_OPACITY` vers la pile réelle.
    const peinte = peindrePile(PILE_LACERTIDES, DIMMED_OPACITY)[3]
    const ancien = getContrastTextColor(compositeOver('#463200', PAGE_BACKGROUND, DIMMED_OPACITY))
    expect(ancien).toBe('#1a1a1a')
    expect(contrastRatio(compositeOver(ancien, peinte, DIMMED_LABEL_OPACITY), peinte)).toBeCloseTo(1.49, 1)
  })
})

describe('D1-3, couleurLibelle', () => {
  it('plein : le meilleur des deux textes sur la couleur peinte', () => {
    expect(couleurLibelle('#4c3b0f', false)).toBe('#ffffff')
    expect(couleurLibelle('#f3f4f6', false)).toBe('#1a1a1a')
  })

  it('estompé : pré-mélangé vers la couleur peinte quand le contraste le permet', () => {
    // Sur un fond très sombre, le blanc mélangé à 0,8 reste largement au-dessus de 4,5.
    const t = couleurLibelle('#1a1a1a', true)
    expect(t).not.toBe('#ffffff')
    expect(contrastRatio(t, '#1a1a1a')).toBeGreaterThanOrEqual(SEUIL_LISIBILITE)
  })

  it('estompé : texte plein quand le pré-mélange coûterait la lisibilité', () => {
    // `#cb5927` : pire cas de la rampe (4,20:1 en blanc plein), le mélange y passerait sous 4,5.
    expect(couleurLibelle('#cb5927', true)).toBe(getContrastTextColor('#cb5927'))
  })
})

describe('AC5, plancher sur tous les états (D1-8)', () => {
  const etats = [
    { nom: 'normal', opacite: 1, estompe: false, eteint: false },
    { nom: 'estompé', opacite: DIMMED_OPACITY, estompe: true, eteint: false },
    { nom: 'éteint', opacite: ETEINT_OPACITY, estompe: false, eteint: true },
    { nom: 'éteint sous sélection', opacite: ETEINT_OPACITY, estompe: true, eteint: true },
  ] as const

  function verifier(fills: string[], source: string): number {
    let compares = 0
    for (const fill of fills)
      for (const etat of etats)
        for (let profondeur = 1; profondeur <= 5; profondeur++) {
          // Une pile homogène de `profondeur` couches : le cas le plus sombre que la Mosaïque produit.
          const couche = etat.eteint ? ETEINT_COULEUR : fill
          const peinte = peindrePile(Array(profondeur).fill(couche), etat.opacite)[profondeur - 1]
          const texte = couleurLibelle(peinte, etat.estompe)
          expect(
            contrastRatio(texte, peinte),
            `${source} ${fill} / ${etat.nom} / profondeur ${profondeur} / peinte ${peinte} / texte ${texte}`,
          ).toBeGreaterThanOrEqual(plancher(peinte) - 1e-9)
          compares++
        }
    return compares
  }

  it('les 1 302 combinaisons de la rampe par défaut', () => {
    const fills = remplissagesRampe()
    expect(fills).toHaveLength(1302)
    expect(verifier(fills, 'rampe')).toBe(1302 * etats.length * 5)
  })

  it('500 couleurs quelconques à graine fixe (couleurs hors rampe des stories 3 et 6)', () => {
    const fills = couleursAleatoires(500, 20261026)
    expect(new Set(fills).size).toBeGreaterThan(490)
    expect(verifier(fills, 'aléatoire')).toBe(500 * etats.length * 5)
  })

  it('une pile hétérogène réelle (ancêtres de teintes différentes)', () => {
    for (const opacite of [1, DIMMED_OPACITY]) {
      for (const peinte of peindrePile(PILE_LACERTIDES, opacite)) {
        for (const estompe of [false, true]) {
          expect(contrastRatio(couleurLibelle(peinte, estompe), peinte)).toBeGreaterThanOrEqual(plancher(peinte) - 1e-9)
        }
      }
    }
  })
})

describe('AC6, Couronne : libellé estompé sur le halo blanc (D1-5)', () => {
  function plancherHalo(teinte: string): number {
    return Math.min(SEUIL_LISIBILITE, contrastRatio(teinte, LABEL_HALO))
  }

  it('non estompé : la teinte pleine, inchangée', () => {
    expect(couleurLibelleHalo('#7e5400', false)).toBe('#7e5400')
    expect(couleurLibelleHalo(ETEINT_LABEL, false)).toBe(ETEINT_LABEL)
  })

  it('estompé : pré-mélangé vers le halo seulement au-dessus du plancher', () => {
    // `#1a1a1a` (libellé neutre) mélangé à 0,5 vers le blanc : `#8d8d8d`, 3,3:1, sous 4,5 ⇒ plein.
    expect(couleurLibelleHalo('#1a1a1a', true)).toBe('#1a1a1a')
    // `#000000` mélangé à 0,5 vers le blanc : `#808080`, 3,95:1 ⇒ plein aussi.
    expect(couleurLibelleHalo('#000000', true)).toBe('#000000')
  })

  it('le plancher tient sur les teintes `link` de la rampe et 500 couleurs quelconques', () => {
    const teintes = [
      ...remplissagesRampe(),
      ...couleursAleatoires(500, 7),
      ETEINT_LABEL,
    ]
    for (const teinte of teintes)
      for (const estompe of [false, true]) {
        const t = couleurLibelleHalo(teinte, estompe)
        expect(contrastRatio(t, LABEL_HALO), `${teinte} / estompé ${estompe} / rendu ${t}`)
          .toBeGreaterThanOrEqual(plancherHalo(teinte) - 1e-9)
      }
  })

  it('⚠️ fait mesuré : à `DIMMED_OPACITY` sur blanc, aucun pré-mélange n\'atteint 4,5:1', () => {
    // Mélangé à 0,5 vers `#ffffff`, chaque canal vaut au moins 128 : luminance ≥ 0,216, donc
    // contraste ≤ 3,95:1. Sur la Couronne, un libellé estompé est donc TOUJOURS servi plein ; c'est
    // le noir pur, la teinte la plus sombre possible, qui fixe ce plafond.
    expect(contrastRatio(compositeOver('#000000', LABEL_HALO, DIMMED_OPACITY), LABEL_HALO)).toBeLessThan(4)
    for (const teinte of [...remplissagesRampe(), ...couleursAleatoires(500, 11)])
      expect(couleurLibelleHalo(teinte, true)).toBe(teinte.toLowerCase())
  })
})
