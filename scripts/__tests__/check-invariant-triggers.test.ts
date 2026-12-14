// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du gardien RITUEL — story 22-4 (Task 5).
 *
 * Fixtures 100 % EN MÉMOIRE : patch de diff, contenus de fichiers, messages de commit
 * et corps de PR sont INJECTÉS. Zéro `execSync`, zéro état git, zéro réseau.
 *
 * ⚠️ Les marqueurs (`inv-none:`, `@invariant:`, `INV-xxx`) sont construits PAR
 * CONCATÉNATION : écrits en toutes lettres, ils deviendraient de vraies ancres pour
 * `check-anchors.ts` (qui scanne `scripts/`) → référence morte fantôme → CI rouge sur
 * un repo sain. Le piège n°2 de 22-2 mord d'abord ses propres tests.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { SUCCESS_MESSAGE } from '../check-anchors'
import {
  LEXIQUE,
  TRIGGER_EXTENSIONS,
  DEGRADED_PREFIX_RITUEL,
  FAILURE_HEADER,
  INV_NONE_EXPECTED,
  INV_NONE_MISSING_REASON,
  parsePatchFiles,
  detectTriggers,
  identifierIsGate,
  stripComments,
  extractInvNone,
  extractReadmeLexiqueTokens,
  extractAdmissionBar,
  evaluateTriggers,
  formatFailure,
  isSelfExcluded,
  isOutOfRitualScope,
  type DiffedFile,
} from '../check-invariant-triggers'

// ── Helpers de fixture ───────────────────────────────────────────────────────

/** Marqueur d'acquittement, construit par concaténation (cf. en-tête). */
const invNone = (raison: string) => `inv-none${':'} ${raison}`

/** Fichier du diff : toutes les lignes du contenu sont réputées AJOUTÉES. */
function allAdded(p: string, content: string): DiffedFile {
  return { path: p, content, addedLines: content.split('\n').map((_, i) => i + 1) }
}

const NO_INV_NONE = { reasons: [], errors: [] }

function evaluate(over: Partial<Parameters<typeof evaluateTriggers>[0]> = {}) {
  return evaluateTriggers({
    addedByFile: [allAdded('src/lib/a.ts', 'export const q = x ?? true')],
    registryTouched: false,
    invCommentTouched: false,
    invNoneReasons: NO_INV_NONE,
    ...over,
  })
}

// ── Parsing du patch ─────────────────────────────────────────────────────────

