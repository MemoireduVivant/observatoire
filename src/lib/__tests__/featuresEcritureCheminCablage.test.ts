// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-02-bas-features-chemin` (AC4) : **aucun écran n'écrit la clé réelle
 * `features`**.
 *
 * ⛔ Le défaut qu'elle empêche de revenir : un `save('features', objetEntier)` remplace `value` en
 * entier à partir d'un état chargé à l'ouverture de l'écran, et efface `fiche` et
 * `show_apropos_especes` posés entre-temps depuis un autre écran, toast vert (BAS-10-A). Les écrans
 * écrivent leurs feuilles par les clés logiques `features_annee_debut`, `features_territoire`,
 * `features_fiche` et `features_especes`.
 *
 * ⚠️ Tout `src/**` hors tests, jamais le seul `app/admin` : un panneau extrait demain dans
 * `components/` échapperait sinon à la garde (leçon de `previewChargeClesLogiquesCablage.bas10`).
 * La clé reste dans la whitelist de la route (Q-02) : seuls les ÉCRANS cessent de l'écrire.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')

/**
 * Un appel d'écriture dont le premier argument est le littéral `'features'`, multi-ligne compris :
 * `save(`, mais aussi `handleSave(`, `saveSection(`… (l'angle mort que le rideau C de
 * `previewChargeCablage.test.ts` a déjà payé avec `IdentitePageClient`), et le corps d'un `fetch`
 * direct qui porte `key: 'features'`.
 */
const SAVE_FEATURES_REEL =
  /\b[A-Za-z]*[Ss]ave[A-Za-z]*\(\s*(['"`])features\1|\bkey\s*:\s*(['"`])features\2/

function fichiersSource(dir: string): string[] {
  const out: string[] = []
  for (const entree of fs.readdirSync(dir, { withFileTypes: true })) {
    const chemin = path.join(dir, entree.name)
    if (entree.isDirectory()) {
      if (entree.name === '__tests__' || entree.name === 'node_modules') continue
      out.push(...fichiersSource(chemin))
    } else if (/\.(ts|tsx)$/.test(entree.name) && !/\.test\.(ts|tsx)$/.test(entree.name)) {
      out.push(chemin)
    }
  }
  return out
}

const FICHIERS = fichiersSource(SRC)

describe('backlog-admin-02 / AC4 · ⛔ plus aucun `save(\'features\', …)` dans les écrans', () => {
  it('aucun fichier de `src/**` ne poste la clé réelle `features`', () => {
    const fautifs = FICHIERS.filter((f) => SAVE_FEATURES_REEL.test(stripComments(fs.readFileSync(f, 'utf8'))))
      .map((f) => path.relative(SRC, f))
    expect(
      fautifs,
      'Ces fichiers postent la clé RÉELLE `features` :\n  ' +
        fautifs.join('\n  ') +
        '\n⛔ Elle remplace `value` en entier et efface les réglages posés depuis par d’autres écrans ' +
        '(toast vert, aucune erreur).\n→ utiliser `features_annee_debut`, `features_territoire`, ' +
        '`features_fiche` ou `features_especes`, avec `{ valeurComplete: <état de l’écran> }`.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-vide : la garde parcourt bien les écrans concernés', () => {
    const vus = FICHIERS.map((f) => path.relative(SRC, f))
    // Story backlog-admin-14a : les écrans qui écrivent `features` par chemin, après la dissolution
    // de Fonctionnalités.
    for (const ecran of [
      ['app', 'admin', 'fiches', 'PresentationFichesPanel.tsx'],
      ['app', 'admin', 'territoires', 'boutons-et-filtres', 'BoutonsEtFiltresPanel.tsx'],
      ['app', 'admin', '_graphiques', 'StatistiquesPanel.tsx'],
      ['app', 'admin', 'especes', 'PageEspecesPanel.tsx'],
      ['app', 'admin', 'especes', 'fiche', 'FicheEspecePanel.tsx'],
    ]) {
      expect(vus).toContain(path.join(...ecran))
    }
    expect(vus.length).toBeGreaterThan(200)
  })

  it('⚠️ contrôle anti-tautologie : le motif voit le fautif, sous toutes ses formes, et lui seul', () => {
    for (const fautif of [
      "await save('features', features)",
      'await save("features", nextFeatures)',
      "await save(\n  'features',\n  nextFeatures,\n)",
      "await save('features' as AdminConfigKey, x)",
      "await handleSave('features', x)",
      "await saveSection(\n  'features',\n  x,\n)",
      "fetch('/api/admin/config', { method: 'POST', body: JSON.stringify({ key: 'features', data }) })",
    ]) {
      expect(SAVE_FEATURES_REEL.test(stripComments(fautif)), fautif).toBe(true)
    }
    for (const sain of [
      "await save('features_territoire' as AdminConfigKey, fragment, { valeurComplete: features })",
      "await save('features_fiche' as AdminConfigKey, x)",
      "await save('filters_config', items)",
      "await handleSave('features_especes' as AdminConfigKey, x)",
      "JSON.stringify({ key: 'features_territoire', data })",
      "// await save('features', features)",
      "/* save('features', x) */",
    ]) {
      expect(SAVE_FEATURES_REEL.test(stripComments(sain)), sain).toBe(false)
    }
  })
})
