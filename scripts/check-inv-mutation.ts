// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * COUCHE ADVERSE — story 22-5 (Epic 22), décision 7 : la défense anti-ancre-tautologique.
 *
 * Le problème que ce script existe pour attraper : une **ancre-test tautologique** — un test
 * qui rougit si on le casse, mais qui n'a jamais pu rougir sur une VRAIE violation de son
 * invariant. C'est le mensonge le plus confortable du dispositif, puisqu'il est *couvert par
 * une CI verte*. `check-anchors.ts` vérifie que l'ancre RÉSOUT ; lui seul vérifie qu'elle MORD.
 *
 * ⚠️ LA CLASSE DE FAUTE EST AVÉRÉE TROIS FOIS, SUR LES GRAINES ELLES-MÊMES (story 22-3) :
 *   · la moitié « attribution de statut » d'INV-004 n'avait AUCUNE assertion — trouvée *par
 *     mutation*, pas par un humain (Completion Note 6) ;
 *   · le 2ᵉ `it` d'INV-005 était tautologique (finding 12) ;
 *   · l'ancre d'INV-002 pointait le mauvais `describe`, insensible à sa propre mutation (14).
 *
 * ⚠️ INV-001 ET INV-002 N'ONT JAMAIS ÉTÉ MUTÉS — écartés en 22-3 au motif « déjà non
 * triviaux », c'est-à-dire le raisonnement exactement réfuté pour 004 et 005. Le premier run
 * est la première mesure. **Un rouge inattendu ne doit pas être « réparé »** : la bonne réponse
 * est d'AJOUTER l'assertion manquante, jamais de toucher aux existantes.
 *
 * RÉGIME : hors merge-path. Jamais un required check. Programmé (`inv-mutation.yml` :
 * hebdomadaire + `push` sur `main`), asynchrone. Il **mute de vrais fichiers `src/`** puis les
 * restaure — d'où le refus de tourner sur un arbre sale.
 *
 * Usage : npx tsx scripts/check-inv-mutation.ts [--dry-run]
 */
import { execFileSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { parseRegistry, type RegistryEntry } from './check-anchors'
import {
  JOURNAL_PATH,
  appendToSection,
  sanitizeJournalField,
  sectionExists,
} from './check-doc-drift'

const REPO_ROOT = path.resolve(__dirname, '..')
const REGISTRY_PATH = 'docs/invariants/README.md'

/** Section append-only du journal où sont PERSISTÉS les verdicts (D5). */
export const JOURNAL_VERDICTS_HEADING = 'Verdicts de mutation'

/**
 * Marqueur de PÉRIMÈTRE DE MUTATION, posé sur la cellule *Ancre-test* du registre.
 *
 * ⚠️ Il définit le périmètre de mutation, **PAS** la population « graine » : le mini-runbook §6
 * autorise ce marqueur sur un futur invariant du même calibre. `graines` reste donc lu à sa source
 * (la ligne `GRAINES:` du journal, via `parseGraines`), jamais dérivé de ce marqueur — sinon la
 * population des graines serait faussée. (Le sous-compteur « nés du rituel » qui l'exploitait a été
 * abandonné en story 22-8 ; `graines` demeure une grandeur observable affichée par `inv-metrics.ts`.)
 *
 * ⚠️ Il ne matche PAS `ANCHOR_RE` (`@invariant(?!-):`) : l'écrire en clair ici est sans danger
 * pour `check-anchors.ts`, qui scanne pourtant `scripts/`.
 */
export const MUTATION_MARKER = '@inv-mutation'

// ── La table des mutations ───────────────────────────────────────────────────

export interface Mutation {
  /** Invariant visé. */
  id: string
  /** Fichier repo-relatif à muter (le HOME de l'invariant, pas son test). */
  file: string
  /** Chaîne à remplacer — DOIT avoir EXACTEMENT 1 occurrence (sinon « table périmée »). */
  find: string
  /** Remplacement : il doit VIOLER l'invariant, pas juste casser la syntaxe. */
  replace: string
  /** Ce que la mutation simule, en une phrase — imprimé dans le verdict. */
  why: string
  /**
   * ⚠️ **LE DISCRIMINANT.** Une mutation ↔ UNE ancre-test.
   *
   * Mapper une mutation sur *toutes* les ancres-tests de son INV déclarerait INV-002 et INV-005
   * tautologiques À TORT : muter `gateOptions` ne rougit que `shareExportHelpers.test.ts`
   * (jamais `shareConfig.test.ts`), et muter `getExpectedVms` ne rougit que `health.test.ts`
   * (jamais `coldVmFirst.test.ts`). Ce sont deux moitiés distinctes du même invariant.
   */
  expectRedIn: string
}

/**
 * 8 mutations pour 5 invariants.
 *
 * ⚠️ ÉCART ASSUMÉ vs la table de 7 de la story : l'ancre-test d'INV-005 cite **deux** chemins
 * (`coldVmFirst.test.ts` ET `health.test.ts`), et le contrôle de couverture ci-dessous exige que
 * *chaque* chemin soit l'`expectRedIn` d'au moins une mutation. À 7, le contrôle échouait dès le
 * premier run — un rouge permanent dès le jour 1, c'est-à-dire du décor. La règle de couverture
 * l'emporte sur le décompte : elle est la porteuse (finding 17), le décompte est descriptif.
 * `005b` reste strictement DANS le périmètre `@inv-mutation` (INV-005 est marqué).
 */
export const MUTATIONS: Mutation[] = [
  {
    id: 'INV-001',
    file: 'src/lib/betaFeatures.ts',
    find: `    // Pool down, 42P01 (table admin absente), timeout… → OFF partout, jamais un throw.
    return { ...DEFAULT_BETA_FEATURES }`,
    replace: `    return { pdf: true, fiche_synthese: true, presentation: true }`,
    why: 'le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers',
    expectRedIn: 'src/lib/__tests__/betaFeatures.test.ts',
  },
  {
    id: 'INV-002',
    file: 'src/utils/shareExportHelpers.ts',
    find: `  for (const o of SHARE_OPTION_IDS) {`,
    replace: `  for (const o of ids) {`,
    why: 'gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat)',
    expectRedIn: 'src/utils/__tests__/shareExportHelpers.test.ts',
  },
  {
    id: 'INV-002',
    file: 'src/lib/shareConfig.ts',
    find: `  if (surface === 'territoire' && isCompleteLegacyShareMenu(raw.share_menu)) {`,
    replace: `  if (isCompleteLegacyShareMenu(raw.share_menu)) {`,
    why: 'le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues',
    expectRedIn: 'src/lib/__tests__/shareConfig.test.ts',
  },
  {
    id: 'INV-003',
    file: 'src/lib/dbSchema.ts',
    find: `export function vm(name: string): string {`,
    replace: `const __MUTATION_22_5 = 'SELECT 1 FROM web.observatoire_commune'
export function vm(name: string): string {`,
    why: 'un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv',
    expectRedIn: 'src/lib/__tests__/dbSchema.noHardcodedSchema.test.ts',
  },
  {
    id: 'INV-004',
    file: 'src/lib/fiches/selectors.ts',
    find: `    addEspece(especes, r)`,
    replace: `    especes.add(r.cd_ref)`,
    why: 'le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux',
    expectRedIn: 'src/lib/fiches/__tests__/selectors.test.ts',
  },
  {
    // [backlog-comptage-especes-rangs-supra] La TROISIÈME moitié d'INV-004 : `undefined`
    // (feed sans la colonne) et `null` (pas une espèce) ne sont pas interchangeables.
    id: 'INV-004',
    file: 'src/lib/especeComptable.ts',
    find: `  return cdRefSp === undefined ? cdRef : cdRefSp`,
    replace: `  return cdRefSp ?? cdRef`,
    why: 'la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit',
    expectRedIn: 'src/lib/__tests__/especeComptable.test.ts',
  },
  {
    // Versant ARBRE DU VIVANT — la même faute par l'autre chemin (`value` de feuille).
    id: 'INV-004',
    file: 'src/lib/especes/buildTaxoTree.ts',
    find: `    const cdRefSp = cleEspece(Number(cdRef), sp.cdRefSp)
    if (cdRefSp === null) return`,
    replace: `    const cdRefSp = sp.cdRefSp ?? Number(cdRef)`,
    why: 'un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI',
    expectRedIn: 'src/lib/especes/__tests__/arbreSansNoeudAutoReferent.test.ts',
  },
  {
    // [S4/T1] `statutsFromRows` a remplacé son `new Set(filtered.map((r) => r.cd_ref))`
    // par une `Map` (`cdRefSpParCdRef`) qui transporte aussi `cd_ref_sp` (cf. commentaire
    // S4/T1 au-dessus de la boucle). L'entrée précédente ciblait une string disparue du
    // fichier ⇒ « table périmée » (exit 3) 5 lundis d'affilée (2026-08-07 → 2026-08-31).
    // Nouvelle cible : la clé du `.set()` est ce qui porte la garantie « attribution sur
    // cd_ref, jamais cd_ref_sp » — la faire replier sur `cd_ref_sp ?? cd_ref` est le même
    // mutant que l'ancien, sur la nouvelle forme du code.
    id: 'INV-004',
    file: 'src/lib/fiches/selectors.ts',
    find: `    if (!cdRefSpParCdRef.has(r.cd_ref)) cdRefSpParCdRef.set(r.cd_ref, r.cd_ref_sp)`,
    replace: `    if (!cdRefSpParCdRef.has(r.cd_ref_sp ?? r.cd_ref)) cdRefSpParCdRef.set(r.cd_ref_sp ?? r.cd_ref, r.cd_ref_sp)`,
    why: 'l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent',
    expectRedIn: 'src/lib/fiches/__tests__/selectors.test.ts',
  },
  {
    id: 'INV-005',
    file: 'src/app/api/health/route.ts',
    // ⚠️ MUTER `getExpectedVms`, PAS `checkVm`. La mutation de 22-3 portait sur `checkVm` — un
    // site NON ancré — et y injectait un `web.` en dur : une violation d'INV-003 déguisée en
    // test d'INV-005. `getExpectedVms` est le site qui PORTE l'ancre.
    find: `  return parsed.length > 0 ? new Set(parsed) : new Set(TERRITOIRE_ORDER as VmKey[])`,
    replace: `  return new Set([...TERRITOIRE_ORDER, 'taxon_rangs'] as VmKey[])`,
    why: 'une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s',
    expectRedIn: 'src/app/api/__tests__/health.test.ts',
  },
  {
    id: 'INV-005',
    file: 'src/lib/fiches/coldVmFirst.ts',
    find: `    if (!code || !PG_UNDEFINED.has(code)) throw error`,
    replace: `    if (!code) throw error`,
    why: 'le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence',
    expectRedIn: 'src/lib/fiches/__tests__/coldVmFirst.test.ts',
  },
]

// ── Verdicts ─────────────────────────────────────────────────────────────────

/**
 * TROIS verdicts, TROIS régimes distincts. Les confondre revient à ne pas savoir laquelle des
 * pannes on ignore :
 *   · `mordante`      — l'ancre-test a rougi sur une ASSERTION : elle mord. Rien à faire.
 *   · `tautologique`  — verdict SUR L'INVARIANT : le test n'a pas bougé, l'ancre ne prouve rien.
 *   · `table périmée` — verdict SUR L'OUTIL : la mutation ne s'applique plus (`find` à 0 ou ≥ 2
 *                       occurrences, fichier de test absent, TypeScript invalide produit). Ce
 *                       n'est PAS un jugement sur l'invariant, et le prendre pour tel ferait
 *                       tomber un invariant sain.
 */
export type Verdict = 'mordante' | 'tautologique' | 'table périmée'

/** Exit codes DISTINCTS — un seul code pour trois pannes serait un quatrième mensonge. */
export const EXIT = {
  OK: 0,
  TAUTOLOGIQUE: 2,
  TABLE_PERIMEE: 3,
  COUVERTURE: 4,
  ARBRE_SALE: 5,
} as const

export interface MutationVerdict {
  mutation: Mutation
  verdict: Verdict
  /** Diagnostic humain (pourquoi ce verdict). */
  detail: string
}

// ── Contrôle de couverture (le vrai filet du finding 17) ─────────────────────

/** Entrées du registre DANS le périmètre de mutation (cellule *Ancre-test* marquée). */
export function perimetreEntries(entries: RegistryEntry[]): RegistryEntry[] {
  // ⚠️ Frontière de token, pas un `includes` nu : une cellule annotée `@inv-mutation-pending`
  // (ou toute variante suffixée) serait restée DANS le périmètre tout en n'ayant plus de
  // mutation associée ⇒ échec de couverture permanent, c'est-à-dire le décor que la procédure
  // de sortie du périmètre existe précisément pour éviter.
  const borne = new RegExp(`${MUTATION_MARKER}(?![\\w-])`)
  return entries.filter((e) => borne.test(e.ancreTest.raw))
}

/**
 * Vérifie que CHAQUE chemin de chaque cellule *Ancre-test* marquée est l'`expectRedIn` d'au
 * moins une mutation.
 *
 * ⚠️ `CellRef.paths` sert à ÇA — au contrôle de couverture — et **pas** à construire la liste
 * d'exécution. Sans ce contrôle, ajouter un 2ᵉ fichier d'ancre-test au registre créerait une
 * moitié d'invariant jamais mutée, en silence : exactement la Completion Note 6 de 22-3, mais
 * cette fois sur un dispositif censé l'attraper.
 */
export function checkCoverage(entries: RegistryEntry[], mutations: Mutation[]): string[] {
  const covered = new Set(mutations.map((m) => m.expectRedIn))
  const errors: string[] = []
  for (const e of perimetreEntries(entries)) {
    if (e.ancreTest.pending) continue
    if (!e.ancreTest.paths.length) {
      errors.push(`${e.id} : cellule Ancre-test marquée ${MUTATION_MARKER} mais illisible → « ${e.ancreTest.raw} ».`)
      continue
    }
    for (const p of e.ancreTest.paths) {
      if (!covered.has(p)) {
        errors.push(`${e.id} : ancre-test « ${p} » n'est l'expectRedIn d'AUCUNE mutation (moitié jamais mutée).`)
      }
    }
  }
  // Symétrie : une mutation qui viserait un invariant sorti du périmètre est un oubli d'entretien.
  const inPerimetre = new Set(perimetreEntries(entries).map((e) => e.id))
  for (const m of mutations) {
    if (!inPerimetre.has(m.id)) {
      errors.push(`Mutation « ${m.why} » vise ${m.id}, hors du périmètre ${MUTATION_MARKER} du registre.`)
    }
  }
  return errors
}

// ── Analyse du run Vitest ────────────────────────────────────────────────────

export interface VitestSuite {
  name: string
  status: string
  message?: string
  assertionResults: Array<{ status: string; failureMessages?: string[] }>
}

export interface VitestJson {
  numTotalTests?: number
  numFailedTests?: number
  testResults?: VitestSuite[]
}

/** Extrait l'objet JSON du reporter, tolérant au bruit (warnings Node en amont). */
export function parseVitestJson(raw: string): VitestJson | null {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    return JSON.parse(raw.slice(start, end + 1)) as VitestJson
  } catch {
    return null
  }
}

