// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de CÂBLAGE des libellés de mois (story `backlog-mobile-3-legende-et-mois`, D10, D11,
 * AC7, AC8).
 *
 * ⚠️ **Ce que cette garde protège.** La rose phénologique retrouve le mois par son libellé court :
 * une table recopiée qui diverge d'un caractère (« Aoû » au lieu de « Août ») et le clic sur un
 * mois ne filtre plus rien, sans erreur. Avant cette story, six tables courtes cohabitaient en
 * trois orthographes. D'où deux règles :
 *
 * 1. **Mois courts : aucune table hors de `src/lib/moisLibelles.ts`** (0 violation, sans cliquet).
 * 2. **Mois longs : cliquet nominatif.** Les 19 copies sont identiques et certaines sont des
 *    identités d'URL ou de filtre : les migrer ici serait un refactoring à risque sans défaut à
 *    corriger. La liste refuse une 20ᵉ copie, et rougit quand un fichier listé n'en porte plus
 *    (liste anti-périmée : on RETIRE la ligne en migrant le fichier, c'est le seul sens permis).
 *
 * Découpage des commentaires par le module PARTAGÉ `@/test/stripComments`.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, statSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = join(__dirname, '..', '..', '..')
const SOURCE = 'src/lib/moisLibelles.ts'

/**
 * Les fichiers qui portent encore une table de mois longs (19 au `ae065f16` ; `PhenoLine` et
 * `HeatmapMoisGroupe` migrés par la story `backlog-vue-tableau-5`). ⛔ On n'AJOUTE jamais une ligne :
 * une nouvelle table se lit dans `MOIS_LONGS`. On en RETIRE une en migrant.
 */
const MOIS_LONGS_RESTANTS = [
  'src/components/FilterBar.tsx',
  'src/components/FilterCountBadge.tsx',
  'src/components/ObsMapLayers.ts',
  'src/components/TerritoireKpiBandeau.tsx',
  'src/components/dashboards/presentation/HeatmapMoisGroupePresentation.tsx',
  'src/components/dashboards/presentation/PhenoLinePresentation.tsx',
  'src/components/dashboards/presentation/RadialBarPhenologiePresentation.tsx',
  'src/components/export/ShareExportModal.tsx',
  'src/components/export/TerrainA5PDFDocument.tsx',
  'src/lib/fiches/ficheChartAdapters.ts',
  'src/lib/fiches/heavyChartTransforms.ts',
  'src/utils/filterHelpers.ts',
  'src/utils/filterUtils.ts',
  'src/utils/formatters.ts',
  'src/utils/shareExportHelpers.ts',
  'src/utils/urlUtils.ts',
]

function fichiersSource(dossier: string): string[] {
  const out: string[] = []
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) {
      if (nom === '__tests__' || nom === 'node_modules') continue
      out.push(...fichiersSource(chemin))
    } else if (/\.tsx?$/.test(nom) && !nom.includes('.test.') && !nom.endsWith('.d.ts')) {
      out.push(chemin)
    }
  }
  return out
}

/**
 * Ce qu'une source porte comme littéral de mois (commentaires exclus). `Fév` est dans les trois
 * orthographes courtes connues ; `Janvier` dans toutes les tables longues. Fonction PURE : témoin
 * et disque passent par elle.
 */
function tablesMois(source: string): { courte: boolean; longue: boolean } {
  const code = stripComments(source)
  return {
    courte: /(['"`])Fév\1/.test(code),
    longue: /(['"`])Janvier\1/.test(code),
  }
}

function inventaire() {
  const courtes: string[] = []
  const longues: string[] = []
  for (const f of fichiersSource(join(RACINE, 'src'))) {
    const chemin = relative(RACINE, f)
    if (chemin === SOURCE) continue
    const t = tablesMois(readFileSync(f, 'utf8'))
    if (t.courte) courtes.push(chemin)
    if (t.longue) longues.push(chemin)
  }
  return { courtes, longues: longues.sort() }
}

describe('libellés de mois : une source (backlog-mobile-3, D10, D11)', () => {
  it('témoin : une table courte ou longue recopiée est vue, un commentaire ne compte pas', () => {
    expect(tablesMois(`const M = ['Jan', 'Fév', 'Mar']`)).toEqual({ courte: true, longue: false })
    expect(tablesMois(`const M = ["Janvier", "Février"]`)).toEqual({ courte: false, longue: true })
    expect(tablesMois(`// const M = ['Jan', 'Fév']\nconst x = MOIS_COURTS[1]`)).toEqual({ courte: false, longue: false })
  })

  it('la source porte bien les deux tables (le scan n\'est pas aveugle)', () => {
    expect(tablesMois(readFileSync(join(RACINE, SOURCE), 'utf8'))).toEqual({ courte: true, longue: true })
  })

  it('mois courts : aucune table hors de src/lib/moisLibelles.ts (AC7)', () => {
    expect(inventaire().courtes).toEqual([])
  })

  it('mois longs : exactement les fichiers listés, ni un de plus, ni un périmé (AC8)', () => {
    const { longues } = inventaire()
    const attendus = [...MOIS_LONGS_RESTANTS].sort()
    const nouveaux = longues.filter(f => !attendus.includes(f))
    const perimes = attendus.filter(f => !longues.includes(f))
    expect({ nouveaux, perimes }).toEqual({ nouveaux: [], perimes: [] })
  })
})
