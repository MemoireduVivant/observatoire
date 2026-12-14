#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-22 (AC4, D9 étape 2) : écrit `build-info.json` à la racine du projet,
 * `{ "sha": "<40 car.>", "date": "<ISO>" }`, quand `git rev-parse HEAD` réussit.
 *
 * Appelé en tête de `build:prod` ; `npm run build` ne l'appelle pas. Lu à l'exécution par
 * `src/lib/buildInfo.ts`. Hors de `distDir` : `next build` vide ce dossier en début de build.
 *
 * ⛔ Le build ne casse JAMAIS à cause de ce script : sans `.git`, sans binaire `git` ou sur une
 * sortie inattendue, il n'écrit rien, affiche au plus une ligne et sort en 0. Un fichier laissé
 * par un build précédent est alors retiré : il porterait le SHA d'un autre code.
 */
import { execFileSync } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const MOTIF_SHA = /^[0-9a-f]{40}$/

/**
 * @param {{ racine: string, executerGit: () => string, maintenant: () => Date, journal: (ligne: string) => void }} o
 * @returns {number} code de sortie, toujours 0
 */
export function ecrireBuildInfo({ racine, executerGit, maintenant, journal }) {
  const cible = join(racine, 'build-info.json')
  try {
    let sha = null
    try {
      const sortie = String(executerGit()).trim()
      if (MOTIF_SHA.test(sortie)) sha = sortie
    } catch {
      sha = null
    }
    if (sha === null) {
      rmSync(cible, { force: true })
      journal('build-info : pas de dépôt git lisible, build-info.json non écrit (version lue ailleurs).')
      return 0
    }
    writeFileSync(cible, `${JSON.stringify({ sha, date: maintenant().toISOString() })}\n`)
    journal(`build-info : ${sha.slice(0, 7)}`)
  } catch {
    // Écriture impossible (droits, disque) : la ligne de version se rabat sur l'étape suivante.
  }
  return 0
}

function estPointDEntree() {
  try {
    return import.meta.url === new URL(`file://${process.argv[1]}`).href || process.argv[1]?.endsWith('write-build-info.mjs')
  } catch {
    return false
  }
}

if (estPointDEntree()) {
  process.exitCode = ecrireBuildInfo({
    racine: process.cwd(),
    executerGit: () => execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
    maintenant: () => new Date(),
    journal: (ligne) => console.log(ligne),
  })
}
