// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-13 (AC-5) — tests du module pur d'anti-collision des labels de la Couronne.
 *
 * ⚠️ Ce fichier verrouille la **FORME** de la règle (SAT réel, ordre de priorité, exemption des
 * apparentés, déterminisme), jamais une géométrie particulière : les positions réelles dépendent du
 * layout et des données, et les figer transformerait une mesure en contrat.
 */
import { describe, it, expect } from 'vitest'
import {
  boiteLabel,
  seChevauchent,
  rejeterCollisions,
  largeurTexteSvg,
  type CandidatLabel,
} from '../radialLabelCollision'
import { CHAR_RATIO } from '../labelFit'
import { fitRangDessous, hauteurDeuxLignes } from '../rangVisible'

function candidat(o: Partial<CandidatLabel> = {}): CandidatLabel {
  return {
    x: 0,
    y: 0,
    rotateDeg: 0,
    dx: 0,
    anchor: 'start',
    largeur: 50,
    hauteur: 10,
    depth: 1,
    cheminId: 'A',
    ...o,
  }
}

describe('boiteLabel — la boîte suit l’ancrage et la rotation EFFECTIVEMENT rendus', () => {
  it('ancrage `start` : le texte part vers les x croissants', () => {
    const b = boiteLabel(candidat({ dx: 6, largeur: 40 }))
    expect(Math.min(...b.map(([x]) => x))).toBeCloseTo(6)
    expect(Math.max(...b.map(([x]) => x))).toBeCloseTo(46)
  })

  it('ancrage `end` : le texte rentre vers les x décroissants', () => {
    const b = boiteLabel(candidat({ dx: -6, anchor: 'end', largeur: 40 }))
    expect(Math.min(...b.map(([x]) => x))).toBeCloseTo(-46)
    expect(Math.max(...b.map(([x]) => x))).toBeCloseTo(-6)
  })

  it('la rotation fait pivoter la boîte autour de l’origine du label', () => {
    const b = boiteLabel(candidat({ x: 100, y: 0, rotateDeg: 90, largeur: 40, hauteur: 10 }))
    // À 90°, l'axe d'écriture devient l'axe Y : la boîte s'étend en ordonnée.
    expect(Math.max(...b.map(([, y]) => y))).toBeCloseTo(40)
    expect(Math.max(...b.map(([x]) => x)) - Math.min(...b.map(([x]) => x))).toBeCloseTo(10)
  })
})

describe('seChevauchent — SAT réel, pas une comparaison de boîtes alignées aux axes', () => {
  it('deux boîtes disjointes ne se chevauchent pas', () => {
    expect(seChevauchent(boiteLabel(candidat()), boiteLabel(candidat({ x: 500 })))).toBe(false)
  })

  it('deux boîtes superposées se chevauchent', () => {
    expect(seChevauchent(boiteLabel(candidat()), boiteLabel(candidat({ x: 10 })))).toBe(true)
  })

  /**
   * ⭐ **Le cas qui distingue le SAT d'une AABB.** Deux labels inclinés en sens opposés, décalés en
   * diagonale : leurs boîtes ENGLOBANTES se recouvrent largement, les rectangles réels non. Une
   * implémentation AABB rejetterait ici un label parfaitement lisible.
   */
  it('deux boîtes inclinées dont seules les AABB se recouvrent NE se chevauchent PAS', () => {
    // Deux labels PARALLÈLES à 45°, décalés perpendiculairement de ~28 px (≫ leur hauteur de 6).
    // Leurs boîtes englobantes se recouvrent sur un large carré ; les rectangles, jamais.
    const a = boiteLabel(candidat({ x: 0, y: 0, rotateDeg: 45, largeur: 80, hauteur: 6 }))
    const b = boiteLabel(candidat({ x: 20, y: -20, rotateDeg: 45, largeur: 80, hauteur: 6 }))
    const aabb = (p: ReadonlyArray<readonly [number, number]>) => ({
      x0: Math.min(...p.map(([x]) => x)),
      x1: Math.max(...p.map(([x]) => x)),
      y0: Math.min(...p.map(([, y]) => y)),
      y1: Math.max(...p.map(([, y]) => y)),
    })
    const A = aabb(a)
    const B = aabb(b)
    // Contrôle : les AABB se recouvrent bel et bien — sans ça le test serait vacu.
    expect(A.x1 > B.x0 && B.x1 > A.x0 && A.y1 > B.y0 && B.y1 > A.y0).toBe(true)
    expect(seChevauchent(a, b)).toBe(false)
  })
})

