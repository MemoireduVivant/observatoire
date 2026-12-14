// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde-fou EXÉCUTABLE de la frontière store ↔ présentation (story 18-20, AC5).
 *
 * La couche `src/components/filters/` est PRÉSENTATIONNELLE pure : aucun fichier n'importe de
 * store ni d'action. C'est la reformulation, en frontière vérifiable, de l'ancienne règle
 * « recopie stricte, jamais d'import » (Epic 15 AD1/CS4) qui figeait la duplication : ici on
 * partage la présentation, on n'importe JAMAIS `useAppStore` (singleton territoire),
 * `useFicheFilters`/`createFicheStore`/`ficheStore` (factory fiche), ni `@/store/*`.
 *
 * Test PUR : lecture fichier + regex (`readFileSync`), aucun DOM, aucun mock.
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'

const FILTERS_DIR = join(process.cwd(), 'src/components/filters')

// Identifiants de store/action interdits dans toute la couche (AC5).
const FORBIDDEN: Array<{ label: string; re: RegExp }> = [
  { label: 'useAppStore (singleton territoire)', re: /\buseAppStore\b/ },
  { label: 'useFicheFilters (façade store fiche)', re: /\buseFicheFilters\b/ },
  { label: 'createFicheStore (factory store fiche)', re: /\bcreateFicheStore\b/ },
  { label: 'ficheStore', re: /\bficheStore\b/ },
  { label: "import depuis '@/store/'", re: /@\/store\// },
  { label: "import relatif d'un store", re: /from\s+['"][^'"]*\/store(?:\/|['"])/ },
]

const sourceFiles = readdirSync(FILTERS_DIR).filter((f) => /\.tsx?$/.test(f))

describe('src/components/filters — couche store-agnostique (story 18-20 AC5)', () => {
  it('au moins un composant extrait est présent (sanity)', () => {
    expect(sourceFiles).toContain('YearRangeInputs.tsx')
    expect(sourceFiles).toContain('ClearAllButton.tsx')
    expect(sourceFiles).toContain('FilterBarShell.tsx')
  })

  it.each(sourceFiles)('%s n\'importe aucun store ni action', (file) => {
    const src = readFileSync(join(FILTERS_DIR, file), 'utf8')
    for (const { label, re } of FORBIDDEN) {
      expect(re.test(src), `${file} ne doit PAS référencer ${label}`).toBe(false)
    }
  })
})

/**
 * Story backlog-bandeau-7 (D7-11) : le contenant du menu de la page, hors de cette couche
 * (`src/components/navigation/`), promettait la même frontière par sa seule docstring (AC1 de
 * backlog-bandeau-3). Il est désormais monté par les trois pages de détail ET les deux accueils :
 * un import de store y lierait un contenant partagé à un seul monde. `useGabarit` n'est pas un
 * store : il est admis, et ne sert qu'à FERMER le menu au passage à 1024 px (D3-13).
 */
describe('src/components/navigation/MenuPage.tsx : contenant sans store (backlog-bandeau-7, D7-11)', () => {
  const fichier = 'src/components/navigation/MenuPage.tsx'
  const src = readFileSync(join(process.cwd(), fichier), 'utf8')

  it.each(FORBIDDEN)('ne référence pas $label', ({ label, re }) => {
    expect(re.test(src), `${fichier} ne doit PAS référencer ${label}`).toBe(false)
  })

  it("ne lit aucune clé admin", () => {
    expect(/admin_config|getAdminConfig|useAdmin\w*/.test(src), `${fichier} ne doit lire aucune clé admin`).toBe(false)
  })
})