export type RunAnalysis =
  | { kind: 'assertion-failed'; failed: number }
  | { kind: 'passed' }
  | { kind: 'no-suite'; detail: string }
  | { kind: 'compile-error'; detail: string }

/**
 * ⚠️ LE PIRE MODE DE PANNE DE TOUT CE SCRIPT.
 *
 * Un `find`/`replace` TEXTUEL peut produire du TypeScript invalide. Vitest rougit alors sur une
 * **erreur de compilation**, pas sur une assertion — et un script naïf qui se contenterait de
 * `exit ≠ 0` conclurait « le test rougit, donc l'ancre mord ». Il **validerait la tautologie
 * qu'il cherchait à débusquer** : c'est pire que ne rien vérifier, ça produit une PREUVE FAUSSE.
 * D'où : on exige un `assertionResult` en `failed` DANS le fichier attendu.
 *
 * ⚠️ Même famille : `vitest run <filtre-sans-match>` sort en **exit 0** (mesuré). Le contrôle
 * « exactement 1 fichier » ne peut donc PAS se déduire d'un code de sortie — il est fait en
 * amont sur les chemins du registre, et ici sur le nombre de suites remontées.
 */
export function analyzeRun(input: {
  json: VitestJson | null
  exitCode: number
  expectRedIn: string
}): RunAnalysis {
  const { json, exitCode, expectRedIn } = input
  if (!json) {
    return { kind: 'compile-error', detail: `sortie JSON de Vitest illisible (exit ${exitCode})` }
  }

  // ⚠️ Le cast `as VitestJson` de `parseVitestJson` ne VALIDE rien. Une suite sans `name` ou
  // sans `assertionResults` (import en erreur, reporter d'une autre version de Vitest) faisait
  // lever un TypeError qui remontait hors de `main()` : exit 1 — un code qui n'appartient à
  // AUCUN des verdicts, et qui se confond avec « registre introuvable ». Une forme inattendue
  // est un défaut de l'OUTIL : « table périmée », comme `json === null`.
  const suitesBrutes = json.testResults ?? []
  if (!Array.isArray(suitesBrutes) || suitesBrutes.some((s) => typeof s?.name !== 'string' || !Array.isArray(s?.assertionResults))) {
    return { kind: 'compile-error', detail: `sortie JSON de Vitest de forme inattendue (exit ${exitCode})` }
  }

  const suites = suitesBrutes.filter((s) => s.name.replace(/\\/g, '/').endsWith(expectRedIn))
  if (suites.length === 0) {
    return { kind: 'no-suite', detail: `aucune suite ne correspond à ${expectRedIn} (filtre sans match)` }
  }
  if (suites.length > 1) {
    return { kind: 'no-suite', detail: `${suites.length} suites correspondent à ${expectRedIn} (filtre ambigu)` }
  }

  const suite = suites[0]
  const failedAssertions = suite.assertionResults.filter((a) => a.status === 'failed').length
  if (failedAssertions > 0) return { kind: 'assertion-failed', failed: failedAssertions }

  // Suite en échec SANS aucune assertion échouée ⇒ ce n'est pas le test qui a parlé,
  // c'est le compilateur. Ne JAMAIS lire ça comme « l'ancre mord ».
  if (suite.status === 'failed' || suite.assertionResults.length === 0) {
    return {
      kind: 'compile-error',
      detail: (suite.message ?? '').split('\n')[0] || 'échec de suite sans assertion échouée (erreur de compilation ?)',
    }
  }
  return { kind: 'passed' }
}