describe('parsePatchFiles', () => {
  const PATCH = [
    'diff --git a/src/lib/a.ts b/src/lib/a.ts',
    '--- a/src/lib/a.ts',
    '+++ b/src/lib/a.ts',
    '@@ -10,3 +10,4 @@',
    ' const contexte = 1',
    '-const ancien = 2',
    '+const nouveau = 2',
    '+const encore = 3',
    'diff --git a/scripts/x.sql b/scripts/x.sql',
    '--- /dev/null',
    '+++ b/scripts/x.sql',
    '@@ -0,0 +1,1 @@',
    '+SELECT 1;',
  ].join('\n')

  it('numérote les lignes ajoutées dans la POST-image', () => {
    const files = parsePatchFiles(PATCH)
    expect(files.map((f) => f.path)).toEqual(['src/lib/a.ts', 'scripts/x.sql'])
    expect(files[0].addedLines).toEqual([11, 12])
    expect(files[0].addedText).toEqual(['const nouveau = 2', 'const encore = 3'])
  })

  it('conserve les lignes RETIRÉES dans touchedText (une suppression est un toucher)', () => {
    expect(parsePatchFiles(PATCH)[0].touchedText).toContain('const ancien = 2')
  })

  it('ignore un fichier supprimé (+++ /dev/null)', () => {
    const patch = [
      'diff --git a/src/lib/mort.ts b/src/lib/mort.ts',
      '--- a/src/lib/mort.ts',
      '+++ /dev/null',
      '@@ -1,1 +0,0 @@',
      '-const mort = 1',
    ].join('\n')
    expect(parsePatchFiles(patch)).toEqual([])
  })

  it('patch vide ⇒ aucun fichier', () => {
    expect(parsePatchFiles('')).toEqual([])
  })

  // ── Régression : le corps d'un hunk est piloté par ses COMPTEURS ────────────
  // Sans cela, une ligne ajoutée qui RESSEMBLE à un en-tête est lue comme un en-tête :
  // fichier fantôme + lignes suivantes du VRAI fichier perdues ou renumérotées, EN SILENCE.
  // C'est exactement le faux négatif muet que ce gardien est censé ne jamais produire.

  it("une ligne ajoutée commençant par « +++ » reste du CONTENU, pas un en-tête", () => {
    const patch = [
      'diff --git a/docs/x.md b/docs/x.md',
      '--- a/docs/x.md',
      '+++ b/docs/x.md',
      '@@ -1,1 +1,3 @@',
      ' contexte',
      '++++ b/faux-fichier.ts', // ligne ajoutée dont le texte commence par « +++ »
      "+const q = vm('x')", // ⚠️ la signature qui serait PERDUE
    ].join('\n')
    const files = parsePatchFiles(patch)
    expect(files.map((f) => f.path)).toEqual(['docs/x.md'])
    expect(files[0].addedLines).toEqual([2, 3])
    expect(files[0].addedText[1]).toBe("const q = vm('x')")
  })

  it("une ligne ajoutée commençant par « @@ » ne renumérote PAS le hunk", () => {
    const patch = [
      'diff --git a/docs/x.md b/docs/x.md',
      '--- a/docs/x.md',
      '+++ b/docs/x.md',
      '@@ -10,1 +10,3 @@',
      ' contexte',
      '+@@ -999,1 +999,1 @@', // fausse en-tête DANS le contenu ajouté
      '+ligne suivante',
    ].join('\n')
    expect(parsePatchFiles(patch)[0].addedLines).toEqual([11, 12])
  })

  it('hunk sans compteur explicite (@@ -0,0 +1 @@) ⇒ une seule ligne', () => {
    const patch = [
      'diff --git a/a.ts b/a.ts',
      '--- /dev/null',
      '+++ b/a.ts',
      '@@ -0,0 +1 @@',
      '+const a = 1',
    ].join('\n')
    expect(parsePatchFiles(patch)[0].addedLines).toEqual([1])
  })

  it('deux hunks successifs dans le même fichier sont numérotés indépendamment', () => {
    const patch = [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -1,1 +1,2 @@',
      ' un',
      '+deux',
      '@@ -50,1 +51,2 @@',
      ' cinquante',
      '+cinquante-et-un',
    ].join('\n')
    expect(parsePatchFiles(patch)[0].addedLines).toEqual([2, 52])
  })

  it('ignore les en-têtes de métadonnées (index, new file mode)', () => {
    const patch = [
      'diff --git a/a.ts b/a.ts',
      'new file mode 100644',
      'index 0000000..1111111',
      '--- /dev/null',
      '+++ b/a.ts',
      '@@ -0,0 +1,1 @@',
      '+const a = 1',
    ].join('\n')
    expect(parsePatchFiles(patch).map((f) => f.path)).toEqual(['a.ts'])
  })
})

// ── Détection : chemin REGEX ─────────────────────────────────────────────────

