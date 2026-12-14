// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3) — T1, les deux modules de politique.
 *
 * ⚠️ Ce fichier teste la POLITIQUE (pure) et les GARDES (Node). Le câblage des routes, du
 * middleware et des écrans vit dans ses propres fichiers : une garde correcte qu'aucune route
 * n'appelle est exactement l'échec muet que BAS-3 doit éviter.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

// `sandboxAdminGuards` importe `@/auth` (D2 : c'est le module NODE, celui qui a le droit
// d'appeler `auth()`). NextAuth n'est pas chargeable sous Vitest — on le mocke, ce qui
// prouve au passage que la dépendance est bien ISOLÉE de la politique pure.
vi.mock('@/auth', () => ({ auth: vi.fn(async () => null) }))

// La barrière `site_access` lue par `refusLectureAdmin` en bac à sable (story backlog-revue-demo,
// AC4) : état piloté par le test, aucune base.
const barriere = vi.hoisted(() => ({ etat: { kind: 'desactivee' } as { kind: string; version?: number } }))
vi.mock('@/lib/siteAccessEtat', () => ({ lireEtatSiteAccess: vi.fn(async () => barriere.etat) }))

import {
  methodeEcrit,
  SANDBOX_LECTURE_SEULE,
  CHEMINS_ADMIN_FERMES_EN_SANDBOX,
  isSandboxAdminEnabled,
} from '../sandboxAdmin'
import { refusEcritureSandbox, refusLectureAdmin, estSandboxAnonyme } from '../sandboxAdminGuards'
import type { Session } from 'next-auth'

beforeEach(() => {
  vi.unstubAllEnvs()
  delete process.env.SANDBOX_ADMIN_ENABLED
})

describe('BAS-3 / T1 — `methodeEcrit` : la frontière lecture/écriture du bac à sable', () => {
  it.each(['GET', 'HEAD', 'get', 'head'])('%s n’est PAS une écriture', (m) => {
    expect(methodeEcrit(m)).toBe(false)
  })

  it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'post'])('%s EST une écriture', (m) => {
    // ⚠️ La liste des méthodes ouvertes est une ALLOW-LIST, jamais une deny-list : une
    // méthode inconnue (ou inventée demain) doit être refusée par défaut, pas admise.
    expect(methodeEcrit(m)).toBe(true)
  })
})

describe('BAS-3 / T1 — code machine du refus', () => {
  it('vaut `sandbox_lecture_seule` (contrat client, AC3/AC13)', () => {
    // Recopié dans `useAdminConfig`, `postAdminMutation`, le middleware et 5 routes : c'est
    // une constante EXPORTÉE, jamais une chaîne réécrite à la main aux six call-sites.
    expect(SANDBOX_LECTURE_SEULE).toBe('sandbox_lecture_seule')
  })

  it('⛔ se DISTINGUE du 403 CSRF (G5) — sinon la démonstration rougit sans rien dire', async () => {
    const { requireCsrfHeader } = await import('../csrf')
    const csrf = requireCsrfHeader(new Request('http://x/api/admin/config', { method: 'POST' }))
    expect(csrf?.status).toBe(403)
    const corpsCsrf = await csrf!.json()
    expect(corpsCsrf.error).not.toBe(SANDBOX_LECTURE_SEULE)
  })
})

describe('BAS-3 / T1 — `refusEcritureSandbox` (à placer APRÈS `auth()`, D3)', () => {
  it('sans le flag : null — la route rend son 401 habituel', () => {
    expect(refusEcritureSandbox()).toBeNull()
  })

  it('avec le flag : 403 portant le code machine, et AUCUNE écriture', async () => {
    vi.stubEnv('SANDBOX_ADMIN_ENABLED', '1')
    const res = refusEcritureSandbox()
    expect(res).not.toBeNull()
    expect(res!.status).toBe(403)
    expect(await res!.json()).toEqual({ error: SANDBOX_LECTURE_SEULE })
  })

  it('⛔ 403 et non 401 : un 401 renverrait le prospect au formulaire de connexion (G4)', async () => {
    vi.stubEnv('SANDBOX_ADMIN_ENABLED', '1')
    // `redirectToLoginOn401` expulse le navigateur sur TOUT 401 reçu par un loader admin.
    // Un refus d'écriture en 401 ferait donc disparaître la page à chaque clic.
    expect(refusEcritureSandbox()!.status).not.toBe(401)
  })
})