/** Traduit une analyse en verdict. Fonction PURE. */
export function verdictFromAnalysis(a: RunAnalysis): { verdict: Verdict; detail: string } {
  switch (a.kind) {
    case 'assertion-failed':
      return { verdict: 'mordante', detail: `${a.failed} assertion(s) en échec` }
    case 'passed':
      return { verdict: 'tautologique', detail: 'la suite reste VERTE alors que l’invariant est violé' }
    case 'no-suite':
      return { verdict: 'table périmée', detail: a.detail }
    case 'compile-error':
      return { verdict: 'table périmée', detail: `échec NON assertionnel : ${a.detail}` }
  }
}

/** Occurrences EXACTES d'une sous-chaîne. 0 ou ≥ 2 ⇒ « table périmée ». */
export function countOccurrences(source: string, needle: string): number {
  if (!needle) return 0
  let count = 0
  let i = source.indexOf(needle)
  while (i !== -1) {
    count++
    i = source.indexOf(needle, i + needle.length)
  }
  return count
}

/** Rangée de la table « Verdicts de mutation ». Fonction PURE. */
export function formatVerdictLine(input: { date: string; id: string; why: string; verdict: Verdict }): string {
  const cell = (v: string) => sanitizeJournalField(v) || '—'
  return `| ${cell(input.date)} | ${cell(input.id)} | ${cell(input.why)} | ${cell(input.verdict)} |`
}

