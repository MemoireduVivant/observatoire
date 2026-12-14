// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sensibilite-5a` (AC1, G1) — GARDE STATIQUE de l'accesseur des lecteurs fins.
 *
 * Une route qui sert une observation individuelle ou sa géométrie (granularité `fine` déclarée à
 * la barrière d'accès) ne lit les observations QUE par `src/lib/sensibilite/lectureObservations.ts`.
 * Le mode d'échec est muet : une route neuve qui relirait `gn_synthese`, ou qui nommerait la couche
 * sans l'accesseur, servirait le point au mètre près d'un gîte sensible (preuve terrain du
 * 2026-10-06, `/api/especes/60295/points/`) ou oublierait le grain `precis`, sans rien casser de
 * visible. Quatre contrôles :
 *   (a) l'accesseur est le SEUL fichier de `src/` (hors `dbSchema.ts` et tests) qui nomme
 *       `diffusion('obs_diffusion')` ou `diffusion('obs_zone_publique')`, et personne n'appelle
 *       `diffusion()` avec un argument calculé (qui contournerait (a)) ;
 *   (b) chaque route `fine` (inventaire DÉRIVÉ de la déclaration `granularite: 'fine'`, la même
 *       que lit `declarationDe` de la barrière, jamais une seconde liste écrite à la main) importe
 *       l'accesseur, ou porte la valve `diffusion-exempt: <raison>` (liste figée) ;
 *   (c) aucune route `fine` ne nomme `gn_synthese` (source sans commentaires) ;
 *   (d) non-vacuité : au moins quatre routes branchées vues.
 * Anti-tautologie (e) sur sources forgées. Patron : `comptageZoneCablage.test.ts`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE_SRC = path.join(__dirname, '..', '..')
const RACINE_DEPOT = path.join(RACINE_SRC, '..')
const ACCESSEUR = 'src/lib/sensibilite/lectureObservations.ts'
const DEFINITION = 'src/lib/dbSchema.ts'
const IMPORT_ACCESSEUR = /from\s+['"]@\/lib\/sensibilite\/lectureObservations['"]/
const VALVE = /diffusion-exempt:\s*(\S.{9,})/

/** Valves figées : une route `fine` qui ne lit aucune observation individuelle (B1). */
const VALVES_FIGEES = ['src/app/api/especes/surcouche/route.ts']

/** L'appel qui nomme un objet d'observations de la couche. */
const NOMME_OBSERVATIONS = /\bdiffusion\(\s*['"](?:obs_diffusion|obs_zone_publique)['"]\s*\)/
/** Un appel dont l'argument n'est pas un littéral : il pourrait nommer n'importe quel objet. */
const APPEL_CALCULE = /\bdiffusion\(\s*(?!['"])[^)\s]/

function fichiers(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== '__tests__' && e.name !== 'node_modules' && e.name !== '__mocks__') fichiers(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

const rel = (abs: string) => path.relative(RACINE_DEPOT, abs).split(path.sep).join('/')

/** Pur : les manquements de (a) dans une source, pour un fichier donné. */
export function nommeLaCouche(source: string): { nomme: boolean; calcule: boolean } {
  const code = stripComments(source)
  return { nomme: NOMME_OBSERVATIONS.test(code), calcule: APPEL_CALCULE.test(code) }
}

/** Pur : la granularité déclarée (même lecture que `siteAccessCablage.test.ts`). */
export function granulariteDeclaree(source: string): string | null {
  const g = /granularite:\s*'(fine|agregee)'/.exec(stripComments(source))
  return g ? g[1] : null
}

function routesFines(): { rel: string; source: string }[] {
  return fichiers(path.join(RACINE_SRC, 'app'))
    .filter((f) => /[/\\]route\.ts$/.test(f))
    .map((f) => ({ rel: rel(f), source: fs.readFileSync(f, 'utf8') }))
    .filter((r) => granulariteDeclaree(r.source) === 'fine')
}

describe('backlog-sensibilite-5a (a) — l’accesseur est le seul à nommer les observations de la couche', () => {
  const sources = fichiers(RACINE_SRC).map((f) => ({ rel: rel(f), source: fs.readFileSync(f, 'utf8') }))

  it('aucun autre fichier de src/ n’appelle diffusion(\'obs_diffusion\' | \'obs_zone_publique\')', () => {
    const fautifs = sources.filter((s) => s.rel !== ACCESSEUR && nommeLaCouche(s.source).nomme).map((s) => s.rel)
    expect(fautifs, `Lire les observations par ${ACCESSEUR}, jamais en nommant la couche ailleurs.`).toEqual([])
  })

  it('personne n’appelle diffusion() avec un argument calculé (contournement de la règle ci-dessus)', () => {
    const fautifs = sources
      .filter((s) => s.rel !== ACCESSEUR && s.rel !== DEFINITION && nommeLaCouche(s.source).calcule)
      .map((s) => s.rel)
    expect(fautifs).toEqual([])
  })

  it('l’accesseur nomme bien les deux objets (sinon (a) serait vert sur un accesseur vide)', () => {
    const code = stripComments(fs.readFileSync(path.join(RACINE_DEPOT, ACCESSEUR), 'utf8'))
    expect(code).toMatch(/\bdiffusion\('obs_diffusion'\)/)
    expect(code).toMatch(/\bdiffusion\('obs_zone_publique'\)/)
    expect(code).not.toMatch(/\bgn_synthese\b/)
  })
})

describe('backlog-sensibilite-5a (b, c, d) — chaque route fine passe par l’accesseur', () => {
  const fines = routesFines()

  it('(b) chaque route fine importe l’accesseur, ou porte la valve diffusion-exempt avec sa raison', () => {
    const fautives = fines
      .filter((r) => !IMPORT_ACCESSEUR.test(stripComments(r.source)) && !VALVE.test(r.source))
      .map((r) => r.rel)
    expect(fautives, 'importer @/lib/sensibilite/lectureObservations, ou valve + liste figée').toEqual([])
  })

  it('(b) cliquet : les routes valvées égalent la liste figée, et une valve n’est jamais doublée d’un import', () => {
    const valvees = fines.filter((r) => VALVE.test(r.source)).map((r) => r.rel).sort()
    expect(valvees).toEqual([...VALVES_FIGEES].sort())
    for (const r of fines.filter((x) => VALVE.test(x.source))) {
      expect(IMPORT_ACCESSEUR.test(stripComments(r.source)), r.rel).toBe(false)
    }
  })

  it('(c) aucune route fine ne nomme gn_synthese', () => {
    const fautives = fines.filter((r) => /\bgn_synthese\b/.test(stripComments(r.source))).map((r) => r.rel)
    expect(fautives).toEqual([])
  })

  it('(d) non-vacuité : au moins quatre routes fines branchées, et la valve vue', () => {
    const branchees = fines.filter((r) => IMPORT_ACCESSEUR.test(stripComments(r.source)))
    expect(branchees.length).toBeGreaterThanOrEqual(4)
    expect(fines.map((r) => r.rel)).toEqual(expect.arrayContaining(VALVES_FIGEES))
  })
})

describe('backlog-sensibilite-5a (e) — ANTI-TAUTOLOGIE sur sources forgées', () => {
  it('l’appel nu mord', () => {
    expect(nommeLaCouche("const sql = `SELECT 1 FROM ${diffusion('obs_diffusion')} o`").nomme).toBe(true)
    expect(nommeLaCouche('const z = diffusion("obs_zone_publique")').nomme).toBe(true)
  })

  it('l’indirection par une constante mord (l’appel reste écrit)', () => {
    const src = "const x = diffusion('obs_diffusion')\nconst sql = `SELECT 1 FROM ${x}`"
    expect(nommeLaCouche(src).nomme).toBe(true)
  })

  it('un argument calculé mord sur (a, bis)', () => {
    expect(nommeLaCouche("const nom = 'obs_diffusion' as const\nconst t = diffusion(nom)").calcule).toBe(true)
    expect(nommeLaCouche("diffusion('resume_couche')").calcule).toBe(false)
    expect(nommeLaCouche("diffusion('resume_couche')").nomme).toBe(false)
  })

  it('une mention en commentaire ne compte pas', () => {
    expect(nommeLaCouche("// lire diffusion('obs_diffusion') par l'accesseur\nconst a = 1").nomme).toBe(false)
    expect(nommeLaCouche("/* diffusion('obs_zone_publique') */ const b = 2").nomme).toBe(false)
  })

  it('la granularité se lit sur le code, pas sur la prose', () => {
    expect(granulariteDeclaree("const ACCES = { classe: 'gated', granularite: 'fine' }")).toBe('fine')
    expect(granulariteDeclaree("// granularite: 'fine'\nconst ACCES = { classe: 'gated', granularite: 'agregee' }")).toBe('agregee')
  })
})