describe('rejeterCollisions — glouton par (profondeur ↑, largeur ↓), apparentés exemptés', () => {
  it('un candidat null (déjà écarté par la garde géométrique) reste rejeté et ne bloque personne', () => {
    const out = rejeterCollisions([null, candidat({ cheminId: 'B' })])
    expect(out).toEqual([false, true])
  })

  it('deux labels NON apparentés qui se recouvrent : le premier servi gagne', () => {
    const out = rejeterCollisions([
      candidat({ depth: 1, cheminId: 'A' }),
      candidat({ depth: 2, cheminId: 'B', x: 10 }),
    ])
    expect(out).toEqual([true, false])
  })

  /**
   * ⭐⭐ **L'ordre de priorité, et pourquoi il n'est pas « longueur décroissante » seul** (écart
   * assumé avec D7). Servir le plus profond d'abord ferait rejeter son parent, que la garde de
   * parenté ferait ensuite tomber avec lui : deux labels perdus au lieu d'un.
   */
  it('le PARENT est servi avant l’enfant, même quand l’enfant porte le nom le plus long', () => {
    const out = rejeterCollisions([
      candidat({ depth: 3, cheminId: 'X/Y/Z', largeur: 200, x: 0 }),
      candidat({ depth: 1, cheminId: 'W', largeur: 20, x: 5 }),
    ])
    // `W` (depth 1) est posé le premier malgré sa longueur ; `X/Y/Z` (non apparenté) tombe.
    expect(out).toEqual([false, true])
  })

  it('à profondeur ÉGALE, le nom le plus long l’emporte (il porte le plus d’information)', () => {
    const out = rejeterCollisions([
      candidat({ depth: 2, cheminId: 'A/court', largeur: 20 }),
      candidat({ depth: 2, cheminId: 'B/longuissime', largeur: 200 }),
    ])
    expect(out).toEqual([false, true])
  })

  /**
   * ⭐⭐ **L'exemption des apparentés — la décision centrale du module.** Un parent et son
   * descendant partagent la même radiale ; leur recouvrement est structurel et PRÉEXISTANT à 26-13.
   * Les rejeter déclenchait une cascade mesurée à 45 labels → 9 sur une branche dépliée.
   */
  it('un ancêtre et son descendant ne s’évincent JAMAIS, même superposés', () => {
    const out = rejeterCollisions([
      candidat({ depth: 1, cheminId: 'Animalia' }),
      candidat({ depth: 2, cheminId: 'Animalia/Arthropoda', x: 2 }),
      candidat({ depth: 3, cheminId: 'Animalia/Arthropoda/Insecta', x: 4 }),
    ])
    expect(out).toEqual([true, true, true])
  })

  it('⛔ la parenté par PRÉFIXE ne confond pas deux noms qui commencent pareil', () => {
    // `Animalia` n'est pas l'ancêtre de `AnimaliaBis` : le séparateur est exigé.
    const out = rejeterCollisions([
      candidat({ depth: 1, cheminId: 'Animalia' }),
      candidat({ depth: 1, cheminId: 'AnimaliaBis', x: 2 }),
    ])
    expect(out).toEqual([true, false])
  })

  /**
   * ⭐⭐ **Ce que « déterministe » veut dire ici — et ce que ça ne veut PAS dire.**
   *
   * Rappeler deux fois la fonction sur la MÊME référence ne prouve rien : `rejeterCollisions` est
   * pure, synchrone, sans entropie ; retirer le tie-break `|| a.i - b.i` du comparateur laisserait
   * un tel test vert (le tri de V8 est stable, la même entrée redonne la même sortie de toute
   * façon). Le risque réel est ailleurs : deux candidats ÉGAUX sur les deux premiers critères
   * (même profondeur, même largeur) doivent être départagés par l'ordre DFS, sinon le survivant
   * dépend de l'ordre d'insertion — et un re-render de survol ferait CLIGNOTER des noms.
   *
   * On éprouve donc le tie-break lui-même : à égalité parfaite, c'est le PREMIER en ordre DFS qui
   * garde sa place, quelle que soit la façon dont le tri interne a brassé les ex æquo.
   * Trouvé en revue adverse (26-13) — l'ancien test ne pouvait pas rougir.
   */
  it('ex æquo (même profondeur, même largeur) ⇒ le PREMIER en ordre DFS gagne, jamais l’autre', () => {
    const chevauchants = [
      candidat({ depth: 2, cheminId: 'A', largeur: 50 }),
      candidat({ depth: 2, cheminId: 'B', largeur: 50, x: 5 }),
    ]
    expect(rejeterCollisions(chevauchants)).toEqual([true, false])
    // Permutés, la scène est la même mais l'ordre DFS a changé : le verdict SUIT l'ordre, il ne
    // suit pas l'identité. C'est ce qui rend le rendu reproductible passe après passe.
    expect(rejeterCollisions([chevauchants[1], chevauchants[0]])).toEqual([true, false])
  })

  it('déterministe : deux appels sur les mêmes données retiennent exactement les mêmes labels', () => {
    const entree = [
      candidat({ depth: 2, cheminId: 'A', largeur: 50 }),
      candidat({ depth: 2, cheminId: 'B', largeur: 50, x: 5 }),
      candidat({ depth: 2, cheminId: 'C', largeur: 50, x: 500 }),
    ]
    expect(rejeterCollisions(entree)).toEqual(rejeterCollisions(entree))
  })

  it('⛔ n’est PAS un LOD déguisé : un nœud profond ISOLÉ dans du vide s’écrit', () => {
    const out = rejeterCollisions([
      candidat({ depth: 1, cheminId: 'A' }),
      candidat({ depth: 6, cheminId: 'Z/z/z/z/z/z', x: 9999 }),
    ])
    expect(out).toEqual([true, true])
  })

  it('liste vide ⇒ liste vide', () => {
    expect(rejeterCollisions([])).toEqual([])
  })
})

