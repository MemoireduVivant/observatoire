// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T3) — la fixture **prouve qu'elle est le §2.8**.
 *
 * Sans ce fichier, `catalogueShape.ts` serait un tas de nombres plausibles : tous les tests de
 * budget (AC-R1..R4) et de clamp (AC-R9) passeraient sur une forme inventée, et l'échec serait
 * muet — exactement la faute que le dossier a déjà commise une fois (estimation fausse d'un
 * facteur 6, trois rounds de conception dessus).
 */
import { describe, it, expect } from 'vitest'
import {
  CATALOGUE_REEL,
  CATALOGUE_GONFLE,
  CATALOGUE_EXTREME,
  RANG_COUNTS,
  SQUELETTE,
  NOEUDS_OUVRABLES,
  DEPLIAGE_CLASSE,
  DEPLIAGE_ORDRE,
  AUTRES_CLASSES_MAX,
} from './fixtures/catalogueShape'
import { buildRadialTree, flattenRadial } from '../radialTreeAdapter'

/** Nœuds montés par un squelette de profondeur `baseLevel` (racine `Vivant` EXCLUE, comme le §2.8). */
function squelette(root: typeof CATALOGUE_REEL, baseLevel: number): number {
  return flattenRadial(buildRadialTree(root, { baseLevel, racine: null })).filter((n) => n.id !== '').length
}

const tousLesNoeuds = flattenRadial(buildRadialTree(CATALOGUE_REEL, { baseLevel: 6, racine: null }))

describe('catalogueShape — la forme mesurée du §2.8 (base réelle, 2026-07-27)', () => {
  it('nœuds par rang : 3 · 12 · 25 · 121 · 752 · 9 549', () => {
    const parRang = (level: number) => tousLesNoeuds.filter((n) => n.level === level).length
    expect(parRang(1)).toBe(RANG_COUNTS.regne)
    expect(parRang(2)).toBe(RANG_COUNTS.phylum)
    expect(parRang(3)).toBe(RANG_COUNTS.classe)
    expect(parRang(4)).toBe(RANG_COUNTS.ordre)
    expect(parRang(5)).toBe(RANG_COUNTS.famille)
    expect(parRang(6)).toBe(RANG_COUNTS.espece)
  })

  it('squelettes cumulés : Classe 40 · Ordre 161 · Famille 913 · tout 10 462', () => {
    expect(squelette(CATALOGUE_REEL, 3)).toBe(SQUELETTE.classe)
    expect(squelette(CATALOGUE_REEL, 4)).toBe(SQUELETTE.ordre)
    expect(squelette(CATALOGUE_REEL, 5)).toBe(SQUELETTE.famille)
    expect(squelette(CATALOGUE_REEL, 6)).toBe(SQUELETTE.tout)
  })

  it('898 nœuds OUVRABLES (25 classes + 121 ordres + 752 familles) — la population d’AC-R4', () => {
    // ⚠️ Le **898** du §2.8 compte les rangs Classe→Famille. Règnes et phylums ont eux aussi une
    // descendance (913 nœuds au total), et l'invariant `40 ≤ mounted ≤ 2500` doit tenir sur eux
    // AUSSI — `radialTreeExpansion.test.ts` les inclut donc dans son `it.each` : **913 cas**, soit
    // strictement PLUS que l'AC. On garde ici la définition du §2.8 pour que le nombre cité dans
    // l'epic reste vérifiable, sans confondre les deux populations.
    const ouvrables = tousLesNoeuds.filter((n) => n.subtreeSize > 0 && n.level >= 3)
    expect(ouvrables).toHaveLength(NOEUDS_OUVRABLES)
    expect(NOEUDS_OUVRABLES).toBe(898)
    // La population réellement testée par T8 : tout ce qui a une descendance, racine exclue.
    expect(tousLesNoeuds.filter((n) => n.subtreeSize > 0 && n.id !== '')).toHaveLength(913)
  })

  it('dépliage total par CLASSE nommée — Insecta 7 896, Arachnida 813, Aves 701…', () => {
    for (const [nom, attendu] of Object.entries(DEPLIAGE_CLASSE)) {
      const n = tousLesNoeuds.find((x) => x.level === 3 && x.name === nom)
      expect(n, `classe ${nom} absente de la fixture`).toBeTruthy()
      expect(n!.subtreeSize, `dépliage sous ${nom}`).toBe(attendu)
    }
  })

  it('dépliage total par ORDRE nommé — Coleoptera 2 003 (il FRÔLE le budget), Passeriformes 240…', () => {
    for (const [nom, attendu] of Object.entries(DEPLIAGE_ORDRE)) {
      const n = tousLesNoeuds.find((x) => x.level === 4 && x.name === nom)
      expect(n, `ordre ${nom} absent de la fixture`).toBeTruthy()
      expect(n!.subtreeSize, `dépliage sous ${nom}`).toBe(attendu)
    }
  })

  it('⭐ le fait STRUCTURANT : 24 classes sur 25 tiennent sous 813, Insecta seule fait 7 896', () => {
    const classes = tousLesNoeuds.filter((n) => n.level === 3)
    const gros = classes.filter((c) => c.subtreeSize > 813)
    expect(gros.map((c) => c.name)).toEqual(['Insecta'])
    // …et les 19 classes anonymes restent bien sous le plafond du §2.8.
    const anonymes = classes.filter((c) => !(c.name in DEPLIAGE_CLASSE))
    expect(anonymes).toHaveLength(19)
    for (const c of anonymes) expect(c.subtreeSize).toBeLessThanOrEqual(AUTRES_CLASSES_MAX)
  })

  it('la plus grosse FAMILLE est Noctuidae (322 espèces)', () => {
    const familles = tousLesNoeuds.filter((n) => n.level === 5)
    const max = familles.reduce((a, b) => (b.subtreeSize > a.subtreeSize ? b : a))
    expect(max.name).toBe('Noctuidae')
    expect(max.subtreeSize).toBe(322)
  })
})

describe('catalogueShape — fixtures de CLAMP (AC-R9 cas 4 et 5)', () => {
  it('GONFLÉE : le squelette Famille crève 2 500, celui d’Ordre tient', () => {
    expect(squelette(CATALOGUE_GONFLE, 5)).toBeGreaterThan(2500)
    expect(squelette(CATALOGUE_GONFLE, 4)).toBeLessThanOrEqual(2500)
  })

  it('EXTRÊME : même le squelette Ordre crève ; seul Classe tient (plancher)', () => {
    expect(squelette(CATALOGUE_EXTREME, 4)).toBeGreaterThan(2500)
    expect(squelette(CATALOGUE_EXTREME, 3)).toBeLessThanOrEqual(2500)
  })
})
