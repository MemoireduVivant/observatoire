// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-3-catalogue-statuts-annees` (AC2, AC5) : le fragment des statuts
 * réglementaires est IDENTIQUE dans la VM et dans le repli live de la route.
 *
 * ⚠️ Même figure qu'INV-007 (`lrSelectionSourceUnique.test.ts`, AC3) : la divergence VM ↔ live ne
 * vit dans aucun des deux fichiers, elle vit ENTRE eux, et un tenant `mdv` sans VM proposerait un
 * autre domaine de valeurs qu'une instance `web` sans qu'aucun test de route (mockés) ne le voie. Le
 * prédicat est en outre celui de `/api/territoires/statuts` : le filtre de l'accueil Espèce et
 * celui du territoire filtrent les mêmes libellés.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '../../../..')
const lire = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

/** `(SELECT jsonb_agg(x) … ) AS regl_statuts`, en partant de la DERNIÈRE ouverture qui le précède
 * (le fragment Liste rouge, lui aussi un `jsonb_agg(x)`, est juste avant). */
function fragment(source: string): string {
  const m = source.match(/\(SELECT jsonb_agg\(x\)(?:(?!\(SELECT jsonb_agg\(x\))[\s\S])*?AS regl_statuts/i)
  return m ? norm(m[0]) : ''
}

/** Le `WHERE` non-LR de la route territoire, à l'alias près. */
function predicatTerritoire(source: string): string {
  const m = source.match(/WHERE v\.cd_type_statut NOT LIKE 'LR%'\s+AND \(v\.regroupement_type IS NULL OR v\.regroupement_type NOT ILIKE '%rouge%'\)/)
  return m ? norm(m[0]) : ''
}

describe('fragment `regl_statuts` : VM ↔ repli live ↔ filtre territoire', () => {
  const vmSql = lire('scripts/create_web_mv_especes_catalogue.sql')
  const routeTs = lire('src/app/api/especes/catalogue/route.ts')

  it('les deux fragments existent', () => {
    expect(fragment(vmSql)).not.toBe('')
    expect(fragment(routeTs)).not.toBe('')
  })

  it('ils sont IDENTIQUES (aux espaces et à la casse près)', () => {
    expect(fragment(routeTs)).toBe(fragment(vmSql))
  })

  it('le prédicat est celui du filtre réglementaire territoire', () => {
    const territoire = predicatTerritoire(lire('src/app/api/territoires/statuts/route.ts'))
    expect(territoire).not.toBe('')
    expect(fragment(vmSql).replace(/\s+/g, ' ')).toContain(territoire.replace(/^where /, '').replace(/\s+/g, ' '))
  })

  it('il projette le libellé ET le code, et rien n’y est trié', () => {
    const f = fragment(vmSql)
    expect(f).toContain('v.cd_type_statut, v.label_statut')
    expect(f).not.toMatch(/order by|limit|distinct on/)
  })

  it('anti-tautologie : l’extraction ne prend pas le fragment Liste rouge qui le précède', () => {
    expect(fragment(vmSql)).not.toContain('lr_statuts')
    expect(fragment(vmSql)).not.toContain("like 'lr%' or")
  })
})
