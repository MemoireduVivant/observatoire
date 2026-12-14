// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE STATIQUE DE CLASSEMENT : le périmètre « avec ses sous-espèces » de la fiche espèce (story
 * `backlog-fiche-espece-perimetre-sous-especes`, D8, AC22).
 *
 * ## Ce qu'elle empêche
 *
 * Le choix « avec ses sous-espèces » agit sur TOUTE la fiche : le client ajoute `sse=1` à chaque
 * appel de données, et chaque route doit alors servir le GROUPE. Une route qui l'ignore ne casse
 * rien de visible : elle sert l'espèce seule, et la carte et le KPI parlent de deux périmètres
 * différents sur la même page, sans une erreur. Rien d'autre ne le voit (les tests de route mockent
 * `pool.query`, l'E2E tourne sans base).
 *
 * ## Ce qu'elle exige
 *
 * Chaque `route.ts` de `src/app/api/especes/[cd_ref]/` (auto-découvert, jamais listé à la main pour
 * le scan) est CLASSÉ dans la table ci-dessous :
 *   - `honore` ⇒ la route résout le groupe côté serveur (`resolveGroupeEspece(`) à partir du
 *     paramètre (`lireSousEspeces(` ou `.sousEspeces`) ;
 *   - `exempt` ⇒ la route porte la valve `perimetre-espece-exempt: <raison>` (raison obligatoire)
 *     et ne résout PAS le groupe (une exemption qui honorerait quand même serait une déclaration
 *     fausse, que le prochain lecteur croirait).
 * Une route ajoutée demain sans classement fait rougir la suite.
 *
 * ⛔ Son vert ne prouve PAS que le SQL du groupe est juste : il prouve que chaque route s'est
 * prononcée. La justesse est portée par les tests de route (SQL émis) et la vérification en base.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE_ESPECE = path.resolve(__dirname, '..', '..', 'app', 'api', 'especes', '[cd_ref]')
const VALVE = /perimetre-espece-exempt:[ \t]*([^\n]*)/

type Classement = 'honore' | 'exempt'

/**
 * ⛔ La DÉCLARATION, route par route. Ajouter une route = s'y prononcer ici (Fait 4 / D8).
 */
const CLASSEMENT: Record<string, Classement> = {
  stats: 'honore',
  territoires: 'honore',
  'obs-distinctes': 'honore',
  journalier: 'honore',
  mailles: 'honore',
  points: 'honore',
  gpkg: 'honore',
  observations: 'honore',
  identite: 'exempt',
  media: 'exempt',
  repartition: 'exempt',
  fait: 'exempt',
  'sous-especes': 'exempt',
  'observations-filtrables': 'exempt',
}

/** Les `route.ts` sous `especes/[cd_ref]/`, clé = chemin relatif du dossier (`stats`, `a/b`…). */
function routes(): Map<string, string> {
  const out = new Map<string, string>()
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === '__tests__') continue
        walk(p)
      } else if (e.name === 'route.ts') {
        out.set(path.relative(RACINE_ESPECE, path.dirname(p)).split(path.sep).join('/'), p)
      }
    }
  }
  walk(RACINE_ESPECE)
  return out
}

/** Verdict d'UNE route (pur, testé à part contre des sources forgées : anti-tautologie). */
export function manquement(nom: string, source: string, classement: Classement | undefined): string | null {
  if (!classement) return `${nom} : route non classée (ajouter une entrée à CLASSEMENT, « honore » ou « exempt »)`
  const propre = stripComments(source)
  const resout = /\bresolveGroupeEspece\s*\(/.test(propre)
  const litParam = /\blireSousEspeces\s*\(/.test(propre) || /\.sousEspeces\b/.test(propre)
  const valve = VALVE.exec(source)
  if (classement === 'honore') {
    if (!resout) return `${nom} : déclarée « honore » mais n'appelle pas resolveGroupeEspece(`
    if (!litParam) return `${nom} : déclarée « honore » mais ne lit pas le paramètre sse`
    if (valve) return `${nom} : déclarée « honore » mais porte une valve d'exemption`
    return null
  }
  if (!valve) return `${nom} : déclarée « exempt » sans valve perimetre-espece-exempt: <raison>`
  if (valve[1].trim().length < 15) return `${nom} : valve d'exemption sans raison lisible`
  if (resout) return `${nom} : déclarée « exempt » mais résout le groupe (déclaration fausse)`
  return null
}

describe('périmètre espèce : chaque route de /api/especes/[cd_ref]/ déclare si elle honore `sse`', () => {
  it('aucune route non classée, aucune déclaration contredite par le code', () => {
    const fautes: string[] = []
    for (const [nom, fichier] of routes()) {
      const f = manquement(nom, fs.readFileSync(fichier, 'utf8'), CLASSEMENT[nom])
      if (f) fautes.push(f)
    }
    expect(fautes, fautes.join('\n')).toEqual([])
  })

  it('la table ne cite aucune route disparue', () => {
    const presentes = new Set(routes().keys())
    const fantomes = Object.keys(CLASSEMENT).filter((n) => !presentes.has(n))
    expect(fantomes).toEqual([])
  })

  it('anti-tautologie : le scan voit les routes (sinon il passerait à vide)', () => {
    const r = routes()
    expect(r.size).toBeGreaterThanOrEqual(13)
    expect(r.has('stats')).toBe(true)
    expect(r.has('identite')).toBe(true)
  })

  it('anti-tautologie : le verdict MORD sur les quatre fautes', () => {
    const honore = `import { resolveGroupeEspece } from 'x'\nconst g = await resolveGroupeEspece(1, lireSousEspeces(sp))`
    expect(manquement('ok', honore, 'honore')).toBeNull()
    // Route « honore » qui a perdu la résolution (le cas que la garde existe pour attraper).
    expect(manquement('a', `const p = 1 // resolveGroupeEspece( cité en commentaire`, 'honore')).toMatch(/resolveGroupeEspece/)
    // Route neuve non classée.
    expect(manquement('b', honore, undefined)).toMatch(/non classée/)
    // Exemption sans raison.
    expect(manquement('c', `// perimetre-espece-exempt:\nexport async function GET() {}`, 'exempt')).toMatch(/raison|valve/)
    // Exemption contredite par le code.
    expect(manquement('d', `// perimetre-espece-exempt: une raison assez longue pour passer\n${honore}`, 'exempt')).toMatch(/déclaration fausse/)
  })
})
