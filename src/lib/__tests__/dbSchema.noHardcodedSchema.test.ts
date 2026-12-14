// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * ANCRE-TEST @invariant:INV-003 · @inv-mutation
 *
 * Garde le multi-tenant : **aucune table applicative qualifiée en dur** (`web.observatoire_*`,
 * `web.admin_config`, …) dans `src/`. Tout passe par `vm(name)` (`src/lib/dbSchema.ts`), qui
 * préfixe avec `DB_SCHEMA`.
 *
 * Pourquoi un test de scan plutôt qu'un test unitaire : la violation est **silencieuse**. Sur
 * une instance `web` (`DB_SCHEMA=web`) un hardcode `web.observatoire_commune` fonctionne parfaitement — le
 * SQL est valide, aucun test ne rougit, aucune erreur runtime. C'est l'instance `mdv`
 * (`mdv`) qui renvoie `0 / []` sans le moindre bruit. Aucun test unitaire ne peut
 * attraper ça : il faut inspecter la surface.
 *
 * ⚠️ Trois pièges structurels, tous vérifiés (story 22-3, Task 5) :
 *   1. **Les commentaires sont exclus.** ~10 occurrences de `web.` dans `src/` sont des
 *      commentaires qui *interdisent* précisément le hardcode (`dbSchema.ts`, `appMode.ts`,
 *      `territoireConfig.ts`, `taxonStatsQueries.ts`, `productIdentity.ts`, routes espèces…).
 *      Les compter comme violations rendrait ce test rouge à sa naissance — et la première
 *      réaction serait de le supprimer.
 *   2. **`__tests__/`, `*.test.*` et `src/test/` sont exclus.** `test/setup.ts` force
 *      `DB_SCHEMA ??= 'web'`, donc `vm()` **produit** bien `web.…` sous vitest : les tests de
 *      routes assertent légitimement `expect(sql).toContain('web.observatoire_commune')`. Ces
 *      assertions **prouvent** l'invariant, elles ne le violent pas.
 *   3. **Une énumération fermée de noms de tables ment par défaut** (code review 22-3) : la v1
 *      de ce test listait les tables une à une et laissait passer `web.share_images`, hardcodée
 *      3× dans `src/app/api/share/image/route.ts` — INV-003 serait né vert sur une casse `mdv`
 *      réelle. D'où (a) des **familles** de préfixes plutôt que des noms, (b) le garde de
 *      couverture ci-dessous, qui rougit dès qu'un `vm('X')` de `src/` échappe au motif.
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { stripComments } from '@/test/stripComments'

const SRC_ROOT = path.resolve(__dirname, '../..')

const SCAN_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx']

/** Chemins (repo-relatifs, séparateurs POSIX) hors périmètre — cf. piège n°2 du header. */
export function isExcluded(relPath: string): boolean {
  return (
    relPath.includes('__tests__/') ||
    relPath.includes('__mocks__/') ||
    relPath.startsWith('test/') ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(relPath)
  )
}

/**
 * Tables applicatives du schéma `${DB_SCHEMA}` — celles que `vm()` doit préfixer, décrites par
 * **familles de préfixes** et non nom par nom (piège n°3). Les deux schémas applicatifs connus
 * sont couverts : un `mdv.observatoire_commune` en dur casse une instance `web` aussi silencieusement que
 * `web.…` casse toute instance `mdv`. Volontairement PAS de `\w+` fourre-tout après le schéma : `gn_synthese`
 * / `ref_geo` / `taxonomie` sont des schémas GeoNature, hors de cet invariant : les deux derniers sont
 * hardcodés à dessein (`docs/territoire-config.md`), la source n'est lue que par la fabrication.
 *
 * `"web"."observatoire_commune"` (identifiants quotés PostgreSQL) est couvert : les guillemets
 * sont optionnels de part et d'autre du point.
 */
const APP_TABLE_FAMILIES = [
  'observatoire_\\w+',
  'admin_\\w+',
  'share_\\w+',
  'home_\\w+',
  'taxon_\\w+',
  'taxref_\\w+',
  'stat_\\w+',
  'analytics_\\w+',
  'choropleth_\\w+',
  'territoire_\\w+',
  'calendrier_\\w+',
  // Référentiel des zones (story backlog-communes-homonymes-departement), lu par vm().
  'zones_\\w+',
  'geom_simplified',
  // Journal des bascules des VMs (story backlog-sensibilite-4), lu par /api/health via vm().
  'journal_\\w+',
  // Contours par palier de zoom (story backlog-contours-1), lus par les tuiles via vm().
  'contours_\\w+',
]

const HARDCODED_TABLE_SRC = `\\b"?(?:web|mdv)"?\\s*\\.\\s*"?(?:${APP_TABLE_FAMILIES.join('|')})"?\\b`

/** Instance NON globale — `lastIndex` stateful d'un regex `/g` fausse les `toMatch` successifs. */
const HARDCODED_TABLE_RE = new RegExp(HARDCODED_TABLE_SRC, 'i')