describe('detectTriggers — signatures regex', () => {
  const ids = (files: DiffedFile[]) => detectTriggers(files).map((t) => t.lexiqueId)

  it('détecte 42P01', () => {
    expect(ids([allAdded('src/a.ts', "if (e.code === '42P01') return null")])).toContain('42P01')
  })

  it('détecte vm( ancré sur une frontière de mot', () => {
    expect(ids([allAdded('src/a.ts', "await pool.query(`SELECT 1 FROM ${vm('x')}`)")])).toContain('vm')
  })

  it("ne confond PAS vm( avec un identifiant qui se termine par vm", () => {
    expect(ids([allAdded('src/a.ts', 'const y = buildvm(1)')])).not.toContain('vm')
  })

  it('détecte COALESCE(… cd_ref …) dans un fichier .sql (chemin regex)', () => {
    const t = detectTriggers([allAdded('scripts/x.sql', 'SELECT COALESCE(cd_ref_sp, cd_ref) AS c')])
    expect(t.map((x) => x.lexiqueId)).toEqual(['coalesce-cd-ref'])
  })

  it('AUCUNE signature AST-only n’est évaluée sur un fichier non-TS', () => {
    // `ts.createSourceFile` sur du SQL ne throw pas : il rend un AST absurde en
    // silence. Le routage par extension est ce qui empêche ce faux négatif MUET.
    const sql = 'SELECT COALESCE(cd_ref_sp, cd_ref) AS gate_x, y ?? true FROM t'
    const t = detectTriggers([allAdded('scripts/x.sql', sql)])
    expect(t.map((x) => x.lexiqueId).sort()).toEqual(['coalesce-cd-ref'])
  })

  it('détecte fail-open', () => {
    expect(ids([allAdded('src/a.ts', 'const mode = "fail-open"')])).toContain('fail-open')
  })
})

// ── Détection : le schéma DB en dur (22-7 AC1 — inversion de polarité) ───────

describe('detectTriggers — `web.` en dur (la signature qui manquait à f104bdc2)', () => {
  const ids = (files: DiffedFile[]) => detectTriggers(files).map((t) => t.lexiqueId)

  it('tire sur la forme EXACTE de la violation partie en prod (web.share_images)', () => {
    // f104bdc2 : `web.share_images` en dur 3×, upload de partage cassé sur tenant `mdv`,
    // CI verte. Avant 22-7 le lexique n'avait AUCUNE signature pour cette forme — il
    // bloquait ce commit par accident, sur un `} catch {` sans rapport.
    const src = [
      "await pool.query('INSERT INTO web.share_images (id) VALUES ($1)', [id])",
      "await pool.query('SELECT * FROM web.share_images WHERE id = $1', [id])",
      "await pool.query('DELETE FROM web.share_images WHERE id = $1', [id])",
    ].join('\n')
    const t = detectTriggers([allAdded('src/app/api/share/image/route.ts', src)])
    expect(t.filter((x) => x.lexiqueId === 'schema-dur')).toHaveLength(3)
  })

  it('nomme INV-003 dans son label (le rapport doit désigner l’invariant en jeu)', () => {
    const t = detectTriggers([allAdded('src/a.ts', "query('SELECT 1 FROM web.observatoire_commune')")])
    expect(t.find((x) => x.lexiqueId === 'schema-dur')?.label).toContain('INV-003')
  })

  it('tire aussi sur le schéma de l’AUTRE tenant (mdv. en dur casse les instances `web`)', () => {
    expect(ids([allAdded('src/a.ts', "query('SELECT 1 FROM mdv.observatoire_epci')")])).toContain(
      'schema-dur'
    )
  })

  it('NE tire PAS sur le fix : `${vm(…)}` ne contient aucun schéma en dur', () => {
    // Miroir de 3e22b614. La polarité est le point entier de l'AC1 : la signature doit
    // désigner la faute, pas la correction.
    const src = "await pool.query(`SELECT 1 FROM ${vm('share_images')}`)"
    expect(ids([allAdded('src/a.ts', src)])).not.toContain('schema-dur')
  })

  it('NE tire PAS sur une URL (https://web.dev/…) ni sur un accès de propriété', () => {
    const src = ['const u = "https://web.dev/x"', 'const v = cfg.web.host'].join('\n')
    expect(ids([allAdded('src/a.ts', src)])).not.toContain('schema-dur')
  })

  it('NE tire PAS sur un script SQL de création de VM (vm() y est INATTEIGNABLE)', () => {
    // MESURÉ : le premier rejeu 22-7 a produit 32 tirs `schema-dur`, dont **32 dans
    // `scripts/create_web_mv_*.sql` et 0 dans `src/`**. Ces scripts sont exécutés par
    // `psql`, pas par Node : ils ne PEUVENT PAS appeler `vm()` et portent un schéma en dur
    // par construction. Les faire tirer, c'est demander une décision consciente là où
    // aucune alternative n'existe — la définition même du cri au loup.
    const sql = 'CREATE MATERIALIZED VIEW web.observatoire_taxon_especes AS SELECT 1;'
    expect(ids([allAdded('scripts/create_web_mv_taxon_especes.sql', sql)])).not.toContain(
      'schema-dur'
    )
  })

  it('NE tire PAS sur `web.` en prose (le bruit que 22-7 retire par ailleurs)', () => {
    const src = 'Ne jamais hardcoder web.observatoire_commune : passer par vm().'
    expect(ids([allAdded('docs/exemple.md', src)])).not.toContain('schema-dur')
  })
})

