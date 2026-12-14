// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde STATIQUE de câblage du compresseur d'images (story `backlog-images-admin-config`,
 * T2/AC3, D3).
 *
 * ⛔ **Pourquoi une garde statique et non un test de comportement.** La faute que cette story
 * corrige n'était pas un bug : c'était une ABSENCE. Les deux écrans admin lisaient
 * `reader.readAsDataURL(file)` et poussaient le fichier brut en base — aucun test ne rougissait,
 * aucune exception, aucun 500. L'écran suivant qui ajoutera un champ image reproduira le geste
 * naturel (`FileReader` + `readAsDataURL`) et repartira avec le même défaut MUET. Un test de
 * comportement ne peut pas voir un call-site qui n'existe pas encore ; une garde statique, oui.
 *
 * Deux rideaux, et ils ne couvrent PAS la même faute :
 *   • **R1 — le fichier brut** : tout fichier de `src/**` qui lit un téléversement
 *     (`readAsDataURL(`) doit importer `@/lib/imageCompression`.
 *   • **R2 — la copie du geste** : un fichier qui porte À LA FOIS `readAsDataURL(` et
 *     `drawImage(` recopie le geste canvas au lieu de l'appeler (D3).
 *
 * ⚠️ **R2 n'a délibérément AUCUNE liste d'exemptions de fichiers.** Le dépôt a trois autres
 * usages légitimes du canvas (`mapCapture.ts`, `pdfBackground.ts`, le QR code) : aucun ne lit
 * de téléversement, donc la CONJONCTION des deux motifs les épargne sans qu'on ait à les
 * nommer. Une liste d'exemptions serait périmée au premier fichier ajouté — c'est la leçon
 * consignée dans INV-003 (« ne jamais inventorier une famille par l'import qu'elle utilise
 * aujourd'hui »).
 *
 * Valve : `image-compression-exempt: <raison>` sur la ligne, raison OBLIGATOIRE.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = join(process.cwd(), 'src')
const MODULE_PARTAGE = 'lib/imageCompression.ts'
const VALVE = /image-compression-exempt:\s*\S/

function fichiersSources(dir: string, acc: string[] = []): string[] {
  for (const entree of readdirSync(dir)) {
    const chemin = join(dir, entree)
    if (statSync(chemin).isDirectory()) {
      if (entree === '__tests__' || entree === 'node_modules') continue
      fichiersSources(chemin, acc)
      continue
    }
    if (/\.tsx?$/.test(entree)) acc.push(chemin)
  }
  return acc
}

/** Lignes (1-indexées) où `motif` apparaît hors commentaire et sans valve sur la ligne brute. */
function lignesFautives(source: string, motif: RegExp): number[] {
  const brutes = source.split('\n')
  const nettoyees = stripComments(source).split('\n')
  const out: number[] = []
  for (let i = 0; i < nettoyees.length; i++) {
    if (!motif.test(nettoyees[i])) continue
    if (VALVE.test(brutes[i])) continue
    out.push(i + 1)
  }
  return out
}

const SOURCES = fichiersSources(RACINE).map((chemin) => ({
  rel: relative(RACINE, chemin).split('\\').join('/'),
  source: readFileSync(chemin, 'utf8'),
}))

describe('câblage du compresseur d’images (AC3/D3)', () => {
  it('le module partagé existe et porte le geste canvas', () => {
    const partage = SOURCES.find((f) => f.rel === MODULE_PARTAGE)
    expect(partage, `${MODULE_PARTAGE} introuvable`).toBeDefined()
    expect(partage!.source).toContain('drawImage(')
  })

  it('R1 — tout lecteur de téléversement passe par `@/lib/imageCompression`, LIGNE À LIGNE', () => {
    // ⛔ **Le prédicat était au FICHIER, la faute est à la LIGNE — et c'est ce qui rendait ce
    //    rideau incapable d'attraper le cas qu'il existe pour attraper.** Dès que les deux
    //    écrans admin ont importé le module (pour leurs champs actuels), la simple présence
    //    de cet import exemptait TOUTES leurs lignes `readAsDataURL`, y compris celles
    //    qu'on n'a pas encore écrites. Un quatrième champ image ajouté demain avec le geste
    //    naturel repartait donc en base en fichier brut, R1 vert, R2 vert — exactement le
    //    scénario que l'en-tête de ce fichier décrit comme impossible à manquer. Les trois
    //    couches de la revue adverse du 2026-09-13 l'ont relevé indépendamment.
    //
    // ⚠️ Le remède est une FENÊTRE, pas un import : une lecture n'est innocente que si le
    //    module partagé est appelé à portée de lecture humaine de cette ligne. Un import de
    //    TYPE seul (`import type { CibleCompression }`) ne l'innocente plus.
    const FENETRE_APPEL = 12
    const APPEL_PARTAGE = /\b(?:preparerImageAdmin|compresserImage|lireFichierEnDataUrl)\s*\(/
    const fautifs: string[] = []
    for (const { rel, source } of SOURCES) {
      if (rel === MODULE_PARTAGE) continue
      const lignes = lignesFautives(source, /readAsDataURL\s*\(/)
      if (lignes.length === 0) continue
      const propres = stripComments(source).split('\n')
      const orphelines = lignes.filter((numero) => {
        const debut = Math.max(0, numero - 1 - FENETRE_APPEL)
        const fenetre = propres.slice(debut, numero - 1 + FENETRE_APPEL).join('\n')
        return !APPEL_PARTAGE.test(fenetre)
      })
      if (orphelines.length === 0) continue
      fautifs.push(`${rel}:${orphelines.join(',')}`)
    }
    expect(
      fautifs,
      'Ces fichiers lisent un téléversement SANS passer par le compresseur partagé. ' +
        'Brancher `preparerImageAdmin`/`compresserImage`, ou poser ' +
        '`image-compression-exempt: <raison>` sur la ligne si la data URL ne quitte ' +
        'jamais le navigateur.',
    ).toEqual([])
  })

  it('R2 — aucune COPIE du geste canvas sur un téléversement', () => {
    const fautifs: string[] = []
    for (const { rel, source } of SOURCES) {
      if (rel === MODULE_PARTAGE) continue
      const propre = stripComments(source)
      if (!/readAsDataURL\s*\(/.test(propre)) continue
      if (lignesFautives(source, /drawImage\s*\(/).length > 0) fautifs.push(rel)
    }
    expect(
      fautifs,
      'Geste canvas recopié sur un téléversement — appeler `@/lib/imageCompression` (D3).',
    ).toEqual([])
  })

  it('anti-tautologie — les deux rideaux mordent sur le code d’AVANT la story', () => {
    // Silhouette exacte des deux écrans admin avant correction : plafond de taille sur le
    // FICHIER, puis lecture brute. Si un rideau ne la voit pas, il ne voit rien.
    const avant = [
      "const reader = new FileReader()",
      "reader.onload = (ev) => onChange({ ...block, image: ev.target.result })",
      "reader.readAsDataURL(file)",
    ].join('\n')
    expect(lignesFautives(avant, /readAsDataURL\s*\(/)).toEqual([3])
    // …et la valve, elle, doit bien l'épargner (sinon elle ne sert à rien).
    const avecValve = avant.replace(
      'reader.readAsDataURL(file)',
      'reader.readAsDataURL(file) // image-compression-exempt: reste dans le navigateur',
    )
    expect(lignesFautives(avecValve, /readAsDataURL\s*\(/)).toEqual([])
    // …et une valve SANS raison ne doit PAS épargner.
    const valveVide = avant.replace(
      'reader.readAsDataURL(file)',
      'reader.readAsDataURL(file) // image-compression-exempt:',
    )
    expect(lignesFautives(valveVide, /readAsDataURL\s*\(/)).toEqual([3])
  })
})
