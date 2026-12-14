// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Empreinte des fixtures F-diff (story `backlog-sensibilite-2`, AC4) et F-calc (story
 * `backlog-sensibilite-0`, AC1).
 *
 *   npx tsx scripts/sensibilite/empreinteFixture.ts                   # vérifie SHA256SUMS (F-diff)
 *   npx tsx scripts/sensibilite/empreinteFixture.ts --ecrire          # le réécrit
 *   npx tsx scripts/sensibilite/empreinteFixture.ts --calc [--ecrire] # même chose pour F-calc
 *
 * Format canonique, compatible `shasum -a 256 -c` : une ligne `<sha256>  <fichier>` par fichier de
 * la fixture, triées par nom, `\n` final. Les fichiers eux-mêmes sont canoniques : fins de ligne
 * `\n`, aucune tabulation, WKT en mètres entiers (test `fixtureFdiff.test.ts`). Réécrire
 * l'empreinte est un geste délibéré : il dit « j'ai changé les attendus et je l'assume ».
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export const DOSSIER_FIXTURE = path.resolve(__dirname, 'fixture')

export const FICHIERS_FIXTURE = [
  'attendus-routes.json',
  'attendus.json',
  'catalogue-des-cas.md',
  'donnees.sql',
  // Fixture `mdv` (story backlog-sensibilite-8).
  'mdv/attendus_mdv.json',
  'mdv/depuis_fdiff.sql',
  'mdv/import_tardif.sql',
  'mdv/schema_mdv.sql',
  'schema_min.sql',
] as const

export const DOSSIER_FIXTURE_CALC = path.resolve(__dirname, 'fixture-calc')

export const FICHIERS_FIXTURE_CALC = [
  'attendus.json',
  'catalogue-des-cas.md',
  'donnees.sql',
  'referentiel.json',
  'schema_calc.sql',
] as const

export function calculerSha256Sums(dossier: string = DOSSIER_FIXTURE, fichiers: readonly string[] = FICHIERS_FIXTURE): string {
  return (
    [...fichiers]
      .sort()
      .map((f) => `${createHash('sha256').update(readFileSync(path.join(dossier, f))).digest('hex')}  ${f}`)
      .join('\n') + '\n'
  )
}

function principal(): void {
  const calc = process.argv.includes('--calc')
  const dossier = calc ? DOSSIER_FIXTURE_CALC : DOSSIER_FIXTURE
  const cible = path.join(dossier, 'SHA256SUMS')
  const calcule = calc ? calculerSha256Sums(DOSSIER_FIXTURE_CALC, FICHIERS_FIXTURE_CALC) : calculerSha256Sums()
  if (process.argv.includes('--ecrire')) {
    writeFileSync(cible, calcule)
    process.stdout.write(`SHA256SUMS réécrit :\n${calcule}`)
    return
  }
  const lu = readFileSync(cible, 'utf8')
  if (lu !== calcule) {
    process.stderr.write(`Empreinte différente.\nAttendue (SHA256SUMS) :\n${lu}\nCalculée :\n${calcule}`)
    process.exit(1)
  }
  process.stdout.write('Empreinte de la fixture conforme.\n')
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) principal()
