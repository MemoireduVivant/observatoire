// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests de la COUCHE ADVERSE — story 22-5 (Task 5).
 *
 * ⚠️ Fonctions PURES uniquement : aucun test ne `spawn` Vitest, ne mute un vrai fichier `src/`,
 * ni ne dépend de l'état git. Les sorties de Vitest sont des FIXTURES.
 *
 * ⚠️ Le cas le plus important du fichier est `analyzeRun` sur une erreur de COMPILATION : c'est
 * le pire mode de panne du dispositif — un script naïf y lirait « le test rougit, l'ancre mord »
 * et validerait la tautologie qu'il cherchait à débusquer, avec l'autorité d'une preuve.
 */
import { describe, it, expect } from 'vitest'
import {
  EXIT,
  MUTATIONS,
  MUTATION_MARKER,
  analyzeRun,
  checkCoverage,
  countOccurrences,
  formatVerdictLine,
  parseVitestJson,
  perimetreEntries,
  verdictFromAnalysis,
  type VitestJson,
} from '../check-inv-mutation'
import { parseRegistry } from '../check-anchors'
import { evaluateTriggers, isSelfExcluded, SELF_EXCLUDES } from '../check-invariant-triggers'
import { JOURNAL_PATH } from '../check-doc-drift'

// ── Fixtures ─────────────────────────────────────────────────────────────────

/** ⚠️ Marqueurs par CONCATÉNATION (piège n°2 de 22-2) — `scripts/` est scanné. */
const anchor = (id: string) => `@invariant${':'}${id}`
const marker = `@inv${'-'}mutation`

function registry(rows: Array<{ id: string; ancre: string }>): string {
  return [
    '## Registre (table plate)',
    '',
    '| ID | Énoncé canonique | Home (point-of-bite) | Ancre-test |',
    '|---|---|---|---|',
    ...rows.map((r) => `| ${r.id} | Énoncé | \`src/lib/a.ts\` | ${r.ancre} |`),
    '',
    '## Mini-runbook',
  ].join('\n')
}

const mut = (id: string, expectRedIn: string, why = 'mutation') => ({
  id,
  file: 'src/lib/a.ts',
  find: 'a',
  replace: 'b',
  why,
  expectRedIn,
})

function vitestJson(over: Partial<VitestJson> = {}): VitestJson {
  return {
    numTotalTests: 1,
    numFailedTests: 0,
    testResults: [{ name: '/repo/src/lib/__tests__/a.test.ts', status: 'passed', assertionResults: [{ status: 'passed' }] }],
    ...over,
  }
}

// ── Le marqueur lui-même ─────────────────────────────────────────────────────

describe('MUTATION_MARKER', () => {
  it('vaut bien le marqueur de périmètre et ne se confond pas avec une ancre', () => {
    expect(MUTATION_MARKER).toBe(marker)
    // `ANCHOR_RE` exige `@invariant:` — le marqueur de mutation ne matche pas.
    expect(/@invariant(?!-):\s*INV-\d{3}/.test(MUTATION_MARKER)).toBe(false)
  })
})

// ── Périmètre ────────────────────────────────────────────────────────────────

describe('périmètre de mutation — lignes portant le marqueur (décision 7)', () => {
  it('une ligne SANS le marqueur n’est JAMAIS mutée', () => {
    const { entries } = parseRegistry(
      registry([
        { id: 'INV-001', ancre: `\`src/lib/__tests__/a.test.ts\` · ${marker}` },
        { id: 'INV-002', ancre: '`src/lib/__tests__/b.test.ts`' },
      ])
    )
    expect(perimetreEntries(entries).map((e) => e.id)).toEqual(['INV-001'])
  })

  it('retirer le marqueur d’une cellule l’en sort — c’est l’état intermédiaire qui laisse le job REDEVENIR VERT', () => {
    const avec = parseRegistry(registry([{ id: 'INV-001', ancre: `\`a.test.ts\` · ${marker}` }])).entries
    const sans = parseRegistry(registry([{ id: 'INV-001', ancre: '`a.test.ts` · ⚠ non falsifiable — voir deferred-work' }])).entries
    expect(perimetreEntries(avec)).toHaveLength(1)
    expect(perimetreEntries(sans)).toHaveLength(0)
  })
})

