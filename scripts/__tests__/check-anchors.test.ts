// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du gardien HARD — story 22-2 (Task 7).
 *
 * Fixtures 100 % EN MÉMOIRE : aucun accès disque, aucun `git`, aucun spawn.
 * `fileExists` / `readFile` sont injectés — cf. §Testing standards de la story.
 */
import { afterAll, describe, it, expect } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  SUCCESS_MESSAGE,
  SCAN_ROOTS,
  FICHIER_PERIMETRE_PRIVE,
  lirePerimetrePrive,
  isExcluded,
  extractAnchorIds,
  parseRegistry,
  checkAnchors,
  walk,
} from '../check-anchors'

// ── Helpers de fixture ───────────────────────────────────────────────────────

/**
 * ⚠️ Construit le marqueur PAR CONCATÉNATION. Une ancre écrite en toutes lettres
 * dans ce fichier serait lue par le scanner (qui inclut `scripts/`) comme une VRAIE ancre
 * → référence morte fantôme → CI rouge sur un repo sain. C'est exactement le
 * piège n°2 de la story, et il mord d'abord ses propres tests.
 */
const anchor = (id: string) => `@invariant${':'}${id}`

/** Registre minimal : en-tête de table + lignes fournies. */
function registry(...rows: string[]): string {
  return [
    '## Registre (table plate)',
    '',
    '| ID | Énoncé canonique | Home (point-of-bite) | Ancre-test |',
    '|---|---|---|---|',
    '<!-- Registre vide : les 5 graines arrivent en 22-3. -->',
    ...rows,
    '',
    '---',
    '',
    '## Mini-runbook',
  ].join('\n')
}

/** Monde de fichiers en mémoire → paire (fileExists, readFile). */
function world(files: Record<string, string>) {
  return {
    fileExists: (p: string) => Object.prototype.hasOwnProperty.call(files, p),
    readFile: (p: string) => (p in files ? files[p] : null),
  }
}

const EMPTY_WORLD = world({})

/** Un dossier temporaire par fichier de test, retiré à la fin : rien ne traîne après la suite. */
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'perimetre-tests-'))
afterAll(() => fs.rmSync(TMP, { recursive: true, force: true }))

describe('SUCCESS_MESSAGE (AC3 — contrat verbatim)', () => {
  it('est EXACTEMENT la chaîne du contrat', () => {
    // Égalité STRICTE volontaire : un `toContain` sur un fragment laisserait
    // passer un renommage silencieux (précédent badge « Bêta », 14-5).
    expect(SUCCESS_MESSAGE).toBe('Ancres résolues. Énoncés NON vérifiés sémantiquement.')
  })
})

describe('isExcluded (Task 2 — la fosse à faux positifs)', () => {
  it('exclut le registre lui-même (ses exemples de convention ne sont pas des ancres)', () => {
    expect(isExcluded('docs/invariants/README.md')).toBe(true)
  })

  it('exclut les répertoires de build, de dépendances et d’archives', () => {
    expect(isExcluded('node_modules/foo/bar.ts')).toBe(true)
    expect(isExcluded('.next/server/page.js')).toBe(true)
    expect(isExcluded('_archive/old.ts')).toBe(true)
    expect(isExcluded('playwright-report/index.html')).toBe(true)
    expect(isExcluded('test-results/x.json')).toBe(true)
  })

  it("n'exclut pas le code applicatif ni les autres docs", () => {
    expect(isExcluded('src/lib/betaFeatures.ts')).toBe(false)
    expect(isExcluded('scripts/check-anchors.ts')).toBe(false)
    expect(isExcluded('docs/store-reference.md')).toBe(false)
    expect(isExcluded('e2e/fiches-especes/a.spec.ts')).toBe(false)
  })
})

describe('extractAnchorIds (Task 2 — piège n°2)', () => {
  it('détecte une ancre ancrée sur le MARQUEUR', () => {
    expect(extractAnchorIds(`// ${anchor('INV-001')} — le point-of-bite`)).toEqual(['INV-001'])
  })

  it('ignore un ID nu (chaîne de test, prose) sans marqueur', () => {
    expect(extractAnchorIds('const label = "INV-001"')).toEqual([])
  })

  it("n'assimile pas @invariant-unchanged: à une ancre de code", () => {
    expect(extractAnchorIds('@invariant-unchanged:INV-002')).toEqual([])
  })

  it('déduplique les occurrences multiples du même ID', () => {
    expect(extractAnchorIds(`${anchor('INV-003')}\n${anchor('INV-003')}`)).toEqual(['INV-003'])
  })
})