/**
 * Retire les commentaires en préservant la numérotation de lignes.
 *
 * ⚠️ **Découpage PARTAGÉ depuis la revue adverse de `backlog-statuts-c3`** — le découpage
 * maison d'ici avait le trou commun aux sept strippers du dépôt : un `/*` vu DANS une chaîne
 * (motif regex, nom de test citant un glob) ouvrait un bloc fantôme jusqu'au prochain `*​/`.
 * **Mesuré sur cet invariant-ci : 89 lignes de code dans 8 fichiers de `src/**` où un
 * `web.observatoire_commune` hardcodé échappait au scan**, dont 3 dans `ZoneDashboards.tsx`
 * (fichier de production). INV-003 est la graine dont la violation est déjà partie en prod une
 * fois ; un faux négatif de SON gardien est exactement le silence que le registre redoute.
 *
 * L'ancienne exception `(?<!:)` sur `https://…` devient inutile : dans l'automate, une URL en
 * littéral est du contenu de chaîne, jamais un marqueur.
 */
export { stripComments }

interface Violation {
  file: string
  line: number
  match: string
}

export function walkSrc(dir = SRC_ROOT): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkSrc(full))
    else if (SCAN_EXTENSIONS.includes(path.extname(entry.name))) out.push(full)
  }
  return out
}

export function findHardcodedSchema(files: string[], root = SRC_ROOT): Violation[] {
  const violations: Violation[] = []
  for (const abs of files) {
    const rel = path.relative(root, abs).split(path.sep).join('/')
    if (isExcluded(rel)) continue
    const code = stripComments(fs.readFileSync(abs, 'utf8'))
    code.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(new RegExp(HARDCODED_TABLE_SRC, 'gi'))) {
        violations.push({ file: `src/${rel}`, line: i + 1, match: m[0] })
      }
    })
  }
  return violations
}

