// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du gardien LIBÉRABLE — story 22-2 (Task 7).
 *
 * Fixtures 100 % EN MÉMOIRE : la liste des fichiers du diff, les messages de commit
 * et le contenu de DRIFT-BUDGET sont INJECTÉS. Zéro `execSync`, zéro état git.
 * `now` est injecté : sinon le test du TTL pourrirait tout seul dans 90 jours.
 */
import { describe, it, expect } from 'vitest'
import { SUCCESS_MESSAGE } from '../check-anchors'
import {
  resolveDiffBase,
  parseBaseArg,
  parseRegistryDiffIds,
  extractValveIds,
  parseDriftBudget,
  evaluateDrift,
  formatTraceRetro,
  DEGRADED_PREFIX,
  EXPIRING_SOON_DAYS,
  JOURNAL_BLOCAGES_HEADING,
  JOURNAL_PATH,
  TTL_DAYS,
  allowDeadline,
  appendToSection,
  classifyAllows,
  formatBlocageLine,
  sanitizeJournalField,
  sectionExists,
} from '../check-doc-drift'

// ── Fixtures ─────────────────────────────────────────────────────────────────

const REGISTRY_WITH_001 = [
  '## Registre (table plate)',
  '',
  '| ID | Énoncé canonique | Home (point-of-bite) | Ancre-test |',
  '|---|---|---|---|',
  '| INV-001 | Énoncé | `src/lib/a.ts` | ⟶ à créer |',
  '',
  '## Mini-runbook',
].join('\n')

const EMPTY_REGISTRY = [
  '## Registre (table plate)',
  '',
  '| ID | Énoncé canonique | Home (point-of-bite) | Ancre-test |',
  '|---|---|---|---|',
  '<!-- Registre vide -->',
  '',
  '## Mini-runbook',
].join('\n')

/**
 * ⚠️ Marqueur construit PAR CONCATÉNATION : une ancre écrite en toutes lettres dans
 * ce fichier serait lue par le scanner (qui inclut `scripts/`) comme une VRAIE ancre
 * → référence morte fantôme. Le piège n°2 mord d'abord ses propres tests.
 */
const anchor = (id: string) => `@invariant${':'}${id}`

const ANCHORED_FILE = {
  path: 'src/lib/a.ts',
  content: `// INV-001\n// ${anchor('INV-001')}\nexport const a = 1`,
}

const NOW = new Date('2026-07-21T00:00:00Z')

function budget(n: number, ...lines: string[]): string {
  return ['# en-tête', `BUDGET: ${n}`, ...lines].join('\n')
}

function evaluate(over: Partial<Parameters<typeof evaluateDrift>[0]> = {}) {
  return evaluateDrift({
    registrySource: REGISTRY_WITH_001,
    changedFiles: [ANCHORED_FILE],
    registryDiffIds: new Set<string>(),
    valveIds: new Set<string>(),
    driftBudgetSource: budget(0),
    now: NOW,
    ...over,
  })
}

// ── Résolution de la base de diff ────────────────────────────────────────────

describe('resolveDiffBase', () => {
  it('privilégie --base', () => {
    expect(resolveDiffBase({ argBase: 'abc123', env: { GITHUB_BASE_REF: 'main' } }).base).toBe('abc123')
  })

  it('retombe sur GITHUB_BASE_REF (contexte PR)', () => {
    const r = resolveDiffBase({ env: { GITHUB_BASE_REF: 'main' } })
    expect(r.base).toBe('origin/main')
    expect(r.source).toBe('GITHUB_BASE_REF')
  })

  it('retombe sur origin/main en dernier recours', () => {
    expect(resolveDiffBase({ env: {} }).base).toBe('origin/main')
  })
})

