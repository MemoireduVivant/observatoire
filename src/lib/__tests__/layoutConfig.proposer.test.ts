// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-4-contrat-layout-config`, AC10 : une clé du catalogue que `sectionOf`
 * ne connaît pas reste à la racine, à sa place relative après les clés hors sommaire.
 *
 * ⚠️ Fichier séparé parce qu'il simule `sectionOf` : `sectionOf` est total sur les clés connues
 * (garde d'exhaustivité de `sections.ts`), aucune clé réelle du catalogue ne lui est inconnue.
 * Le cas arrive le jour où une visu entre au catalogue avant sa ligne de section.
 */
import { describe, it, expect, vi } from 'vitest'

const INCONNUES = new Set(['groupes', 'listeEspeces'])

vi.mock('@/lib/charts/sections', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/charts/sections')>()
  return { ...reel, sectionOf: (k: string) => (INCONNUES.has(k) ? null : reel.sectionOf(k)) }
})

const { proposerLayout, catalogueDuMonde } = await import('@/lib/layoutConfig')
const { layoutConfigSchema } = await import('@/lib/adminSchemas')

describe('AC10, proposerLayout et une clé inconnue de sectionOf', () => {
  it('reste à la racine, après les clés hors sommaire, dans l’ordre reçu', () => {
    let n = 0
    const ordre = ['listeEspeces', 'phenologie', 'kpiCards', 'groupes', 'listesRouges']
    const p = proposerLayout('territoire', ordre, () => `sec-q${String(n++).padStart(5, '0')}`)
    expect(p.blocs.slice(0, 3)).toEqual([
      { type: 'stat', cle: 'kpiCards' },
      { type: 'stat', cle: 'listeEspeces' },
      { type: 'stat', cle: 'groupes' },
    ])
    expect(p.blocs.slice(3).every((b) => b.type === 'section')).toBe(true)
    expect(layoutConfigSchema.safeParse({ version: 1, mondes: { territoire: p } }).success).toBe(true)
    expect(catalogueDuMonde('territoire')).toContain('groupes')
  })
})