// ── Couverture (le vrai filet du finding 17) ─────────────────────────────────

describe('checkCoverage — chaque chemin d’ancre-test doit être muté par quelqu’un', () => {
  it('cellule MULTI-CHEMINS dont un chemin n’est l’expectRedIn d’aucune mutation ⇒ ÉCHEC', () => {
    const { entries } = parseRegistry(
      registry([{ id: 'INV-005', ancre: `\`src/a.test.ts\` · \`src/b.test.ts\` · ${marker}` }])
    )
    const errors = checkCoverage(entries, [mut('INV-005', 'src/a.test.ts')])
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain('src/b.test.ts')
    expect(errors[0]).toContain('jamais mutée')
  })

  it('les deux chemins couverts ⇒ aucune erreur', () => {
    const { entries } = parseRegistry(
      registry([{ id: 'INV-005', ancre: `\`src/a.test.ts\` · \`src/b.test.ts\` · ${marker}` }])
    )
    expect(checkCoverage(entries, [mut('INV-005', 'src/a.test.ts'), mut('INV-005', 'src/b.test.ts')])).toEqual([])
  })

  it('une mutation visant un invariant HORS périmètre est signalée (symétrie — oubli d’entretien)', () => {
    const { entries } = parseRegistry(registry([{ id: 'INV-001', ancre: `\`src/a.test.ts\` · ${marker}` }]))
    const errors = checkCoverage(entries, [mut('INV-001', 'src/a.test.ts'), mut('INV-099', 'src/a.test.ts')])
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain('INV-099')
  })

  it('la table MUTATIONS livrée couvre bien le registre réel du repo', async () => {
    const fs = await import('fs')
    const { entries } = parseRegistry(fs.readFileSync('docs/invariants/README.md', 'utf8'))
    expect(checkCoverage(entries, MUTATIONS)).toEqual([])
  })
})

// ── countOccurrences — « table périmée » ─────────────────────────────────────

describe('countOccurrences — un find à 0 ou ≥ 2 est une TABLE PÉRIMÉE, pas un verdict', () => {
  it('0 occurrence', () => {
    expect(countOccurrences('const a = 1', 'introuvable')).toBe(0)
  })

  it('2 occurrences (un replace ambigu passerait au vert sans rien avoir muté)', () => {
    expect(countOccurrences('x = 1\nx = 1', 'x = 1')).toBe(2)
  })

  it('1 occurrence exacte', () => {
    expect(countOccurrences('avant\nCIBLE\naprès', 'CIBLE')).toBe(1)
  })

  it('les 3 exit codes sont DISTINCTS (savoir laquelle des pannes on ignore)', () => {
    const codes = [EXIT.OK, EXIT.TAUTOLOGIQUE, EXIT.TABLE_PERIMEE, EXIT.COUVERTURE, EXIT.ARBRE_SALE]
    expect(new Set(codes).size).toBe(codes.length)
    expect(EXIT.TAUTOLOGIQUE).not.toBe(EXIT.TABLE_PERIMEE)
  })
})

// ── analyzeRun — LE test central ─────────────────────────────────────────────