describe('largeurTexteSvg — métrique déterministe, comptée en POINTS DE CODE', () => {
  it('applique `CHAR_RATIO` au nombre de caractères visibles', () => {
    expect(largeurTexteSvg('Aves', 10)).toBeCloseTo(4 * 10 * CHAR_RATIO)
  })

  it('normalise en NFC — un `É` décomposé ne compte pas double', () => {
    expect(largeurTexteSvg('Érebidés'.normalize('NFD'), 10)).toBeCloseTo(
      largeurTexteSvg('Érebidés'.normalize('NFC'), 10)
    )
  })
})

describe('backlog-couronne-labels-3 (AC3) : la boîte compte les deux lignes quand le rang est écrit', () => {
  it('deux voisins dont les noms seuls ne se touchent pas, mais dont les blocs à deux lignes se toucheraient', () => {
    const fontLibelle = 12
    const rang = fitRangDessous({ longueur: 200, epaisseur: 100 }, fontLibelle, 'classe')!
    expect(rang).not.toBeNull()
    const bloc = hauteurDeuxLignes(fontLibelle, rang)
    // Deux libellés parallèles, l'un au-dessus de l'autre, écartés de plus d'une ligne mais de
    // moins d'un bloc.
    const pas = (fontLibelle + bloc) / 2
    expect(pas).toBeGreaterThan(fontLibelle)
    const a = { cheminId: 'Animalia/Chordata/Amphibia', depth: 1, largeur: 60 }
    const b = { cheminId: 'Animalia/Chordata/Squamata', depth: 1, largeur: 50, y: pas }
    const uneLigne = [candidat({ ...a, hauteur: fontLibelle }), candidat({ ...b, hauteur: fontLibelle })]
    expect(rejeterCollisions(uneLigne)).toEqual([true, true])
    const deuxLignes = [candidat({ ...a, hauteur: bloc }), candidat({ ...b, hauteur: bloc })]
    expect(rejeterCollisions(deuxLignes)).toEqual([true, false])
  })
})