// ── Détection : le piège `gate` (anti-faux-positif, non négociable) ──────────

describe('identifierIsGate — jamais en sous-chaîne', () => {
  it.each(['gate', 'gateTabs', 'gateOptions', 'gated', 'isGated', 'GATE_TABS'])('%s ⇒ gate', (n) => {
    expect(identifierIsGate(n)).toBe(true)
  })

  it.each(['aggregate', 'aggregates', 'mitigate', 'delegate', 'navigate', 'gateway'])(
    '%s ⇒ PAS gate',
    (n) => {
      expect(identifierIsGate(n)).toBe(false)
    }
  )
})

describe('detectTriggers — anti-faux-positif `gate` (Task 5, garde-fou de Task 2)', () => {
  it('une ligne parlant de VMs aggregates ne déclenche RIEN', () => {
    // Ce codebase parle sans arrêt de « VMs aggregates » : sans ce test, la première
    // PR touchant une VM bloquerait pour rien et le gardien serait désactivé.
    const src = [
      '// agrégats : mitigate le coût du scan',
      'const aggregate = aggregates.map((a) => a)',
      'const gateway = navigate(delegate(aggregate))',
    ].join('\n')
    expect(detectTriggers([allAdded('src/a.ts', src)])).toEqual([])
  })

  it('un identifiant gateTabs déclenche bien `gate`', () => {
    const t = detectTriggers([allAdded('src/a.ts', 'export function gateTabs(x) { return x }')])
    expect(t.map((x) => x.lexiqueId)).toContain('gate')
  })
})

// ── Détection : hors commentaire PAR DÉFAUT (22-7 AC2) ──────────────────────