// ── Exécution ────────────────────────────────────────────────────────────────

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

function runVitest(expectRedIn: string): { json: VitestJson | null; exitCode: number } {
  const outFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'inv-mutation-')), 'vitest.json')
  let exitCode = 0
  try {
    execFileSync('npx', ['vitest', 'run', expectRedIn, '--reporter=json', `--outputFile=${outFile}`], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: 'pipe',
      env: { ...process.env, CI: 'true' },
      maxBuffer: 64 * 1024 * 1024,
    })
  } catch (e) {
    exitCode = (e as { status?: number }).status ?? 1
  }
  const raw = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : ''
  return { json: parseVitestJson(raw), exitCode }
}

/**
 * Applique UNE mutation, lance sa seule ancre-test, RESTAURE, et rend un verdict.
 *
 * ⚠️ La restauration se fait DEPUIS LA MÉMOIRE, jamais par `git checkout` / `git restore` :
 * 22-3 a effacé de cette façon une ancre `@invariant` non commitée. Un outil qui répare en
 * écrasant l'arbre de travail est un outil qui détruit du travail non sauvegardé.
 */
function runMutation(m: Mutation, restore: Map<string, string>): MutationVerdict {
  const abs = path.join(REPO_ROOT, m.file)
  if (!fs.existsSync(abs)) {
    return { mutation: m, verdict: 'table périmée', detail: `fichier à muter absent : ${m.file}` }
  }
  if (!fs.existsSync(path.join(REPO_ROOT, m.expectRedIn))) {
    return { mutation: m, verdict: 'table périmée', detail: `ancre-test absente : ${m.expectRedIn}` }
  }

  const original = fs.readFileSync(abs, 'utf8')
  const n = countOccurrences(original, m.find)
  if (n !== 1) {
    // Un `replace` sans effet passerait au VERT sans avoir rien muté : c'est le faux
    // « mordante » le plus facile à produire, et il est muet.
    return { mutation: m, verdict: 'table périmée', detail: `« find » a ${n} occurrence(s) dans ${m.file} (1 attendue)` }
  }

  restore.set(abs, original)
  try {
    fs.writeFileSync(abs, original.replace(m.find, m.replace), 'utf8')
    const { json, exitCode } = runVitest(m.expectRedIn)
    return { mutation: m, ...verdictFromAnalysis(analyzeRun({ json, exitCode, expectRedIn: m.expectRedIn })) }
  } finally {
    fs.writeFileSync(abs, original, 'utf8')
    restore.delete(abs)
  }
}