describe('parseRegistryDiffIds', () => {
  it('extrait les IDs des lignes AJOUTÉES ou RETIRÉES du registre', () => {
    const patch = [
      'diff --git a/docs/invariants/README.md b/docs/invariants/README.md',
      '--- a/docs/invariants/README.md',
      '+++ b/docs/invariants/README.md',
      '@@ -88,3 +88,4 @@',
      ' | INV-005 | inchangé | x | y |',
      '-| INV-001 | ancien | x | y |',
      '+| INV-001 | nouveau | x | y |',
    ].join('\n')
    const ids = parseRegistryDiffIds(patch)
    expect(ids.has('INV-001')).toBe(true)
    expect(ids.has('INV-005')).toBe(false) // ligne de CONTEXTE : pas une modification
  })

  it('patch vide ⇒ aucun ID', () => {
    expect(parseRegistryDiffIds('').size).toBe(0)
  })

  it('§4.1 F16 — une ligne ± HORS table (prose du Mini-runbook) ne libère RIEN', () => {
    // Avant fix : tout `INV-\d{3}` sur une ligne ± comptait — corriger une typo au
    // §Mini-runbook libérait les 4 homes d'INV-002 sans valve ni trace rétro.
    const patch = [
      '+++ b/docs/invariants/README.md',
      '+2. **Choisir l’ID.** Prochain INV-002 libre, monotone. Jamais recyclé.',
      '-2. **Choisir l’ID.** Prochain INV-002 libre, monotone. Jamai recyclé.',
    ].join('\n')
    expect(parseRegistryDiffIds(patch).size).toBe(0)
  })

  it('§4.1 F16 — seul l’ID de la 1ʳᵉ COLONNE compte, pas un ID cité dans l’énoncé', () => {
    const patch = '+| INV-001 | Énoncé qui cite INV-005 (contraste) | `src/a.ts` | `src/a.test.ts` |'
    const ids = parseRegistryDiffIds(patch)
    expect(ids.has('INV-001')).toBe(true)
    expect(ids.has('INV-005')).toBe(false)
  })
})

describe('§4.1 — parseBaseArg (--base sans valeur ne retombe plus en silence)', () => {
  it('--base avec valeur ⇒ la valeur', () => {
    expect(parseBaseArg(['tsx', 'check-doc-drift.ts', '--base', 'origin/main'])).toEqual({ argBase: 'origin/main' })
  })

  it('--base absent ⇒ pas de base d’argument (repli env/défaut légitime)', () => {
    expect(parseBaseArg(['tsx', 'check-doc-drift.ts'])).toEqual({})
  })

  it('--base SANS valeur ⇒ erreur BRUYANTE (avant fix : repli silencieux sur un AUTRE diff)', () => {
    expect(parseBaseArg(['tsx', 'check-doc-drift.ts', '--base']).error).toBeTruthy()
  })

  it('--base suivi d’un autre flag ⇒ erreur aussi', () => {
    expect(parseBaseArg(['tsx', 'check-doc-drift.ts', '--base', '--verbose']).error).toBeTruthy()
  })
})

describe('extractValveIds (AC2 — aucun skip global)', () => {
  it('reconnaît une valve qui CITE son ID', () => {
    expect(extractValveIds('fix: refacto\n\n@invariant-unchanged:INV-001')).toEqual(['INV-001'])
  })

  it('ne reconnaît PAS une valve sans ID', () => {
    expect(extractValveIds('@invariant-unchanged')).toEqual([])
  })

  it('ne reconnaît AUCUN skip global', () => {
    expect(extractValveIds('SKIP_INVARIANTS=1 [skip invariants] --skip')).toEqual([])
  })
})

// ── DRIFT-BUDGET ─────────────────────────────────────────────────────────────

