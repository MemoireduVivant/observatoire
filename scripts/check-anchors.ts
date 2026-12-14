// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDIEN HARD — story 22-2 (Epic 22, « le grand nettoyage »).
 *
 * Vérifie que les ancres d'invariants résolvent vers du code VIVANT :
 *   · chaque ligne du registre (docs/invariants/README.md) a un ID conforme et unique,
 *     un home qui existe et qui porte le commentaire canonique, une ancre-test qui existe ;
 *   · toute ancre `@invariant:INV-xxx` trouvée dans le code a une ligne de registre
 *     (référence morte inverse).
 *
 * ⚠️ RÉGIME : hard block, AUCUNE valve. Pas de `--skip`, pas de `SKIP_*=1`, pas de
 * `[skip invariants]`. La seule tolérance est contractuelle (`⟶ à créer`, convention 22-1).
 * Le régime LIBÉRABLE (ligne de registre non mise à jour sur un diff ancré) vit dans
 * `scripts/check-doc-drift.ts` — c'est le blocage scindé de la décision 2.
 *
 * ⚠️ CE QUE LE VERT NE PROUVE PAS : que les énoncés sont VRAIS. Ce script vérifie des
 * ancres, jamais du sens. D'où le message de succès, qui déclare lui-même sa limite.
 *
 * Usage : npx tsx scripts/check-anchors.ts [--with-memory]
 */
import fs from 'fs'
import os from 'os'
import path from 'path'

// ── Contrat de sortie (AC3) ──────────────────────────────────────────────────

/**
 * Message de succès CI, VERBATIM. Source UNIQUE de cette chaîne dans le repo côté
 * exécutable : ni le workflow YAML ni check-doc-drift.ts ne la réimpriment (sinon
 * elle diverge en silence — exactement le mensonge que l'Epic 22 tue).
 * Ne jamais la rendre « plus rassurante » : elle existe pour empêcher de lire
 * « CI verte » comme « les docs disent vrai ».
 */
export const SUCCESS_MESSAGE = 'Ancres résolues. Énoncés NON vérifiés sémantiquement.'

// ── Périmètre de scan (Task 2 — la fosse à faux positifs) ────────────────────

/**
 * Part du périmètre propre au dépôt de travail, FACULTATIVE : racines et exclusions en plus,
 * dossier de notes hors dépôt (`--with-memory`). Le fichier ne part pas avec le dépôt public ;
 * absent, le périmètre est celui écrit ici. Illisible, le gardien s'arrête (jamais un repli).
 */
export const FICHIER_PERIMETRE_PRIVE = 'scripts/check-anchors.prive.json'

export interface PerimetrePrive {
  racines: string[]
  exclusions: string[]
  /** Dossier de notes, relatif au dossier personnel ; `{depot}` = chemin du dépôt, `/` en `-`. */
  notes: string | null
}

export function lirePerimetrePrive(repoRoot: string): PerimetrePrive {
  const abs = path.join(repoRoot, FICHIER_PERIMETRE_PRIVE)
  if (!fs.existsSync(abs)) return { racines: [], exclusions: [], notes: null }
  const brut = JSON.parse(fs.readFileSync(abs, 'utf8')) as Record<string, unknown>
  if (typeof brut !== 'object' || brut === null || Array.isArray(brut)) throw new Error(`${FICHIER_PERIMETRE_PRIVE} : un objet est attendu`)
  for (const cle of Object.keys(brut)) {
    if (!['racines', 'exclusions', 'notes'].includes(cle)) throw new Error(`${FICHIER_PERIMETRE_PRIVE} : clé inconnue « ${cle} »`)
  }
  const liste = (cle: string): string[] => {
    const v = brut[cle] ?? []
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
      throw new Error(`${FICHIER_PERIMETRE_PRIVE} : « ${cle} » doit être une liste de chemins`)
    }
    return v as string[]
  }
  const notes = brut.notes ?? null
  if (notes !== null && typeof notes !== 'string') throw new Error(`${FICHIER_PERIMETRE_PRIVE} : « notes » doit être un chemin`)
  const exclusions = liste('exclusions')
  // Une exclusion qui couvrirait une racine entière rendrait le hard block aveugle à tout un dossier.
  for (const ex of exclusions) {
    if (['src', 'scripts', 'e2e', 'docs'].some((r) => `${r}/`.startsWith(ex.endsWith('/') ? ex : `${ex}/`))) {
      throw new Error(`${FICHIER_PERIMETRE_PRIVE} : l'exclusion « ${ex} » couvre une racine entière`)
    }
  }
  return { racines: liste('racines'), exclusions, notes }
}

