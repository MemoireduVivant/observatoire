// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-5 — **AC-A11Y-1 / AC-A11Y-2 / AC-A11Y-3 : le contraste des labels de l'arbre du vivant,
 * MESURÉ et GRAVÉ.** Ce fichier ne dessine rien : il chiffre, et il rougit si un chiffre bouge.
 *
 * ⭐ **Deux régimes, deux seuils, deux sorties — ne pas les confondre.**
 *
 *  · **Régime A — hors cross-filter** : `getContrastTextColor(fill)` choisit *le meilleur des deux*
 *    (`#ffffff` ou `#1a1a1a`) ; il ne garantit **pas** 4,5:1, son plancher arithmétique est ≈ 4,18:1
 *    (atteint quand les deux candidats s'égalisent). Les combinaisons sous 4,5:1 ne sont donc **pas
 *    un bug** : c'est la borne du procédé. Ce qui est gravé ici est **≥ 3:1** (WCAG AA texte large
 *    + 1.4.11 non-text contrast).
 *    ⛔ **Interdit de remonter ce seuil à 4,5:1.** Cela contraindrait la clarté de la palette
 *    d'ADR-26-22, validée au gate visuel **après quatre rejets du porteur** : le test casserait une
 *    couleur approuvée, ce qui n'est pas le rôle d'un test.
 *
 *  · **Régime B — sous cross-filter** : un segment non actif est peint à `fill-opacity` par-dessus
 *    son parent ; la couleur PERÇUE est un mélange. Servir le texte calculé sur la teinte PLEINE
 *    était un **défaut réel**, mesuré et corrigé par `contrastTextColorOver` (story 26-5).
 *
 * ⚠️ **Le protocole anti-tautologie a été exécuté** (Dev Notes 26-5, « tout test écrit ici doit être
 * rendu ROUGE une fois, à la main ») : chaque assertion de seuil ci-dessous a été forcée à 4,5 et
 * confirmée rouge avant d'être ramenée à 3. Les compteurs `attendus` en fin de balayage sont là pour
 * qu'un test ne puisse pas devenir vert **en cessant de comparer** — le mode d'échec le plus discret
 * d'un balayage.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { colorForNode, CLASSE_LEVEL } from '../partitionLayout'
import {
  getContrastTextColor,
  contrastTextColorOver,
  compositeOver,
  contrastRatio,
} from '@/utils/colors'
import { DIMMED_OPACITY, DIMMED_LABEL_OPACITY, PAGE_BACKGROUND, LABEL_HALO as HALO, couleurLibelle, couleurLibelleHalo } from '../segmentPaint'
import { DEFAULT_RAMP } from '@/hooks/useChartRamp'

/**
 * **Cardinalité d'une base réelle** — la surface réellement peinte par les représentations :
 *  · `level` 0→6      : racine → famille (`TRUNK_L_BY_LEVEL` couvre 7 rangs) ;
 *  · `classeIndex` −1→29 : `-1` = tronc (Règne/Phylum, aucune teinte consommée), 0→29 = les classes
 *    (la base mesurée en compte ~25 ; on balaie 30 pour couvrir un tenant plus riche sans réécrire le test) ;
 *  · `siblingIndex` 0→5 : le micro-décalage de clarté du tronc est calculé sur la PARITÉ de l'index,
 *    donc 6 valeurs couvrent les deux branches plusieurs fois.
 *
 * ⇒ **7 × 31 × 6 = 1 302 combinaisons.** Le chiffre est assérté : un balayage qui rétrécit en
 * silence est un balayage qui ment.
 */
const LEVELS = [0, 1, 2, 3, 4, 5, 6] as const
const CLASSE_INDEXES = Array.from({ length: 31 }, (_, i) => i - 1) // −1 … 29
const SIBLINGS = [0, 1, 2, 3, 4, 5] as const
const CARDINALITE = LEVELS.length * CLASSE_INDEXES.length * SIBLINGS.length // 1302