describe('parseDriftBudget', () => {
  it('lit BUDGET et ignore commentaires et lignes vides', () => {
    const r = parseDriftBudget(budget(0))
    expect(r.budget).toBe(0)
    expect(r.allows).toEqual([])
    expect(r.errors).toEqual([])
  })

  it('parse une ligne bien formée', () => {
    const r = parseDriftBudget(budget(1, 'drift-allow: INV-001 — refacto en cours — 2026-07-01'))
    expect(r.errors).toEqual([])
    expect(r.allows[0]).toMatchObject({ id: 'INV-001', raison: 'refacto en cours', date: '2026-07-01' })
  })

  it('bloque une ligne mal formée (champs manquants)', () => {
    expect(parseDriftBudget(budget(1, 'drift-allow: INV-001')).errors.length).toBeGreaterThan(0)
  })

  it('bloque une raison vide', () => {
    expect(
      parseDriftBudget(budget(1, 'drift-allow: INV-001 —  — 2026-07-01')).errors.join('\n')
    ).toMatch(/raison/i)
  })

  it('bloque une date non ISO', () => {
    expect(
      parseDriftBudget(budget(1, 'drift-allow: INV-001 — raison — 01/07/2026')).errors.join('\n')
    ).toMatch(/date/i)
  })

  it('bloque une ligne inconnue (ni commentaire, ni BUDGET, ni drift-allow)', () => {
    expect(parseDriftBudget(budget(0, 'bidule: truc')).errors.length).toBeGreaterThan(0)
  })

  it('§4.1 — BUDGET: dupliqué ⇒ bloque (avant fix : le dernier gagnait, en silence)', () => {
    const r = parseDriftBudget(['# en-tête', 'BUDGET: 0', 'BUDGET: 5'].join('\n'))
    expect(r.errors.join('\n')).toMatch(/dupliqu/i)
  })

  it('§4.1 — tiret cadratin DANS la raison : la valve reste lisible (join du milieu)', () => {
    // Avant fix : split('—') strict ⇒ 4 morceaux ⇒ « format attendu » sur une ligne
    // dont les trois champs sont pourtant tous présents et lisibles.
    const r = parseDriftBudget(budget(1, 'drift-allow: INV-001 — refacto — voir ADR-3 — 2026-07-01'))
    expect(r.errors).toEqual([])
    expect(r.allows[0]).toMatchObject({ id: 'INV-001', raison: 'refacto — voir ADR-3', date: '2026-07-01' })
  })
})

// ── La libération par registre ou valve ─────────────────────────────────────

/**
 * ⚠️ NON-RÉGRESSION DE LA LIBÉRATION PAR REGISTRE OU VALVE, c'est aussi l'AC3 de la story 22-4.
 *
 * 22-4 recopie verbatim des ACs d'un épic rédigé AVANT le découpage : son AC3 (« tout diff
 * touchant un fichier ancré doit mettre à jour la ligne de registre ou porter
 * @invariant-unchanged:ID ») décrit ce que `evaluateDrift` fait DÉJÀ depuis 22-2. La lire
 * comme une commande d'implémentation aurait produit une SECONDE copie du mécanisme, dans un
 * second script, avec ses propres bugs — et les deux auraient divergé au premier changement
 * de format. Ces deux cas sont donc le solde de l'AC3 : une PREUVE, pas du code neuf.
 */
