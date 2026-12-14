// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du comparateur de rapports JSON de Playwright (story `backlog-publication-3b-playwright-e2e`,
 * AC-11, D6).
 *
 * Fixtures EN MÉMOIRE, à la forme des rapports de Playwright 1.59 et 1.65 (relue sur un vrai
 * rapport `--list` le 2026-11-27) : `config.version`, `suites[]` récursives (une suite racine par
 * fichier), `specs[].tests[]` avec `projectName`, `status` et `results[]`.
 * ⛔ Aucun import de `@playwright/test` ici (`docs/tests.md`, « Ce que vitest collecte »).
 */
import { describe, it, expect } from 'vitest'
import {
  ErreurFormeRapport,
  lireRapport,
  comparer,
  resumer,
  formaterComparaison,
  formaterResume,
} from '../comparerRapports'

// ── Fabrique de rapports ─────────────────────────────────────────────────────

type StatutPw = 'expected' | 'unexpected' | 'flaky' | 'skipped'

interface TestFixture {
  projet?: string
  statut: StatutPw
  /** Nombre de résultats (essais). 0 = jamais joué (rapport `--list`, suite interrompue). */
  essais?: number
  erreur?: string
  /** `expectedStatus` imposé (défaut : `skipped` pour un test sauté, `passed` sinon). */
  attendu?: 'passed' | 'skipped'
  /** Statut imposé à chaque résultat (ex. `interrupted`). */
  resultat?: string
}

interface SpecFixture {
  titre: string
  tests: TestFixture[]
}

interface SuiteFixture {
  titre: string
  specs?: SpecFixture[]
  suites?: SuiteFixture[]
}

function test_(t: TestFixture) {
  const essais = t.essais ?? (t.statut === 'flaky' ? 2 : 1)
  const results = Array.from({ length: essais }, (_, i) => {
    const dernier = i === essais - 1
    let status: string
    if (t.statut === 'expected') status = 'passed'
    else if (t.statut === 'skipped') status = 'skipped'
    else if (t.statut === 'flaky') status = dernier ? 'passed' : 'failed'
    else status = 'failed'
    if (t.resultat) status = t.resultat
    const echoue = status === 'failed'
    return {
      status,
      retry: i,
      duration: 100,
      error: echoue && t.erreur ? { message: t.erreur } : undefined,
      errors: echoue && t.erreur ? [{ message: t.erreur }] : [],
    }
  })
  return {
    projectName: t.projet ?? 'chromium',
    projectId: t.projet ?? 'chromium',
    expectedStatus: t.attendu ?? (t.statut === 'skipped' ? 'skipped' : 'passed'),
    status: t.statut,
    results,
  }
}

function suite_(s: SuiteFixture, fichier: string): Record<string, unknown> {
  return {
    title: s.titre,
    file: fichier,
    line: 0,
    column: 0,
    specs: (s.specs ?? []).map((sp) => ({
      title: sp.titre,
      file: fichier,
      ok: true,
      tags: [],
      id: 'x',
      line: 1,
      column: 1,
      tests: sp.tests.map(test_),
    })),
    suites: (s.suites ?? []).map((enfant) => suite_(enfant, fichier)),
  }
}

/** Rapport : un objet `fichier → contenu de la suite racine`. */
function rapport(
  fichiers: Record<string, Omit<SuiteFixture, 'titre'>>,
  options: {
    version?: string
    erreurs?: string[]
    duree?: number
    projets?: { name: string; retries: number; repeatEach: number }[]
    /** Champ `mesure` écrit par `mesurer-suite.sh` ; `null` : absent (rapport d'avant l'outil). */
    mesure?: Record<string, unknown> | null
  } = {},
) {
  const mesure =
    options.mesure === null
      ? {}
      : { mesure: options.mesure ?? { outil: 'scripts/e2e/mesurer-suite.sh', verdict: 'valide', selection: 'sel' } }
  return {
    ...mesure,
    config: { version: options.version ?? '1.59.1', projects: options.projets ?? [] },
    suites: Object.entries(fichiers).map(([f, contenu]) => suite_({ titre: f, ...contenu }, f)),
    errors: (options.erreurs ?? []).map((message) => ({ message })),
    stats: {
      startTime: '2026-11-27T15:00:00.000Z',
      duration: options.duree ?? 1000,
      expected: 0,
      unexpected: 0,
      flaky: 0,
      skipped: 0,
    },
  }
}