describe('masquage des commentaires — opt-out par défaut (22-7 AC2)', () => {
  const ids = (p: string, src: string) => detectTriggers([allAdded(p, src)]).map((t) => t.lexiqueId)

  it('une ligne de commentaire contenant whitelist ne déclenche PAS', () => {
    // ⚠️ Le `-- whitelist SQL` de la fixture d'origine (22-4) a été déplacé dans le
    // fichier `.sql` ci-dessous : en TypeScript, `--` est un DÉCRÉMENT, pas un
    // commentaire. Le strip textuel le blanchissait par confusion de syntaxes ; l'AST,
    // lui, a raison de voir du code. Fixture corrigée, pas assertion affaiblie.
    const src = [
      '// la whitelist ALLOWED_API_KEYS échoue bruyamment',
      ' * et la whitelist PUBLIC_CONFIG_KEYS échoue en silence',
    ].join('\n')
    expect(detectTriggers([allAdded('src/a.ts', `/**\n${src}\n */`)])).toEqual([])
    expect(detectTriggers([allAdded('scripts/x.sql', '-- whitelist SQL')])).toEqual([])
  })

  it('une whitelist en CODE déclenche', () => {
    expect(ids('src/a.ts', 'const whitelist = new Set(["a"])')).toContain('whitelist')
  })

  it('TOUTE signature regex est désormais hors commentaire, pas seulement whitelist', () => {
    // Mesure 22-7 : 34 des 93 extraits du rejeu étaient de la prose ou du commentaire.
    // `9a6b6b92` bloquait sur `-- passe par vm() côté Node`, un commentaire SQL.
    const ts = ['// fallback 42P01 gracieux', '/* passe par vm() et fail-open */'].join('\n')
    expect(detectTriggers([allAdded('src/a.ts', ts)])).toEqual([])
    expect(detectTriggers([allAdded('scripts/x.sql', '-- passe par vm() côté Node')])).toEqual([])
  })

  it('un commentaire de FIN DE LIGNE ne masque que sa portion', () => {
    expect(ids('src/a.ts', 'const whitelist = 1 // 42P01')).toEqual(['whitelist'])
  })

  it('AST > textuel : un `//` dans un littéral chaîne ne blanchit PAS la ligne (.ts)', () => {
    // Fragilité connue du strip textuel (deferred-work §22-3), que l'AST supprime pour
    // les .ts/.tsx : ici la ligne est du CODE, elle doit déclencher.
    const src = `const sep = 'a//b'; const q = "SELECT 1 FROM web.share_images"`
    expect(ids('src/a.ts', src)).toContain('schema-dur')
  })

  it('markdown : la prose est masquée, le bloc de code ne l’est pas', () => {
    // Sonde = `42P01` et non `schema-dur` : cette dernière est bornée au code Node
    // (cf. son commentaire), un `.md` n'est donc jamais dans son périmètre.
    const md = [
      'La route retombe en live sur 42P01, sans jamais renvoyer 500.',
      '',
      '```ts',
      "if (e.code === '42P01') return null",
      '```',
    ].join('\n')
    const t = detectTriggers([allAdded('docs/x.md', md)])
    expect(t.map((x) => x.lexiqueId)).toEqual(['42P01'])
    expect(t[0].line).toBe(4)
  })

  it('yaml : un commentaire `#` ne déclenche pas', () => {
    expect(detectTriggers([allAdded('.github/workflows/x.yml', '# fallback 42P01')])).toEqual([])
  })

  it('stripComments neutralise un commentaire de fin de ligne', () => {
    expect(stripComments('const a = 1 // whitelist')).toBe('const a = 1 ')
  })

  it('stripComments ne coupe pas une URL', () => {
    expect(stripComments('const u = "https://x/whitelist"')).toBe('const u = "https://x/whitelist"')
  })
})

// ── Détection : chemin AST ───────────────────────────────────────────────────

describe('detectTriggers — signatures AST', () => {
  it('détecte `?? true` même coupé par un retour à la ligne', () => {
    const src = ['export const ok =', '  raw', '  ?? true']. join('\n')
    const t = detectTriggers([allAdded('src/a.ts', src)])
    expect(t.map((x) => x.lexiqueId)).toContain('nullish-bool')
  })

  it('ne déclenche pas sur `?? []` (défaut non booléen)', () => {
    const t = detectTriggers([allAdded('src/a.ts', 'export const l = raw ?? []')])
    expect(t.map((x) => x.lexiqueId)).not.toContain('nullish-bool')
  })

  it('détecte un catch qui RETOURNE un défaut', () => {
    const src = ['try {', '  f()', '} catch {', '  return true', '}'].join('\n')
    const t = detectTriggers([allAdded('src/a.ts', `function g() {\n${src}\n}`)])
    expect(t.map((x) => x.lexiqueId)).toContain('catch-defaut')
  })

  it('ne déclenche pas sur un catch qui RE-THROW', () => {
    const src = ['function g() {', 'try { f() } catch (e) { throw e }', '}'].join('\n')
    expect(detectTriggers([allAdded('src/a.ts', src)]).map((x) => x.lexiqueId)).not.toContain(
      'catch-defaut'
    )
  })

  it('ne retient que les nœuds dont la plage recoupe les lignes AJOUTÉES', () => {
    const content = ['export const a = raw ?? true', 'export const b = 2'].join('\n')
    // Seule la ligne 2 est ajoutée : le `?? true` de la ligne 1 est préexistant.
    const t = detectTriggers([{ path: 'src/a.ts', content, addedLines: [2] }])
    expect(t).toEqual([])
  })
})

// ── Auto-exclusion ───────────────────────────────────────────────────────────

