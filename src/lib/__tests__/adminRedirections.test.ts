// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-14a (AC12) — les anciennes URL de l'admin redirigent en 308 vers leur page
 * dans la navigation par monde. La table vit dans `next.config.js` ; ce test l'IMPORTE (jamais une
 * copie) et rejoue la règle de Next : la PREMIÈRE règle qui correspond l'emporte, une règle `has`
 * ne correspond que si la requête porte le paramètre attendu.
 *
 * La réponse HTTP réelle (statut 308, `Location`, avec et sans barre finale) est prouvée par l'E2E
 * `e2e/admin/redirections-admin-14a.spec.ts`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

interface Regle {
  source: string
  destination: string
  permanent?: boolean
  has?: { type: string; key: string; value?: string }[]
}

async function regles(): Promise<Regle[]> {
  // next.config.js est CommonJS à la racine du repo (cwd vitest = racine), comme dans
  // `frameAncestors.test.ts`.
  const nextConfig = require(path.join(process.cwd(), 'next.config.js'))
  return nextConfig.redirects()
}

/** La cible de la première règle qui correspond, ou `null`. Sources sans paramètre : égalité stricte. */
function cible(liste: Regle[], chemin: string, requete: Record<string, string> = {}): Regle | null {
  const norm = chemin.replace(/\/+$/, '') || '/'
  for (const r of liste) {
    if (r.source !== norm) continue
    const ok = (r.has ?? []).every((h) => h.type === 'query' && requete[h.key] !== undefined && (h.value === undefined || requete[h.key] === h.value))
    if (ok) return r
  }
  return null
}

const CAS: [string, Record<string, string>, string][] = [
  ['/admin/statistiques', { monde: 'especes' }, '/admin/especes/graphiques/'],
  ['/admin/statistiques', {}, '/admin/territoires/graphiques/'],
  ['/admin/statistiques', { monde: 'territoires' }, '/admin/territoires/graphiques/'],
  ['/admin/fonctionnalites', { monde: 'especes' }, '/admin/especes/'],
  ['/admin/fonctionnalites', {}, '/admin/territoires/boutons-et-filtres/'],
  ['/admin/fonctionnalites', { monde: 'n-importe' }, '/admin/territoires/boutons-et-filtres/'],
  ['/admin/arbre-vivant', {}, '/admin/especes/'],
  ['/admin/editorial', {}, '/admin/textes/'],
]

describe('backlog-admin-14a / AC12 — les six redirections de l’admin', () => {
  it.each(CAS)('%s %j ⇒ %s, en 308', async (chemin, requete, attendu) => {
    const r = cible(await regles(), chemin, requete)
    expect(r?.destination).toBe(attendu)
    expect(r?.permanent, '308 (`permanent: true`), jamais 307').toBe(true)
  })

  it.each(CAS)('%s/ (barre finale) %j ⇒ %s', async (chemin, requete, attendu) => {
    expect(cible(await regles(), `${chemin}/`, requete)?.destination).toBe(attendu)
  })

  it('⛔ chaque règle `has` passe AVANT la règle générique du même chemin (sinon elle n’est jamais atteinte)', async () => {
    const liste = await regles()
    for (const source of ['/admin/statistiques', '/admin/fonctionnalites']) {
      const iHas = liste.findIndex((r) => r.source === source && r.has)
      const iGenerique = liste.findIndex((r) => r.source === source && !r.has)
      expect(iHas, `${source} : règle has absente`).toBeGreaterThanOrEqual(0)
      expect(iHas, `${source} : la générique avalerait ?monde=especes`).toBeLessThan(iGenerique)
    }
  })

  it('chaque cible est une page qui existe, écrite avec sa barre finale (`trailingSlash: true`, un seul saut)', async () => {
    const admin = (await regles()).filter((r) => r.source.startsWith('/admin/'))
    expect(admin).toHaveLength(6)
    for (const r of admin) {
      expect(r.destination.endsWith('/'), r.destination).toBe(true)
      const page = path.join(process.cwd(), 'src', 'app', r.destination.replace(/\/$/, ''), 'page.tsx')
      expect(fs.existsSync(page), `${r.destination} n’a pas de page`).toBe(true)
    }
  })

  it('⛔ aucune ancienne URL n’est redevenue une page (une 308 se met en cache dans le navigateur)', async () => {
    for (const r of (await regles()).filter((x) => x.source.startsWith('/admin/'))) {
      const page = path.join(process.cwd(), 'src', 'app', r.source, 'page.tsx')
      expect(fs.existsSync(page), `${r.source} est redevenue une page : la 308 l’éclipserait`).toBe(false)
    }
  })

  it('⚠️ contrôle anti-tautologie : sans le paramètre, la règle `has` ne correspond pas', async () => {
    const liste = await regles()
    const seulementHas = liste.filter((r) => r.has)
    expect(cible(seulementHas, '/admin/statistiques', {})).toBeNull()
    expect(cible(seulementHas, '/admin/statistiques', { monde: 'especes' })?.destination).toBe('/admin/especes/graphiques/')
  })
})