describe('BAS-3 / T1 — `refusLectureAdmin` (les lectures ouvertes, AC2)', () => {
  // ⚠️ Une session VRAIE au sens du type, depuis que `SessionEventuelle` est typée
  // `Session | null | undefined` (revue adverse 2026-09-03) : `unknown` acceptait n'importe
  // quel argument, y compris une `Request`, ce qui ouvrait la route à tout le monde en silence.
  const session: Session = { user: { name: 'admin' }, expires: '2099-01-01T00:00:00.000Z' }
  const req = new Request('http://x/api/admin/config')

  beforeEach(() => {
    barriere.etat = { kind: 'desactivee' }
  })

  it('session présente : null, quel que soit le flag ou la barrière (AC6)', async () => {
    expect(await refusLectureAdmin(session, req)).toBeNull()
    vi.stubEnv('SANDBOX_ADMIN_ENABLED', '1')
    barriere.etat = { kind: 'activee', version: 1 }
    expect(await refusLectureAdmin(session, req)).toBeNull()
  })

  it('anonyme sans flag : 401 — comportement d’aujourd’hui, sur toutes les instances (AC9)', async () => {
    const res = await refusLectureAdmin(null, req)
    expect(res!.status).toBe(401)
    expect(await res!.json()).toEqual({ error: 'Non autorisé' })
  })

  it('anonyme avec flag, barrière désactivée : null — l’écran se peuple (AC2)', async () => {
    vi.stubEnv('SANDBOX_ADMIN_ENABLED', '1')
    expect(await refusLectureAdmin(null, req)).toBeNull()
  })

  it('anonyme avec flag, barrière active, sans cookie d’accès : 401 de la barrière (backlog-revue-demo, AC4)', async () => {
    vi.stubEnv('SANDBOX_ADMIN_ENABLED', '1')
    barriere.etat = { kind: 'activee', version: 1 }
    const res = await refusLectureAdmin(null, req)
    expect(res!.status).toBe(401)
    expect(await res!.json()).toEqual({ error: 'site_access_required' })
  })

  it('anonyme avec flag, barrière illisible : refusé, jamais ouvert', async () => {
    vi.stubEnv('SANDBOX_ADMIN_ENABLED', '1')
    barriere.etat = { kind: 'illisible' }
    expect((await refusLectureAdmin(null, req))!.status).toBe(401)
  })
})

describe('BAS-3 / T1 — `estSandboxAnonyme` : le prédicat du bandeau et de la sidebar', () => {
  it('exige les DEUX conditions — jamais `sandbox` seul (D3)', () => {
    const session: Session = { user: { name: 'admin' }, expires: '2099-01-01T00:00:00.000Z' }
    expect(estSandboxAnonyme(null)).toBe(false)
    vi.stubEnv('SANDBOX_ADMIN_ENABLED', '1')
    expect(estSandboxAnonyme(null)).toBe(true)
    // ⛔ L'exploitant connecté n'est JAMAIS en bac à sable sur sa propre instance : il garde
    // ses pleins pouvoirs, et il ne voit pas le bandeau d'aveu (AC6, AC12).
    expect(estSandboxAnonyme(session)).toBe(false)
  })
})

describe('BAS-3 / T1 — les 3 écrans qui restent FERMÉS (D5) sont nommés UNE fois', () => {
  it('la liste porte `analytics`, `securite` et `operator/reset-password`', () => {
    expect([...CHEMINS_ADMIN_FERMES_EN_SANDBOX].sort()).toEqual([
      '/admin/analytics',
      '/admin/operator/reset-password',
      '/admin/securite',
    ])
  })

  it('⛔ elle ne contient AUCUN des écrans ouverts (G11)', () => {
    // Navigation par monde (story backlog-admin-14a).
    const ouverts = [
      '/admin', '/admin/perimetre', '/admin/fiches', '/admin/carte', '/admin/partage', '/admin/textes',
      '/admin/identite', '/admin/couleurs', '/admin/territoires', '/admin/territoires/carte-accueil',
      '/admin/territoires/graphiques', '/admin/territoires/boutons-et-filtres', '/admin/especes',
      '/admin/especes/fiche', '/admin/especes/graphiques', '/admin/fonctions-en-test',
    ]
    for (const o of ouverts) expect(CHEMINS_ADMIN_FERMES_EN_SANDBOX).not.toContain(o)
  })
})

