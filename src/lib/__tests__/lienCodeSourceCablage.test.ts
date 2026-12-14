// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique du lien « Code source » : l'adresse se calcule côté serveur, à l'exécution, et
 * descend en prop déjà résolue. Seule la version publiée atteint le visiteur, dans l'adresse ;
 * le SHA et la date de construction restent à l'admin (voir `buildInfoCablage.test.ts`).
 * Une fuite ne casserait rien de visible : le lien marcherait, le SHA privé serait servi à tous.
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.resolve(__dirname, '../../..')
const SRC = path.join(RACINE, 'src')
const lire = (abs: string) => readFileSync(abs, 'utf8')
const rel = (abs: string) => path.relative(RACINE, abs).replace(/\\/g, '/')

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

const FICHIERS = fichiersProduit(SRC).map((abs) => ({ chemin: rel(abs), code: stripComments(lire(abs)) }))
const MODULE_SERVEUR = 'src/lib/lienCodeSource.ts'
const NOYAU = 'src/lib/lienCodeSourceCore.ts'

/** Import du module serveur, en alias ou en relatif ; le noyau pur `lienCodeSourceCore` ne mord pas. */
const IMPORT_MODULE_SERVEUR = /['"](?:@\/lib|\.{1,2}(?:\/\.\.)*(?:\/lib)?)\/lienCodeSource(?:\.ts)?['"]/
const USE_CLIENT = /^\s*['"]use client['"]/
const LECTURE_LITTERALE = /process\.env\.APP_SOURCE_CODE_URL\b/
/** Ce que le calcul du lien ne lit jamais : le SHA, la date, l'adresse de l'instance. */
const LECTURES_INTERDITES: [string, RegExp][] = [
  ['APP_COMMIT_SHA', /\bAPP_COMMIT_SHA\b/],
  ['APP_BUILD_DATE', /\bAPP_BUILD_DATE\b/],
  ['build-info.json', /build-info\.json/],
  ['module serveur de la version', /['"](?:@\/lib|\.{1,2}(?:\/\.\.)*(?:\/lib)?)\/buildInfo(?:\.ts)?['"]/],
  ['NEXT_PUBLIC_BASE_URL', /\bNEXT_PUBLIC_BASE_URL\b/],
  ['en-têtes de la requête', /\bheaders\s*\(/],
  ['adresse générique du produit', /\bGENERIC_PRODUCT_URL\b/],
]

const code = (chemin: string) => {
  const f = FICHIERS.find((x) => x.chemin === chemin)
  if (!f) throw new Error(`${chemin} introuvable`)
  return f.code
}

describe('le lien « Code source » se calcule au serveur', () => {
  it('les détecteurs mordent (contrôle positif)', () => {
    expect(IMPORT_MODULE_SERVEUR.test(`import { getLienCodeSource } from '@/lib/lienCodeSource'`)).toBe(true)
    expect(IMPORT_MODULE_SERVEUR.test(`await import('../lib/lienCodeSource')`)).toBe(true)
    expect(IMPORT_MODULE_SERVEUR.test(`import { resoudreLienCodeSource } from '@/lib/lienCodeSourceCore'`)).toBe(false)
    expect(USE_CLIENT.test(`'use client'\nimport x from 'y'`)).toBe(true)
    expect(USE_CLIENT.test(stripComments(`/** doc */\n'use client'`))).toBe(true)
    for (const [, motif] of LECTURES_INTERDITES.slice(0, 4)) {
      expect(motif.test(`process.env.APP_COMMIT_SHA ; process.env.APP_BUILD_DATE ; 'build-info.json' ; from '@/lib/buildInfo'`)).toBe(true)
    }
    expect(LECTURES_INTERDITES[3][1].test(`from '../lib/buildInfo'`)).toBe(true)
    expect(LECTURES_INTERDITES[3][1].test(`from '@/lib/buildInfo.ts'`)).toBe(true)
    expect(LECTURES_INTERDITES[3][1].test(`from '@/lib/buildInfoCore'`)).toBe(false)
  })

  it('seules les deux mises en page importent le module serveur (hors tests)', () => {
    const importeurs = FICHIERS.filter((f) => IMPORT_MODULE_SERVEUR.test(f.code)).map((f) => f.chemin).sort()
    expect(importeurs).toEqual(['src/app/embed/layout.tsx', 'src/app/layout.tsx'])
  })

  it('aucun fichier `use client` n’importe le module serveur', () => {
    const clients = FICHIERS.filter((f) => USE_CLIENT.test(f.code.slice(0, 4000)))
    expect(clients.length).toBeGreaterThan(100)
    expect(clients.filter((f) => IMPORT_MODULE_SERVEUR.test(f.code)).map((f) => f.chemin)).toEqual([])
  })

  it('le module serveur lit la variable sous sa forme littérale, à l’exécution', () => {
    expect(code(MODULE_SERVEUR)).toMatch(LECTURE_LITTERALE)
    const autres = FICHIERS.filter((f) => f.chemin !== MODULE_SERVEUR && LECTURE_LITTERALE.test(f.code))
    expect(autres.map((f) => f.chemin)).toEqual([])
  })

  it.each([MODULE_SERVEUR, NOYAU])('%s ne lit ni le SHA, ni la date, ni l’adresse de l’instance', (chemin) => {
    const lu = LECTURES_INTERDITES.filter(([, motif]) => motif.test(code(chemin))).map(([nom]) => nom)
    expect(lu).toEqual([])
  })

  it('la variable n’est ni publique ni déclarée dans la clé `env` de `next.config.js`', () => {
    const sources = [
      ...FICHIERS,
      { chemin: 'next.config.js', code: lire(path.join(RACINE, 'next.config.js')) },
      { chemin: '.env.example', code: lire(path.join(RACINE, '.env.example')) },
    ]
    expect(sources.filter((f) => /NEXT_PUBLIC_[A-Z0-9_]*SOURCE_CODE/.test(f.code)).map((f) => f.chemin)).toEqual([])
    expect(lire(path.join(RACINE, 'next.config.js'))).not.toMatch(/APP_SOURCE_CODE_URL/)
  })
})