const vert = (titre: string, projet?: string): SpecFixture => ({
  titre,
  tests: [{ statut: 'expected', projet }],
})
const rouge = (titre: string, erreur = 'Error: boum'): SpecFixture => ({
  titre,
  tests: [{ statut: 'unexpected', essais: 3, erreur }],
})

// ── Lecture : forme refusée bruyamment ───────────────────────────────────────

describe('lireRapport : une forme inconnue est refusée bruyamment', () => {
  it('refuse un rapport sans config.version', () => {
    const brut = rapport({ 'a.spec.ts': { specs: [vert('t')] } }) as Record<string, unknown>
    brut.config = { projects: [] }
    expect(() => lireRapport(brut, 'avant.json')).toThrow(ErreurFormeRapport)
    expect(() => lireRapport(brut, 'avant.json')).toThrow(/avant\.json.*config\.version/)
  })

  it('refuse un rapport sans suites', () => {
    const brut = rapport({}) as Record<string, unknown>
    delete brut.suites
    expect(() => lireRapport(brut, 'r.json')).toThrow(/suites/)
  })

  it('refuse ce qui n’est pas un objet (tableau, null, texte)', () => {
    expect(() => lireRapport([], 'r.json')).toThrow(ErreurFormeRapport)
    expect(() => lireRapport(null, 'r.json')).toThrow(ErreurFormeRapport)
    expect(() => lireRapport('{}', 'r.json')).toThrow(ErreurFormeRapport)
  })

  it('refuse un test au statut inconnu, et nomme où il est', () => {
    const brut = rapport({ 'a.spec.ts': { specs: [vert('t')] } })
    ;(brut.suites[0] as { specs: { tests: { status: string }[] }[] }).specs[0].tests[0].status =
      'passed'
    expect(() => lireRapport(brut, 'r.json')).toThrow(/a\.spec\.ts.*statut/)
  })

  it('refuse un test sans projectName', () => {
    const brut = rapport({ 'a.spec.ts': { specs: [vert('t')] } })
    delete (brut.suites[0] as { specs: { tests: Record<string, unknown>[] }[] }).specs[0].tests[0]
      .projectName
    expect(() => lireRapport(brut, 'r.json')).toThrow(/projectName/)
  })

  it('lit la version, la durée et les erreurs globales', () => {
    const lu = lireRapport(
      rapport({ 'a.spec.ts': { specs: [vert('t')] } }, {
        version: '1.65.1',
        duree: 4200,
        erreurs: ['Error: Cannot find module x\n    at a.spec.ts:1'],
      }),
      'r.json',
    )
    expect(lu.version).toBe('1.65.1')
    expect(lu.dureeMs).toBe(4200)
    expect(lu.erreurs).toEqual(['Error: Cannot find module x'])
  })
})

// ── Lecture : aplatissement et statuts ───────────────────────────────────────

