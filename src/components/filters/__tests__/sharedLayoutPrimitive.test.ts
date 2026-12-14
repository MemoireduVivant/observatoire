// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * VERROU anti-contournement (story 18-39, AC4 / décision B).
 *
 * La barre territoire (`FilterBar`) ET le panneau fiche (`FicheFiltres`) doivent monter le MÊME
 * primitive de layout `FilterControlsRow` (recette « contenu centré + wrap »). Test SOURCE (regex,
 * aucun DOM) : empêche qu'un futur dev recopie la classe de layout « à l'œil » dans l'une des deux
 * barres et les laisse re-diverger — c'est la garantie « primitive PARTAGÉ, pas copie » (décision A)
 * rendue exécutable, plutôt qu'un screenshot pixel fragile (décision B).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const IMPORT_RE = /import\s+FilterControlsRow\s+from\s+['"][^'"]*\/filters\/FilterControlsRow['"]/

describe('Primitive de layout partagé FilterControlsRow (story 18-39)', () => {
  it('FilterBar (territoire) monte FilterControlsRow', () => {
    expect(read('src/components/FilterBar.tsx')).toMatch(IMPORT_RE)
  })

  it('FicheFiltres (fiche) monte FilterControlsRow', () => {
    expect(read('src/components/fiche-taxon/FicheFiltres.tsx')).toMatch(IMPORT_RE)
  })

  it('FilterControlsRow EST la source unique de la recette « centré + wrap »', () => {
    expect(read('src/components/filters/FilterControlsRow.tsx')).toContain(
      'flex flex-wrap items-center justify-center gap-3',
    )
  })
})
