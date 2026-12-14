// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-carte-fiche-sans-grille-maille` (AC13, AC14), garde STATIQUE : le signal « la base
 * sert la grille de mailles » atteint la carte des fiches.
 *
 * La chaîne : `grilleMailleServiePresente()` dans le `Promise.all` des deux pages → prop
 * `grilleMailles` → `FicheTaxon` → `GrilleMaillesProvider` → `useGrilleMailles()` dans `EspeceMap`
 * → `modeCarteFiche`.
 *
 * Couper un maillon ne casse rien de visible là où la grille existe : le contexte retombe sur
 * `true`. Seule une instance sans mailles retrouve sa carte vide et muette. Patron
 * `fondCarteFicheCablage`.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '../..')
const lire = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8')

describe('backlog-carte-fiche-sans-grille-maille : le signal de grille est BRANCHÉ sur la carte', () => {
  it.each(['app/espece/[cd_ref]/page.tsx', 'app/taxon/[rang]/[id]/page.tsx'])(
    '%s lit le signal en parallèle de la configuration et le passe à la fiche',
    (page) => {
      const code = lire(page)
      // Lancée AVANT la configuration, attendue après : les deux lectures courent ensemble.
      const lancee = code.indexOf('const grilleMaillesLue = grilleMailleServiePresente()')
      const config = code.indexOf('const adminConfig = await getAdminConfigForRequest()')
      expect(lancee).toBeGreaterThan(-1)
      expect(config).toBeGreaterThan(lancee)
      expect(code.indexOf('const grilleMailles = await grilleMaillesLue')).toBeGreaterThan(config)
      expect(code).toMatch(/grilleMailles=\{grilleMailles\}/)
    },
  )

  it.each(['app/espece/[cd_ref]/EspecePageClient.tsx', 'app/taxon/[rang]/[id]/TaxonPageClient.tsx'])(
    '%s transmet `grilleMailles` à FicheTaxon',
    (client) => {
      expect(lire(client)).toMatch(/grilleMailles=\{grilleMailles\}/)
    },
  )

  it('FicheTaxon pose le fournisseur au-dessus des deux branches', () => {
    expect(lire('components/fiche-taxon/FicheTaxon.tsx')).toMatch(/<GrilleMaillesProvider value=\{grilleMailles \?\? true\}>/)
  })

  it('EspeceMap lit le contexte et confie le mode à `modeCarteFiche`, à l’ouverture comme au retour arrière', () => {
    const code = lire('components/fiche-taxon/sections/EspeceMap.tsx')
    expect(code).toMatch(/useGrilleMailles\(\)/)
    expect(code.match(/modeCarteFiche\(urlMap, grilleServie\)/g)).toHaveLength(2)
    // Le défaut n'est plus lu ici : `modeCarteFiche` en est le seul consommateur.
    expect(stripComments(code)).not.toMatch(/CARTE_FICHE_DEFAUT/)
  })
})
