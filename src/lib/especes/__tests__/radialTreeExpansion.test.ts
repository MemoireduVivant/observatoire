// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T8 / AC-R1, R2, R3, R11), réécrit par `backlog-especes-vue-derivee-du-filtre-2`
 * (C1, C2, AC11) : **la profondeur de la vue ZOOMÉE**, zéro mock, zéro DOM.
 *
 * ⛔ L'option B (squelette Règne→Classe gardé autour de la branche ouverte) est ABROGÉE : la
 * Couronne se re-roote sur le taxon double-cliqué et le dessine seul sur les 360°. La règle
 * cardinale du budget, elle, reste : tout le sous-arbre s'il tient, sinon le rang suivant.
 * L'invariant est désormais borné par `1 ≤ mounted ≤ budget`, sauf le plancher (rang suivant
 * monté même s'il crève le budget à lui seul).
 */
import { describe, it, expect } from 'vitest'
import { vueZoomee, seraTronque, MAX_MOUNTED_NODES } from '../radialTreeExpansion'
import { buildRadialTree, flattenRadial, type RadialViewSpec } from '../radialTreeAdapter'
import { RADIAL_DEPTH_LEVEL, RADIAL_DEPTHS } from '../radialTreeDepth'
import type { TaxonDatum } from '../buildTaxoTree'
import { CATALOGUE_REEL, DEPLIAGE_CLASSE, DEPLIAGE_ORDRE, SQUELETTE } from './fixtures/catalogueShape'

/** Vue globale complète de la fixture : la population des nœuds forables. */
const TOUS = flattenRadial(buildRadialTree(CATALOGUE_REEL, { baseLevel: 6, racine: null }))
/** Tous les nœuds ayant une descendance (hors racine synthétique). */
const FORABLES = TOUS.filter((n) => n.subtreeSize > 0 && n.id !== '')

/** Nœuds RÉELLEMENT montés par une vue zoomée, racine de vue comprise (mesure d'AC11). */
function monter(root: TaxonDatum, racine: RadialViewSpec['racine']): number {
  return flattenRadial(buildRadialTree(root, { baseLevel: 1, racine })).length
}

const trouver = (nom: string, level?: number) =>
  FORABLES.find((n) => n.name === nom && (level === undefined || n.level === level))!

describe('C2 : un sous-arbre qui TIENT est monté jusqu’à ses feuilles', () => {
  it('⭐ 121/121 ordres et 752/752 familles tiennent', () => {
    const ordres = FORABLES.filter((n) => n.level === 4)
    const familles = FORABLES.filter((n) => n.level === 5)
    expect(ordres).toHaveLength(121)
    expect(familles).toHaveLength(752)
    for (const n of [...ordres, ...familles]) expect(vueZoomee(CATALOGUE_REEL, n.id).complet, n.id).toBe(true)
  })

  it('⭐ 24 classes sur 25 tiennent, une seule résiste', () => {
    const classes = FORABLES.filter((n) => n.level === 3)
    expect(classes).toHaveLength(25)
    const resistantes = classes.filter((c) => !vueZoomee(CATALOGUE_REEL, c.id).complet)
    expect(resistantes.map((c) => c.name)).toEqual(['Insecta'])
  })

  it('le pire ordre passe tout juste : racine + 2 003 descendants, sous le budget', () => {
    const pire = trouver('Coleoptera', 4)
    expect(pire.subtreeSize).toBe(DEPLIAGE_ORDRE.Coleoptera)
    const r = vueZoomee(CATALOGUE_REEL, pire.id)
    expect(r.complet).toBe(true)
    expect(r.mounted).toBe(1 + DEPLIAGE_ORDRE.Coleoptera)
    expect(monter(CATALOGUE_REEL, r.racine)).toBe(r.mounted)
  })

  it('une classe complète monte toute sa descendance, et RIEN d’autre (pas de squelette)', () => {
    const aves = trouver('Aves', 3)
    const r = vueZoomee(CATALOGUE_REEL, aves.id)
    expect(r.mounted).toBe(1 + DEPLIAGE_CLASSE.Aves)
    const montes = flattenRadial(buildRadialTree(CATALOGUE_REEL, { baseLevel: 5, racine: r.racine }))
    // Tout nœud monté est Aves ou l'un de ses descendants : aucune autre classe à l'écran.
    for (const n of montes) expect(n.id === aves.id || n.id.startsWith(aves.id + '/'), n.id).toBe(true)
  })
})