describe('evaluateDrift — régime bloquant libérable (libération par registre ou valve · AC3 de 22-4)', () => {
  it('[22-4 AC3] fichier ancré touché, registre non modifié, aucune valve ⇒ bloque', () => {
    const r = evaluate()
    expect(r.errors.join('\n')).toMatch(/INV-001/)
    expect(r.releases).toEqual([])
  })

  it('ligne de registre mise à jour dans le diff ⇒ passe, sans libération à tracer', () => {
    const r = evaluate({ registryDiffIds: new Set(['INV-001']) })
    expect(r.errors).toEqual([])
    expect(r.releases).toEqual([])
  })

  it('[22-4 AC3] valve @invariant-unchanged:ID ⇒ libère ET laisse une trace rétro (AC5)', () => {
    const r = evaluate({ valveIds: new Set(['INV-001']) })
    expect(r.errors).toEqual([])
    expect(r.releases).toHaveLength(1)
    expect(r.releases[0]).toMatchObject({ marker: '@invariant-unchanged', id: 'INV-001' })
  })

  it('une valve citant un AUTRE ID ne libère pas', () => {
    expect(evaluate({ valveIds: new Set(['INV-002']) }).errors.length).toBeGreaterThan(0)
  })

  it('registre vide / aucun fichier ancré touché ⇒ silence', () => {
    const r = evaluate({
      registrySource: EMPTY_REGISTRY,
      changedFiles: [{ path: 'src/lib/b.ts', content: 'export const b = 2' }],
    })
    expect(r.errors).toEqual([])
    expect(r.releases).toEqual([])
  })

  it('ignore les fichiers hors périmètre (le registre lui-même)', () => {
    const r = evaluate({
      changedFiles: [{ path: 'docs/invariants/README.md', content: `\`${anchor('INV-001')}\` exemple` }],
    })
    expect(r.errors).toEqual([])
  })

  it('§4.1 — un fichier ancré HORS de SCAN_ROOTS ne déclenche pas le drift (même surface que le hard block)', () => {
    // Divergence avant fix : le drift travaillait sur les chemins du diff SANS filtre de
    // racine — il exigeait au registre une ancre que check-anchors ne verrait jamais.
    // La surface est FROZEN : les deux gardiens doivent voir exactement la même.
    const r = evaluate({
      changedFiles: [{ path: 'netlify.toml', content: `# ${anchor('INV-001')}` }],
    })
    expect(r.errors).toEqual([])
  })
})

describe('evaluateDrift — drift-allow (budget + TTL)', () => {
  it('ligne valide DANS le budget ⇒ libère et trace', () => {
    const r = evaluate({
      driftBudgetSource: budget(1, 'drift-allow: INV-001 — refacto — 2026-07-01'),
    })
    expect(r.errors).toEqual([])
    expect(r.releases[0]).toMatchObject({ marker: 'drift-allow', id: 'INV-001' })
  })

  it('budget DÉPASSÉ ⇒ bloque (BUDGET: 0 + une ligne)', () => {
    const r = evaluate({
      driftBudgetSource: budget(0, 'drift-allow: INV-001 — refacto — 2026-07-01'),
    })
    expect(r.errors.join('\n')).toMatch(/budget/i)
  })

  it('TTL — J+89 passe encore', () => {
    const r = evaluate({
      driftBudgetSource: budget(1, 'drift-allow: INV-001 — refacto — 2026-04-23'),
      now: new Date('2026-07-21T00:00:00Z'), // 2026-04-23 + 89 j exactement
    })
    expect(r.errors).toEqual([])
  })

  it('TTL — J+90 EXACT passe encore (la règle est « au-delà de DATE + 90 j », borne incluse)', () => {
    // ⚠️ Borne exacte, jamais couverte avant la réouverture §4.1 : l'ancien test
    // « J+89 » testait en réalité J+88 et les deux bornes J+90/J+91 étaient libres.
    const r = evaluate({
      driftBudgetSource: budget(1, 'drift-allow: INV-001 — refacto — 2026-04-22'),
      now: new Date('2026-07-21T00:00:00Z'), // échéance = 2026-04-22 + 90 j = maintenant pile
    })
    expect(r.errors).toEqual([])
  })

  it('TTL — J+91 rougit, quel que soit le budget', () => {
    const r = evaluate({
      driftBudgetSource: budget(99, 'drift-allow: INV-001 — refacto — 2026-04-21'),
      now: new Date('2026-07-21T00:00:00Z'), // 2026-04-21 + 90 j = 2026-07-20 < maintenant
    })
    expect(r.errors.join('\n')).toMatch(/TTL|expir/i)
  })

  it('§4.1 F17 — date FUTURE ⇒ bloque (« — 2099-01-01 » serait active 26 000 jours)', () => {
    // Le TTL borne la fin de vie, pas le début : sans borne supérieure, antidater
    // dans le futur contourne le mécanisme entier. Une dérive s'horodate au jour
    // où elle est constatée, jamais en avance.
    const r = evaluate({
      driftBudgetSource: budget(1, 'drift-allow: INV-001 — flemme — 2099-01-01'),
    })
    expect(r.errors.join('\n')).toMatch(/futur/i)
    expect(r.releases).toEqual([]) // et elle ne libère RIEN
  })

  it('§4.1 F17 — datée du JOUR MÊME : valide (le cas nominal d’écriture)', () => {
    const r = evaluate({
      driftBudgetSource: budget(1, 'drift-allow: INV-001 — refacto — 2026-07-21'),
      now: new Date('2026-07-21T14:30:00Z'), // plus tard le même jour
    })
    expect(r.errors).toEqual([])
  })

  it('le budget compte les LIGNES actives, pas les IDs distincts', () => {
    // Deux lignes pour le MÊME ID consomment deux unités : sinon on empilerait
    // des dérives gratuitement en recyclant un ID, et le budget cesserait de freiner.
    const r = evaluate({
      driftBudgetSource: budget(
        1,
        'drift-allow: INV-001 — refacto A — 2026-07-01',
        'drift-allow: INV-001 — refacto B — 2026-07-02'
      ),
    })
    expect(r.errors.join('\n')).toMatch(/2 dérive\(s\) active\(s\) pour un budget de 1/)
  })

  it('une ligne EXPIRÉE ne consomme plus le budget', () => {
    const r = evaluate({
      driftBudgetSource: budget(0, 'drift-allow: INV-001 — refacto — 2026-01-01'),
      now: new Date('2026-07-21T00:00:00Z'),
    })
    expect(r.errors.join('\n')).toMatch(/expir/i)
    expect(r.errors.join('\n')).not.toMatch(/budget de 0/)
  })

  it('ID inconnu du registre ⇒ bloque', () => {
    const r = evaluate({
      driftBudgetSource: budget(1, 'drift-allow: INV-777 — raison — 2026-07-01'),
      valveIds: new Set(['INV-001']), // isole l'erreur au seul drift-allow
    })
    expect(r.errors.join('\n')).toMatch(/INV-777/)
  })
})