const PERIMETRE_PRIVE = lirePerimetrePrive(path.resolve(__dirname, '..'))

/**
 * Racines scannées. Pas de walk de la racine du repo.
 *
 * ⚠️ Une racine peut être un FICHIER. Les racines du fichier facultatif comptent comme les
 * autres : sans elles, une ancre posée hors racine échapperait au hard block alors que
 * `check-doc-drift.ts`, qui suit cette même surface (`isInScanScope`), l'exigerait au
 * registre, et les deux gardiens divergeraient.
 */
export const SCAN_ROOTS = ['src', 'scripts', 'e2e', 'docs', ...PERIMETRE_PRIVE.racines]

/**
 * Exclusions EXPLICITES. Chacune a une raison — ne pas en retirer sans la comprendre.
 *
 * ⚠️ `docs/invariants/README.md` est LA plus importante : il contient les chaînes
 * littérales `@invariant:ID`, `@invariant-unchanged:ID`, `inv-none:`, `drift-allow:`
 * en tant qu'EXEMPLES DE CONVENTION. Un scanner naïf les lit comme de vraies ancres
 * → référence morte fantôme → CI rouge sur un repo sain.
 */
export const SCAN_EXCLUDES = [
  'node_modules/', // dépendances
  '.git/', // interne git
  '.next/', // build Next
  '_archive/', // code gelé, hors surface
  'playwright-report/', // artefacts de run
  'test-results/', // artefacts de run
  'coverage/', // artefacts de run
  'docs/invariants/README.md', // le registre lui-même : ses exemples ne sont pas des ancres
  // Exclusions du fichier facultatif. ⛔ Chacune est un CHEMIN EXACT ou un dossier qui ne
  // porte pas de code ancré, jamais un dossier large comme `scripts/` : il rendrait ce hard
  // block aveugle à tous les scripts futurs, en silence.
  ...PERIMETRE_PRIVE.exclusions,
]

/** Extensions lues par le walker (texte uniquement). */
const SCAN_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.md', '.sql', '.yml', '.yaml']