describe('analyzeRun — vérifier un échec d’ASSERTION, jamais un simple exit ≠ 0', () => {
  const expectRedIn = 'src/lib/__tests__/a.test.ts'

  it('assertion en échec ⇒ MORDANTE', () => {
    const json = vitestJson({
      numFailedTests: 1,
      testResults: [
        {
          name: `/repo/${expectRedIn}`,
          status: 'failed',
          assertionResults: [{ status: 'failed', failureMessages: ['expected 2 to be 1'] }],
        },
      ],
    })
    expect(analyzeRun({ json, exitCode: 1, expectRedIn })).toEqual({ kind: 'assertion-failed', failed: 1 })
    expect(verdictFromAnalysis(analyzeRun({ json, exitCode: 1, expectRedIn })).verdict).toBe('mordante')
  })

  it('⚠️ ERREUR DE COMPILATION (suite failed, ZÉRO assertion) ⇒ table périmée, JAMAIS mordante', () => {
    const json = vitestJson({
      numTotalTests: 0,
      numFailedTests: 0,
      testResults: [
        { name: `/repo/${expectRedIn}`, status: 'failed', assertionResults: [], message: 'Transform failed: Unexpected "}"' },
      ],
    })
    const a = analyzeRun({ json, exitCode: 1, expectRedIn })
    expect(a.kind).toBe('compile-error')
    const v = verdictFromAnalysis(a)
    expect(v.verdict).toBe('table périmée')
    expect(v.verdict).not.toBe('mordante')
    expect(v.detail).toContain('Transform failed')
  })

  it('suite VERTE alors que l’invariant est violé ⇒ TAUTOLOGIQUE', () => {
    const a = analyzeRun({ json: vitestJson({ testResults: [{ name: `/repo/${expectRedIn}`, status: 'passed', assertionResults: [{ status: 'passed' }] }] }), exitCode: 0, expectRedIn })
    expect(a.kind).toBe('passed')
    expect(verdictFromAnalysis(a).verdict).toBe('tautologique')
  })

  it('⚠️ filtre SANS match (vitest sort en exit 0) ⇒ table périmée, jamais « mordante » ni « tautologique »', () => {
    const a = analyzeRun({ json: vitestJson({ testResults: [] }), exitCode: 0, expectRedIn })
    expect(a.kind).toBe('no-suite')
    expect(verdictFromAnalysis(a).verdict).toBe('table périmée')
  })

  it('filtre AMBIGU (≥ 2 suites) ⇒ table périmée', () => {
    const json = vitestJson({
      testResults: [
        { name: `/repo/${expectRedIn}`, status: 'passed', assertionResults: [{ status: 'passed' }] },
        { name: `/autre/${expectRedIn}`, status: 'passed', assertionResults: [{ status: 'passed' }] },
      ],
    })
    expect(analyzeRun({ json, exitCode: 0, expectRedIn }).kind).toBe('no-suite')
  })

  it('JSON illisible ⇒ table périmée (et non un verdict inventé)', () => {
    expect(analyzeRun({ json: null, exitCode: 1, expectRedIn }).kind).toBe('compile-error')
  })

  it('parseVitestJson tolère le bruit en amont, et rend null sur du non-JSON', () => {
    expect(parseVitestJson('warning: bla\n{"numTotalTests":3}\n')).toEqual({ numTotalTests: 3 })
    expect(parseVitestJson('pas de json ici')).toBeNull()
  })
})

// ── Persistance des verdicts ─────────────────────────────────────────────────

describe('formatVerdictLine — persistance datée (D5)', () => {
  it('rend une rangée à 4 colonnes', () => {
    expect(formatVerdictLine({ date: '2026-07-21', id: 'INV-001', why: 'repli ON', verdict: 'mordante' })).toBe(
      '| 2026-07-21 | INV-001 | repli ON | mordante |'
    )
  })

  it('⚠️ CAS HOSTILE — un champ contenant une ancre littérale est ASSAINI (docs/ est scanné)', () => {
    const hostile = formatVerdictLine({
      date: '2026-07-21',
      id: 'INV-001',
      why: `fichier ${anchor('INV-999')} bizarre`,
      verdict: 'mordante',
    })
    expect(/@invariant(?!-):\s*INV-\d{3}/.test(hostile)).toBe(false)
    expect(hostile).toContain('[at]invariant')
  })

  it('un `|` dans un champ ne casse pas la table', () => {
    const line = formatVerdictLine({ date: '2026-07-21', id: 'INV-001', why: 'a | b', verdict: 'mordante' })
    expect(line.split('|')).toHaveLength(6) // 4 cellules → 5 séparateurs + 1 vide de fin
  })
})

// ── D7 : les DEUX chemins d'acquittement du 3ᵉ gardien sont fermés ───────────

