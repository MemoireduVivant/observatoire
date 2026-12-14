// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T6 / AC-R8, ADR-26-17) — **les rôles de couleur**.
 *
 * ⚠️ **Le plus important des trois est le premier** : le snapshot anti-régression de `'fill'`. Les
 * 4 représentations à pavage (Empilement · Rayonnement · Mosaïque · Galaxie) consomment
 * `colorForNode(node, ramp)` sans 3ᵉ argument ; si l'ajout du rôle déplaçait ne serait-ce qu'un
 * canal, **toute la page changerait de couleur** et rien d'autre ne le dirait.
 *
 * ⚠️ **Ce que ces tests verrouillent : la FORME, pas les nombres.** `LINK_L_FACTOR` / `LINK_C_DELTA`
 * sont des valeurs d'écran, à confirmer à la revue navigateur d'AC-R10 (question : *« à 913 liens fins
 * et translucides, ΔHue ≥ 40° suffit-il encore ? »*). Les figer dans un test transformerait un
 * réglage en contrat, et la revue ne pourrait plus rien ajuster sans faire rougir la suite.
 * **Exception assumée : `LINK_L_MAX`**, qui n'est pas un réglage esthétique mais le plafond au-delà
 * duquel WCAG 1.4.11 (≥ 3:1) n'est plus tenu — celui-là, le test le défend.
 *
 * ⚠️ **Trois écarts de fait avec AC-R8, tous mesurés et documentés à leur point d'usage** : le
 * « ΔHue ≥ 40° entre branches de niveau 1 » (le tronc n'a plus de teinte depuis ADR-26-22), le
 * « contraste sur fond sombre » (il n'y a pas de mode sombre dans ce dépôt), et « link plus saturé »
 * (impossible pour les couleurs déjà sombres — c'est la forme du gamut sRGB).
 */
import { describe, it, expect } from 'vitest'
import { colorForNode, type ColorableNode, type ColorRole } from '../partitionLayout'
import { SEGMENT_STROKE_DARKEN } from '../segmentStroke'
import { darkenHex, hexToRgb, contrastRatio } from '@/utils/colors'
import { rgbToOklch, maxChromaInGamut } from '@/utils/oklch'

/** Rampe d'une instance en service (`admin_config['theme'].chart_ramp` par défaut) — la charte de référence. */
const RAMP = ['#2d5016', '#4a7c23', '#6b9c3a', '#8fbc5a', '#b8d47e', '#cd853f', '#daa520']

const noeud = (o: Partial<ColorableNode>): ColorableNode => ({
  level: 3,
  classeIndex: 0,
  siblingIndex: 0,
  ...o,
})

/** Un échantillon couvrant tronc (classeIndex < 0) ET branches, à tous les rangs. */
const ECHANTILLON: Array<{ nom: string; node: ColorableNode }> = [
  { nom: 'racine', node: noeud({ level: 0, classeIndex: -1 }) },
  { nom: 'règne', node: noeud({ level: 1, classeIndex: -1, siblingIndex: 0 }) },
  { nom: 'règne (frère)', node: noeud({ level: 1, classeIndex: -1, siblingIndex: 1 }) },
  { nom: 'phylum', node: noeud({ level: 2, classeIndex: -1, siblingIndex: 0 }) },
  { nom: 'classe 0', node: noeud({ level: 3, classeIndex: 0 }) },
  { nom: 'classe 7', node: noeud({ level: 3, classeIndex: 7 }) },
  { nom: 'classe 24', node: noeud({ level: 3, classeIndex: 24 }) },
  { nom: 'ordre', node: noeud({ level: 4, classeIndex: 7 }) },
  { nom: 'famille', node: noeud({ level: 5, classeIndex: 7 }) },
  { nom: 'espèce', node: noeud({ level: 6, classeIndex: 7 }) },
]

const ROLES: ColorRole[] = ['fill', 'stroke', 'link', 'node']
const oklchOf = (hex: string) => {
  const { r, g, b } = hexToRgb(hex)
  return rgbToOklch(r, g, b)
}

describe('AC-R8 (1) — SNAPSHOT anti-régression : `fill` est strictement le comportement antérieur', () => {
  it('⭐ `colorForNode(n, ramp)` ≡ `colorForNode(n, ramp, "fill")`, nœud par nœud', () => {
    for (const { nom, node } of ECHANTILLON) {
      expect(colorForNode(node, RAMP), nom).toBe(colorForNode(node, RAMP, 'fill'))
    }
  })

  it('les valeurs de `fill` sont FIGÉES (toute dérive de palette rougit ici)', () => {
    const rendu = Object.fromEntries(ECHANTILLON.map(({ nom, node }) => [nom, colorForNode(node, RAMP)]))
    expect(rendu).toMatchInlineSnapshot(`
      {
        "classe 0": "#2a4d13",
        "classe 24": "#a35e0b",
        "classe 7": "#4b790d",
        "espèce": "#8bbe5c",
        "famille": "#8bbe5c",
        "ordre": "#6a9b39",
        "phylum": "#152e04",
        "racine": "#051400",
        "règne": "#0a1e00",
        "règne (frère)": "#152e04",
      }
    `)
  })

  it('rampe vide ⇒ noir, pour TOUS les rôles (aucun rôle ne fabrique une couleur ex nihilo)', () => {
    for (const role of ROLES) {
      expect(colorForNode(noeud({}), [], role)).toBe(colorForNode(noeud({}), [], 'fill'))
    }
  })
})

describe('AC-R8 (2) — un rôle ne déplace JAMAIS la teinte', () => {
  /**
   * C'est l'invariant qui remplace, ici, le « ΔHue ≥ 40° entre branches de niveau 1 » de l'AC.
   *
   * ⚠️ **Pourquoi il le remplace, et c'est un écart assumé** : depuis ADR-26-22 le NIVEAU 1 (règne)
   * et le niveau 2 (phylum) sont le **TRONC**, qui « ne consomme AUCUNE teinte » — il emprunte la
   * teinte d'ancrage de la charte. Deux règnes ont donc, par construction, un ΔHue de **0°** : la
   * variété y est portée par la CLARTÉ (`TRUNK_SIBLING_OFFSET`). L'AC a été écrite avant ce
   * renversement de palette (cf. registre : « snapshot ADR-26-17 à REFAIRE sur la palette
   * validée »). L'exiger à la lettre demanderait de re-teinter le tronc, c'est-à-dire de rouvrir
   * la story 26-1 dans ce diff — précisément ce que D0 interdit.
   *
   * Ce qui EST vrai, testable et utile : les 4 rôles d'un même nœud partagent exactement sa teinte.
   * Un rôle qui la déplacerait ferait changer d'identité une branche selon qu'on regarde son trait
   * ou son point.
   */
  it.each(['link', 'node'] as const)('rôle `%s` — même teinte que `fill`, seuls L et C bougent', (role) => {
    for (const { nom, node } of ECHANTILLON) {
      const fill = oklchOf(colorForNode(node, RAMP, 'fill'))
      // ⚠️ **On n'assert la teinte que là où il Y EN A une.** Le TRONC (règne, phylum, racine) est
      // délibérément quasi-neutre (`TRUNK_C_RATIO`, chroma ~0,05) : sa « teinte » est la teinte
      // d'ancrage empruntée à la charte, pas une identité. Sur un gris, `rgbToOklch` rend un angle
      // qui n'est plus qu'un artefact d'arrondi 8 bits — l'asserter testerait le bruit.
      if (fill.c < 0.02) continue
      const autre = oklchOf(colorForNode(node, RAMP, role))
      // Tolérance 1° : l'aller-retour OkLCH → sRGB 8 bits → OkLCH n'est pas exact.
      expect(Math.abs(autre.h - fill.h), `${nom} / ${role}`).toBeLessThan(1)
    }
  })

  it('rôle `stroke` — BYTE-IDENTIQUE à `darkenHex(fill, SEGMENT_STROKE_DARKEN)` (parité 26-2)', () => {
    // Assertion plus forte que « même teinte » : c'est la DÉFINITION de la parité avec les 4 reprs
    // à pavage (dont deux passent par le modifier Nivo `['darker', k]`). Un contour recalculé
    // « proprement » en OkLCH donnerait un 5ᵉ contour — la divergence que 26-2 a fermée.
    for (const { nom, node } of ECHANTILLON) {
      const fill = colorForNode(node, RAMP, 'fill')
      expect(colorForNode(node, RAMP, 'stroke'), nom).toBe(darkenHex(fill, SEGMENT_STROKE_DARKEN))
    }
  })
})

describe('AC-R8 (3) — la FORME des rôles `link` et `node`', () => {
  it('`link` est TOUJOURS plus sombre que `fill` — y compris sur le tronc déjà sombre', () => {
    // La modulation est un RATIO : un tronc à `L 0,17` reste une couleur (`0,1275`), là où un
    // écart absolu de −0,25 l'aurait mis à `−0,08` ⇒ noir, chroma 0, teinte perdue.
    for (const { nom, node } of ECHANTILLON) {
      const fill = oklchOf(colorForNode(node, RAMP, 'fill'))
      const link = oklchOf(colorForNode(node, RAMP, 'link'))
      expect(link.l, `${nom} — clarté`).toBeLessThan(fill.l)
      expect(link.l, `${nom} — jamais négatif`).toBeGreaterThan(0)
    }
  })

  it('`link` pousse la chroma AUSSI HAUT que le gamut le permet à sa nouvelle clarté', () => {
    /**
     * ⚠️ **« Plus saturé que `fill` » n'est PAS toujours atteignable, et ce n'est pas un défaut
     * d'implémentation : c'est la forme du gamut sRGB.** Le cône se rétrécit vers le noir — à
     * `L 0,285` (la classe la plus sombre passée en `link`), la chroma maximale vaut `0,0845`,
     * alors que son `fill` à `L 0,38` en portait `0,0947`. Aucune couleur affichable ne peut être à
     * la fois plus sombre ET plus saturée à cet endroit.
     *
     * L'invariant vrai, et celui qui mord, est donc : la chroma du lien est **le minimum entre le
     * gain demandé et le plafond du gamut**. Un `link` qui aurait oublié `LINK_C_DELTA` échouerait
     * la 1ʳᵉ branche ; un `link` qui n'écrêterait pas produirait une couleur hors gamut, écrêtée
     * canal par canal par `oklchToHex` — ce qui déplacerait la TEINTE de 10 à 20° en silence.
     */
    for (let i = 0; i < 25; i++) {
      for (const level of [3, 4, 5]) {
        const n = noeud({ level, classeIndex: i })
        const fill = oklchOf(colorForNode(n, RAMP, 'fill'))
        const link = oklchOf(colorForNode(n, RAMP, 'link'))
        const plafond = maxChromaInGamut(link.l, link.h)
        const attendu = Math.min(fill.c + 0.1, plafond)
        expect(link.c, `classe ${i} / level ${level}`).toBeCloseTo(attendu, 2)
        if (plafond > fill.c) {
          expect(link.c, `classe ${i} / level ${level} — gain réel`).toBeGreaterThan(fill.c)
        }
      }
    }
  })

  it('`node` est à PLEINE saturation : sa chroma ne peut pas être augmentée sans sortir du gamut', () => {
    for (const { nom, node } of ECHANTILLON) {
      const fill = oklchOf(colorForNode(node, RAMP, 'fill'))
      const point = oklchOf(colorForNode(node, RAMP, 'node'))
      expect(point.c, `${nom}`).toBeGreaterThanOrEqual(fill.c - 1e-6)
    }
    // Sur une branche colorée, le gain est réel (pas un no-op déguisé).
    const classe = noeud({ level: 3, classeIndex: 7 })
    expect(oklchOf(colorForNode(classe, RAMP, 'node')).c).toBeGreaterThan(
      oklchOf(colorForNode(classe, RAMP, 'fill')).c
    )
  })
})

describe('AC-R8 (4) — contraste `link` vs fond ≥ 3:1 (WCAG 1.4.11, ratio CALCULÉ)', () => {
  /**
   * ⚠️⚠️ **DEUX corrections de fait sur cet AC, mesurées et non négociées.**
   *
   * **1. Il n'y a qu'UN fond, parce qu'il n'y a PAS de mode sombre dans ce dépôt.** Vérifié :
   * aucun `prefers-color-scheme`, aucune classe `dark:` active (le constat est déjà écrit dans
   * `src/components/especes/RepartitionJauge.tsx:39`). La couronne est rendue dans un `.modern-card`
   * translucide posé sur `body { background: #f3f4f6 }` (`globals.css:72`). Tester un « thème
   * sombre » ici serait tester une surface qui n'existe pas. *(Conséquence sur AC-R10 : les
   * « captures clair ET sombre » se réduisent à un seul jeu — consigné en Completion Note.)*
   *
   * **2. Le seuil 3:1 sur DEUX fonds opposés était de toute façon arithmétiquement incompatible
   * avec le dégradé de clarté que veut ADR-26-17.** Pour tenir 3:1 contre `#f3f4f6` il faut une
   * luminance relative ≤ 0,266 ; contre `#1a1a1a`, ≥ 0,131. Une couleur unique doit donc vivre dans
   * la bande `[0,131 ; 0,266]` — soit une clarté quasi CONSTANTE, l'exact contraire du « dégradé qui
   * s'éclaircit du centre vers la frange » qui est la raison d'être du rôle `link`. Les deux
   * exigences ne pouvaient pas être satisfaites ensemble ; c'est le fond réel qui tranche.
   */
  const FOND = '#f3f4f6' // `globals.css:72` — le fond de page sous la card translucide

  it('chaque teinte de branche atteint 3:1 en rôle `link` (25 classes × 3 rangs)', () => {
    for (let i = 0; i < 25; i++) {
      for (const level of [3, 4, 5]) {
        const c = colorForNode(noeud({ level, classeIndex: i }), RAMP, 'link')
        expect(contrastRatio(c, FOND), `classe ${i} / level ${level}`).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('⭐ le rôle `link` AMÉLIORE le contraste par rapport à `fill` — c’est sa raison d’être', () => {
    // Sans ce test, un `link` qui ÉCLAIRCIRAIT resterait « une couleur dérivée de la charte » et
    // passerait toutes les autres assertions, en rendant les 913 liens moins lisibles qu'avant.
    for (let i = 0; i < 25; i++) {
      const n = noeud({ level: 5, classeIndex: i })
      expect(contrastRatio(colorForNode(n, RAMP, 'link'), FOND), `classe ${i}`).toBeGreaterThan(
        contrastRatio(colorForNode(n, RAMP, 'fill'), FOND)
      )
    }
  })
})