describe('isSelfExcluded', () => {
  it('exclut le script lui-même (il DÉFINIT le lexique, il ne l’emploie pas)', () => {
    expect(isSelfExcluded('scripts/check-invariant-triggers.ts')).toBe(true)
  })

  it('exclut scripts/__tests__/ (fixtures citant le lexique)', () => {
    expect(isSelfExcluded('scripts/__tests__/check-invariant-triggers.test.ts')).toBe(true)
  })

  it("n'exclut pas un fichier applicatif", () => {
    expect(isSelfExcluded('src/lib/betaFeatures.ts')).toBe(false)
  })
})

describe('isOutOfRitualScope — tests applicatifs exclus (22-7 AC3)', () => {
  it('exclut src/**/__tests__/ à n’importe quelle profondeur', () => {
    // 27 des 93 extraits du rejeu 22-7 venaient de `__tests__/`, dont 12 du seul
    // `dbSchema.noHardcodedSchema.test.ts` — un fichier qui PARLE du lexique sans l'EMPLOYER.
    expect(isOutOfRitualScope('src/lib/__tests__/dbSchema.noHardcodedSchema.test.ts')).toBe(true)
    expect(isOutOfRitualScope('src/lib/fiches/__tests__/selectors.test.ts')).toBe(true)
  })

  it('conserve l’auto-exclusion de l’outillage', () => {
    expect(isOutOfRitualScope('scripts/check-invariant-triggers.ts')).toBe(true)
    expect(isOutOfRitualScope('scripts/__tests__/check-anchors.test.ts')).toBe(true)
  })

  it('n’exclut NI le code applicatif NI les E2E', () => {
    expect(isOutOfRitualScope('src/lib/betaFeatures.ts')).toBe(false)
    expect(isOutOfRitualScope('e2e/fiches-especes/espece.spec.ts')).toBe(false)
  })

  it('le motif est un SEGMENT de chemin, pas une sous-chaîne (revue 22-7)', () => {
    // ⚠️ La première écriture testait `reste.includes('__tests__/')` : elle excluait donc
    // aussi `src/lib/my__tests__/`, du VRAI code applicatif. Une exclusion trop large ne
    // fait jamais de bruit — elle fait taire le gardien là où il devait mordre.
    expect(isOutOfRitualScope('src/lib/my__tests__/a.ts')).toBe(false)
    expect(isOutOfRitualScope('src/x/__tests__deep/y.ts')).toBe(false)
    expect(isOutOfRitualScope('src/__tests__/a.ts')).toBe(true)
  })
})

// ── Correctifs issus de la revue adversariale 22-7 ───────────────────────────

describe('revue 22-7 — masquage et visée', () => {
  const ids = (p: string, src: string) => detectTriggers([allAdded(p, src)]).map((t) => t.lexiqueId)

  it('markdown : un commentaire À L’INTÉRIEUR d’une fence est masqué lui aussi', () => {
    // ⚠️ Dernier nid de bruit documentaire mesuré : les 2 seuls extraits `doc` restants du
    // rejeu 60-commits étaient deux lignes `#` du bloc ```bash « Commandes clés » de
    // la doc racine. Une fence n'est pas du code exécutable ligne à ligne : ses commentaires
    // sont de la prose comme le reste du fichier.
    const md = ['```bash', '# fallback gracieux si la VM est absente (mdv → 42P01)', '```'].join('\n')
    expect(detectTriggers([allAdded('docs/exemple.md', md)])).toEqual([])
  })

  it('markdown : le CODE d’une fence déclenche toujours', () => {
    const md = ['```ts', "if (e.code === '42P01') return null", '```'].join('\n')
    expect(ids('docs/x.md', md)).toEqual(['42P01'])
  })

  it('une signature AST vise la ligne de CODE, pas le commentaire interne', () => {
    // ⚠️ Mesuré sur `fa6afcbb` : un `catch-defaut` légitime était rapporté à la ligne
    // `// Story 14-11 (AC2) — module natif …`. L'auteur cherchait alors l'invariant à la
    // mauvaise ligne. La structure reste détectée ; c'est la VISÉE qui est corrigée.
    const src = ['try { f() } catch {', '  // repli documenté ailleurs', '  return null', '}'].join('\n')
    const t = detectTriggers([allAdded('src/a.ts', src)]).filter((x) => x.lexiqueId === 'catch-defaut')
    expect(t).toHaveLength(1)
    expect(t[0].line).toBe(1)
  })

  it('deux identifiants `gate` sur la même ligne ne produisent qu’un extrait', () => {
    const t = detectTriggers([allAdded('src/a.ts', 'import { gateTabs, gateOptions } from "./h"')])
    expect(t.filter((x) => x.lexiqueId === 'gate')).toHaveLength(1)
  })
})