describe('lireRapport : aplatissement des tests', () => {
  it('suit les suites imbriquées : le chemin des titres omet la suite du fichier', () => {
    const lu = lireRapport(
      rapport({
        'dossier/a.spec.ts': {
          suites: [{ titre: 'groupe', suites: [{ titre: 'sous-groupe', specs: [vert('t1')] }] }],
        },
      }),
      'r.json',
    )
    expect(lu.tests).toHaveLength(1)
    expect(lu.tests[0].fichier).toBe('dossier/a.spec.ts')
    expect(lu.tests[0].titres).toEqual(['groupe', 'sous-groupe', 't1'])
    expect(lu.tests[0].cle).toBe('chromium › dossier/a.spec.ts › groupe › sous-groupe › t1')
  })

  it('classe les statuts : réussi, instable, échec, ignoré, jamais joué', () => {
    const lu = lireRapport(
      rapport({
        'a.spec.ts': {
          specs: [
            vert('vert'),
            { titre: 'instable', tests: [{ statut: 'flaky' }] },
            rouge('rouge'),
            { titre: 'ignore', tests: [{ statut: 'skipped' }] },
            { titre: 'jamais', tests: [{ statut: 'skipped', essais: 0 }] },
          ],
        },
      }),
      'r.json',
    )
    const statuts = Object.fromEntries(lu.tests.map((t) => [t.titres.at(-1), t.statut]))
    expect(statuts).toEqual({
      vert: 'reussi',
      instable: 'instable',
      rouge: 'echec',
      ignore: 'ignore',
      jamais: 'nonJoue',
    })
  })

  it('garde la première ligne du message d’erreur du dernier essai, sans codes de couleur', () => {
    const lu = lireRapport(
      rapport({
        'a.spec.ts': {
          specs: [rouge('r', '\u001b[31mError: expect(locator).toBeVisible() failed\u001b[39m\n\nLocator: x')],
        },
      }),
      'r.json',
    )
    expect(lu.tests[0].premiereLigneErreur).toBe('Error: expect(locator).toBeVisible() failed')
    expect(lu.tests[0].essais).toBe(3)
  })

  it('distingue deux projets pour un même test', () => {
    const lu = lireRapport(
      rapport({
        'halo.spec.ts': {
          specs: [
            {
              titre: 't',
              tests: [
                { statut: 'expected', projet: 'chromium' },
                { statut: 'unexpected', projet: 'webkit' },
              ],
            },
          ],
        },
      }),
      'r.json',
    )
    expect(lu.tests.map((t) => t.cle)).toEqual(['chromium › halo.spec.ts › t', 'webkit › halo.spec.ts › t'])
  })

  it('numérote les titres en double au lieu de les écraser', () => {
    const lu = lireRapport(rapport({ 'a.spec.ts': { specs: [vert('même'), rouge('même')] } }), 'r.json')
    expect(lu.tests.map((t) => t.cle)).toEqual(['chromium › a.spec.ts › même', 'chromium › a.spec.ts › même #2'])
    expect(lu.tests.map((t) => t.statut)).toEqual(['reussi', 'echec'])
  })
})

// ── Résumé d'un rapport ──────────────────────────────────────────────────────

describe('resumer', () => {
  it('compte par statut et par projet, et nomme les tests en échec', () => {
    const r = resumer(
      lireRapport(
        rapport({
          'a.spec.ts': { specs: [vert('v1'), rouge('r1', 'Error: x')] },
          'b.spec.ts': { specs: [{ titre: 'i', tests: [{ statut: 'flaky' }] }] },
        }),
        'r.json',
      ),
    )
    expect(r.comptes).toEqual({ reussi: 1, instable: 1, echec: 1, ignore: 0, nonJoue: 0, total: 3 })
    expect(r.parProjet.chromium.total).toBe(3)
    expect(r.echecs).toEqual([{ cle: 'chromium › a.spec.ts › r1', erreur: 'Error: x' }])
    expect(r.instables).toEqual(['chromium › b.spec.ts › i'])
    expect(r.collecte).toEqual({ fichiers: 2, tests: 3 })
  })
})

// ── Comparaison ──────────────────────────────────────────────────────────────

