// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Aucune route ne compresse elle-même sa réponse (incident du 2026-11-26, backlog-publication-1-securite).
 *
 * Depuis Next 15.5.16, `send-response.js` retire `Content-Encoding`, `Content-Length` et
 * `Transfer-Encoding` de toute réponse de route (FORBIDDEN_HEADERS). Un corps gzippé par la route
 * partait donc sans son en-tête : le proxy (Traefik, compression gzip activée par Coolify sur chaque
 * application) le compressait une seconde fois, le navigateur n'en retirait qu'une couche, et la carte
 * recevait du gzip illisible (« Contours en tuiles indisponibles … is not valid JSON »). Les tests de
 * route ne le voyaient pas : ils appellent la route sans passer par le serveur de Next.
 *
 * La compression appartient au proxy (Traefik sur Coolify, le CDN sur Netlify), jamais à la route.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { describe, it, expect } from 'vitest'

const RACINE = join(__dirname, '..', '..', '..')

function fichiersSources(dossier: string): string[] {
  const sortie: string[] = []
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) {
      if (nom === '__tests__' || nom === 'node_modules') continue
      sortie.push(...fichiersSources(chemin))
    } else if (/\.(ts|tsx)$/.test(nom) && !/\.test\.tsx?$/.test(nom)) {
      sortie.push(chemin)
    }
  }
  return sortie
}

/** Sans les commentaires : une explication qui cite l'en-tête n'est pas une route qui le pose. */
const sansCommentaires = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

describe('aucune route ne compresse elle-même sa réponse', () => {
  it('aucun fichier de src/app ni de src/lib ne pose Content-Encoding ni n’appelle gzip', () => {
    const fautifs = [...fichiersSources(join(RACINE, 'src', 'app')), ...fichiersSources(join(RACINE, 'src', 'lib'))]
      .filter((f) => /content-encoding|gzipSync|createGzip|brotliCompress|deflateSync/i.test(sansCommentaires(readFileSync(f, 'utf8'))))
      .map((f) => relative(RACINE, f))
    expect(fautifs, 'la compression appartient au proxy, jamais à la route').toEqual([])
  })

  it('fil tendu : le Next installé retire toujours Content-Encoding des réponses de route', () => {
    // Si une version future rend l'en-tête aux routes, ce test rougit : la règle ci-dessus reste
    // juste (le proxy compresse), mais le commentaire d'en-tête est à relire.
    const racineNext = dirname(createRequire(import.meta.url).resolve('next/package.json'))
    const source = readFileSync(join(racineNext, 'dist', 'server', 'send-response.js'), 'utf8')
    expect(source).toMatch(/FORBIDDEN_HEADERS\s*=\s*\[[^\]]*'content-encoding'/)
  })
})