/** Énumère les remplissages de la cardinalité mesurée sur la rampe par défaut. */
function* remplissages(): Generator<{ fill: string; etiquette: string }> {
  for (const level of LEVELS)
    for (const classeIndex of CLASSE_INDEXES)
      for (const siblingIndex of SIBLINGS)
        yield {
          fill: colorForNode({ level, classeIndex, siblingIndex }, DEFAULT_RAMP, 'fill'),
          etiquette: `level ${level} / classeIndex ${classeIndex} / sibling ${siblingIndex}`,
        }
}

describe('AC-A11Y-1 — contraste HORS cross-filter, gravé à ≥ 3:1 sur les 1 302 combinaisons', () => {
  it('aucune combinaison sous 3:1 — et le PIRE CAS + la MÉDIANE sont chiffrés dans le diff', () => {
    const ratios: number[] = []
    let pire = { ratio: Number.POSITIVE_INFINITY, fill: '', texte: '', etiquette: '' }
    let sous45 = 0

    for (const { fill, etiquette } of remplissages()) {
      const texte = getContrastTextColor(fill)
      const ratio = contrastRatio(texte, fill)
      // ⛔ SEUIL 3, JAMAIS 4,5 (cf. en-tête). Le protocole anti-tautologie a confirmé qu'à 4,5 cette
      // ligne rougit sur 150 combinaisons — elle mord donc bien sur une dérive de palette.
      expect(ratio, `${etiquette} — fill ${fill} / texte ${texte}`).toBeGreaterThanOrEqual(3)
      ratios.push(ratio)
      if (ratio < pire.ratio) pire = { ratio, fill, texte, etiquette }
      if (ratio < 4.5) sous45++
    }

    // Garde anti-balayage-vide : le générateur doit avoir produit la cardinalité annoncée.
    expect(ratios).toHaveLength(CARDINALITE)
    expect(CARDINALITE).toBe(1302)

    ratios.sort((a, b) => a - b)
    const mediane = ratios[Math.floor(ratios.length / 2)]

    /**
     * ⭐ **Les chiffres MESURÉS le 2026-07-28, gravés pour qu'une dérive se lise dans le diff.**
     * Une conformité non chiffrée se re-suppose à chaque story ; un chiffre, lui, se compare.
     *
     *   PIRE CAS   : 4,20 : 1   (fill `#cb5927`, texte `#ffffff`, level 4)
     *   MÉDIANE    : 6,10 : 1
     *   sous 4,5:1 : 150 / 1302   ← borne du procédé, PAS un bug (cf. en-tête)
     *   sous 3,0:1 :   0 / 1302   ← l'invariant gravé ci-dessus
     *
     * Tolérances larges à dessein : ces bornes attrapent un **changement de nature** de la palette
     * (une rampe qui s'assombrit, un rôle qui déplace la clarté), pas un arrondi de dernier chiffre.
     */
    expect(pire.ratio).toBeGreaterThanOrEqual(4.0)
    expect(pire.ratio).toBeLessThan(4.5)
    expect(pire.fill).toBe('#cb5927')
    expect(pire.texte).toBe('#ffffff')
    expect(mediane).toBeGreaterThan(5.5)
    expect(mediane).toBeLessThan(6.5)
    expect(sous45).toBe(150)
  })
})

