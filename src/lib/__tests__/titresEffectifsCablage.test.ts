// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-4-accordeon-sections` (D4-1, AC1) : la page lit les titres EFFECTIFS.
 *
 * ⚠️ Mode d'échec muet : un composant qui relirait `presentation.titres` rendrait une page `lateral`
 * en flux (`titres: 'sommaire'`) pendant que le reste de la page la compose par sections. Seuls les
 * hooks de composition lisent la valeur, par `titresEffectifs` ; l'admin (qui RÈGLE `titres`), le
 * noyau et les schémas lisent la valeur stockée.
 *
 * ⛔ Les commentaires sont découpés avant lecture (`@/test/stripComments`).
 */
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.join(__dirname, '..', '..')

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

const relatif = (f: string) => 'src/' + path.relative(RACINE, f).split(path.sep).join('/')

/** Les lecteurs légitimes de la valeur STOCKÉE de `titres`. */
const AUTORISES = [
  /^src\/lib\/layoutMonde\.ts$/,
  /^src\/lib\/layoutConfig\.ts$/,
  /^src\/lib\/adminSchemas\.ts$/,
  /^src\/lib\/admin\//,
  /^src\/app\/admin\//,
  /^src\/components\/admin\//,
]

describe('titres effectifs : aucun lecteur de presentation.titres hors noyau et admin', () => {
  it('le motif est absent du reste de src/', () => {
    const fautifs = fichiersTs(RACINE)
      .map((f) => ({ rel: relatif(f), code: stripComments(fs.readFileSync(f, 'utf8')) }))
      .filter(({ rel }) => !AUTORISES.some((re) => re.test(rel)))
      .filter(({ code }) => /presentation\??\.titres\b/.test(code))
      .map(({ rel }) => rel)
    expect(fautifs).toEqual([])
  })

  it('les deux hooks de composition passent par titresEffectifs', () => {
    for (const rel of ['src/hooks/useGroupesAffichesTerritoire.ts', 'src/hooks/useGroupesAffichesFiche.ts']) {
      const code = stripComments(fs.readFileSync(path.join(process.cwd(), rel), 'utf8'))
      expect(code, rel).toMatch(/titresEffectifs\(/)
    }
  })
})
