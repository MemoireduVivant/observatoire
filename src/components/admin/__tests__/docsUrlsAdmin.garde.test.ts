// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-14b (AC15) : la documentation cite les URL de l'admin d'après la navigation
 * par monde (story backlog-admin-14a), jamais les anciennes, que `next.config.js` redirige.
 *
 * Une ancienne URL marche encore (redirection 308) : rien ne casse, et c'est pourquoi une doc qui la
 * cite dérive sans bruit, jusqu'au jour où la redirection est retirée. Seule exception : une mention
 * HISTORIQUE (une ligne datée d'un journal), qui garde l'URL de l'époque et dit, sur la même ligne,
 * où le réglage vit aujourd'hui.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const RACINE = join(__dirname, '..', '..', '..', '..')
const ANCIENNES = ['/admin/statistiques', '/admin/fonctionnalites', '/admin/arbre-vivant', '/admin/editorial']
const MOTIF = new RegExp(`(${ANCIENNES.map((u) => u.replace(/[/-]/g, '\\$&')).join('|')})(?![a-z-])`)
const HISTORIQUE = /aujourd[’']hui/

function fichiersMd(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name)
    if (e.isDirectory()) return fichiersMd(chemin)
    return e.name.endsWith('.md') ? [chemin] : []
  })
}

/** Les lignes fautives d'un texte : une ancienne URL sans « aujourd'hui » sur la même ligne. */
function fautives(texte: string): number[] {
  return texte
    .split('\n')
    .flatMap((ligne, i) => (MOTIF.test(ligne) && !HISTORIQUE.test(ligne) ? [i + 1] : []))
}

describe('docs : les URL de la navigation par monde', () => {
  it('aucune ancienne URL de l’admin hors mention historique', () => {
    const md = fichiersMd(join(RACINE, 'docs'))
    expect(md.length).toBeGreaterThan(50)
    const erreurs = md.flatMap((f) =>
      fautives(readFileSync(f, 'utf-8')).map((n) => `${relative(RACINE, f)}:${n}`)
    )
    expect(
      erreurs,
      'Ces lignes citent une URL admin d’avant la story 14a. Citer « Groupe › Page (`/admin/…`) » ' +
        '(src/components/admin/adminNav.ts), ou, pour une ligne historique, ajouter où le réglage vit aujourd’hui.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : les anciennes URL sont bien celles que next.config.js redirige', () => {
    const config = readFileSync(join(RACINE, 'next.config.js'), 'utf-8')
    for (const u of ANCIENNES) expect(config, u).toContain(`source: '${u}'`)
    expect(fautives('réglée depuis `/admin/fonctionnalites`.')).toEqual([1])
    expect(fautives('l’écran `/admin/statistiques?monde=especes`')).toEqual([1])
    expect(fautives('(`/admin/statistiques`, aujourd’hui `/admin/territoires/graphiques`)')).toEqual([])
    // Un chemin de code voisin n'est pas une URL ancienne.
    expect(fautives('`/admin/arbre-vivant-plancher`')).toEqual([])
  })
})