describe('AC-A11Y-2 — contraste SOUS cross-filter, calculé sur la couleur COMPOSÉE', () => {
  it('NON-RÉGRESSION : `opacity === 1` est BYTE-IDENTIQUE à `getContrastTextColor` (1 302 combinaisons)', () => {
    // ⭐ C'est LA garde du chemin nominal (aucune sélection posée) : le rendu au repos ne doit pas
    // changer d'un octet. Elle doit rester une CONSÉQUENCE de l'arithmétique de compositing, jamais
    // un court-circuit `if (opacity === 1)` — sinon elle cesse de prouver quoi que ce soit.
    let compares = 0
    for (const { fill, etiquette } of remplissages()) {
      expect(contrastTextColorOver(fill, PAGE_BACKGROUND, 1), etiquette).toBe(getContrastTextColor(fill))
      compares++
    }
    expect(compares).toBe(CARDINALITE)
  })

  it('le DÉFAUT existait : le texte servi sur la teinte pleine tombait sous 3:1 sur 684 / 1 302', () => {
    // ⚠️ **Ce test prouve que le correctif corrige QUELQUE CHOSE.** Sans lui, la ligne suivante
    // (« 0 sous 3:1 après correction ») serait vraie même si le défaut n'avait jamais existé — une
    // ancre-test tautologique au sens du registre des invariants.
    let sous3Avant = 0
    let pireAvant = Number.POSITIVE_INFINITY
    for (const { fill } of remplissages()) {
      const rendu = compositeOver(fill, PAGE_BACKGROUND, DIMMED_OPACITY)
      const ratioServiAvant = contrastRatio(getContrastTextColor(fill), rendu) // l'ANCIEN calcul
      if (ratioServiAvant < 3) sous3Avant++
      pireAvant = Math.min(pireAvant, ratioServiAvant)
    }
    expect(sous3Avant).toBe(684)
    expect(pireAvant).toBeLessThan(2.1) // mesuré 2,03 : 1 (fill #758100 → rendu #b4bb7b, texte blanc)
  })

  it('APRÈS correction : 0 / 1 302 sous 3:1 — le texte suit la couleur réellement peinte', () => {
    let pire = { ratio: Number.POSITIVE_INFINITY, rendu: '' }
    let compares = 0
    for (const { fill, etiquette } of remplissages()) {
      const rendu = compositeOver(fill, PAGE_BACKGROUND, DIMMED_OPACITY)
      const texte = contrastTextColorOver(fill, PAGE_BACKGROUND, DIMMED_OPACITY)
      const ratio = contrastRatio(texte, rendu)
      expect(ratio, `${etiquette} — rendu ${rendu} / texte ${texte}`).toBeGreaterThanOrEqual(3)
      if (ratio < pire.ratio) pire = { ratio, rendu }
      compares++
    }
    expect(compares).toBe(CARDINALITE)
    // Pire cas mesuré APRÈS correction : 4,54 : 1 (rendu #7a857e) — confortablement au-dessus de 3.
    expect(pire.ratio).toBeGreaterThan(4.0)
  })

  it('⭐ LE CAS NOMMÉ EN REVUE DE 26-9 : `classe:Aves`, au niveau du CHOIX de couleur', () => {
    /**
     * ⚠️⚠️ **Ce test mesure le CHOIX de la couleur de texte, PAS ce que voit l'œil.** Les deux
     * chiffres ci-dessous (2,59 et 6,71) comparent la couleur de texte *choisie* au segment
     * *composé* — ils prouvent que `contrastTextColorOver` choisit la bonne couleur, et rien de
     * plus. Le texte est ensuite peint à sa PROPRE `fill-opacity` par-dessus ce segment : le
     * contraste réellement à l'écran est mesuré dans le bloc « À L'ÉCRAN » ci-dessous, et c'est
     * lui qui porte l'AC.
     *
     * ⭐ **Rectification de la « correction de fait » de la première passe de 26-5.** Elle
     * déclarait le « ~1,6 : 1 » du registre *faux* et le remplaçait par 2,59 : 1. C'est l'inverse :
     * `1,68 : 1` est le contraste **à l'écran** (texte blanc délavé à 0,5 → `#cad3c4` sur
     * `#95a689`), donc le registre décrivait le bon phénomène. `2,59 : 1` est un chiffre
     * intermédiaire, valide seulement si l'on oublie l'opacité du texte — l'oubli qui a laissé le
     * correctif incomplet. Les deux sont gravés ici pour que la confusion ne se reproduise pas.
     *
     * Le couple est FIGÉ EN DUR (`#37581c` → `#95a689`) et non recalculé depuis une rampe tenant :
     * c'est un cas de RÉGRESSION historique, il doit rester lisible même si la rampe change.
     */
    const FILL_AVES = '#37581c'
    const RENDU_ECRAN = '#95a689'
    expect(compositeOver(FILL_AVES, PAGE_BACKGROUND, DIMMED_OPACITY)).toBe(RENDU_ECRAN)

    // AVANT — le texte calculé sur la teinte pleine est BLANC, illisible sur le rendu réel.
    expect(getContrastTextColor(FILL_AVES)).toBe('#ffffff')
    expect(contrastRatio('#ffffff', RENDU_ECRAN)).toBeCloseTo(2.59, 2)

    // APRÈS — le texte calculé sur la couleur composée est SOMBRE, et le contraste est confortable.
    const corrige = contrastTextColorOver(FILL_AVES, PAGE_BACKGROUND, DIMMED_OPACITY)
    expect(corrige).toBe('#1a1a1a')
    expect(contrastRatio(corrige, RENDU_ECRAN)).toBeCloseTo(6.71, 2)
  })
})