describe('comparer', () => {
  const avant = lireRapport(
    rapport({
      'a.spec.ts': { specs: [vert('reste-vert'), vert('devient-rouge'), rouge('devient-vert')] },
      'retire.spec.ts': { specs: [vert('x')] },
      'b.spec.ts': { specs: [vert('b1'), vert('b2')] },
    }),
    'avant.json',
  )
  const apres = lireRapport(
    rapport(
      {
        'a.spec.ts': {
          specs: [vert('reste-vert'), rouge('devient-rouge', 'Error: inert'), vert('devient-vert')],
        },
        'ajoute.spec.ts': { specs: [vert('y')] },
        'b.spec.ts': { specs: [vert('b1'), { titre: 'b2', tests: [{ statut: 'flaky' }] }, vert('b3')] },
      },
      { version: '1.65.1' },
    ),
    'apres.json',
  )
  const c = comparer(avant, apres)

  it('rend la différence de collecte fichier par fichier', () => {
    expect(c.collecte.fichiersAjoutes).toEqual(['chromium › ajoute.spec.ts (1)'])
    expect(c.collecte.fichiersRetires).toEqual(['chromium › retire.spec.ts (1)'])
    expect(c.collecte.nombreChange).toEqual([{ fichier: 'chromium › b.spec.ts', avant: 2, apres: 3 }])
    expect(c.collecte.identique).toBe(false)
  })

  it('liste les tests au statut changé, avec l’erreur d’arrivée', () => {
    expect(c.changements).toEqual([
      { cle: 'chromium › a.spec.ts › devient-rouge', avant: 'reussi', apres: 'echec', erreurApres: 'Error: inert' },
      { cle: 'chromium › a.spec.ts › devient-vert', avant: 'echec', apres: 'reussi', erreurApres: undefined },
      { cle: 'chromium › b.spec.ts › b2', avant: 'reussi', apres: 'instable', erreurApres: undefined },
    ])
  })

  it('liste les tests présents d’un seul côté', () => {
    expect(c.seulementAvant).toEqual(['chromium › retire.spec.ts › x'])
    expect(c.seulementApres).toEqual(['chromium › ajoute.spec.ts › y', 'chromium › b.spec.ts › b3'])
  })

  it('porte les versions et les comptes des deux côtés', () => {
    expect(c.versions).toEqual({ avant: '1.59.1', apres: '1.65.1' })
    expect(c.comptes.avant.total).toBe(6)
    expect(c.comptes.apres.total).toBe(7)
    expect(c.comptes.apres.instable).toBe(1)
  })

  it('compare deux rapports `--list` sur la collecte seule : tout « jamais joué », aucun changement', () => {
    const liste = (fichiers: Record<string, number>) =>
      lireRapport(
        rapport(
          Object.fromEntries(
            Object.entries(fichiers).map(([f, n]) => [
              f,
              { specs: Array.from({ length: n }, (_, i) => ({ titre: `t${i}`, tests: [{ statut: 'skipped' as const, essais: 0 }] })) },
            ]),
          ),
        ),
        'liste.json',
      )
    const memes = comparer(liste({ 'a.spec.ts': 2, 'b.spec.ts': 1 }), liste({ 'a.spec.ts': 2, 'b.spec.ts': 1 }))
    expect(memes.collecte.identique).toBe(true)
    expect(memes.changements).toEqual([])
    expect(memes.comptes.avant.nonJoue).toBe(3)
  })
})

// ── Revue du 2026-12-02 : ce qui passait en silence ──────────────────────────

describe('revue : un test qui n’a pas tourné n’est pas « ignoré »', () => {
  it('un skipped dont expectedStatus n’est pas skipped (interruption, beforeAll en échec) est « jamais joué »', () => {
    const lu = lireRapport(
      rapport({
        'a.spec.ts': {
          specs: [
            { titre: 'sauté par la spec', tests: [{ statut: 'skipped' }] },
            { titre: 'interrompu', tests: [{ statut: 'skipped', attendu: 'passed', resultat: 'interrupted' }] },
            { titre: 'après beforeAll rouge', tests: [{ statut: 'skipped', attendu: 'passed' }] },
          ],
        },
      }),
      'r.json',
    )
    expect(lu.tests.map((t) => t.statut)).toEqual(['ignore', 'nonJoue', 'nonJoue'])
  })
})