describe('parseRegistry', () => {
  it('registre VIDE ⇒ zéro entrée, zéro erreur (cas NOMINAL)', () => {
    const r = parseRegistry(registry())
    expect(r.entries).toEqual([])
    expect(r.errors).toEqual([])
  })

  it('tolère les commentaires HTML entre les lignes de données', () => {
    const r = parseRegistry(
      registry(
        '<!-- un commentaire au milieu -->',
        '| INV-001 | Énoncé | `src/lib/a.ts` | `src/lib/__tests__/a.test.ts` |'
      )
    )
    expect(r.errors).toEqual([])
    expect(r.entries).toHaveLength(1)
    expect(r.entries[0].id).toBe('INV-001')
    expect(r.entries[0].home.path).toBe('src/lib/a.ts')
    expect(r.entries[0].ancreTest.path).toBe('src/lib/__tests__/a.test.ts')
  })

  it('résout un chemin donné en lien Markdown', () => {
    const r = parseRegistry(
      registry('| INV-001 | Énoncé | [a.ts](../../src/lib/a.ts) | ⟶ à créer (22-3) |')
    )
    expect(r.entries[0].home.path).toBe('src/lib/a.ts')
  })

  it('marque `⟶ à créer` comme suspendu (contrat 22-1, pas un contournement)', () => {
    const r = parseRegistry(registry('| INV-001 | Énoncé | `src/lib/a.ts` | ⟶ à créer (22-3) |'))
    expect(r.entries[0].ancreTest.pending).toBe(true)
    expect(r.entries[0].ancreTest.path).toBeNull()
  })

  it('bloque un ID au format non conforme', () => {
    const r = parseRegistry(registry('| INV-1 | Énoncé | `src/lib/a.ts` | `src/t.test.ts` |'))
    expect(r.errors.join('\n')).toMatch(/INV-1/)
  })

  it('bloque un ID dupliqué', () => {
    const r = parseRegistry(
      registry(
        '| INV-001 | A | `src/a.ts` | `src/a.test.ts` |',
        '| INV-001 | B | `src/b.ts` | `src/b.test.ts` |'
      )
    )
    expect(r.errors.join('\n')).toMatch(/dupliqué/i)
  })
})