/**
 * ⭐⭐ **AC-A11Y-2, PASSE 2 — le contraste À L'ÉCRAN, les DEUX compositings inclus.** Correctif de
 * revue de code de 26-5 : la première passe ne modélisait que l'estompage du SEGMENT et concluait
 * « 0 / 1 302 sous 3:1 ». Le label est pourtant peint **une seconde fois**, à sa propre
 * `fill-opacity`, par-dessus ce segment déjà composé — et tant que cette opacité valait
 * `DIMMED_OPACITY`, le texte était tiré vers la couleur même dont il devait se détacher.
 *
 * ⇒ Le correctif choisissait la bonne couleur **et la délavait aussitôt**. Le seuil n'était donc
 * pas tenu : c'est ce bloc qui le tient, et c'est lui — pas le précédent — qui porte l'AC.
 */
describe("AC-A11Y-2 — À L'ÉCRAN : les DEUX passes de compositing (segment PUIS label)", () => {
  /** Couleur du texte telle qu'un lecteur la voit : choisie sur le segment composé, puis délavée. */
  function rendus(fill: string, labelOpacity: number) {
    const segment = compositeOver(fill, PAGE_BACKGROUND, DIMMED_OPACITY)
    const texte = compositeOver(contrastTextColorOver(fill, PAGE_BACKGROUND, DIMMED_OPACITY), segment, labelOpacity)
    return { segment, texte, ratio: contrastRatio(texte, segment) }
  }

  it('⛔ LE DÉFAUT : à `DIMMED_OPACITY`, le label retombe sous 3:1 sur 1 218 / 1 302', () => {
    // ⚠️ Ancre anti-tautologie : sans elle, l'assertion suivante serait vraie même si le défaut
    // n'avait jamais existé. 1 218 / 1 302 — c'est-à-dire PIRE que les 684 que la passe 1 croyait
    // avoir corrigés : délaver le texte annule le bénéfice d'en avoir bien choisi la couleur.
    let sous3 = 0
    let pire = Number.POSITIVE_INFINITY
    for (const { fill } of remplissages()) {
      const { ratio } = rendus(fill, DIMMED_OPACITY)
      if (ratio < 3) sous3++
      pire = Math.min(pire, ratio)
    }
    expect(sous3).toBe(1218)
    expect(pire).toBeLessThan(2.2) // mesuré 2,16 : 1
  })

  it('mémoire du correctif de 26-5 : à `DIMMED_LABEL_OPACITY` délavé, le pire cas était 3,52 : 1', () => {
    // ⚠️ Ce chiffre est celui du MODÈLE D'AVANT `backlog-arbre-couleurs-1` (texte délavé par
    // `fill-opacity`, segment supposé seul sur la page). Gardé pour que la reprise se lise.
    const pire = Math.min(...[...remplissages()].map(({ fill }) => rendus(fill, DIMMED_LABEL_OPACITY).ratio))
    expect(pire).toBeGreaterThan(3.4)
    expect(pire).toBeLessThan(3.7)
  })

  /**
   * ⭐ **Story `backlog-arbre-couleurs-1` (D1-3, D1-8), le modèle d'aujourd'hui.** Le segment est
   * peint opaque (`couleurPeinte`), et le libellé est `couleurLibelle(peinte, estompe)` : pré-mélangé
   * vers la couleur peinte seulement s'il garde `SEUIL_LISIBILITE`, plein sinon. Mesuré au premier
   * vert sur les 1 302 combinaisons estompées (une couche, Empilement et Rayonnement) :
   *
   *   PIRE CAS        : 4,50 : 1   (peinte `#bd9098`)
   *   sous 4,5:1      :    0 / 1302
   *   pré-mélangés    : 1164 / 1302   ← la hiérarchie est gardée là où elle ne coûte rien
   *
   * La Mosaïque, qui empile, et 500 couleurs hors rampe sont balayées dans `segmentPaint.test.ts`.
   */
  it('APRÈS : `couleurLibelle` sur la couleur peinte, 0 / 1 302 sous 4,5:1', () => {
    let compares = 0
    let premelanges = 0
    let pire = Number.POSITIVE_INFINITY
    for (const { fill, etiquette } of remplissages()) {
      const peinte = compositeOver(fill, PAGE_BACKGROUND, DIMMED_OPACITY)
      const texte = couleurLibelle(peinte, true)
      const ratio = contrastRatio(texte, peinte)
      expect(ratio, `${etiquette}, peinte ${peinte} / texte ${texte}`).toBeGreaterThanOrEqual(4.5)
      if (texte !== getContrastTextColor(peinte)) premelanges++
      pire = Math.min(pire, ratio)
      compares++
    }
    expect(compares).toBe(CARDINALITE)
    expect(pire).toBeLessThan(4.6)
    // La borne basse attrape un `couleurLibelle` qui abandonnerait le pré-mélange partout (la
    // hiérarchie visuelle disparaîtrait sans qu'aucun contraste ne baisse).
    expect(premelanges).toBe(1164)
  })

  it('⛔ `DIMMED_LABEL_OPACITY` reste un retrait : ≥ 0,8 et < 1', () => {
    expect(DIMMED_LABEL_OPACITY).toBeGreaterThanOrEqual(0.8)
    expect(DIMMED_LABEL_OPACITY).toBeLessThan(1) // le label doit rester en RETRAIT (affordance)
  })

  it('⭐ `classe:Aves` À L\'ÉCRAN : 1,68 : 1 avant, 4,73 : 1 après — le registre disait vrai', () => {
    // ⚠️ **C'est le chiffre du registre (« ~1,6 : 1 ») qui décrivait la réalité perçue**, et non le
    // « 2,59 : 1 » qui l'a remplacé en passe 1. Gravé pour clore la question.
    const SEGMENT = '#95a689'
    expect(compositeOver('#37581c', PAGE_BACKGROUND, DIMMED_OPACITY)).toBe(SEGMENT)
    // AVANT — blanc (choisi sur la teinte pleine) délavé à 0,5 sur le segment.
    expect(contrastRatio(compositeOver('#ffffff', SEGMENT, DIMMED_OPACITY), SEGMENT)).toBeCloseTo(1.68, 2)
    // APRÈS — `#1a1a1a` (choisi sur la couleur composée) délavé à `DIMMED_LABEL_OPACITY`.
    expect(rendus('#37581c', DIMMED_LABEL_OPACITY).ratio).toBeCloseTo(4.73, 2)
  })
})