describe('D7 — le journal ne doit acquitter le rituel par AUCUN des deux chemins', () => {
  it('le journal vit HORS de docs/invariants/ (chemin n°1 : registryTouched)', () => {
    expect(JOURNAL_PATH.startsWith('docs/invariants/')).toBe(false)
    expect(JOURNAL_PATH).toBe('docs/invariants-metriques.md')
  })

  it('le journal ET les deux nouveaux scripts sont dans SELF_EXCLUDES (chemin n°2 : invCommentTouched)', () => {
    expect(SELF_EXCLUDES).toContain(JOURNAL_PATH)
    expect(SELF_EXCLUDES).toContain('scripts/inv-metrics.ts')
    expect(SELF_EXCLUDES).toContain('scripts/check-inv-mutation.ts')
    expect(isSelfExcluded(JOURNAL_PATH)).toBe(true)
  })

  it('⚠️ diff touchant le journal + une signature du lexique SANS acquittement ⇒ le 3ᵉ gardien BLOQUE', () => {
    // Le fichier applicatif ajoute une signature (`42P01`) ; le journal porte un ID d'invariant.
    // Si le journal acquittait (par l'un ou l'autre chemin), ce diff passerait en silence.
    const result = evaluateTriggers({
      addedByFile: [
        { path: 'src/lib/nouveau.ts', content: "const code = '42P01'\n", addedLines: [1] },
      ],
      registryTouched: false, // le journal n'est PAS sous docs/invariants/
      invCommentTouched: false, // et il est exclu du scan qui cherche /INV-\d{3}/
      invNoneReasons: { reasons: [], errors: [] },
    })
    expect(result.triggers.length).toBeGreaterThan(0)
    expect(result.errors.length).toBeGreaterThan(0)
  })

  it('contre-épreuve : si le journal acquittait, le MÊME diff passerait sans décision consciente', () => {
    const result = evaluateTriggers({
      addedByFile: [{ path: 'src/lib/nouveau.ts', content: "const code = '42P01'\n", addedLines: [1] }],
      registryTouched: true,
      invCommentTouched: false,
      invNoneReasons: { reasons: [], errors: [] },
    })
    expect(result.errors).toEqual([])
  })
})

// ── Régressions de la revue adversariale de 22-5 ─────────────────────────────

describe('régressions — revue adversariale', () => {
  it('⚠ le marqueur est borné : `@inv-mutation-pending` ne met PAS la ligne dans le périmètre', () => {
    // Un `includes` nu gardait dans le périmètre une cellule suffixée, sans mutation associée
    // ⇒ échec de couverture permanent, c'est-à-dire le décor que la sortie de périmètre évite.
    const suffixe = parseRegistry(registry([{ id: 'INV-001', ancre: `\`a.test.ts\` · ${marker}-pending` }])).entries
    expect(perimetreEntries(suffixe)).toHaveLength(0)
  })

  it('⚠ une sortie Vitest de FORME inattendue est un défaut de l’OUTIL, pas un verdict', () => {
    // Le cast `as VitestJson` ne valide rien : une suite sans `name` ni `assertionResults`
    // faisait lever un TypeError remontant hors de main() — exit 1, un code qui n'appartient à
    // AUCUN verdict et se confond avec « registre introuvable ».
    const expectRedIn = 'src/lib/__tests__/a.test.ts'
    const bancal = { testResults: [{ status: 'failed' }] } as never
    const a = analyzeRun({ json: bancal, exitCode: 1, expectRedIn })
    expect(a.kind).toBe('compile-error')
    expect(verdictFromAnalysis(a).verdict).toBe('table périmée')
  })

  it('⚠ chaque mutation de la table livrée a un `expectRedIn` DISTINCT de son fichier muté', () => {
    // Muter un fichier de test au lieu de son home rendrait le verdict tautologique par
    // construction : le test rougirait parce qu'on l'a réécrit, pas parce que l'ancre mord.
    for (const m of MUTATIONS) {
      expect(m.file).not.toBe(m.expectRedIn)
      expect(m.find).not.toBe(m.replace)
      expect(m.why.length).toBeGreaterThan(10)
    }
  })
})