// ── `inv-none: <raison>` ─────────────────────────────────────────────────────

describe('extractInvNone (convention 22-1 — la raison est OBLIGATOIRE)', () => {
  it('reconnaît un acquittement avec raison', () => {
    const r = extractInvNone(`fix: route\n\n${invNone('route de lecture, aucun tenant en jeu')}`)
    expect(r.reasons).toEqual(['route de lecture, aucun tenant en jeu'])
    expect(r.errors).toEqual([])
  })

  it('refuse un acquittement SANS raison, avec une erreur explicite', () => {
    const r = extractInvNone(`fix: route\n\n${invNone('')}`)
    expect(r.reasons).toEqual([])
    expect(r.errors).toEqual([INV_NONE_MISSING_REASON])
  })

  it('refuse un acquittement suivi de simples espaces', () => {
    expect(extractInvNone(`${invNone('')}   `).reasons).toEqual([])
  })

  it('ne reconnaît AUCUN skip global (AC2, régime commun)', () => {
    const r = extractInvNone('SKIP_INVARIANTS=1 [skip triggers] [skip invariants] --skip')
    expect(r.reasons).toEqual([])
    expect(r.errors).toEqual([])
  })
})

// ── La règle du rituel ───────────────────────────────────────────────────────

describe('evaluateTriggers — la règle du rituel (AC2)', () => {
  it('diff vide ⇒ exit 0 (le cas nominal : le linter est invisible 9 fois sur 10)', () => {
    const r = evaluate({ addedByFile: [] })
    expect(r.errors).toEqual([])
    expect(r.triggers).toEqual([])
    expect(r.releases).toEqual([])
  })

  it('aucune signature ajoutée ⇒ exit 0', () => {
    const r = evaluate({ addedByFile: [allAdded('src/a.ts', 'export const a = 1')] })
    expect(r.errors).toEqual([])
  })

  it('signature ajoutée, aucun acquittement ⇒ bloque', () => {
    const r = evaluate()
    expect(r.triggers).toHaveLength(1)
    expect(r.errors.length).toBeGreaterThan(0)
    expect(r.releases).toEqual([])
  })

  it('ligne de registre / docs/invariants touchée ⇒ libère, sans trace à porter', () => {
    const r = evaluate({ registryTouched: true })
    expect(r.errors).toEqual([])
    expect(r.releases).toEqual([])
  })

  it('commentaire INV- touché dans le diff ⇒ libère', () => {
    const r = evaluate({ invCommentTouched: true })
    expect(r.errors).toEqual([])
    expect(r.releases).toEqual([])
  })

  it('inv-none avec raison ⇒ libère ET laisse une trace rétro (cohérence 22-2 AC5)', () => {
    const r = evaluate({ invNoneReasons: { reasons: ['script CI, hors chemin tenant'], errors: [] } })
    expect(r.errors).toEqual([])
    expect(r.releases).toEqual([
      { marker: 'inv-none', detail: 'script CI, hors chemin tenant' },
    ])
  })

  it('inv-none SANS raison ⇒ ne libère pas, et l’erreur est explicite', () => {
    const r = evaluate({ invNoneReasons: { reasons: [], errors: [INV_NONE_MISSING_REASON] } })
    expect(r.errors).toContain(INV_NONE_MISSING_REASON)
    expect(r.releases).toEqual([])
  })

  it('AUCUN SKIP GLOBAL ne libère quoi que ce soit', () => {
    // Les skips passent par extractInvNone, qui n'en reconnaît aucun : le diff reste bloqué.
    const skips = extractInvNone('SKIP_INVARIANTS=1 [skip triggers] --skip')
    const r = evaluate({ invNoneReasons: skips })
    expect(r.errors.length).toBeGreaterThan(0)
    expect(r.releases).toEqual([])
  })

  it('un marqueur inv-none malformé ne bloque PAS un diff sans signature', () => {
    const r = evaluate({
      addedByFile: [],
      invNoneReasons: { reasons: [], errors: [INV_NONE_MISSING_REASON] },
    })
    expect(r.errors).toEqual([])
  })
})