describe('AC-A11Y-3, la COURONNE mesurée aussi (mémoire, reprise par l’AC6 de backlog-arbre-couleurs-1)', () => {
  /**
   * ⭐ **Elle est le cas à part, et c'est pour ça qu'elle a son propre bloc.** Ses labels ne sont pas
   * posés sur un segment mais **sur le fond de page**, en `#1a1a1a` (`LABEL_NEUTRAL`) avec un halo
   * blanc. Sous cross-filter, c'est le TEXTE lui-même qui est estompé par `fill-opacity` : la
   * couleur perçue du texte est un mélange vers le fond, et son contraste chute.
   *
   * ⇒ Elle n'a **pas** besoin de `contrastTextColorOver` (il n'y a pas de segment sous le texte),
   * mais elle avait bel et bien un défaut, et il est **traité par l'alignement de `DIMMED_OPACITY`**
   * (0,4 → 0,5, cf. `segmentPaint.ts`). C'est la mesure qui a tranché la divergence de D4.
   */
  const LABEL_NEUTRAL = '#1a1a1a'

  it('le défaut existait : à l’ancienne opacité 0,4 le label tombait à 2,47 : 1 (SOUS 3:1)', () => {
    const rendu = compositeOver(LABEL_NEUTRAL, PAGE_BACKGROUND, 0.4)
    expect(rendu).toBe('#9c9d9e')
    expect(contrastRatio(rendu, PAGE_BACKGROUND)).toBeCloseTo(2.47, 2)
    expect(contrastRatio(rendu, PAGE_BACKGROUND)).toBeLessThan(3) // ⛔ non conforme — le motif du fix
  })

  it('à l’opacité PARTAGÉE, le label estompé atteint 3,26 : 1 — conforme, et le chiffre est écrit', () => {
    const rendu = compositeOver(LABEL_NEUTRAL, PAGE_BACKGROUND, DIMMED_OPACITY)
    expect(rendu).toBe('#878788')
    expect(contrastRatio(rendu, PAGE_BACKGROUND)).toBeCloseTo(3.26, 2)
    expect(contrastRatio(rendu, PAGE_BACKGROUND)).toBeGreaterThanOrEqual(3)
  })

  it('⛔ la marge est MINCE : sous 0,46 d’opacité, un texte `#1a1a1a` estompé repasse sous 3:1', () => {
    // Garde-fou explicite : `DIMMED_OPACITY` n'est pas un curseur esthétique libre. ⚠️ La Couronne
    // n'en dépend plus (AC6 ci-dessous), mais l'Arbre (`TreeTaxonomique.tsx`, hors périmètre de
    // `backlog-arbre-couleurs-1`) estompe encore ses libellés par `fill-opacity` à cette valeur.
    expect(contrastRatio(compositeOver(LABEL_NEUTRAL, PAGE_BACKGROUND, 0.45), PAGE_BACKGROUND)).toBeLessThan(3)
    expect(DIMMED_OPACITY).toBeGreaterThanOrEqual(0.46)
  })

  it('AC6 (backlog-arbre-couleurs-1, D1-5) : un libellé estompé de la Couronne n’est plus délavé sous le plancher', () => {
    // Ses libellés sont posés sur le halo blanc, plus sur la page : `couleurLibelleHalo` ne mélange
    // vers le halo que si le seuil tient, et à 0,5 il ne tient jamais (cf. `segmentPaint.test.ts`).
    expect(couleurLibelleHalo(LABEL_NEUTRAL, true)).toBe(LABEL_NEUTRAL)
    expect(contrastRatio(couleurLibelleHalo(LABEL_NEUTRAL, true), HALO)).toBeGreaterThan(17)
  })
})

