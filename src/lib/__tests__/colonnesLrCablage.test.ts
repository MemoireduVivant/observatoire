// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-liste-patrimoniale-colonnes-lr` (AC3, AC6, AC7) — **garde statique de câblage**
 * des colonnes de Listes rouges, de la page serveur jusqu'au tableau patrimonial et à son export.
 *
 * ⚠️ **Pourquoi statique.** La branche configurée n'est pas couvrable en E2E (aucune base en CI) et
 * un maillon coupé ne casse rien de visible : le tableau retombe sur ses colonnes d'avant, sans
 * erreur. Le compilateur tient les props requises ; il ne tient pas leur SOURCE (une page qui
 * passerait `colonnesLr={[]}` compilerait). D'où ce scan, sur le modèle de
 * `lrVerdictTerritoireCablage.test.ts`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const lire = (rel: string): string => stripComments(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'))

const PAGES = [
  'src/app/territoire/[type]/[code]/page.tsx',
  'src/app/territoire/[type]/[code]/comparaison/page.tsx',
] as const

/** Ce qu'une page doit contenir pour que les colonnes résolues atteignent le client. */
export function manquesPage(src: string): string[] {
  return ['resoudreColonnesLr(adminConfig.stats_config)', 'colonnesLr={colonnesLr}'].filter((e) => !src.includes(e))
}

/** Les sites de rendu du tableau patrimonial et ce que chacun doit transmettre. */
const SITES: { rel: string; exiges: string[] }[] = [
  {
    rel: 'src/app/territoire/[type]/[code]/TerritoirePageClient.tsx',
    exiges: [
      'colonnesLr={colonnesLr}',
      // Export : la MÊME liste que l'écran (AC7).
      'extractListePatrimoniale(currentZone, speciesData, filters, colonnesLr)',
      // Phrase de méthode (AC8).
      'phraseColonnesLr(colonnesLr)',
    ],
  },
  {
    rel: 'src/app/territoire/[type]/[code]/comparaison/ComparisonStatsGrid.tsx',
    exiges: ['colonnesLr={colonnesLr}', 'fromHref,\n    colonnesLr,'],
  },
]

/** Nombre d'appels `ComparisonListCard` du client de comparaison, et combien transmettent les colonnes. */
function appelsListCard(src: string): { total: number; avecColonnes: number } {
  const appels = src.match(/<ComparisonListCard\b[^>]*\/>/g) ?? []
  return { total: appels.length, avecColonnes: appels.filter((a) => a.includes('colonnesLr={colonnesLr}')).length }
}

describe('AC6 — les colonnes de Listes rouges atteignent le tableau, en page et en comparaison', () => {
  it.each(PAGES)('%s résout les colonnes et les passe au client', (rel) => {
    expect(manquesPage(lire(rel)), `${rel} ne transmet plus les colonnes : le tableau perdrait ses colonnes en silence.`).toEqual([])
  })

  it.each(SITES)('$rel transmet les colonnes', ({ rel, exiges }) => {
    const src = lire(rel)
    expect(exiges.filter((e) => !src.includes(e))).toEqual([])
  })

  it('chaque appel de ComparisonListCard transmet les colonnes', () => {
    const { total, avecColonnes } = appelsListCard(lire('src/app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx'))
    expect(total).toBeGreaterThanOrEqual(4)
    expect(avecColonnes).toBe(total)
  })

  it('le scan MORD (contrôle anti-tautologie)', () => {
    const page = lire(PAGES[0])
    expect(manquesPage(page.replace('colonnesLr={colonnesLr}', ''))).toEqual(['colonnesLr={colonnesLr}'])
    const client = lire('src/app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx')
    const mute = client.replace(' colonnesLr={colonnesLr} />', ' />')
    const { total, avecColonnes } = appelsListCard(mute)
    expect(avecColonnes).toBe(total - 1)
    const grille = lire(SITES[1].rel).replace('colonnesLr={colonnesLr}', '')
    expect(SITES[1].exiges.filter((e) => !grille.includes(e))).toEqual(['colonnesLr={colonnesLr}'])
  })
})