/** Persiste les verdicts DATÉS au journal (D5) — sans ça, `falsifiables` mesure une déclaration. */
function persistVerdicts(verdicts: MutationVerdict[]): void {
  const journalAbs = path.join(REPO_ROOT, JOURNAL_PATH)
  const warn = (why: string) =>
    console.error(`⚠ verdicts NON persistés (${why}) — « falsifiables » restera « non mesuré » : ${JOURNAL_PATH}`)

  if (!fs.existsSync(journalAbs)) return warn('journal introuvable')
  let source = fs.readFileSync(journalAbs, 'utf8')
  if (!sectionExists(source, JOURNAL_VERDICTS_HEADING)) return warn(`section « ${JOURNAL_VERDICTS_HEADING} » absente`)

  const date = new Date().toISOString().slice(0, 10)
  // ⚠️ **Le journal est append-only, pas append-blind.** Sans ce filtre, chaque exécution
  // rejouée le MÊME jour redoublait ses propres verdicts : le 2026-08-05 en portait trois
  // exemplaires identiques, le 2026-07-27 deux (mesuré en revue adverse le 2026-08-05).
  // Or c'est ce fichier qui « fait foi » pour les métriques d'invariants (`docs/invariants/README.md`)
  // et pour l'indicateur « falsifiables » : un journal qui compte deux fois ses propres
  // verdicts ne mesure plus rien, et il grossit sans borne. Le ré-exécuter reste idempotent —
  // c'est la propriété qu'on attend d'un générateur, pas un cas particulier.
  let ecrits = 0
  for (const v of verdicts) {
    const ligne = formatVerdictLine({ date, id: v.mutation.id, why: v.mutation.why, verdict: v.verdict })
    if (source.includes(ligne.trim())) continue
    source = appendToSection(source, JOURNAL_VERDICTS_HEADING, ligne)
    ecrits++
  }
  fs.writeFileSync(journalAbs, source, 'utf8')
  const dejaLa = verdicts.length - ecrits
  console.log(
    `↳ ${ecrits} verdict(s) persisté(s) dans ${JOURNAL_PATH}` +
      (dejaLa > 0 ? ` (${dejaLa} déjà journalisé(s) aujourd’hui — non redoublé(s)).` : '.')
  )
}