/** `true` si le chemin (relatif au repo, séparateurs POSIX) est hors périmètre. */
export function isExcluded(relPath: string): boolean {
  const p = relPath.replace(/\\/g, '/').replace(/^\.\//, '')
  return SCAN_EXCLUDES.some((ex) => (ex.endsWith('/') ? p.startsWith(ex) || p.includes(`/${ex}`) : p === ex))
}

/**
 * `true` si le chemin est DANS la surface scannée : sous une racine de SCAN_ROOTS et
 * hors exclusions. Réouverture §4.1 : `check-doc-drift.ts` travaillait sur les chemins
 * du diff SANS filtre de racine — il exigeait au registre une ancre que ce script ne
 * verrait jamais (fichier hors racine ⇒ invisible au hard block). La surface est
 * FROZEN et les deux gardiens doivent voir exactement la même : cette fonction est
 * leur définition COMMUNE.
 */
export function isInScanScope(relPath: string): boolean {
  const p = relPath.replace(/\\/g, '/').replace(/^\.\//, '')
  if (isExcluded(p)) return false
  return SCAN_ROOTS.some((root) => p === root || p.startsWith(`${root}/`))
}

// ── Détection d'ancres ───────────────────────────────────────────────────────

/**
 * Ancre de code. ANCRÉE SUR LE MARQUEUR, jamais sur l'ID seul (piège n°2 : `INV-001`
 * peut apparaître dans une chaîne de test). Le `(?!-)` écarte `@invariant-unchanged:`,
 * qui est une valve de PR, pas une ancre de site.
 */
export const ANCHOR_RE = /@invariant(?!-):\s*(INV-\d{3})/g

/** IDs ancrés dans un contenu, dédupliqués, dans l'ordre d'apparition. */
export function extractAnchorIds(content: string): string[] {
  const ids: string[] = []
  for (const m of content.matchAll(ANCHOR_RE)) {
    if (!ids.includes(m[1])) ids.push(m[1])
  }
  return ids
}

// ── Parsing du registre ──────────────────────────────────────────────────────

export interface CellRef {
  /** Cellule brute (pour les messages d'erreur). */
  raw: string
  /** Premier chemin résolu, ou `null` si suspendu / illisible. Conservé pour compat. */
  path: string | null
  /**
   * TOUS les chemins repo-relatifs de la cellule. Une cellule en cite couramment plusieurs
   * (home double d'INV-002/004/005, ancre-test à deux fichiers) : n'en vérifier qu'un laisserait
   * les autres devenir des références mortes en silence — le mensonge que ce linter existe pour
   * attraper (trou trouvé en code review 22-3).
   */
  paths: string[]
  /** `⟶ à créer` : vérification SUSPENDUE (contrat 22-1, pas un contournement). */
  pending: boolean
}

export interface RegistryEntry {
  id: string
  enonce: string
  home: CellRef
  ancreTest: CellRef
  /** Numéro de ligne 1-based dans le registre (messages d'erreur). */
  line: number
}

export interface ParseRegistryResult {
  entries: RegistryEntry[]
  errors: string[]
}

const ID_RE = /^INV-\d{3}$/

/** Normalise un candidat brut en chemin repo-relatif, ou `null` s'il n'en reste rien. */
function normalizePath(candidate: string): string | null {
  const p = candidate
    .split('#')[0]
    .replace(/:\d+(-\d+)?$/, '') // suffixe :ligne
    .trim()
    .replace(/^(\.\.\/)+/, '') // liens relatifs depuis docs/invariants/
    .replace(/^\.\//, '')
  return p || null
}

/**
 * Extensions qu'un chemin de cellule peut légitimement porter (homes + ancres-tests).
 *
 * ⚠️ Réouverture §4.1 (F18) : l'heuristique précédente — « un point suivi de 1 à 5
 * lettres » — prenait `pool.query` et `process.env` pour des fichiers : hard block
 * SANS VALVE sur un registre sain, dans un style que les cellules INV-002/004/005
 * emploient déjà. Une extension réelle, whitelistée, est le seul discriminant honnête.
 */
export const CELL_FILE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.md', '.sql', '.yml', '.yaml']
const CELL_FILE_EXT_RE = new RegExp(`\\.(?:${CELL_FILE_EXTENSIONS.map((e) => e.slice(1)).join('|')})$`)

/**
 * Résout une cellule de chemin (backticks, liens Markdown, chemins nus, `⟶ à créer`).
 * Extrait TOUS les chemins de la cellule, pas seulement le premier : les homes doubles sont
 * la règle dans le registre, pas l'exception.
 *
 * ⚠️ Réouverture §4.1 (F2) : extraction MASQUÉE, jamais premier-match. L'ancienne
 * priorité `links.length ? links : codes…` faisait qu'UN SEUL lien Markdown dans une
 * cellule rendait invisibles TOUS les chemins backtickés — contredisant le contrat
 * « TOUS les chemins » ci-dessus, précisément le trou déjà trouvé en code review 22-3.
 * Chaque forme est RETIRÉE du texte avant de chercher la suivante : le texte d'un lien
 * ne doublonne pas en chemin nu, et un backtick ne masque plus un chemin nu voisin.
 */
function parseCell(raw: string): CellRef {
  const trimmed = raw.trim()
  if (/à\s+créer/i.test(trimmed)) return { raw: trimmed, path: null, paths: [], pending: true }

  const candidates: string[] = []
  let rest = trimmed.replace(/\[[^\]]*\]\(([^)]+)\)/g, (_m, url: string) => {
    candidates.push(url)
    return ' '
  })
  rest = rest.replace(/`([^`]+)`/g, (_m, code: string) => {
    candidates.push(code)
    return ' '
  })
  for (const m of rest.matchAll(/[\w./@-]+\.[A-Za-z]{1,5}/g)) candidates.push(m[0])

  const paths: string[] = []
  for (const c of candidates) {
    const p = normalizePath(c)
    // Une cellule cite aussi des symboles (`getShareConfig`, `// INV-002`, `pool.query`) :
    // seuls les candidats portant une VRAIE extension de fichier sont retenus (F18).
    if (p && CELL_FILE_EXT_RE.test(p) && !paths.includes(p)) paths.push(p)
  }

  return { raw: trimmed, path: paths[0] ?? null, paths, pending: false }
}

