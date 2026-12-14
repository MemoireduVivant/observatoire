// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-5 AC2/AC7/AC11 — vérification STRUCTURELLE « zéro import store » : aucune des
 * 7 présentations pures n'importe `useAppStore`/`useFicheStore`/`useFicheEspeceData`/
 * `useFicheTaxonData`/`applyFilterEvent`/`setFilter`/`filterObservations`/
 * `getTaxonomicDrillLevel`/`useChartInteractions`/`useMirrorHover`, ni le `FilterEvent`
 * territoire (`@/types/index`). Le couplage est de **câblage** (conteneur), pas de **rendu**.
 *
 * Story backlog-smartphone-10 (D3) : une présentation peut appeler `useEtiquetteTactile` (store
 * `etiquetteTactileStore`) : l'étiquette est un état d'INTERFACE, jamais un filtre. Le filtre reste
 * un geste neutre `onSelect`, traduit par le conteneur. `FORBIDDEN` ne change pas.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import url from 'url'
import { stripComments } from '@/test/stripComments'

const here = path.dirname(url.fileURLToPath(import.meta.url))
const presentationDir = path.join(here, '..')

/**
 * Story backlog-smartphone-11 (T5, AC2) : la liste est DÉCOUVERTE (tout `*Presentation.tsx` du
 * dossier), plus recopiée : une présentation neuve est vérifiée sans qu'on pense à l'ajouter. Les
 * sept historiques de 16-5 restent nommées, en témoin anti-vide.
 */
const PRESENTATIONS = fs
  .readdirSync(presentationDir)
  .filter((f) => /Presentation\.tsx$/.test(f))
  .sort()

const HISTORIQUES_16_5 = [
  'ObservationsAnnuellesBarPresentation.tsx',
  'RichesseAnnuelleBarPresentation.tsx',
  'PhenoLinePresentation.tsx',
  'RadialBarPhenologiePresentation.tsx',
  'WaffleStatutsConservationPresentation.tsx',
  'RedListBarPresentation.tsx',
  'StatusTreemapPresentation.tsx',
]

/** Les déclarations `import … from '…'`, y compris sur plusieurs lignes (`import {\n  a,\n} from`). */
const IMPORTS = /^import\b[\s\S]*?from\s+['"][^'"]+['"]/gm

/**
 * Écart CONNU, nommé, à lever : `EffortRichesseLinePresentation` importe `useMirrorHover`, qui lit
 * `useAppStore` (miroir de comparaison du territoire, no-op hors fournisseur de comparaison, choix de
 * la story 18-57). Révélé par la découverte de la story backlog-smartphone-11 (T5), absent de la
 * liste de 16-5. Item `EFFORT-RICHESSE-MIROIR-PAR-STORE` de `deferred-work.md` : retirer cette
 * entrée quand la présentation reçoit son miroir par props.
 */
const ECARTS_CONNUS: Record<string, RegExp> = {
  'EffortRichesseLinePresentation.tsx': /^import \{ useMirrorHover \} from '@\/hooks\/useMirrorHover'$/m,
}

/**
 * Le type d'ÉVÉNEMENT territoire, interdit (le geste reste neutre, `ChartSelection`). Un type de
 * DONNÉES de `@/types` (`CalendarDay`, `FunnelData`) n'est pas un couplage au store.
 */
const TYPES_FILTRE_TERRITOIRE = /\b(?:FilterEvent|FilterState|FilterKey)\b[\s\S]*from ['"]@\/types(\/index)?['"]/

const FORBIDDEN =
  /useAppStore|useFicheStore|useFicheEspeceData|useFicheTaxonData|applyFilterEvent|setFilter\b|filterObservations|getTaxonomicDrillLevel|useChartInteractions|useMirrorHover/

describe('présentations pures — zéro import store (16-5 AC2/AC7)', () => {
  it('anti-vide : toutes les présentations du dossier, dont les sept historiques', () => {
    expect(PRESENTATIONS.length).toBeGreaterThanOrEqual(27)
    for (const f of HISTORIQUES_16_5) expect(PRESENTATIONS).toContain(f)
  })

  it('anti-tautologie : un import multi-lignes d\'un store est lu', () => {
    const src = "import {\n  useAppStore,\n} from '@/store/useAppStore'\nconst x = 1"
    expect((src.match(IMPORTS) ?? []).join('\n')).toMatch(FORBIDDEN)
  })

  it('anti-tautologie : le type d\'événement territoire est refusé, un type de données passe', () => {
    expect("import type { FilterEvent } from '@/types'").toMatch(TYPES_FILTRE_TERRITOIRE)
    expect("import type { CalendarDay } from '@/types'").not.toMatch(TYPES_FILTRE_TERRITOIRE)
  })

  it('chaque écart connu existe encore (sinon, le retirer de la liste)', () => {
    for (const [file, motif] of Object.entries(ECARTS_CONNUS)) {
      expect(fs.readFileSync(path.join(presentationDir, file), 'utf8')).toMatch(motif)
    }
  })

  PRESENTATIONS.forEach((file) => {
    it(`${file} n'importe AUCUN store / dérivation couplée`, () => {
      const source = fs.readFileSync(path.join(presentationDir, file), 'utf8')
      const imports = source.match(IMPORTS) ?? []
      const ecart = ECARTS_CONNUS[file]
      const importLines = imports.filter((i) => !(ecart && ecart.test(i))).join('\n')
      expect(importLines).not.toMatch(FORBIDDEN)
      // FilterEvent territoire (@/types/index) interdit dans une présentation partagée
      for (const i of imports) expect(i).not.toMatch(TYPES_FILTRE_TERRITOIRE)
      // 'use client' conservé (Nivo + hooks visuels)
      expect(stripComments(source).trimStart().startsWith("'use client'")).toBe(true)
    })
  })
})
