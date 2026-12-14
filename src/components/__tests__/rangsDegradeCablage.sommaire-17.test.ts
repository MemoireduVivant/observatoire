// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Story `backlog-sommaire-17` (AC2) : le rang du dégradé est calculé une fois. Garde statique :
 *   · la formule de la rampe n'est plus écrite dans la case ni dans la pilule (elle vit dans
 *     `chipColorAt`, lue par `fondDuRang`) ;
 *   · chacun des trois hôtes pose UN fournisseur `RangsDegradeProvider`, et aucun autre fichier n'en
 *     pose (un second fournisseur plus bas recouvrirait la carte de l'hôte en silence).
 * Le rendu le prouve sur les vrais hôtes : `rangsDegrade.hotes.sommaire-17.test.tsx`.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = join(__dirname, '..', '..', '..')
const lire = (chemin: string) => stripComments(readFileSync(join(RACINE, chemin), 'utf8'))

const HOTES = [
  'src/app/territoire/[type]/[code]/TerritoirePageClient.tsx',
  'src/components/fiche-taxon/FicheEspeceExplorable.tsx',
  'src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx',
]

function sourcesDuProduit(dossier: string, sortie: string[] = []): string[] {
  for (const e of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, e.name)
    if (e.isDirectory()) {
      if (e.name !== '__tests__') sourcesDuProduit(chemin, sortie)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\./.test(e.name)) sortie.push(relative(RACINE, chemin))
  }
  return sortie
}

describe('AC2 : un seul calcul du rang', () => {
  it.each(['src/components/filters/ChipsetSections.tsx', 'src/components/navigation/PilulesSection.tsx'])(
    '%s n’écrit pas la formule de la rampe',
    (chemin) => {
      const source = lire(chemin)
      expect(source).not.toContain('(1 - ratio)')
      expect(source).not.toContain('color-mix(in srgb, var(--color-primary)')
      expect(source).toContain('fondDuRang')
    },
  )

  it('un fournisseur dans chacun des trois hôtes, aucun ailleurs', () => {
    const poseurs = sourcesDuProduit(join(RACINE, 'src'))
      .map((chemin) => [chemin, (lire(chemin).match(/<RangsDegradeProvider\b/g) ?? []).length] as const)
      .filter(([, n]) => n > 0)
    expect(Object.fromEntries(poseurs)).toEqual(Object.fromEntries(HOTES.map((h) => [h, 1])))
  })

  it('chaque hôte calcule sa carte par `rangsDuDegrade`', () => {
    for (const hote of HOTES) expect(lire(hote), hote).toMatch(/rangsDuDegrade\(/)
  })
})
