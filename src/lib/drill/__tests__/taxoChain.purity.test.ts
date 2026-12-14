// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde-fou pureté & isolation du réducteur commun `src/lib/drill/taxoChain.ts` (story S6,
 * AC6/AC8). Miroir structurel de `presentation/__tests__/no-store-import.test.ts`.
 *
 * Le module est PUR : aucun import de store / query / `pg` / React / routeur / `fetch` / `window`,
 * et — sens des dépendances — il n'importe NI `ficheDrillLevel.ts` NI `taxonomicDrilldown.ts`
 * (ce sont EUX qui dépendent de LUI). Réciproquement, `ficheStore.ts` n'importe NI
 * `taxonomicDrilldown` NI `@/lib/drill` directement (il passe par l'adaptateur `ficheDrillLevel`).
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import url from 'url'

const here = path.dirname(url.fileURLToPath(import.meta.url))
const taxoChainPath = path.join(here, '..', 'taxoChain.ts')
const ficheStorePath = path.join(here, '..', '..', '..', 'store', 'ficheStore.ts')

/** Lignes d'import effectives uniquement (ignore les commentaires JSDoc qui citent ces mots). */
const importLines = (file: string): string =>
  fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => /^\s*import\b/.test(l))
    .join('\n')

const FORBIDDEN_PURITY =
  /from ['"]@\/store|useAppStore|from ['"]pg['"]|require\(['"]pg['"]\)|from ['"]react['"]|useRouter|next\/navigation|\bfetch\(|window\./

describe('taxoChain.ts — pureté & isolation (S6 AC8)', () => {
  it('n’importe NI store / query / pg / React / routeur / fetch / window', () => {
    expect(importLines(taxoChainPath)).not.toMatch(FORBIDDEN_PURITY)
  })

  it('n’importe NI ficheDrillLevel NI taxonomicDrilldown (sens des dépendances : adaptateurs → commun)', () => {
    const imports = importLines(taxoChainPath)
    expect(imports).not.toMatch(/ficheDrillLevel/)
    expect(imports).not.toMatch(/taxonomicDrilldown/)
  })
})

describe('ficheStore.ts — AC6 : partage au niveau du module pur, jamais du store', () => {
  it('n’importe NI taxonomicDrilldown NI @/lib/drill directement (passe par ficheDrillLevel)', () => {
    const imports = importLines(ficheStorePath)
    expect(imports).not.toMatch(/taxonomicDrilldown/)
    expect(imports).not.toMatch(/@\/lib\/drill/)
  })
})