describe('checkAnchors', () => {
  it('registre vide + aucune ancre ⇒ AUCUNE erreur (le linter est VERT le jour où il merge)', () => {
    const r = checkAnchors({
      registrySource: registry(),
      scanned: [{ path: 'src/lib/a.ts', content: 'export const a = 1' }],
      ...EMPTY_WORLD,
    })
    expect(r.errors).toEqual([])
  })

  it('bloque quand le fichier home n’existe pas', () => {
    const r = checkAnchors({
      registrySource: registry('| INV-001 | E | `src/lib/absent.ts` | ⟶ à créer |'),
      scanned: [],
      ...EMPTY_WORLD,
    })
    expect(r.errors.join('\n')).toMatch(/src\/lib\/absent\.ts/)
  })

  it('bloque quand le home existe mais ne porte pas le commentaire `// INV-xxx`', () => {
    const r = checkAnchors({
      registrySource: registry('| INV-001 | E | `src/lib/a.ts` | ⟶ à créer |'),
      scanned: [],
      ...world({ 'src/lib/a.ts': 'export const a = 1 // rien ici' }),
    })
    expect(r.errors.join('\n')).toMatch(/INV-001/)
  })

  it('accepte un home conforme + ancre-test existante', () => {
    const r = checkAnchors({
      registrySource: registry('| INV-001 | E | `src/lib/a.ts` | `src/lib/a.test.ts` |'),
      scanned: [{ path: 'src/lib/a.ts', content: `// INV-001 (énoncé: README)\n// ${anchor('INV-001')}` }],
      ...world({
        'src/lib/a.ts': `// INV-001 (énoncé: README)\n// ${anchor('INV-001')}`,
        'src/lib/a.test.ts': 'it("…")',
      }),
    })
    expect(r.errors).toEqual([])
  })

  it('bloque quand l’ancre-test déclarée n’existe pas', () => {
    const r = checkAnchors({
      registrySource: registry('| INV-001 | E | `src/lib/a.ts` | `src/lib/absent.test.ts` |'),
      scanned: [],
      ...world({ 'src/lib/a.ts': '// INV-001' }),
    })
    expect(r.errors.join('\n')).toMatch(/absent\.test\.ts/)
  })

  // ── Cellules MULTI-CHEMINS (durcissement code review 22-3) ──
  //
  // Les homes doubles sont la règle au registre (INV-002 en cite 4, INV-004 et INV-005 en citent
  // 3). La v1 de `parseCell` ne retenait que le PREMIER chemin : renommer `api/health/route.ts`
  // ou supprimer un `docs/invariants/INV-00x.md` ne rougissait pas, alors que le registre promet
  // que « chaque ligne a un home existant ». Exactement le mensonge que ce linter existe pour
  // attraper. Mutation de contrôle : revenir à un `match()` simple ⇒ ces 3 tests rougissent.
  it('vérifie TOUS les homes d’une cellule, pas seulement le premier', () => {
    const r = checkAnchors({
      registrySource: registry('| INV-001 | E | `src/lib/a.ts` + `src/lib/absent.ts` | ⟶ à créer |'),
      scanned: [],
      ...world({ 'src/lib/a.ts': '// INV-001' }),
    })
    expect(r.errors.join('\n')).toMatch(/home inexistant → src\/lib\/absent\.ts/)
  })

  it('exige le commentaire canonique sur CHAQUE home cité', () => {
    const r = checkAnchors({
      registrySource: registry('| INV-001 | E | `src/lib/a.ts` + `src/lib/b.ts` | ⟶ à créer |'),
      scanned: [],
      ...world({ 'src/lib/a.ts': '// INV-001', 'src/lib/b.ts': 'export const b = 1' }),
    })
    expect(r.errors.join('\n')).toMatch(/src\/lib\/b\.ts ne porte pas le commentaire canonique/)
  })

  it('vérifie TOUTES les ancres-tests d’une cellule (séparées par ·)', () => {
    const r = checkAnchors({
      registrySource: registry('| INV-001 | E | `src/lib/a.ts` | `src/lib/a.test.ts` · `src/lib/absent.test.ts` |'),
      scanned: [],
      ...world({ 'src/lib/a.ts': '// INV-001', 'src/lib/a.test.ts': 'it("…")' }),
    })
    expect(r.errors.join('\n')).toMatch(/ancre-test inexistante → src\/lib\/absent\.test\.ts/)
  })

  it('ignore les symboles entre backticks qui ne sont pas des fichiers', () => {
    // Les cellules du registre citent des fonctions (`getShareConfig`) et des marqueurs
    // (`// INV-002`) à côté des chemins : les prendre pour des fichiers rendrait le linter
    // rouge sur un registre parfaitement sain.
    const r = checkAnchors({
      registrySource: registry('| INV-001 | E | `src/lib/a.ts` (`// INV-001` sur `maFonction`) | ⟶ à créer |'),
      scanned: [],
      ...world({ 'src/lib/a.ts': `// INV-001\n// ${anchor('INV-001')}` }),
    })
    expect(r.errors).toEqual([])
  })

  it('bloque une RÉFÉRENCE MORTE INVERSE : ancre dans le code sans ligne de registre', () => {
    const r = checkAnchors({
      registrySource: registry(),
      scanned: [{ path: 'src/lib/a.ts', content: `// ${anchor('INV-042')}` }],
      ...EMPTY_WORLD,
    })
    expect(r.errors.join('\n')).toMatch(/INV-042/)
  })

  it('walk() accepte une racine FICHIER sans planter (ENOTDIR)', () => {
    const files = walk('README.md')
    expect(files.map((f) => f.path)).toEqual(['README.md'])
  })

  it('ne produit AUCUN faux positif depuis le registre lui-même (exclusion)', () => {
    const r = checkAnchors({
      registrySource: registry(),
      scanned: [
        { path: 'docs/invariants/README.md', content: '| `@invariant:ID` | dans le code |' },
      ],
      ...EMPTY_WORLD,
    })
    expect(r.errors).toEqual([])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
//  Réouverture 22-2 — revue croisée post-gel (epic-22-revue-consensus.md §4.1).
//  Fixtures SALES exprès : cellules mixtes, symboles, vraie ligne du registre.
//  « Une fixture propre ne prouve rien sur un fichier réel. »
// ─────────────────────────────────────────────────────────────────────────────

describe('§4.1 F2 + F18 — parseCell sur cellules SALES', () => {
  it('F2 — un lien Markdown ne masque PAS les chemins backtickés de la même cellule', () => {
    // Avant fix : `links.length ? links : …` ⇒ un SEUL lien et tous les backticks
    // disparaissent — leurs fichiers peuvent mourir sans que le linter rougisse.
    const r = parseRegistry(
      registry('| INV-001 | E | [a.ts](../../src/lib/a.ts) + `src/lib/b.ts` (`// INV-001`) | ⟶ à créer |')
    )
    expect(r.entries[0].home.paths).toEqual(['src/lib/a.ts', 'src/lib/b.ts'])
  })

  it('F2 — le chemin du lien n’est doublonné ni par son texte ni par la regex des nus', () => {
    const r = parseRegistry(registry('| INV-001 | E | [a.ts](../../src/lib/a.ts) | ⟶ à créer |'))
    expect(r.entries[0].home.paths).toEqual(['src/lib/a.ts'])
  })

  it('F18 — `pool.query` / `process.env` ne sont PAS des fichiers (hard block sans valve sinon)', () => {
    const r = parseRegistry(
      registry('| INV-001 | E | `src/lib/a.ts` (`pool.query`, `process.env`) | ⟶ à créer |')
    )
    expect(r.entries[0].home.paths).toEqual(['src/lib/a.ts'])
  })

  it('F18 symétrique — chemin NU + symbole backtické : le chemin ne disparaît pas', () => {
    // Avant fix : la présence d'UN backtick faisait ignorer tous les chemins nus.
    const r = parseRegistry(registry('| INV-001 | E | src/lib/a.ts (`pool.query`) | ⟶ à créer |'))
    expect(r.entries[0].home.paths).toEqual(['src/lib/a.ts'])
  })

  it('fixture SALE — la VRAIE cellule home d’INV-004 (copie verbatim du registre) rend ses 3 fichiers', () => {
    const cell =
      "`src/lib/fiches/selectors.ts` (`// INV-004` au grain `cd_ref_sp` ET sur l'attribution de statut) + `src/lib/taxonStatsQueries.ts` (pendant serveur) · transverse → `docs/invariants/INV-004-comptage-especes.md`"
    const r = parseRegistry(registry(`| INV-004 | E | ${cell} | ⟶ à créer |`))
    expect(r.entries[0].home.paths).toEqual([
      'src/lib/fiches/selectors.ts',
      'src/lib/taxonStatsQueries.ts',
      'docs/invariants/INV-004-comptage-especes.md',
    ])
  })
})

describe('§4.1 F1 — le home doit porter l’ANCRE, pas seulement le commentaire', () => {
  it('F1 — home code avec `// INV-xxx` mais SANS ancre ⇒ bloque (bypass silencieux du drift)', () => {
    // L'ancre `@invariant:` est le SEUL déclencheur de check-doc-drift : supprimer la
    // ligne d'ancre rendait la PR verte DEUX FOIS et sortait le fichier du dispositif
    // définitivement, sans trace. Le seul défaut qui viole la barre d'admission du
    // registre lui-même.
    const r = checkAnchors({
      registrySource: registry('| INV-001 | E | `src/lib/a.ts` | ⟶ à créer |'),
      scanned: [],
      ...world({ 'src/lib/a.ts': '// INV-001 (énoncé canonique: docs/invariants/README.md)' }),
    })
    expect(r.errors.join('\n')).toMatch(/@invariant/)
  })

  it('F1 — home transverse docs/invariants/*.md sans ancre ⇒ bloque aussi', () => {
    const r = checkAnchors({
      registrySource: registry('| INV-004 | E | `docs/invariants/INV-004-x.md` | ⟶ à créer |'),
      scanned: [],
      ...world({ 'docs/invariants/INV-004-x.md': '# INV-004 — détail de l’invariant' }),
    })
    expect(r.errors.join('\n')).toMatch(/@invariant/)
  })

  it('home .sql : commentaire `-- INV-xxx` accepté (`//` est structurellement impossible en SQL)', () => {
    const r = checkAnchors({
      registrySource: registry('| INV-001 | E | `scripts/create_x.sql` | ⟶ à créer |'),
      scanned: [],
      ...world({ 'scripts/create_x.sql': `-- INV-001 (énoncé canonique: README)\n-- ${anchor('INV-001')}` }),
    })
    expect(r.errors).toEqual([])
  })

  it('mention nue : INV-0042 ne satisfait PAS INV-004 (word boundary, plus d’`includes`)', () => {
    // Avant fix : `content.includes('INV-004')` acceptait « INV-0042 » comme mention.
    // (L'ancre exigée par F1 contient elle-même une mention valide — ce cas teste donc
    // un home où NI la mention NI l'ancre ne sont correctes, et vise l'erreur de mention.)
    const r = checkAnchors({
      registrySource: registry('| INV-004 | E | `docs/invariants/INV-004-x.md` | ⟶ à créer |'),
      scanned: [],
      ...world({ 'docs/invariants/INV-004-x.md': 'un autre id : INV-0042' }),
    })
    expect(r.errors.join('\n')).toMatch(/ne mentionne pas l'ID INV-004/)
  })

  it('home code conforme = commentaire ET ancre ⇒ aucune erreur', () => {
    const r = checkAnchors({
      registrySource: registry('| INV-001 | E | `src/lib/a.ts` | ⟶ à créer |'),
      scanned: [],
      ...world({ 'src/lib/a.ts': `// INV-001 (énoncé canonique: README)\n// ${anchor('INV-001')}` }),
    })
    expect(r.errors).toEqual([])
  })
})

describe('périmètre propre au dépôt de travail (fichier facultatif)', () => {
  const dossier = () => fs.mkdtempSync(path.join(TMP, 'perimetre-'))
  const ecrire = (racine: string, contenu: string) => {
    fs.mkdirSync(path.join(racine, path.dirname(FICHIER_PERIMETRE_PRIVE)), { recursive: true })
    fs.writeFileSync(path.join(racine, FICHIER_PERIMETRE_PRIVE), contenu)
  }

  it('absent : aucune racine, aucune exclusion, aucun dossier de notes de plus', () => {
    expect(lirePerimetrePrive(dossier())).toEqual({ racines: [], exclusions: [], notes: null })
  })

  it('présent : ses racines, ses exclusions et son dossier de notes sont lus', () => {
    const racine = dossier()
    ecrire(racine, JSON.stringify({ racines: ['NOTES.md'], exclusions: ['brouillons/'], notes: 'notes/{depot}' }))
    expect(lirePerimetrePrive(racine)).toEqual({ racines: ['NOTES.md'], exclusions: ['brouillons/'], notes: 'notes/{depot}' })
  })

  it('illisible : le gardien s’arrête, il ne retombe jamais sur le périmètre public', () => {
    const racine = dossier()
    ecrire(racine, '{ "racines": "NOTES.md" }')
    expect(() => lirePerimetrePrive(racine)).toThrow(/racines/)
    ecrire(racine, '{ pas du json')
    expect(() => lirePerimetrePrive(racine)).toThrow()
    ecrire(racine, '{ "racine": ["NOTES.md"] }')
    expect(() => lirePerimetrePrive(racine)).toThrow(/clé inconnue « racine »/)
    ecrire(racine, '["NOTES.md"]')
    expect(() => lirePerimetrePrive(racine)).toThrow(/un objet/)
    for (const large of ['src/', 'scripts', 'docs/']) {
      ecrire(racine, JSON.stringify({ exclusions: [large] }))
      expect(() => lirePerimetrePrive(racine), large).toThrow(/couvre une racine entière/)
    }
  })

  it('les racines du dépôt restent dans le périmètre, fichier ou non', () => {
    for (const r of ['src', 'scripts', 'e2e', 'docs']) expect(SCAN_ROOTS).toContain(r)
  })
})