describe('BAS-3 / T1 — discipline edge : `sandboxAdmin.ts` reste sans dépendance', () => {
  it.each([
    ['import statique', /^\s*import\s/m],
    ['import dynamique `import(`', /\bimport\s*\(/],
    ['re-export `export … from`', /\bexport\b[^\n]*\bfrom\s*['"]/],
    ['`require(`', /\brequire\s*\(/],
  ])('⛔ zéro dépendance (%s) : sa fermeture transitive entre dans le bundle du middleware', async (_cas, motif) => {
    // ⛔ La faute que ce test existe pour empêcher : importer `@/auth` ICI pour « simplifier »
    // en un seul module (D2). Le build edge casserait, et la réparation tentante serait de
    // rendre `auth` edge-compatible — c'est-à-dire de replier NextAuth entier dans le
    // middleware. Les gardes qui appellent `auth()` vivent dans `sandboxAdminGuards.ts`.
    const fs = await import('fs')
    const path = await import('path')
    const { stripComments } = await import('@/test/stripComments')
    const code = stripComments(
      fs.readFileSync(path.join(__dirname, '..', 'sandboxAdmin.ts'), 'utf8')
    )
    expect(code).not.toMatch(motif)
  })

  it('le flag lui-même est inchangé (BAS-0)', () => {
    expect(isSandboxAdminEnabled()).toBe(false)
    vi.stubEnv('SANDBOX_ADMIN_ENABLED', 'true')
    expect(isSandboxAdminEnabled()).toBe(true)
  })
})

// ─── Discipline CLIENT : le flag ne se lit pas dans le navigateur ────────────

/**
 * ⛔ **Le flag n'est PAS `NEXT_PUBLIC_`, donc il vaut `undefined` dans le bundle navigateur —
 * et `isSandboxAdminEnabled()` y rend `false`, sur TOUTES les instances, en silence.**
 *
 * Relevé en revue adverse (2026-09-03) : BAS-3 fait entrer `@/lib/sandboxAdmin` dans quatre
 * Client Components (`useAdminConfig`, `AdminSidebar`, `carte/page`, `StatistiquesPanel`) — pour
 * de bonnes raisons, ils y prennent le code machine, le message de refus, le type d'erreur et la
 * liste des écrans fermés, qui sont tous des CONSTANTES. Mais le module exporte aussi le lecteur
 * d'environnement, désormais à portée de main : le prochain développeur qui écrit
 * `if (isSandboxAdminEnabled())` dans un écran pour masquer un bouton obtiendra une condition
 * **toujours fausse**, sans erreur, sans avertissement, sans test rouge.
 *
 * Le prédicat côté client se calcule sur le SERVEUR et se passe en prop — c'est exactement ce
 * que fait le layout avec `sandbox={…}` pour `AdminSidebar` (AC18). ⛔ Ne jamais le recalculer
 * dans le navigateur. Valve bornée à la ligne si un cas légitime apparaît : `sandbox-flag-client-exempt:`.
 */
describe('BAS-3 — ⛔ aucun Client Component ne LIT le flag (il y vaut toujours `false`)', () => {
  const LECTEURS = /\b(isSandboxAdminEnabled|estSandboxAnonyme)\s*\(/
  const VALVE = /sandbox-flag-client-exempt:/

  const fichiersClient = async () => {
    const fs = await import('fs')
    const path = await import('path')
    const { stripComments } = await import('@/test/stripComments')
    const RACINE = path.join(__dirname, '..', '..')
    const out: { chemin: string; code: string; brut: string }[] = []
    const parcourir = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'test') continue
          parcourir(p)
        } else if (/\.tsx?$/.test(e.name) && !/\.d\.ts$/.test(e.name)) {
          const brut = fs.readFileSync(p, 'utf8')
          // `'use client'` doit être la PREMIÈRE instruction du module : on ne le cherche que
          // dans l'en-tête, jamais dans une chaîne du corps.
          if (!/^\s*(?:\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*['"]use client['"]/.test(brut)) continue
          out.push({ chemin: path.relative(RACINE, p), code: stripComments(brut), brut })
        }
      }
    }
    parcourir(RACINE)
    return out
  }

  it('le scan voit bien des Client Components (sinon la garde passerait à vide)', async () => {
    expect((await fichiersClient()).length).toBeGreaterThan(50)
  })

  it('⛔ aucun n’appelle le lecteur d’environnement', async () => {
    const fautifs: string[] = []
    for (const f of await fichiersClient()) {
      const lignes = f.code.split('\n')
      const brutes = f.brut.split('\n')
      lignes.forEach((l, i) => {
        if (VALVE.test(brutes[i] ?? '')) return
        if (LECTEURS.test(l)) fautifs.push(`${f.chemin}:${i + 1} :: ${l.trim().slice(0, 90)}`)
      })
    }
    expect(
      fautifs,
      'Lecture du flag sandbox dans un Client Component :\n  ' + fautifs.join('\n  ') +
        '\n→ `SANDBOX_ADMIN_ENABLED` n’est pas `NEXT_PUBLIC_` : la condition sera TOUJOURS fausse ' +
        'dans le navigateur, sur toutes les instances, sans rien casser. Calculer le prédicat ' +
        'côté serveur et le passer en prop (patron `sandbox={…}` du layout → `AdminSidebar`).'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : le motif mord, et pas sur les usages légitimes', () => {
    expect(LECTEURS.test('  if (isSandboxAdminEnabled()) setVisible(false)')).toBe(true)
    expect(LECTEURS.test('const sandbox = estSandboxAnonyme(session)')).toBe(true)
    // Les CONSTANTES du même module restent parfaitement légitimes côté client.
    expect(LECTEURS.test("import { MESSAGE_REFUS_SANDBOX, estRefusSandbox } from '@/lib/sandboxAdmin'")).toBe(false)
    expect(LECTEURS.test('if (estRefusSandbox(e)) setSaveStatus("idle")')).toBe(false)
    expect(LECTEURS.test('CHEMINS_ADMIN_FERMES_EN_SANDBOX.includes(h)')).toBe(false)
  })
})
