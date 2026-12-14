#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Dernière étape de `build:prod` : la construction a émis le worker de MapLibre, et un morceau du
// client le cite. Sans lui, chaque carte reste vide sur toutes les instances, construction et tests
// verts ; ici, le déploiement s'arrête au lieu d'atteindre un visiteur. Ne voit pas un import oublié
// de `workerMaplibre` (MapLibre fait émettre le fichier de lui-même) : c'est le rôle de
// `workerMaplibre.garde.test.ts`. Lit `NEXT_DIST_DIR`, sinon `.next`. Aucune dépendance.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const dossier = process.env.NEXT_DIST_DIR || '.next'
const MOTIF_WORKER = /^maplibre-gl-worker\.[^/]+\.mjs$/

function echouer(message) {
  console.error(`verifier-worker-construction : ÉCHEC : ${message}`)
  console.error(
    "Les cartes resteraient vides. Vérifier que le paquet maplibre-gl porte toujours dist/maplibre-gl-worker.mjs et que " +
      "src/lib/carte/workerMaplibre.ts garde son appel new URL(…, import.meta.url), puis relancer la construction. " +
      'Détail : docs/data-loading.md.',
  )
  process.exit(1)
}

function fichiers(d) {
  let entrees
  try {
    entrees = readdirSync(d)
  } catch {
    return []
  }
  return entrees.flatMap((n) => {
    const p = join(d, n)
    return statSync(p).isDirectory() ? fichiers(p) : [p]
  })
}

const media = join(dossier, 'static', 'media')
const workers = fichiers(media)
  .map((p) => p.slice(media.length + 1))
  .filter((n) => MOTIF_WORKER.test(n))
if (workers.length === 0) echouer(`aucun ${join(media, 'maplibre-gl-worker.<empreinte>.mjs')}`)

const morceaux = fichiers(join(dossier, 'static', 'chunks')).filter((p) => p.endsWith('.js'))
const cites = workers.filter((w) => morceaux.some((m) => readFileSync(m, 'utf8').includes(w)))
if (cites.length === 0) echouer(`${workers.join(', ')} émis, mais aucun morceau de ${join(dossier, 'static', 'chunks')} ne le cite`)

console.log(`verifier-worker-construction : worker émis et cité (${cites.join(', ')}).`)
