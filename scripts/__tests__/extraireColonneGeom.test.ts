// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * `extraire.sh` lit le nom de la colonne géométrique dans le fichier qu'on lui donne, un
 * GeoPackage venu d'un tiers, puis l'écrit dans du SQL passé à `sqlite3`. Un nom qui n'est pas
 * un identifiant simple arrête le script avant toute requête qui l'emploie : un guillemet dans
 * ce nom fermerait l'identifiant et ajouterait du SQL, que `sqlite3` exécute avec ses fonctions
 * de fichier. `sqlite3` est remplacé ici par un faux, qui rend le nom voulu et note ses appels.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SCRIPT = path.resolve(__dirname, '../import-geonature-export/extraire.sh')

let dossier: string

/** Lance le script avec un faux `sqlite3` dont le premier appel rend `colonne`. */
function extraire(colonne: string) {
  const journal = path.join(dossier, 'appels.log')
  const faux = path.join(dossier, 'sqlite3')
  fs.writeFileSync(path.join(dossier, 'colonne.txt'), colonne)
  fs.writeFileSync(
    faux,
    // Une ligne de journal par appel : les requêtes du script tiennent sur plusieurs lignes.
    `#!/usr/bin/env bash\nprintf '%s' "$*" | tr '\\n' ' ' >> "${journal}"\necho >> "${journal}"\nif [ "$(wc -l < "${journal}")" -eq 1 ]; then cat "${dossier}/colonne.txt"; else echo 0; fi\n`,
    { mode: 0o755 },
  )
  const gpkg = path.join(dossier, 'export.gpkg')
  fs.writeFileSync(gpkg, '')
  const sortie = path.join(dossier, 'sortie.csv.gz')
  const r = spawnSync('bash', [SCRIPT, gpkg, 'couche', sortie], {
    env: { ...process.env, PATH: `${dossier}:${process.env.PATH ?? ''}` },
    encoding: 'utf8',
  })
  const appels = fs.existsSync(journal) ? fs.readFileSync(journal, 'utf8').trim().split('\n') : []
  return { code: r.status, erreur: r.stderr, appels }
}

beforeEach(() => {
  dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'extraire-'))
})
afterEach(() => {
  fs.rmSync(dossier, { recursive: true, force: true })
})

describe('extraire.sh : le nom de colonne lu dans le fichier', () => {
  it.each([
    ['un guillemet qui fermerait l’identifiant', 'geom" IS NULL OR writefile(\'/tmp/x\',\'x\') IS NOT NULL OR "geom'],
    ['une espace', 'geom etendue'],
    ['un point-virgule', 'geom;'],
    ['une apostrophe', "geom'"],
  ])('%s : arrêt avant toute requête qui l’emploie', (_cas, colonne) => {
    const r = extraire(colonne)
    expect(r.code).not.toBe(0)
    expect(r.erreur).toMatch(/colonne/)
    // Un seul appel à sqlite3 : celui qui a lu le nom.
    expect(r.appels).toHaveLength(1)
  })

  it.each(['geom', 'the_geom', 'Geometrie_2154'])('le nom simple %o passe : les requêtes suivantes sont jouées', (colonne) => {
    const r = extraire(colonne)
    expect(r.appels.length).toBeGreaterThan(1)
    expect(r.appels[1]).toContain(`"${colonne}"`)
  })
})