describe('revue : un rouge qui change de cause se voit', () => {
  it('liste à part un échec des deux côtés dont la première ligne change, chiffres neutralisés', () => {
    const avant = lireRapport(
      rapport({
        'a.spec.ts': {
          specs: [
            rouge('même cause, autre compte', 'Error: 4 débordement(s) horizontal(aux).'),
            rouge('autre cause', 'Error: expect(locator).toBeVisible() failed'),
            rouge('identique', 'Error: x'),
          ],
        },
      }),
      'avant.json',
    )
    const apres = lireRapport(
      rapport({
        'a.spec.ts': {
          specs: [
            rouge('même cause, autre compte', 'Error: 21 débordement(s) horizontal(aux).'),
            rouge('autre cause', 'TimeoutError: locator.click: Timeout 30000ms exceeded.'),
            rouge('identique', 'Error: x'),
          ],
        },
      }),
      'apres.json',
    )
    const c = comparer(avant, apres)
    expect(c.changements).toEqual([])
    expect(c.causesChangees).toEqual([
      {
        cle: 'chromium › a.spec.ts › autre cause',
        avant: 'Error: expect(locator).toBeVisible() failed',
        apres: 'TimeoutError: locator.click: Timeout 30000ms exceeded.',
      },
    ])
    expect(formaterComparaison(c)).toMatch(/Causes changées \(1\)/)
  })
})

describe('revue : ce qui ne se compare pas est dit', () => {
  it('avertit quand un rapport ne contient aucun test', () => {
    const vide = lireRapport(rapport({}), 'vide.json')
    const c = comparer(vide, vide)
    expect(c.avertissements.join('\n')).toMatch(/aucun test/)
    expect(formaterComparaison(c)).toMatch(/Avertissements/)
    expect(formaterResume(resumer(vide))).toMatch(/aucun test/)
  })

  it('avertit quand on compare une collecte (--list) à un passage', () => {
    const liste = lireRapport(rapport({ 'a.spec.ts': { specs: [{ titre: 't', tests: [{ statut: 'skipped', essais: 0 }] }] } }), 'l.json')
    const passage = lireRapport(rapport({ 'a.spec.ts': { specs: [vert('t')] } }), 'p.json')
    expect(comparer(liste, passage).avertissements.join('\n')).toMatch(/collecte/)
  })

  it('avertit quand projets, relances ou répétitions diffèrent', () => {
    const a = lireRapport(
      rapport({ 'a.spec.ts': { specs: [vert('t')] } }, { projets: [{ name: 'chromium', retries: 2, repeatEach: 1 }] }),
      'a.json',
    )
    const b = lireRapport(
      rapport({ 'a.spec.ts': { specs: [vert('t')] } }, { projets: [{ name: 'chromium', retries: 0, repeatEach: 3 }] }),
      'b.json',
    )
    expect(comparer(a, b).avertissements.join('\n')).toMatch(/chromium.*relances 2 → 0.*répétitions 1 → 3/)
    expect(comparer(a, a).avertissements).toEqual([])
  })

  it('refuse un rapport sans champ errors, au lieu de le lire « sans erreur »', () => {
    const brut = rapport({ 'a.spec.ts': { specs: [vert('t')] } }) as Record<string, unknown>
    delete brut.errors
    expect(() => lireRapport(brut, 'r.json')).toThrow(/errors/)
  })
})

// ── Seconde revue du 2026-12-02 ──────────────────────────────────────────────