// ── Trace rétro & mode dégradé ───────────────────────────────────────────────

describe('formatTraceRetro (AC5)', () => {
  it("s'imprime même quand le run est vert", () => {
    const r = evaluate({ valveIds: new Set(['INV-001']) })
    const trace = formatTraceRetro(r.releases)
    expect(trace).toMatch(/TRACE RÉTRO/)
    expect(trace).toMatch(/INV-001/)
  })

  it('aucune libération ⇒ aucun bloc', () => {
    expect(formatTraceRetro([])).toBe('')
  })

  it('trace un `inv-none` SANS ID sans imprimer « undefined » (extension 22-4)', () => {
    // `inv-none` déclare qu'AUCUN invariant n'est en jeu : lui inventer un ID de
    // remplissage rendrait la trace rétro mensongère — et 22-5 la LIT.
    expect(formatTraceRetro([{ marker: 'inv-none', detail: 'script CI, hors chemin tenant' }])).toBe(
      ['── TRACE RÉTRO ──', '  · inv-none  script CI, hors chemin tenant', '─────────────────'].join('\n')
    )
  })
})

describe('mode dégradé honnête (AC3)', () => {
  it('ne réutilise JAMAIS le message de succès verbatim', () => {
    // Le vert dégradé ne doit pas se déguiser en vert plein : même faute logique
    // que « CI verte = docs vrais ».
    expect(DEGRADED_PREFIX).not.toBe(SUCCESS_MESSAGE)
    expect(DEGRADED_PREFIX.includes(SUCCESS_MESSAGE)).toBe(false)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
//  Extensions de la story 22-5 (D2/D6) — typage des erreurs, classifyAllows,
//  et enregistrement des blocages.
// ─────────────────────────────────────────────────────────────────────────────

describe('22-5 D6 — typage des erreurs par RÉGIME', () => {
  it('⚠️ le contrat 22-2 est intact : `errors` reste la projection texte, même ordre', () => {
    const r = evaluate()
    expect(r.errors).toEqual(r.typedErrors.map((e) => e.message))
  })

  it('dérive réelle ⇒ kind « drift », avec l’ID et le chemin (matière de la ligne de blocage)', () => {
    const r = evaluate()
    expect(r.typedErrors).toHaveLength(1)
    expect(r.typedErrors[0]).toMatchObject({ kind: 'drift', id: 'INV-001', path: 'src/lib/a.ts' })
  })

  it('⚠️ un TTL périmé n’est PAS une dérive : sans ce typage, il compterait comme un mensonge attrapé', () => {
    const r = evaluate({
      changedFiles: [],
      driftBudgetSource: budget(1, 'drift-allow: INV-001 — raison — 2026-01-01'),
    })
    expect(r.typedErrors.map((e) => e.kind)).toContain('ttl')
    expect(r.typedErrors.some((e) => e.kind === 'drift')).toBe(false)
  })

  it('budget dépassé ⇒ kind « budget », jamais « drift »', () => {
    const r = evaluate({
      changedFiles: [],
      driftBudgetSource: budget(0, 'drift-allow: INV-001 — raison — 2026-07-20'),
    })
    expect(r.typedErrors.map((e) => e.kind)).toContain('budget')
    expect(r.typedErrors.some((e) => e.kind === 'drift')).toBe(false)
  })

  it('syntaxe cassée et ID inconnu ⇒ kind « syntax » (une valve illisible ne libère rien)', () => {
    const r = evaluate({
      changedFiles: [],
      driftBudgetSource: budget(1, 'drift-allow: INV-999 — raison — 2026-07-20', 'ligne bizarre'),
    })
    expect(r.typedErrors.every((e) => e.kind === 'syntax')).toBe(true)
  })

  it('l’ORDRE des messages suit le fichier, pas le régime (un humain corrige de haut en bas)', () => {
    const r = evaluate({
      changedFiles: [],
      driftBudgetSource: budget(5, 'drift-allow: INV-999 — inconnu — 2026-07-20', 'drift-allow: INV-001 — vieux — 2026-01-01'),
    })
    expect(r.typedErrors.map((e) => e.kind)).toEqual(['syntax', 'ttl'])
  })
})

describe('22-5 D6 — classifyAllows (fonction pure extraite d’evaluateDrift)', () => {
  const allow = (date: string, line = 1) => ({ id: 'INV-001', raison: 'r', date, line })

  it(`EXPIRING_SOON_DAYS est DÉRIVÉ de TTL_DAYS (${TTL_DAYS} / 6), pas une constante magique`, () => {
    expect(EXPIRING_SOON_DAYS).toBe(Math.round(TTL_DAYS / 6))
  })

  it('allowDeadline = date + TTL_DAYS', () => {
    expect(allowDeadline(allow('2026-04-25')).toISOString().slice(0, 10)).toBe('2026-07-24')
  })

  it('sépare actives / expirées', () => {
    const c = classifyAllows({ allows: [allow('2026-07-20', 1), allow('2026-01-01', 2)], now: NOW })
    expect(c.active.map((a) => a.line)).toEqual([1])
    expect(c.expired.map((a) => a.line)).toEqual([2])
  })

  it('expiringSoon ⊆ active, et seulement dans la fenêtre', () => {
    const c = classifyAllows({ allows: [allow('2026-04-25', 1), allow('2026-07-20', 2)], now: NOW })
    expect(c.expiringSoon.map((a) => a.line)).toEqual([1])
    expect(c.active).toHaveLength(2)
  })

  it('la classification donne le MÊME verdict TTL qu’evaluateDrift (une seule vérité sur l’échéance)', () => {
    const src = budget(5, 'drift-allow: INV-001 — raison — 2026-01-01')
    const viaEvaluate = evaluate({ changedFiles: [], driftBudgetSource: src }).typedErrors.some((e) => e.kind === 'ttl')
    const viaClassify = classifyAllows({ allows: parseDriftBudget(src).allows, now: NOW }).expired.length > 0
    expect(viaEvaluate).toBe(viaClassify)
  })
})

describe('22-5 D2 — formatBlocageLine et l’écriture au journal', () => {
  const base = { date: '2026-07-21', provenance: 'ci' as const, sha: 'abc1234', files: ['src/a.ts'], ids: ['INV-001'], kind: 'drift' as const }

  it('rend une rangée à 6 colonnes', () => {
    expect(formatBlocageLine(base)).toBe('| 2026-07-21 | ci | abc1234 | src/a.ts | INV-001 | drift |')
  })

  it('la provenance est portée : une ligne « local » n’est PAS une preuve par log CI', () => {
    expect(formatBlocageLine({ ...base, provenance: 'local' })).toContain('| local |')
  })

  it('un champ vide devient « — », jamais une cellule fantôme', () => {
    expect(formatBlocageLine({ ...base, files: [], ids: [] })).toContain('| — | — |')
  })

  it('⚠️ CAS HOSTILE — un chemin contenant une ancre littérale est assaini (docs/ est scanné)', () => {
    const line = formatBlocageLine({ ...base, files: [`src/${anchor('INV-042')}.ts`] })
    expect(/@invariant(?!-):\s*INV-\d{3}/.test(line)).toBe(false)
    expect(line).toContain('[at]invariant')
  })

  it('sanitizeJournalField écrase pipes et sauts de ligne', () => {
    expect(sanitizeJournalField('a|b\nc')).toBe('a¦b c')
  })

  it('le journal vit HORS de docs/invariants/ (D7 — sinon il acquitterait le 3ᵉ gardien)', () => {
    expect(JOURNAL_PATH.startsWith('docs/invariants/')).toBe(false)
  })

  it('appendToSection insère en FIN de section, avant le titre suivant', () => {
    const src = ['## Blocages enregistrés', '', '| a |', '|---|', '| x |', '', '## Verdicts de mutation', '', '| v |'].join('\n')
    const out = appendToSection(src, JOURNAL_BLOCAGES_HEADING, '| NOUVEAU |')
    expect(out.split('\n').indexOf('| NOUVEAU |')).toBe(5)
    expect(out.indexOf('| NOUVEAU |')).toBeLessThan(out.indexOf('## Verdicts'))
  })

  it('⚠ RÉGRESSION — la rangée est collée à la TABLE, pas après la règle horizontale `---`', () => {
    // Les sections du journal réel se terminent par un `---`, qui n'est pas une ligne vide :
    // reculer sur les seules lignes vides plaçait la rangée SOUS le trait, donc hors table —
    // rendue en texte brut sur le seul document lu 15 min par trimestre. La fixture d'origine
    // n'avait pas de `---` : le test passait au vert sur un cas qui n'existe pas.
    const src = [
      '## Blocages enregistrés',
      '',
      '| Date |',
      '|---|',
      '| 2026-07-01 |',
      '',
      '---',
      '',
      '## Verdicts de mutation',
    ].join('\n')
    const lines = appendToSection(src, JOURNAL_BLOCAGES_HEADING, '| NOUVEAU |').split('\n')
    expect(lines.indexOf('| NOUVEAU |')).toBe(lines.indexOf('| 2026-07-01 |') + 1)
    expect(lines.indexOf('| NOUVEAU |')).toBeLessThan(lines.indexOf('---'))
  })

  it('section absente ⇒ source inchangée, et sectionExists le dit (échec bruyant côté appelant)', () => {
    expect(appendToSection('# rien', JOURNAL_BLOCAGES_HEADING, '| x |')).toBe('# rien')
    expect(sectionExists('# rien', JOURNAL_BLOCAGES_HEADING)).toBe(false)
    expect(sectionExists('## Blocages enregistrés\n', JOURNAL_BLOCAGES_HEADING)).toBe(true)
  })
})