/**
 * ⭐ **AC-A11Y-4 (revue navigateur 26-11bis) — les labels COLORÉS de la Couronne.**
 *
 * Décision du porteur : ADR-26-17 (« colorer 161 labels volerait la vedette ») est **révoqué pour la
 * Couronne**. Motif retenu : l'argument était celui du *Rayonnement*, où la couleur
 * remplit des aires et où un label coloré concurrence son propre secteur ; dans la Couronne — « des
 * nœuds discrets dans du vide » — la couleur est rare, portée par des traits d'1 px, et un label
 * coloré ne concurrence rien : il **rattache**.
 *
 * ⚠️ **CE BLOC EST LA RAISON POUR LAQUELLE LA GARANTIE EXISTE.** Le contraste des labels colorés est
 * assuré en amont par `LINK_L_MAX = 0.6` (plafond de clarté du rôle `'link'`, `partitionLayout.ts`)
 * — mais ce plafond a été calibré contre `PAGE_BACKGROUND` pour WCAG **1.4.11** (non-texte, les
 * *traits*), et **AUCUN test ne le vérifiait sur le chemin TEXTE** : le balayage des 1 302
 * combinaisons ci-dessus n'énumère que le rôle `'fill'`. Peindre les labels en `'link'` en se
 * reposant sur une garantie non testée sur ce chemin, c'est exactement le motif d'échec muet que le
 * projet traque. D'où ce balayage dédié.
 *
 * Le fond de référence est **`#ffffff`** et non `PAGE_BACKGROUND` : sous un label, ce qui se trouve
 * derrière la lettre est le **halo** (`LABEL_HALO`), pas la page. Le halo est plus clair que le fond
 * ⇒ le ratio y est meilleur, mais c'est la surface réellement peinte qui doit être asséréee.
 *
 * ⛔ **SEUIL 3, JAMAIS 4,5** — même interdit qu'en tête de fichier, et pour la même raison : le
 * remonter contraindrait la clarté des rampes tenant.
 *
 * ⚠️ **Ce balayage-ci est CONFORTABLE, contrairement à celui des 1 302 remplissages.** Mesuré au
 * premier vert : **pire cas 6,66:1** (`#7e5400`, classeIndex 24), **médiane 10,31:1**. Il passerait
 * donc aussi à 4,5 — ce n'est PAS une raison de remonter le seuil : la marge appartient à la rampe
 * PAR DÉFAUT, pas au procédé (cf. le balayage « rampe pâle » ci-dessous, qui est le vrai pire cas
 * multi-tenant). Le protocole anti-tautologie a été appliqué en forçant le seuil **au-dessus de
 * 6,66** : le balayage rougit alors, il ne teste donc pas à vide.
 */
