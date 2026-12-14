// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-5` (AC4) : un seul lecteur de la disposition par hôte.
 *
 * ⚠️ Mode d'échec muet : un composant qui relirait `presentation.disposition` pourrait décider du
 * contenant autrement que `bandeauLateralActif` (seuil, aperçu, monde) et rendre deux mises en page
 * incompatibles dans la même page. Les composants reçoivent le booléen, jamais la valeur ; seul
 * l'admin (qui RÈGLE la disposition) la lit.
 *
 * ⛔ Les commentaires sont découpés avant lecture (`@/test/stripComments`).
 */
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.join(__dirname, '..', '..')

function fichiersTsx(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTsx(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

const relatif = (f: string) => 'src/' + path.relative(RACINE, f).split(path.sep).join('/')

describe('disposition : aucun composant ne lit presentation.disposition', () => {
  it('le motif est absent de src/components hors admin', () => {
    const fautifs = fichiersTsx(path.join(RACINE, 'components'))
      .map((f) => ({ rel: relatif(f), code: stripComments(fs.readFileSync(f, 'utf8')) }))
      .filter(({ rel }) => !rel.startsWith('src/components/admin/'))
      .filter(({ code }) => /presentation\??\.disposition\b/.test(code))
      .map(({ rel }) => rel)
    expect(fautifs).toEqual([])
  })
})