/**
 * Parse la table plate du §« Registre » de docs/invariants/README.md.
 * Tolère les commentaires HTML entre les lignes de données (le point d'insertion
 * posé en 22-1 est un commentaire À L'INTÉRIEUR du bloc de table).
 *
 * ⚠️ Registre VIDE ⇒ zéro entrée, zéro erreur. C'est un cas NOMINAL : au merge de
 * 22-2 le registre est vide (les graines arrivent en 22-3). Un linter qui rougirait
 * ici mettrait `main` au rouge sur un repo sain — et serait désactivé le jour même.
 */
export function parseRegistry(source: string): ParseRegistryResult {
  const lines = source.split('\n')
  const start = lines.findIndex((l) => /^##\s+Registre/i.test(l))
  const entries: RegistryEntry[] = []
  const errors: string[] = []
  if (start === -1) {
    errors.push('Registre introuvable : aucune section « ## Registre » dans docs/invariants/README.md.')
    return { entries, errors }
  }

  const seen = new Set<string>()
  let headerSeen = false

  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]
    if (/^##\s+/.test(line)) break // fin de section
    const t = line.trim()
    if (!t.startsWith('|')) continue
    if (/^\|[\s:|-]+\|$/.test(t)) continue // ligne de séparation
    if (!headerSeen) {
      headerSeen = true // première ligne `|` = en-tête de colonnes
      continue
    }

    const cells = t.split('|').slice(1, -1)
    if (cells.length < 4) {
      errors.push(`Registre l.${i + 1} : ligne malformée (4 colonnes attendues) → ${t}`)
      continue
    }

    const id = cells[0].trim()
    if (!ID_RE.test(id)) {
      errors.push(`Registre l.${i + 1} : ID « ${id} » non conforme au schéma INV-xxx (3 chiffres).`)
      continue
    }
    if (seen.has(id)) {
      errors.push(`Registre l.${i + 1} : ID ${id} dupliqué (un ID est unique et jamais réattribué).`)
      continue
    }
    seen.add(id)

    entries.push({
      id,
      enonce: cells[1].trim(),
      home: parseCell(cells[2]),
      ancreTest: parseCell(cells[3]),
      line: i + 1,
    })
  }

  return { entries, errors }
}

// ── Vérification ─────────────────────────────────────────────────────────────

export interface ScannedFile {
  path: string
  content: string
}

export interface CheckAnchorsInput {
  registrySource: string
  scanned: ScannedFile[]
  fileExists: (p: string) => boolean
  readFile: (p: string) => string | null
}

export interface CheckAnchorsResult {
  entries: RegistryEntry[]
  errors: string[]
  /** ID ancré → fichiers porteurs (utile au diagnostic). */
  anchoredFiles: Map<string, string[]>
}

/**
 * Marqueur de commentaire canonique selon l'extension du home. Réouverture §4.1 :
 * exiger `//` partout rendait un home `.sql` STRUCTURELLEMENT impossible (commentaires
 * `--`), et un home YAML pareil (`#`) — le registre aurait rougi sur un home légitime.
 */
function commentMarkerFor(homePath: string): string {
  if (/\.sql$/.test(homePath)) return '--'
  if (/\.ya?ml$/.test(homePath)) return '#'
  return '//'
}