describe('C2 : un sous-arbre qui dépasse monte EXACTEMENT le rang suivant', () => {
  it('⭐ Insecta n’ouvre que ses 24 ordres, et `mounted` compte la racine', () => {
    const insecta = trouver('Insecta', 3)
    expect(insecta.subtreeSize).toBe(DEPLIAGE_CLASSE.Insecta)
    const r = vueZoomee(CATALOGUE_REEL, insecta.id)
    expect(r.complet).toBe(false)
    expect(r.level).toBe(4)
    expect(r.mounted).toBe(1 + 24)
    expect(monter(CATALOGUE_REEL, r.racine)).toBe(r.mounted)
  })

  it('⛔ la décision est BINAIRE : jamais un rang intermédiaire « parce que ça tenait encore »', () => {
    // 24 ordres + 422 familles = 446 : sous le budget, mais la règle ne descend pas rang par rang.
    const r = vueZoomee(CATALOGUE_REEL, trouver('Insecta', 3).id)
    expect(r.mounted).toBeLessThan(1 + 446)
  })

  it('plancher : un budget minuscule monte QUAND MÊME le rang suivant (jamais un double clic mort)', () => {
    const aves = trouver('Aves', 3)
    const r = vueZoomee(CATALOGUE_REEL, aves.id, 1)
    expect(r.complet).toBe(false)
    expect(r.level).toBe(4)
    expect(r.mounted).toBeGreaterThan(1)
    expect(monter(CATALOGUE_REEL, r.racine)).toBe(r.mounted)
  })

  it('le rang suivant est monté même quand il crève le budget à lui seul', () => {
    const large: TaxonDatum = {
      name: 'Vivant',
      level: 0,
      children: [
        {
          name: 'R',
          level: 1,
          children: Array.from({ length: 30 }, (_, i) => ({
            name: `P${i}`,
            level: 2,
            children: [{ name: `C${i}`, level: 3, value: 1 }],
          })),
        },
      ],
    }
    const r = vueZoomee(large, 'R', 10)
    expect(r.complet).toBe(false)
    expect(r.mounted).toBe(1 + 30)
    expect(monter(large, r.racine)).toBe(31)
  })
})

describe('AC11 : invariant borné sur TOUS les nœuds forables de la fixture', () => {
  it.each(FORABLES.map((n) => [n.id, n.subtreeSize] as const))(
    '%s (%i descendants)',
    (id) => {
      const r = vueZoomee(CATALOGUE_REEL, id)
      expect(r.racine).not.toBeNull()
      // Mesure RÉELLE : on monte la vue et on compte, plutôt que de croire le compteur du moteur.
      const reel = monter(CATALOGUE_REEL, r.racine)
      expect(reel).toBe(r.mounted)
      expect(reel).toBeGreaterThan(1) // la racine ET au moins un rang : jamais un double clic mort
      if (r.complet) expect(reel).toBeLessThanOrEqual(MAX_MOUNTED_NODES)
    }
  )
})

describe('compaction des rangs (INV-008) : le plancher porte sur les ENFANTS, pas sur un numéro de rang', () => {
  it('un enfant direct de rang sauté est monté avec ses frères', () => {
    // Sous le phylum, la classe `C` (level 3) et l'ordre `O` (level 4, classe absente) sont FRÈRES.
    const arbre: TaxonDatum = {
      name: 'Vivant',
      level: 0,
      children: [
        {
          name: 'R',
          level: 1,
          children: [
            {
              name: 'P',
              level: 2,
              children: [
                { name: 'C', level: 3, children: [{ name: 'f1', level: 5, value: 1 }] },
                { name: 'O', level: 4, children: [{ name: 'f2', level: 5, value: 1 }] },
              ],
            },
          ],
        },
      ],
    }
    const r = vueZoomee(arbre, 'R/P', 2)
    expect(r.complet).toBe(false)
    const ids = flattenRadial(buildRadialTree(arbre, { baseLevel: 1, racine: r.racine })).map((n) => n.id)
    expect(ids).toEqual(['R/P', 'R/P/C', 'R/P/O'])
    expect(r.mounted).toBe(3)
  })
})

describe('repli silencieux : jamais de throw, jamais d’écran vide', () => {
  it.each(['', 'Inexistant', 'Animalia/Chimera', 'Animalia//Aves', '/'])('chemin %j', (p) => {
    expect(() => vueZoomee(CATALOGUE_REEL, p)).not.toThrow()
    expect(vueZoomee(CATALOGUE_REEL, p).racine).toBeNull()
  })

  it('catalogue absent ou chemin nul', () => {
    expect(vueZoomee(null, 'Animalia').racine).toBeNull()
    expect(vueZoomee(CATALOGUE_REEL, null).racine).toBeNull()
  })

  it('un nœud SANS descendance ne devient pas racine', () => {
    const espece = TOUS.find((n) => n.level === 6)!
    expect(espece.subtreeSize).toBe(0)
    expect(vueZoomee(CATALOGUE_REEL, espece.id).racine).toBeNull()
  })
})