describe('INV-003 — vm() multi-tenant : aucune table applicative `web.*` hardcodée dans src/', () => {
  it('ne trouve AUCUNE table applicative qualifiée en dur', () => {
    const violations = findHardcodedSchema(walkSrc())
    const report = violations.map((v) => `  · ${v.file}:${v.line} → ${v.match}`).join('\n')
    expect(
      violations,
      violations.length
        ? `Tables applicatives hardcodées (utiliser vm('…') de src/lib/dbSchema.ts) :\n${report}`
        : '',
    ).toEqual([])
  })

  // Garde de COUVERTURE (piège n°3) : le motif ci-dessus est une liste de familles maintenue à la
  // main. Ce test la confronte à la réalité — toute table réellement passée à `vm('X')` dans
  // `src/` DOIT être reconnue par le motif, sinon son hardcode serait invisible. C'est ce qui
  // manquait quand `share_images` a échappé au gardien.
  it('couvre TOUTE table passée à vm() dans src/ (anti-liste-qui-ment)', () => {
    const noms = new Set<string>()
    for (const abs of walkSrc()) {
      const code = stripComments(fs.readFileSync(abs, 'utf8'))
      for (const m of code.matchAll(/\bvm\(\s*['"`]([\w.]+)['"`]\s*\)/g)) noms.add(m[1])
    }
    expect(noms.size).toBeGreaterThan(5) // garde de non-vacuité : un scan vide passerait à vide
    const nonCouvertes = [...noms].filter((n) => !HARDCODED_TABLE_RE.test(`web.${n}`))
    expect(
      nonCouvertes,
      nonCouvertes.length
        ? `Tables connues de vm() absentes du motif de scan (leur hardcode serait invisible) : ${nonCouvertes.join(', ')}`
        : '',
    ).toEqual([])
  })

  // Preuve que l'ancre MORD (anti-tautologie, mini-runbook §4) : le détecteur COMPLET
  // (walkSrc + isExcluded + stripComments + regex) est exercé sur une arborescence synthétique.
  // Sans ça, un `findHardcodedSchema` cassé (regex vide, exclusion trop large, mauvaise racine)
  // rendrait le test principal vert pour toujours.
  it('bout-en-bout : détecte le fichier fautif, ignore le fichier de test voisin', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inv003-'))
    fs.mkdirSync(path.join(tmp, '__tests__'))
    fs.writeFileSync(
      path.join(tmp, 'coupable.ts'),
      ["// web.admin_config ici est un commentaire, il ne compte pas", "const sql = 'SELECT 1 FROM web.observatoire_commune'"].join('\n'),
    )
    fs.writeFileSync(
      path.join(tmp, '__tests__', 'innocent.test.ts'),
      `expect(sql).toContain('web.observatoire_commune')`,
    )

    const violations = findHardcodedSchema(walkSrc(tmp), tmp)

    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({ file: 'src/coupable.ts', line: 2, match: 'web.observatoire_commune' })
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('le détecteur IGNORE les commentaires qui interdisent le hardcode', () => {
    // Forme réelle rencontrée dans src/ : commentaire de ligne…
    expect(stripComments('// ne jamais écrire web.observatoire_commune : passer par vm()'))
      .not.toMatch(HARDCODED_TABLE_RE)
    // …et JSDoc multi-lignes (`dbSchema.ts` l.39-40, `territoireConfig.ts` l.14, …).
    const jsdoc = [
      '/**',
      " * vm('observatoire_commune') // → 'web.observatoire_commune' ou 'mdv.observatoire_commune'",
      ' * Les tables admin (web.admin_config, web.geom_simplified) passent par vm().',
      ' */',
    ].join('\n')
    expect(stripComments(jsdoc)).not.toMatch(HARDCODED_TABLE_RE)
  })

  it("n'écarte pas les schémas source GeoNature (hors périmètre de l'invariant)", () => {
    expect('SELECT 1 FROM gn_synthese.synthese').not.toMatch(HARDCODED_TABLE_RE)
    expect('SELECT 1 FROM ref_geo.l_areas').not.toMatch(HARDCODED_TABLE_RE)
  })

  // Les trois formes d'écriture qui passaient sous la v1 du motif (code review 22-3).
  it('attrape les formes détournées : casse, quotes, schéma mdv', () => {
    expect('SELECT 1 FROM WEB.observatoire_commune').toMatch(HARDCODED_TABLE_RE)
    expect('SELECT 1 FROM "web"."observatoire_commune"').toMatch(HARDCODED_TABLE_RE)
    // Symétrique : un `mdv.` en dur casse une instance `web`, aussi silencieusement.
    expect('SELECT 1 FROM mdv.admin_config').toMatch(HARDCODED_TABLE_RE)
    // …et la table qui a échappé au gardien à sa naissance.
    expect("INSERT INTO web.share_images (id, data)").toMatch(HARDCODED_TABLE_RE)
  })

  it('une URL sur la MÊME ligne ne tronque pas le code qui suit (sinon faux négatif)', () => {
    // Mutation de contrôle : retirer le `(?<!:)` de stripComments ⇒ la ligne est coupée au
    // `//` de `https://`, le hardcode disparaît, ce test rougit.
    const line = `const doc = 'https://docs.geonature.fr'; const s = 'web.admin_config'`
    expect(stripComments(line)).toMatch(HARDCODED_TABLE_RE)
  })
})

/**
 * Extension de la garde à la couche de diffusion (story `backlog-sensibilite-3`, décision D-R8).
 * Les schémas `sensi` et `diffusion` ont un nom FIXE : un hardcode n'y casse aucun tenant, l'énoncé
 * d'INV-003 ne change donc pas. La garde tient deux règles de la couche :
 *   - l'application ne nomme JAMAIS `sensi` (calcul privé, refusé au compte application) ;
 *   - un objet de `diffusion` passe par `diffusion(name)`, dont la liste est fermée.
 */
const SENSI_QUALIFIE_SRC = `\\b"?sensi"?\\s*\\.\\s*"?[a-z_]+"?`
const DIFFUSION_QUALIFIE_SRC = `\\b"?diffusion"?\\s*\\.\\s*"?(?:obs_\\w+|unite_zone|resume_couche)"?\\b`

export function findCoucheEnDur(files: string[], root = SRC_ROOT): Violation[] {
  const violations: Violation[] = []
  for (const abs of files) {
    const rel = path.relative(root, abs).split(path.sep).join('/')
    if (isExcluded(rel)) continue
    const code = stripComments(fs.readFileSync(abs, 'utf8'))
    code.split('\n').forEach((line, i) => {
      for (const src of [SENSI_QUALIFIE_SRC, DIFFUSION_QUALIFIE_SRC]) {
        for (const m of line.matchAll(new RegExp(src, 'gi'))) violations.push({ file: `src/${rel}`, line: i + 1, match: m[0] })
      }
    })
  }
  return violations
}

describe('couche de diffusion : ni `sensi.*` ni objet de `diffusion` qualifié en dur dans src/', () => {
  it('ne trouve aucune occurrence', () => {
    const violations = findCoucheEnDur(walkSrc())
    expect(
      violations,
      violations.map((v) => `  · ${v.file}:${v.line} → ${v.match} (passer par diffusion('…'), ne jamais lire sensi)`).join('\n'),
    ).toEqual([])
  })

  it('bout-en-bout : détecte les deux formes, ignore commentaires et tests', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inv003-couche-'))
    fs.mkdirSync(path.join(tmp, '__tests__'))
    fs.writeFileSync(
      path.join(tmp, 'coupable.ts'),
      [
        '// diffusion.obs_diffusion en commentaire ne compte pas',
        "const a = 'SELECT 1 FROM sensi.obs_sensibilite'",
        "const b = 'SELECT 1 FROM diffusion.obs_zone_publique'",
      ].join('\n'),
    )
    fs.writeFileSync(path.join(tmp, '__tests__', 'innocent.test.ts'), `expect(sql).toContain('diffusion.obs_diffusion')`)
    const violations = findCoucheEnDur(walkSrc(tmp), tmp)
    expect(violations.map((v) => [v.line, v.match])).toEqual([
      [2, 'sensi.obs_sensibilite'],
      [3, 'diffusion.obs_zone_publique'],
    ])
    fs.rmSync(tmp, { recursive: true, force: true })
  })
})