/**
 * Défauts du home vis-à-vis de l'ID. Deux exigences DISTINCTES, chacune son erreur :
 *
 *  1. Le pointeur canonique — commentaire `// INV-xxx` (home code, marqueur selon
 *     l'extension) ou mention de l'ID à word boundary (home transverse `docs/invariants/*.md`
 *     — un `includes` nu acceptait INV-0042 comme mention d'INV-004).
 *  2. ⚠️ L'ANCRE `@invariant:INV-xxx` — réouverture §4.1 (F1). Elle est le SEUL
 *     déclencheur de `check-doc-drift.ts` : un home qui ne la porte pas est un fichier
 *     sorti du dispositif — supprimer la ligne d'ancre rendait la PR verte DEUX FOIS,
 *     définitivement et sans trace. Le seul défaut qui rendait le dispositif
 *     contournable silencieusement.
 */
function homeIssues(homePath: string, content: string, id: string): string[] {
  const issues: string[] = []

  if (/^docs\/invariants\/.+\.md$/.test(homePath)) {
    if (!new RegExp(`\\b${id}\\b`).test(content)) {
      issues.push(`ne mentionne pas l'ID ${id} (word boundary — INV-0042 ne compte pas pour INV-004)`)
    }
  } else {
    const marker = commentMarkerFor(homePath)
    if (!new RegExp(`${marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*${id}\\b`).test(content)) {
      issues.push(`ne porte pas le commentaire canonique « ${marker} ${id} »`)
    }
  }

  if (!new RegExp(`@invariant(?!-):\\s*${id}\\b`).test(content)) {
    issues.push(
      `ne porte pas l'ancre « @invariant:${id} » — sans elle, check-doc-drift ne se déclenche ` +
        `jamais sur ce fichier (bypass silencieux du dispositif)`
    )
  }

  return issues
}

/**
 * Toutes les vérifications HARD. Fonction PURE : aucun accès disque direct,
 * `fileExists`/`readFile` sont injectés (testabilité, cf. §Testing standards).
 */
export function checkAnchors(input: CheckAnchorsInput): CheckAnchorsResult {
  const { entries, errors: parseErrors } = parseRegistry(input.registrySource)
  const errors = [...parseErrors]
  const known = new Set(entries.map((e) => e.id))

  for (const e of entries) {
    // Home — TOUS les chemins cités, pas seulement le premier.
    if (!e.home.pending) {
      if (e.home.paths.length === 0) {
        errors.push(`${e.id} (l.${e.line}) : home illisible → « ${e.home.raw} ».`)
      }
      for (const homePath of e.home.paths) {
        if (!input.fileExists(homePath)) {
          errors.push(`${e.id} (l.${e.line}) : home inexistant → ${homePath}`)
          continue
        }
        const content = input.readFile(homePath) ?? ''
        for (const issue of homeIssues(homePath, content, e.id)) {
          errors.push(`${e.id} (l.${e.line}) : ${homePath} ${issue}.`)
        }
      }
    }

    // Ancre-test — idem, toutes les ancres citées.
    if (!e.ancreTest.pending) {
      if (e.ancreTest.paths.length === 0) {
        errors.push(`${e.id} (l.${e.line}) : ancre-test illisible → « ${e.ancreTest.raw} ».`)
      }
      for (const testPath of e.ancreTest.paths) {
        if (!input.fileExists(testPath)) {
          errors.push(`${e.id} (l.${e.line}) : ancre-test inexistante → ${testPath}`)
        }
      }
    }
  }

  // Référence morte INVERSE : une ancre dans le code sans ligne de registre.
  const anchoredFiles = new Map<string, string[]>()
  for (const file of input.scanned) {
    if (isExcluded(file.path)) continue
    for (const id of extractAnchorIds(file.content)) {
      anchoredFiles.set(id, [...(anchoredFiles.get(id) ?? []), file.path])
      if (!known.has(id)) {
        errors.push(`Référence morte : ${file.path} porte @invariant:${id}, absent du registre.`)
      }
    }
  }

  return { entries, errors, anchoredFiles }
}

// ── Exécution ────────────────────────────────────────────────────────────────