describe('AC13 : l’affordance se calcule AVANT le clic, par la même fonction', () => {
  it('Insecta est annoncé tronqué, Aves non', () => {
    expect(seraTronque(trouver('Insecta', 3).subtreeSize)).toBe(true)
    expect(seraTronque(trouver('Aves', 3).subtreeSize)).toBe(false)
  })

  it('⭐ l’affordance PRÉDIT exactement ce que le double clic fera, sur tous les forables', () => {
    for (const n of FORABLES) {
      expect(seraTronque(n.subtreeSize), n.id).toBe(!vueZoomee(CATALOGUE_REEL, n.id).complet)
    }
  })

  it('⭐ …et AUX BORNES : racine comptée, 2 499 descendants tiennent, 2 500 non', () => {
    const plat = (n: number): TaxonDatum => ({
      name: 'Vivant',
      level: 0,
      children: [{ name: 'R', level: 1, children: Array.from({ length: n }, (_, i) => ({ name: `s${i}`, level: 6, value: 1 })) }],
    })
    expect(seraTronque(2499)).toBe(false)
    expect(vueZoomee(plat(2499), 'R').complet).toBe(true)
    expect(seraTronque(2500)).toBe(true)
    expect(vueZoomee(plat(2500), 'R').complet).toBe(false)
  })
})

describe('AC11 : la vue GLOBALE est byte-identique à avant (mêmes nœuds pour chaque profondeur tenant)', () => {
  it.each(RADIAL_DEPTHS)('profondeur %s', (d) => {
    const n = flattenRadial(buildRadialTree(CATALOGUE_REEL, { baseLevel: RADIAL_DEPTH_LEVEL[d], racine: null }))
      .filter((x) => x.id !== '').length
    expect(n).toBe(SQUELETTE[d])
  })
})

/**
 * Retire commentaires de bloc et de ligne. ⚠️ **Le grep ne scanne QUE le CODE — c'est la même
 * calibration que le rituel d'invariants du projet** (`docs/invariants/README.md`, 22-7 : *« le
 * lexique ne scanne plus les commentaires ni la prose »*). Ce que l'AC interdit, c'est un SEUIL calé
 * sur un nom de taxon, pas le droit de citer `Animalia/Insecta` comme exemple de chemin dans une
 * doc — l'interdire rendrait les modules illisibles pour prouver une propriété qu'ils ont déjà.
 */
function sansCommentaires(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
}

describe('AC-R3 : preuve par GREP : aucun nom de taxon dans les modules `radialTree*`', () => {
  it('⛔ la règle est CARDINALE, jamais nominale (AuRA et Couesnon ont d’autres arbres)', async () => {
    const fs = await import('node:fs/promises')
    const path = await import('node:path')
    const dir = path.resolve(__dirname, '..')
    const fichiers = (await fs.readdir(dir)).filter((f) => /^radialTree.*\.ts$/.test(f))
    expect(fichiers.length).toBeGreaterThanOrEqual(4) // layout · adapter · depth · expansion
    // Noms de taxons qui apparaissent dans la fixture du catalogue réel, et qui n'ont RIEN à faire ici.
    const interdits = /\b(Insecta|Coleoptera|Animalia|Arachnida|Aves|Lepidoptera|Noctuidae|Araneae)\b/
    for (const f of fichiers) {
      const src = await fs.readFile(path.join(dir, f), 'utf-8')
      expect(interdits.test(sansCommentaires(src)), `${f} contient un nom de taxon CODÉ`).toBe(false)
    }
  })

  it('⚠️ le grep MORD vraiment (contrôle anti-tautologie sur du code témoin)', () => {
    // Sans ce contrôle, un `sansCommentaires` trop gourmand — qui viderait le fichier — rendrait le
    // test ci-dessus vert pour toujours, sur n'importe quel code. C'est l'ancre-test tautologique
    // que la couche adverse du registre d'invariants cherche précisément à empêcher.
    const temoin = `/* Insecta en commentaire : toléré */\nif (nom === 'Insecta') return 42\n`
    expect(sansCommentaires(temoin)).toMatch(/Insecta/)
    expect(sansCommentaires("// Insecta\nconst x = 1\n")).not.toMatch(/Insecta/)
  })
})