function main(): void {
  const dryRun = process.argv.includes('--dry-run')

  // ⚠️ Refus sur arbre sale : ce script ÉCRIT dans src/. Si un crash échappe au `finally`,
  // la seule façon de distinguer « ma modification » de « la sienne » est qu'il n'y en ait
  // pas eu au départ. Aucune valve `--allow-dirty` ne doit jamais être ajoutée.
  //
  // ⚠️ Réouverture 22-5 (F12b) : borné aux SEULS fichiers que ce script mute, et sauté en
  // `--dry-run` (qui n'écrit rien). Avant : `git status --porcelain` nu refusait de tourner
  // dès qu'un fichier NON SUIVI et SANS RAPPORT traînait (`.env.local.bak` oublié) — même en
  // dry-run —, désarmant le second rideau à vie. La garde ne doit protéger que ce qu'elle mute.
  if (!dryRun) {
    const mutatedFiles = [...new Set(MUTATIONS.map((m) => m.file))]
    const porcelain = git(['status', '--porcelain', '--', ...mutatedFiles]).trim()
    if (porcelain) {
      console.error('✖ Un fichier MUTÉ par ce script est déjà modifié — refus de muter. Commiter ou remiser :')
      console.error(porcelain.split('\n').map((l) => `  ${l}`).join('\n'))
      process.exit(EXIT.ARBRE_SALE)
    }
  }

  const registryAbs = path.join(REPO_ROOT, REGISTRY_PATH)
  if (!fs.existsSync(registryAbs)) {
    console.error(`✖ Registre introuvable : ${REGISTRY_PATH}`)
    process.exit(1)
  }
  const { entries } = parseRegistry(fs.readFileSync(registryAbs, 'utf8'))
  const perimetre = perimetreEntries(entries)

  console.log(
    `Périmètre de mutation : ${perimetre.length} invariant(s) marqué(s) ${MUTATION_MARKER} ` +
      `sur ${entries.length} au registre · ${MUTATIONS.length} mutation(s).`
  )
  console.log(
    '⚠️ Ce que ce job NE prouve PAS : que les énoncés sont vrais. Il prouve seulement que ' +
      'chaque ancre-test RÉAGIT à une violation simulée de son invariant.'
  )

  const coverage = checkCoverage(entries, MUTATIONS)
  if (coverage.length) {
    console.error('✖ COUVERTURE — une ancre-test du périmètre n’est mutée par personne :')
    for (const e of coverage) console.error(`  · ${e}`)
    process.exit(EXIT.COUVERTURE)
  }

  const inPerimetre = new Set(perimetre.map((e) => e.id))
  const planned = MUTATIONS.filter((m) => inPerimetre.has(m.id))
  if (dryRun) {
    for (const m of planned) console.log(`  · ${m.id} — ${m.file} → ${m.expectRedIn}`)
    process.exit(EXIT.OK)
  }

  // Filet de sécurité hors `finally` : un SIGINT ne doit pas laisser `src/` muté.
  const restore = new Map<string, string>()
  const rescue = (signal: string) => {
    for (const [abs, content] of restore) fs.writeFileSync(abs, content, 'utf8')
    console.error(`\n⚠ ${signal} — ${restore.size} fichier(s) restauré(s) depuis la mémoire.`)
    process.exit(EXIT.TABLE_PERIMEE)
  }
  process.on('SIGINT', () => rescue('SIGINT'))
  process.on('SIGTERM', () => rescue('SIGTERM'))

  const verdicts: MutationVerdict[] = []
  try {
    for (const m of planned) {
      const v = runMutation(m, restore)
      verdicts.push(v)
      const icon = v.verdict === 'mordante' ? '✔' : v.verdict === 'tautologique' ? '✖' : '⚠'
      console.log(`${icon} ${m.id}  ${v.verdict.toUpperCase()}  — ${m.why}\n      ${v.detail}  [${m.expectRedIn}]`)
    }
  } finally {
    for (const [abs, content] of restore) fs.writeFileSync(abs, content, 'utf8')
  }

  persistVerdicts(verdicts)

  const tautologiques = verdicts.filter((v) => v.verdict === 'tautologique')
  const perimees = verdicts.filter((v) => v.verdict === 'table périmée')

  if (tautologiques.length) {
    console.error(
      `\n✖ ${tautologiques.length} ancre(s)-test TAUTOLOGIQUE(S) — elles ne prouvent rien.\n` +
        `  ⚠️ NE PAS « réparer » le test existant : AJOUTER l'assertion manquante (leçon 22-3).\n` +
        `  Pour laisser le job redevenir vert SANS que le mensonge disparaisse : annoter la cellule\n` +
        `  Ancre-test (« ⚠ non falsifiable — voir deferred-work »), RETIRER son ${MUTATION_MARKER}\n` +
        `  (elle sort du périmètre), et ouvrir un item dans deferred-work.md. Le rapport la comptera\n` +
        `  alors en NON-falsifiable. Sans cet état intermédiaire, ce job rougit chaque lundi sans\n` +
        `  date de fin — c'est-à-dire qu'il devient du décor.`
    )
    process.exit(EXIT.TAUTOLOGIQUE)
  }
  if (perimees.length) {
    console.error(
      `\n⚠ ${perimees.length} mutation(s) en TABLE PÉRIMÉE — défaut d'entretien de l'OUTIL, ` +
        `aucun verdict sur les invariants concernés. Mettre MUTATIONS à jour.`
    )
    process.exit(EXIT.TABLE_PERIMEE)
  }

  console.log(`\n${verdicts.length} ancre(s)-test MORDANTE(S). Aucune tautologie détectée sur ce run.`)
}

// Garde d'entrée directe : `main()` ne tourne que sous
// `npx tsx scripts/check-inv-mutation.ts`, jamais à l'import (tests, inv-metrics.ts).
if (process.argv[1] && /check-inv-mutation\.ts$/.test(process.argv[1])) main()