const REPO_ROOT = path.resolve(__dirname, '..')
const REGISTRY_PATH = 'docs/invariants/README.md'

/**
 * Walk d'une racine, exclusions appliquées, contenus texte uniquement.
 * Une racine peut être un FICHIER (racine du fichier facultatif) : le traiter
 * comme un répertoire ferait planter `readdirSync` (ENOTDIR).
 */
export function walk(root: string, repoRoot = REPO_ROOT): ScannedFile[] {
  const out: ScannedFile[] = []
  const abs = path.join(repoRoot, root)
  if (!fs.existsSync(abs)) return out

  if (fs.statSync(abs).isFile()) {
    const rel = path.relative(repoRoot, abs).split(path.sep).join('/')
    if (!isExcluded(rel) && SCAN_EXTENSIONS.includes(path.extname(abs))) {
      out.push({ path: rel, content: fs.readFileSync(abs, 'utf8') })
    }
    return out
  }

  const stack = [abs]
  while (stack.length) {
    const dir = stack.pop() as string
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      const rel = path.relative(repoRoot, full).split(path.sep).join('/')
      if (isExcluded(entry.isDirectory() ? `${rel}/` : rel)) continue
      if (entry.isDirectory()) stack.push(full)
      else if (SCAN_EXTENSIONS.includes(path.extname(entry.name))) {
        out.push({ path: rel, content: fs.readFileSync(full, 'utf8') })
      }
    }
  }
  return out
}

/**
 * Dossier de notes hors dépôt (décision 8, §Portée du README), déclaré par le fichier
 * facultatif. WARN-ONLY, jamais en CI : ces notes échappent structurellement au dépôt,
 * on ne peut pas bloquer dessus. `null` : aucun dossier déclaré.
 */
function memoryDir(): string | null {
  if (!PERIMETRE_PRIVE.notes) return null
  const slug = REPO_ROOT.split(path.sep).join('-')
  return path.join(os.homedir(), PERIMETRE_PRIVE.notes.replace('{depot}', slug))
}

function main(): void {
  const withMemory = process.argv.includes('--with-memory')
  const registryAbs = path.join(REPO_ROOT, REGISTRY_PATH)
  if (!fs.existsSync(registryAbs)) {
    console.error(`✖ Registre introuvable : ${REGISTRY_PATH}`)
    process.exit(1)
  }

  const scanned = SCAN_ROOTS.flatMap((r) => walk(r))
  const result = checkAnchors({
    registrySource: fs.readFileSync(registryAbs, 'utf8'),
    scanned,
    fileExists: (p) => fs.existsSync(path.join(REPO_ROOT, p)),
    readFile: (p) => {
      const abs = path.join(REPO_ROOT, p)
      return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null
    },
  })

  if (withMemory) {
    const dir = memoryDir()
    if (dir === null) console.warn('⚠ --with-memory : aucun dossier de notes déclaré, rien à lire.')
    else if (fs.existsSync(dir)) {
      const known = new Set(result.entries.map((e) => e.id))
      for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.md'))) {
        const content = fs.readFileSync(path.join(dir, f), 'utf8')
        for (const id of extractAnchorIds(content)) {
          if (!known.has(id)) console.warn(`⚠ [mémoire, warn-only] ${f} renvoie à ${id}, absent du registre.`)
        }
      }
    }
    // Absence du répertoire ⇒ silence, pas d'erreur.
  }

  if (result.errors.length) {
    console.error('✖ HARD BLOCK — ancres non résolues (aucune valve possible sur ce régime) :')
    for (const e of result.errors) console.error(`  · ${e}`)
    process.exit(1)
  }

  console.log(`${result.entries.length} invariant(s) au registre, ${scanned.length} fichier(s) scanné(s).`)
  console.log(SUCCESS_MESSAGE)
}

// Garde d'entrée directe : le module est importé par check-doc-drift.ts et par les
// tests — `main()` ne doit tourner que sous `npx tsx scripts/check-anchors.ts`.
if (process.argv[1] && /check-anchors\.ts$/.test(process.argv[1])) main()
