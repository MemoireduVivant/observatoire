// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique : le SHA, la date de construction et la ligne de version restent à l'admin.
 * Seule la version publiée descend au visiteur, dans l'adresse du lien « Code source » (garde
 * `lienCodeSourceCablage.test.ts`). Une fuite ne casserait rien de visible : un
 * `NEXT_PUBLIC_APP_COMMIT_SHA` ou une clé `env` de `next.config.js` servirait le SHA à tous.
 * Un import de `@/lib/buildInfo` depuis un composant client tenterait d'y embarquer `fs` ; le
 * paquet `server-only` n'est pas une dépendance du projet.
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const RACINE = path.resolve(__dirname, '../../..')
const SRC = path.join(RACINE, 'src')
const lire = (abs: string) => readFileSync(abs, 'utf8')
const rel = (abs: string) => path.relative(RACINE, abs).replace(/\\/g, '/')

/** Fichiers de production de `src/` : tests exclus (dossiers `__tests__`, fichiers `*.test.*`). */
function fichiersProduit(racine: string): string[] {
  const sortie: string[] = []
  for (const nom of readdirSync(racine)) {
    if (nom === '__tests__' || nom === 'node_modules') continue
    const chemin = path.join(racine, nom)
    if (statSync(chemin).isDirectory()) sortie.push(...fichiersProduit(chemin))
    else if (/\.(?:tsx?|jsx?|mjs)$/.test(nom) && !/\.test\.|\.spec\./.test(nom)) sortie.push(chemin)
  }
  return sortie
}

const FICHIERS = fichiersProduit(SRC).map((abs) => ({ chemin: rel(abs), contenu: lire(abs) }))

const SEGMENTS_INTERDITS = ['COMMIT', 'SHA', 'BUILD', 'VERSION']

/** `NEXT_PUBLIC_*` dont un SEGMENT (entre `_`) est interdit : `SHARE` ne mord pas sur `SHA`. */
function variablesPubliquesFuyantes(contenu: string): string[] {
  return [...contenu.matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)]
    .map((m) => m[0])
    .filter((v) => v.slice('NEXT_PUBLIC_'.length).split('_').some((s) => SEGMENTS_INTERDITS.includes(s)))
}

/** Import (statique ou dynamique) du wrapper serveur, en alias ou en relatif. `buildInfoCore` ne mord pas. */
const IMPORT_WRAPPER = /['"](?:@\/lib|\.{1,2}(?:\/\.\.)*(?:\/lib)?)\/buildInfo(?:\.ts)?['"]/
/** Import de `package.json`, quel que soit le chemin. */
const IMPORT_PACKAGE_JSON = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"][^'"]*package\.json['"]/
/** Directive `'use client'` en tête de fichier, commentaires d'en-tête tolérés. */
const USE_CLIENT = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*['"]use client['"]/

describe('AC7 : la version ne descend jamais vers le client', () => {
  it('les détecteurs mordent (contrôle positif)', () => {
    expect(variablesPubliquesFuyantes('process.env.NEXT_PUBLIC_APP_COMMIT_SHA')).toEqual(['NEXT_PUBLIC_APP_COMMIT_SHA'])
    expect(variablesPubliquesFuyantes('NEXT_PUBLIC_BUILD_DATE NEXT_PUBLIC_VERSION')).toHaveLength(2)
    expect(variablesPubliquesFuyantes('NEXT_PUBLIC_SHARE_URL NEXT_PUBLIC_BASE_URL')).toEqual([])
    expect(IMPORT_WRAPPER.test(`import { getBuildInfo } from '@/lib/buildInfo'`)).toBe(true)
    expect(IMPORT_WRAPPER.test(`await import('../lib/buildInfo')`)).toBe(true)
    expect(IMPORT_WRAPPER.test(`import type { VersionLogiciel } from '@/lib/buildInfoCore'`)).toBe(false)
    expect(IMPORT_PACKAGE_JSON.test(`import pkg from '../../package.json'`)).toBe(true)
    expect(USE_CLIENT.test(`/** doc */\n// note\n'use client'\nimport x from 'y'`)).toBe(true)
    expect(USE_CLIENT.test(`import x from 'y'\n// 'use client'`)).toBe(false)
  })

  it('(a) aucune `NEXT_PUBLIC_*` ne porte COMMIT, SHA, BUILD ni VERSION (src/, next.config.js, .env.example)', () => {
    const sources = [
      ...FICHIERS,
      { chemin: 'next.config.js', contenu: lire(path.join(RACINE, 'next.config.js')) },
      { chemin: '.env.example', contenu: lire(path.join(RACINE, '.env.example')) },
    ]
    const fuites = sources.flatMap((f) => variablesPubliquesFuyantes(f.contenu).map((v) => `${f.chemin} : ${v}`))
    expect(fuites).toEqual([])
  })

  it('(b) `next.config.js` ne déclare pas de clé `env` portant ces valeurs', () => {
    const config = lire(path.join(RACINE, 'next.config.js')).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
    const blocEnv = /\benv\s*:\s*\{([^}]*)\}/.exec(config)?.[1] ?? ''
    expect(blocEnv).not.toMatch(/COMMIT|SHA|BUILD|VERSION/i)
    expect(config).not.toMatch(/\bnpm_package_version\b/)
  })

  it('(c) seul `src/app/admin/layout.tsx` importe `@/lib/buildInfo` (hors tests)', () => {
    const importeurs = FICHIERS.filter((f) => IMPORT_WRAPPER.test(f.contenu)).map((f) => f.chemin)
    expect(importeurs).toEqual(['src/app/admin/layout.tsx'])
  })

  it('(d) aucun fichier `use client` n’importe `@/lib/buildInfo` ni `package.json`', () => {
    // La directive est en tête : 4 000 caractères suffisent et bornent le coût de l'expression.
    const clients = FICHIERS.filter((f) => USE_CLIENT.test(f.contenu.slice(0, 4000)))
    expect(clients.map((f) => f.chemin)).toContain('src/components/admin/AdminSidebar.tsx')
    const fautifs = clients
      .filter((f) => IMPORT_WRAPPER.test(f.contenu) || IMPORT_PACKAGE_JSON.test(f.contenu))
      .map((f) => f.chemin)
    expect(fautifs).toEqual([])
  })

  it('AC6 : `AdminSidebar` reçoit une prop formatée, il n’importe ni le wrapper ni le noyau de résolution', () => {
    const menu = lire(path.join(SRC, 'components/admin/AdminSidebar.tsx'))
    expect(menu).not.toMatch(IMPORT_WRAPPER)
    // Le type seul est permis : `import type` est effacé à la compilation.
    for (const ligne of menu.split('\n').filter((l) => /buildInfoCore/.test(l))) {
      expect(ligne).toMatch(/^import type /)
    }
  })
})
