// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC9 : la clé du verrou consultatif est la même pour la sonde, le refresh et add_indexes.sql.
 * La source est `CLE_VERROU_DONNEES` ; les deux scripts SQL en portent une copie qu'on vérifie
 * ici, parce qu'une clé divergente ne ferait aucun bruit : la sonde mesurerait pendant le refresh.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { CLE_VERROU_DONNEES, SCRIPTS_QUI_ATTENDENT } from '../verrou'

const RACINE = path.join(__dirname, '..', '..', '..')

function lire(rel: string): string {
  return fs.readFileSync(path.join(RACINE, rel), 'utf8')
}

/** Lignes SQL exécutées (commentaires `--` retirés), pour ne pas compter une clé citée en prose. */
function codeSql(texte: string): string {
  return texte
    .split('\n')
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n')
}

/**
 * Nombre d'appels attendus par script, 1 par défaut. `zonage.sql` prend le verrou dans quatre
 * fonctions, chacune pouvant être appelée seule : `zonage.publier()` et
 * `zonage.verifier_rattachement()` (story backlog-territoires-2, même transaction que la couche),
 * `zonage.declarer_emprise()` et `zonage.retirer_emprise()` (story backlog-territoires-3).
 */
const APPELS_ATTENDUS: Partial<Record<string, number>> = { 'scripts/zonage/zonage.sql': 4 }

describe('AC9 : une seule clé de verrou pour les trois lecteurs', () => {
  for (const rel of SCRIPTS_QUI_ATTENDENT) {
    it(`${rel} ATTEND le verrou sur la clé de la source`, () => {
      const appels = [...codeSql(lire(rel)).matchAll(/pg_advisory(?:_xact)?_lock\s*\(\s*(\d+)\s*\)/g)].map((m) => Number(m[1]))
      expect(appels).toEqual(Array(APPELS_ATTENDUS[rel] ?? 1).fill(CLE_VERROU_DONNEES))
    })

    it(`${rel} cite la source de la clé`, () => {
      expect(lire(rel)).toContain('scripts/concordance/verrou.ts')
    })

    it(`${rel} ne prend jamais le verrou en try (il doit attendre, la sonde non)`, () => {
      expect(codeSql(lire(rel))).not.toMatch(/pg_try_advisory_lock/)
    })

    it(`${rel} n’inclut aucun fichier par \\ir (script passé par l’entrée standard, runbook 11)`, () => {
      expect(codeSql(lire(rel))).not.toMatch(/^\s*\\i[r]?\s/m)
    })
  }

  it('le lanceur prend le verrou en try, sur la constante, jamais en attente', () => {
    const run = lire('scripts/concordance/run.ts')
    expect(run).toMatch(/pg_try_advisory_lock\(\$1\)/)
    expect(run).toContain('CLE_VERROU_DONNEES')
    expect(codeSql(run).replace(/pg_try_advisory_lock/g, '')).not.toMatch(/pg_advisory_lock\(/)
  })

  it('aucun autre fichier du dépôt n’écrit la valeur de la clé en littéral', () => {
    const cibles = new Set([...SCRIPTS_QUI_ATTENDENT, 'scripts/concordance/verrou.ts'])
    const valeur = String(CLE_VERROU_DONNEES)
    const fautifs: string[] = []
    const parcourir = (dir: string) => {
      for (const e of fs.readdirSync(path.join(RACINE, dir), { withFileTypes: true })) {
        const rel = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (e.name === 'node_modules' || e.name === '__tests__' || e.name.startsWith('.')) continue
          parcourir(rel)
        } else if (/\.(ts|tsx|sql|sh|psql)$/.test(e.name) && !cibles.has(rel)) {
          if (fs.readFileSync(path.join(RACINE, rel), 'utf8').includes(valeur)) fautifs.push(rel)
        }
      }
    }
    parcourir('scripts')
    parcourir('src')
    expect(fautifs).toEqual([])
  })
})