describe('seconde revue : un champ absent n’est jamais lu par défaut', () => {
  it('refuse un test sans expectedStatus, au lieu de lire un saut voulu comme « jamais joué »', () => {
    const brut = rapport({ 'a.spec.ts': { specs: [{ titre: 'sauté', tests: [{ statut: 'skipped' }] }] } })
    const t = (brut.suites[0].specs as { tests: Record<string, unknown>[] }[])[0].tests[0]
    delete t.expectedStatus
    expect(() => lireRapport(brut, 'r.json')).toThrow(ErreurFormeRapport)
    expect(() => lireRapport(brut, 'r.json')).toThrow(/expectedStatus/)
  })

  it('refuse un champ mesure qui n’est pas un objet', () => {
    const brut = { ...rapport({ 'a.spec.ts': { specs: [vert('t')] } }), mesure: 'valide' }
    expect(() => lireRapport(brut, 'r.json')).toThrow(/mesure/)
  })
})

describe('seconde revue : le rapport dit son verdict et sa sélection', () => {
  const fichiers = { 'a.spec.ts': { specs: [vert('t')] } }

  it('lit le verdict et la sélection écrits par mesurer-suite.sh', () => {
    const lu = lireRapport(rapport(fichiers, { mesure: { verdict: 'invalide', selection: 'x' } }), 'r.json')
    expect(lu.mesure).toEqual({ verdict: 'invalide', selection: 'x' })
  })

  it('avertit quand un rapport n’a pas de champ mesure (verdict et sélection inconnus)', () => {
    const sans = lireRapport(rapport(fichiers, { mesure: null }), 'ancien.json')
    const avec = lireRapport(rapport(fichiers), 'neuf.json')
    expect(comparer(sans, avec).avertissements.join('\n')).toMatch(/ancien\.json.*mesure/)
    expect(resumer(sans).avertissements.join('\n')).toMatch(/mesure/)
    expect(comparer(avec, avec).avertissements).toEqual([])
  })

  it('avertit quand un passage n’est pas valide pour l’outil, sans refuser de le lire', () => {
    const invalide = lireRapport(rapport(fichiers, { mesure: { verdict: 'invalide', selection: 'sel' } }), 'b.json')
    const valide = lireRapport(rapport(fichiers), 'a.json')
    expect(comparer(valide, invalide).avertissements.join('\n')).toMatch(/b\.json.*invalide.*ne compte pas/)
    expect(formaterResume(resumer(invalide))).toMatch(/invalide/)
  })

  it('avertit quand les deux sélections diffèrent (motif --grep, --grep-invert, configuration)', () => {
    const a = lireRapport(rapport(fichiers, { mesure: { verdict: 'valide', selection: 'chromium : --grep-invert X' } }), 'a.json')
    const b = lireRapport(rapport(fichiers, { mesure: { verdict: 'valide', selection: 'chromium : --grep-invert Y' } }), 'b.json')
    expect(comparer(a, b).avertissements.join('\n')).toMatch(/sélection.*X.*Y/s)
  })
})

// ── Formatage ────────────────────────────────────────────────────────────────

describe('formatage', () => {
  it('le résumé imprime les comptes et les échecs nommés', () => {
    const texte = formaterResume(
      resumer(lireRapport(rapport({ 'a.spec.ts': { specs: [vert('v'), rouge('r', 'Error: x')] } }), 'r.json')),
    )
    expect(texte).toMatch(/Playwright 1\.59\.1/)
    expect(texte).toMatch(/réussis 1 · instables 0 · en échec 1 · ignorés 0 · jamais joués 0 · total 2/)
    expect(texte).toMatch(/chromium › a\.spec\.ts › r\n\s+Error: x/)
  })

  it('la comparaison annonce une collecte identique, ou ses écarts', () => {
    const a = lireRapport(rapport({ 'a.spec.ts': { specs: [vert('v')] } }), 'a.json')
    expect(formaterComparaison(comparer(a, a))).toMatch(/Collecte : identique/)
    expect(formaterComparaison(comparer(a, a))).toMatch(/Statuts changés : aucun/)
    const b = lireRapport(rapport({ 'a.spec.ts': { specs: [rouge('v', 'Error: y')] } }), 'b.json')
    const texte = formaterComparaison(comparer(a, b))
    expect(texte).toMatch(/réussi → en échec\s+chromium › a\.spec\.ts › v/)
  })
})
