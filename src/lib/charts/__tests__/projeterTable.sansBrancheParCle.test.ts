// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique (story `backlog-vue-tableau-1`, AC3 ; D-VT3, D-VT11) : le projecteur commun reste
 * ancré par FAMILLE de présentation. Aucune clé de stat (`STATS_REGISTRY`, `FICHE_VISU_REGISTRY`,
 * `FICHE_PLACEMENT`) n'apparaît en littéral dans `projeterTable.ts`, une fois les commentaires
 * retirés : ce qui est propre à une stat arrive par le `ContexteTable` de son descripteur, jamais
 * par une branche `if (key === …)`.
 *
 * Patron : `src/lib/__tests__/dbSchema.noHardcodedSchema.test.ts` (scan, `stripComments`, garde
 * de non-vacuité).
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { stripComments } from '@/test/stripComments'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { FICHE_VISU_REGISTRY, FICHE_PLACEMENT } from '@/lib/fiches/registry'
import { FICHE_TABLE_PRESENTATION_KINDS } from '../presentationKind'

const FICHIER = path.resolve(__dirname, '../projeterTable.ts')

/**
 * Une clé qui porte aussi le nom d'une FAMILLE (`topEspeces`) est écartée : son littéral dans le
 * projecteur est le `case` de la famille, l'ancrage autorisé, pas une branche par clé.
 */
const FAMILLES = new Set(FICHE_TABLE_PRESENTATION_KINDS)

const CLES = Array.from(
  new Set([
    ...STATS_REGISTRY.map((s) => s.key),
    ...FICHE_VISU_REGISTRY.map((e) => e.key),
    ...Object.keys(FICHE_PLACEMENT),
  ]),
).filter((cle) => !FAMILLES.has(cle))

function echapper(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

describe('projeterTable : aucune branche par clé de stat (AC3)', () => {
  const code = stripComments(fs.readFileSync(FICHIER, 'utf8'))

  it('garde de non-vacuité : au moins 30 clés testées', () => {
    expect(CLES.length).toBeGreaterThanOrEqual(30)
  })

  it('aucune clé de registre en littéral (hors commentaires)', () => {
    const trouvees = CLES.filter((cle) => new RegExp(`(['"\`])${echapper(cle)}\\1`).test(code))
    expect(trouvees).toEqual([])
  })

  it('la garde mord : une clé injectée en littéral est détectée', () => {
    const cle = CLES[0]
    const piege = `${code}\nif (k === '${cle}') {}`
    expect(new RegExp(`(['"\`])${echapper(cle)}\\1`).test(piege)).toBe(true)
  })

  it('module pur : ni store ni React (hors commentaires)', () => {
    expect(code).not.toMatch(/useAppStore|from 'react'|zustand/)
  })
})
