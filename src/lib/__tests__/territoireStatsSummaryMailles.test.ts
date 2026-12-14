// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE STATIQUE DE DÉPÔT — la vue résumé porte les mailles
 * (story `backlog-choropleth-mailles-sans-filtre`, AC1 · AC4).
 *
 * La choroplèthe SANS filtre lit `/api/territoires/stats`, donc `territoire_stats_summary`,
 * pour TOUT type de territoire. Une branche `mailles` retirée de la vue ne fait aucun bruit :
 * la route rend `200 []`, la légende dit « Aucune donnée à afficher pour cette analyse. », et
 * une instance servie aux seules mailles (herpéto) n'a plus de carte. Le script n'est joué
 * par aucune CI : cette garde est la seule à mordre.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

const RACINE = path.join(__dirname, '..', '..', '..')
const SCRIPT = path.join(RACINE, 'scripts', 'create_web_mv_home_aggregates.sql')

const sql = () => fs.readFileSync(SCRIPT, 'utf8')

/** Le bloc de la VM 2, borné comme dans `comptageAccueilCablage.test.ts`. */
function blocVm2(contenu: string): string {
  const debut = contenu.indexOf('-- ─── VM 2 :')
  const fin = contenu.indexOf('CREATE UNIQUE INDEX idx_territoire_stats_summary_type_code')
  expect(debut, 'borne de début du bloc VM 2 introuvable').toBeGreaterThan(-1)
  expect(fin, 'borne de fin du bloc VM 2 introuvable').toBeGreaterThan(debut)
  return contenu.slice(debut, fin)
}

/** Les lignes de code (hors commentaires `--`) d'un fragment SQL. */
function code(fragment: string): string {
  return fragment
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
}

describe('AC1 — `territoire_stats_summary` porte une ligne par maille', () => {
  const brancheMailles = () =>
    code(blocVm2(sql()))
      .split('UNION ALL')
      .find((b) => b.includes("'mailles'"))

  it('le bloc VM 2 a une branche `mailles`, lue sur `observatoire_mailles`, groupée par `code_zone`', () => {
    const branche = brancheMailles()
    expect(branche, 'aucune branche `mailles` dans le bloc VM 2').toBeDefined()
    expect(branche).toContain('FROM web.observatoire_mailles')
    expect(branche).toMatch(/GROUP BY code_zone\s*;?\s*$/)
    expect(branche).toContain('code_zone AS code')
    expect(branche).toContain('MAX(nom_zone)')
  })

  it('elle compte comme les autres branches : somme bornée par zone, espèces sans repli (INV-004)', () => {
    // INV-004 (énoncé canonique: docs/invariants/README.md)
    const branche = brancheMailles() ?? ''
    expect(branche).toContain('COALESCE(SUM(nb_obs), 0)::int AS nb_obs')
    expect(branche).toContain('COUNT(DISTINCT cd_ref_sp)::int AS nb_esp')
    expect(branche).not.toMatch(/COALESCE\(\s*cd_ref_sp/)
    expect(branche).not.toMatch(/FILTER\s*\(/)
  })
})

describe('AC4 — le bloc de contrôle compare les mailles à leur source', () => {
  const controle = () => sql().slice(sql().indexOf('-- Regression check'))

  it('la somme des observations des lignes `mailles` est comparée à `observatoire_mailles`', () => {
    const bloc = controle()
    expect(bloc).toMatch(/territoire_stats_summary WHERE area_type = 'mailles'/)
    expect(bloc).toMatch(/SUM\(nb_obs\)[^\n]*FROM web\.observatoire_mailles/)
  })

  it('le nombre de lignes `mailles` est comparé au nombre de mailles distinctes de la source', () => {
    expect(controle()).toMatch(/COUNT\(DISTINCT code_zone\)[^\n]*FROM web\.observatoire_mailles/)
  })
})