describe('AC-A11Y-4 — labels COLORÉS de la Couronne : rôle `link` sur halo blanc, ≥ 3:1', () => {
  /** Le halo de label, copie littérale de `LABEL_HALO` (`RadialTreeChart.tsx`). Non thémé (ADR-26-17). */
  const LABEL_HALO = '#ffffff'

  it('aucune teinte de label sous 3:1 sur le halo — balayage de la MÊME cardinalité', () => {
    const ratios: number[] = []
    let pire = { ratio: Number.POSITIVE_INFINITY, teinte: '', etiquette: '' }

    for (const level of LEVELS)
      for (const classeIndex of CLASSE_INDEXES)
        for (const siblingIndex of SIBLINGS) {
          // Reproduit EXACTEMENT la règle du composant : le tronc (`classeIndex < 0`) garde sa
          // teinte de rang ; la classe et sa descendance sont ancrées au rang CLASSE.
          const noeud = { level, classeIndex, siblingIndex }
          const teinte = colorForNode(
            classeIndex < 0 ? noeud : { ...noeud, level: CLASSE_LEVEL },
            DEFAULT_RAMP,
            'link'
          )
          const ratio = contrastRatio(teinte, LABEL_HALO)
          expect(ratio, `${`level ${level} / classeIndex ${classeIndex} / sibling ${siblingIndex}`} — teinte ${teinte}`).toBeGreaterThanOrEqual(3)
          ratios.push(ratio)
          if (ratio < pire.ratio)
            pire = { ratio, teinte, etiquette: `level ${level} / classeIndex ${classeIndex} / sibling ${siblingIndex}` }
        }

    expect(ratios).toHaveLength(CARDINALITE)
    ratios.sort((a, b) => a - b)
    // Chiffres du diff — le pire cas doit être LU en revue, pas deviné.
    console.log(
      `[AC-A11Y-4] pire ${pire.ratio.toFixed(2)}:1 (${pire.teinte}, ${pire.etiquette}) · médiane ${ratios[Math.floor(ratios.length / 2)].toFixed(2)}:1`
    )
  })

  /**
   * ⭐ **CE QUI PORTE RÉELLEMENT LA GARANTIE — et ce n'est PAS `LINK_L_MAX`.** Écrit après avoir vu
   * ce test rougir sur sa première rédaction, qui affirmait le contraire.
   *
   * `fillForNode` **normalise** la clarté d'une classe dans `[CLASSE_L_MIN, CLASSE_L_MIN +
   * CLASSE_L_SPAN]` = `[0,38 ; 0,64]` : seule la POSITION RELATIVE de l'échantillon dans la rampe
   * survit, jamais sa clarté absolue. Un tenant qui poserait sept pastels lumineux obtient donc
   * exactement la même bande de clarté qu'un tenant aux tons profonds. C'est cette normalisation —
   * et non le plafond du rôle `'link'` — qui rend les labels colorés sûrs pour TOUT tenant.
   *
   * `LINK_L_MAX = 0.6` ne mord pas sur ce chemin (`0,64 × LINK_L_FACTOR = 0,48`, loin sous le
   * plafond). Il mordrait sur un label peint à sa PROPRE clarté de rang (`palier > 0` ⇒ jusqu'à
   * `0,86`), c'est-à-dire précisément ce que l'ancrage au rang CLASSE évite. **L'ancrage classe est
   * donc aussi une décision d'a11y, pas seulement un choix d'encodage** (il était motivé en table
   * ronde par la lisibilité catégorielle : « le label doit dire *je suis un Insecte*, pas *je suis à
   * 62 % du rayon* »).
   */
  it('la garantie survit à une rampe tenant PATHOLOGIQUEMENT claire — la clarté est normalisée', () => {
    // Sept pastels quasi blancs : le pire cas qu'un `admin_config['theme.chart_ramp']` puisse poser.
    const RAMPE_PALE = ['#fff9c4', '#e1f5fe', '#f8bbd0', '#dcedc8', '#ffe0b2', '#e1bee7', '#b2ebf2']

    for (const classeIndex of CLASSE_INDEXES)
      for (const level of LEVELS) {
        const noeud = { level, classeIndex, siblingIndex: 0 }
        const teinte = colorForNode(
          classeIndex < 0 ? noeud : { ...noeud, level: CLASSE_LEVEL },
          RAMPE_PALE,
          'link'
        )
        expect(
          contrastRatio(teinte, LABEL_HALO),
          `rampe pâle — level ${level} / classeIndex ${classeIndex} — teinte ${teinte}`
        ).toBeGreaterThanOrEqual(3)
      }
  })

  it('⛔ l’ANCRAGE au rang CLASSE est ce qui borne la clarté — sans lui, les rangs profonds montent', () => {
    // Garde-fou de causalité, formulé sur la bonne cause. Peindre un label de FAMILLE à sa propre
    // clarté de rang (`palier = 2`) le rend strictement plus clair que son ancrage de classe :
    // c'est le décalage que `+ palier × BRANCH_L_STEP` produit, et que l'ancrage annule.
    // Retirer l'ancrage « pour simplifier » ferait remonter les labels de frange vers le plafond
    // `LINK_L_MAX` — sans qu'aucun autre test ne rougisse.
    const ancre = colorForNode({ level: CLASSE_LEVEL, classeIndex: 0, siblingIndex: 0 }, DEFAULT_RAMP, 'link')
    const famille = colorForNode({ level: 5, classeIndex: 0, siblingIndex: 0 }, DEFAULT_RAMP, 'link')
    expect(famille).not.toBe(ancre)
    expect(contrastRatio(famille, LABEL_HALO)).toBeLessThan(contrastRatio(ancre, LABEL_HALO))
  })
})

describe('le fond de page est une COPIE VERROUILLÉE de globals.css', () => {
  it('`PAGE_BACKGROUND` est exactement le `background` du `body`', () => {
    // ⚠️ Une variable CSS n'est pas lisible depuis un module pur, et le calcul de contraste doit
    // rester testable hors navigateur : la duplication est nécessaire. Ce test est ce qui l'empêche
    // de dériver — une refonte de `globals.css` qui changerait le fond ferait mentir TOUS les
    // chiffres ci-dessus, sans qu'aucun autre test ne bronche.
    const css = readFileSync(join(process.cwd(), 'src/styles/globals.css'), 'utf8')
    const bodyBlock = /\bbody\s*\{([\s\S]*?)\}/.exec(css)
    expect(bodyBlock, 'un bloc `body { … }` doit exister dans globals.css').not.toBeNull()
    const background = /background:\s*(#[0-9a-fA-F]{3,8})\s*;/.exec(bodyBlock![1])
    expect(background, 'le `body` doit porter un `background` hexadécimal littéral').not.toBeNull()
    expect(background![1].toLowerCase()).toBe(PAGE_BACKGROUND)
  })
})