// ── Message d'échec = la barre d'admission (AC5) ─────────────────────────────

describe('formatFailure (AC5 — la barre d’admission, pas un reproche)', () => {
  const bar = extractAdmissionBar(
    fs.readFileSync(path.resolve(__dirname, '../../docs/invariants/README.md'), 'utf8')
  )

  it('extrait la barre d’admission du README au runtime (source unique)', () => {
    expect(bar).toContain(
      'Un invariant entre au registre SSI sa violation casse un tenant payant EN SILENCE. Coût-du-mensonge, pas propreté.'
    )
    expect(bar).toContain('**Silence**')
    expect(bar).toContain('**Tenant payant**')
    expect(bar).toContain('**Coût-du-mensonge, pas propreté**')
  })

  it('porte l’en-tête de contrat verbatim et présente inv-none comme la réponse normale', () => {
    const msg = formatFailure(['src/a.ts:1 — signature'], bar)
    expect(msg.startsWith(FAILURE_HEADER)).toBe(true)
    expect(msg).toContain(INV_NONE_EXPECTED)
    expect(msg).toContain('**Silence**')
  })
})

// ── Mode dégradé ─────────────────────────────────────────────────────────────

describe('mode dégradé honnête', () => {
  it('ne réutilise JAMAIS le message de succès verbatim (source unique : check-anchors)', () => {
    expect(DEGRADED_PREFIX_RITUEL).not.toBe(SUCCESS_MESSAGE)
    expect(DEGRADED_PREFIX_RITUEL.includes(SUCCESS_MESSAGE)).toBe(false)
  })
})

// ── Contrat lexique ↔ README (le mensonge documentaire que 22-4 solde) ───────

describe('contrat LEXIQUE ↔ docs/invariants/README.md §Le rituel (rappel)', () => {
  const README = fs.readFileSync(
    path.resolve(__dirname, '../../docs/invariants/README.md'),
    'utf8'
  )

  it('extrait les tokens cités par le README (lecture au RUNTIME, pas une copie)', () => {
    const tokens = extractReadmeLexiqueTokens(README)
    expect(tokens.length).toBeGreaterThanOrEqual(8)
  })

  it('chaque token cité au README a une entrée dans LEXIQUE, et réciproquement', () => {
    // Sans ce test, la liste du README et le lexique réel divergent en silence — et
    // le README redevient un mensonge, cette fois VALIDÉ PAR UNE CI VERTE.
    const cites = extractReadmeLexiqueTokens(README).sort()
    const implementes = LEXIQUE.map((e) => e.readmeToken).sort()
    expect(implementes).toEqual(cites)
  })

  it('les IDs du lexique sont uniques', () => {
    expect(new Set(LEXIQUE.map((e) => e.id)).size).toBe(LEXIQUE.length)
  })

  it('extractReadmeLexiqueTokens gère backticks ET tokens en prose', () => {
    const fixture = [
      '### Le rituel (rappel)',
      '',
      'x scanne les diffs pour un **lexique du coût-du-mensonge** : `a`, `b(`, prose-token, etc.',
    ].join('\n')
    expect(extractReadmeLexiqueTokens(fixture)).toEqual(['a', 'b(', 'prose-token'])
  })
})

// ── Périmètre d'extensions ───────────────────────────────────────────────────

describe('TRIGGER_EXTENSIONS', () => {
  it('couvre le TS, le SQL et le Markdown', () => {
    for (const ext of ['.ts', '.tsx', '.sql', '.md', '.yml']) {
      expect(TRIGGER_EXTENSIONS).toContain(ext)
    }
  })
})
