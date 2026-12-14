// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Concordance, lot 1 : L'ANNEAU DE COMPLÉTUDE. Story `backlog-concordance-1-garde-ci`.
 *
 * Répond à une seule question, à chaque push et sans base : « cette route sert-elle un
 * chiffre, et quelqu'un s'est-il prononcé sur son contradicteur ? ». Trois réponses
 * acceptées : une paire du répertoire `paires/` la nomme, une valve `concordance-exempt:`
 * avec sa raison est posée sur son handler, ou elle figure à l'inventaire épinglé
 * (`routesNonCouvertes.ts`) avec sa raison.
 *
 * ⛔ C'EST UNE GARDE DE CÂBLAGE, PAS DE JUSTESSE (D-C1-1). Son vert ne dit jamais que les
 * chiffres du produit s'accordent : il dit que personne n'a ajouté un compteur sans se
 * prononcer. La justesse est l'affaire de la sonde (`run.ts`), qui a besoin d'une base.
 *
 * ⛔ Ce module est PUR au sens du dispositif : il lit des FICHIERS, jamais une route, une
 * connexion ou une variable d'environnement. Il prend la racine du dépôt en argument, ce qui
 * permet au harnais de mesure (`mesurer-taux-anneau1.ts`) de le rejouer sur un arbre extrait
 * d'un commit passé.
 *
 * ## « Servir un chiffre », et pourquoi aucune liste de clés n'est écrite ici (D-C1-4)
 *
 * Une route sert un chiffre si le code qu'elle ATTEINT (elle-même, puis les symboles qu'elle
 * appelle, de module en module) porte l'un de ces trois signes :
 *
 *   1. une COLONNE DE COMPTAGE des vues matérialisées. La famille est DÉRIVÉE des scripts qui
 *      créent ces vues (`scripts/create_web_mv*.sql`) : toute colonne dont l'expression est un
 *      agrégat de comptage. Source retenue parce que c'est la seule que le projet désigne
 *      déjà comme origine de toute statistique agrégée (règle du projet : toute statistique
 *      agrégée se lit dans ces vues), et parce que le renommage du lot 4 (`nb_obs` vers
 *      `nb_obs_zone`) y passera d'abord : la famille le suivra sans qu'on touche à ce fichier.
 *   2. un AGRÉGAT DE COMPTAGE écrit dans le SQL de la route ou de ses builders, sous n'importe
 *      quel alias. C'est ce qui voit `COUNT(DISTINCT cd_ref_sp) AS total_historique` (tunnel
 *      d'accumulation), clé qu'aucune vue ne porte : une famille fermée y serait aveugle.
 *   3. un symbole de l'un des deux POINTS DE PASSAGE UNIQUES du comptage (`especeComptable.ts`,
 *      `comptageObsDistinctes.ts`), que nomment `docs/sql-geonature.md` et `docs/data-loading.md`.
 *
 * ⚠️ LE RIDEAU COUVRE DES NOMS QUE LE DÉPÔT N'EMPLOIE PAS ENCORE : `hll_cardinality` (extension
 * `postgresql-hll`) et `approx_count_distinct`. Aucune route ne les appelle aujourd'hui, ce
 * rideau-là ne mord sur rien, ET C'EST SA FONCTION (patron `previewFetchCablage.test.ts`) : le
 * jour où un `COUNT(DISTINCT)` trop cher est remplacé par un comptage approché, la route qui le
 * sert entre dans le périmètre sans qu'on ait à y penser.
 *
 * ## Pourquoi un graphe d'appels par SYMBOLE, et pas par import
 *
 * Mesuré sur l'arbre du 2026-09-29 : suivre les imports de fichier en fichier accuse 24 routes
 * qui ne servent aucun chiffre (`auth`, `health`, `media`…), parce que `statsRegistry` porte des
 * libellés `nb_obs` et qu'il est importé partout. Une garde qui accuse à tort pousse à poser des
 * valves partout, c'est-à-dire à normaliser la valve. On suit donc les SYMBOLES appelés, pas les
 * modules importés. Ce n'est pas un parseur TypeScript : le découpage repose sur la mise en forme
 * Prettier du dépôt (une déclaration de premier niveau commence en colonne 0).
 */
import fs from 'fs'
import path from 'path'
import { masqueChaines, stripComments } from '../../src/test/stripComments'

// ── Familles ──────────────────────────────────────────────────────────────────────────────

/**
 * Agrégats de comptage SQL. Les deux derniers ne sont employés nulle part aujourd'hui (rideau
 * d'avance, voir l'en-tête). ⛔ Ne pas retirer une entrée parce qu'elle « ne sert à rien ».
 */
export const AGREGATS_DE_COMPTAGE = ['COUNT', 'SUM', 'hll_cardinality', 'approx_count_distinct'] as const

/** Les deux points de passage uniques du comptage côté code (`docs/sql-geonature.md`, `docs/data-loading.md`). */
export const POINTS_DE_PASSAGE = [
  path.join('src', 'lib', 'especeComptable.ts'),
  path.join('src', 'lib', 'fiches', 'comptageObsDistinctes.ts'),
] as const

export const VALVE = 'concordance-exempt:'

const RE_AGREGAT = new RegExp(`\\b(?:${AGREGATS_DE_COMPTAGE.join('|')})\\s*\\(`, 'i')

// ── Lecture de fichiers ───────────────────────────────────────────────────────────────────

function lire(fichier: string): string {
  return fs.readFileSync(fichier, 'utf8')
}

/** Les fichiers `route.ts` sous `src/app/api`, auto-découverts (AC2), en chemins relatifs. */
export function fichiersRoutes(racine: string): string[] {
  const api = path.join(racine, 'src', 'app', 'api')
  const acc: string[] = []
  const parcourir = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === '__tests__' || e.name === 'node_modules') continue
        parcourir(p)
      } else if (/^route\.tsx?$/.test(e.name)) acc.push(path.relative(racine, p))
    }
  }
  if (fs.existsSync(api)) parcourir(api)
  return acc.sort()
}

/** `src/app/api/taxons/[rang]/[cd_ref]/stats/route.ts` → `/api/taxons/[rang]/[cd_ref]/stats`. */
export function cheminDeRoute(fichierRelatif: string): string {
  const segments = fichierRelatif.split(path.sep).join('/').replace(/^src\/app\//, '').split('/')
  segments.pop() // route.ts
  // Les groupes de routes `(x)` n'apparaissent pas dans l'URL.
  return '/' + segments.filter((s) => !/^\(.*\)$/.test(s)).join('/')
}

// ── Famille des clés, dérivée des DDL des vues (D-C1-4, AC3) ─────────────────────────────

export interface FamilleDeCles {
  readonly cles: readonly string[]
  /** Les scripts lus, en chemins relatifs : la source unique nommée, et vérifiable. */
  readonly sources: readonly string[]
}

/**
 * Les alias de colonne dont l'expression est un agrégat de comptage, dans une source SQL.
 * Exportée pour la mutation de contrôle : la dérivation elle-même doit pouvoir être vue mordre.
 */
export function clesDeComptageSql(sql: string): string[] {
  const s = sql.replace(/--[^\n]*/g, (m) => ' '.repeat(m.length)).replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
  const out = new Set<string>()
  const re = /\bAS\s+("?)([A-Za-z_][A-Za-z0-9_]*)\1/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(s)) !== null) {
    if (/^(?:SELECT|WITH)$/i.test(m[2])) continue // `CREATE … VIEW x AS SELECT` : pas un alias
    // Remonte l'expression jusqu'à la virgule ou la parenthèse ouvrante de même niveau, sans
    // jamais franchir la fin d'une instruction.
    let profondeur = 0
    let i = m.index - 1
    for (; i >= 0; i--) {
      const c = s[i]
      if (c === ';') break
      if (c === ')') profondeur++
      else if (c === '(') {
        if (profondeur === 0) break
        profondeur--
      } else if (c === ',' && profondeur === 0) break
    }
    // `CAST(COUNT(*) AS bigint)` : l'« alias » est un TYPE, il ferait entrer `bigint` dans la
    // famille, et `\bbigint\b` accuserait toutes les routes qui écrivent `::bigint`.
    if (i >= 0 && s[i] === '(' && /\bCAST\s*$/i.test(s.slice(0, i))) continue
    let expr = s.slice(i + 1, m.index)
    let niveau0 = auNiveauZero(expr)
    const dernierSelect = niveau0.search(/\bSELECT\b(?![\s\S]*\bSELECT\b)/i)
    if (dernierSelect >= 0) {
      expr = expr.slice(dernierSelect + 6)
      niveau0 = niveau0.slice(dernierSelect + 6)
    }
    // `FROM (SELECT COUNT(*) …) AS sub` : un alias de TABLE, pas de colonne. Le `FROM` d'un
    // `EXTRACT(YEAR FROM d)` est entre parenthèses, donc invisible au niveau zéro.
    if (/\b(?:FROM|JOIN|WHERE|GROUP|ORDER|UNION|HAVING)\b/i.test(niveau0)) continue
    if (RE_AGREGAT.test(expr)) out.add(m[2].toLowerCase())
  }
  return [...out]
}

/** Le texte, contenu des parenthèses blanchi (parenthèses conservées) : ce qui est au niveau zéro. */
function auNiveauZero(expr: string): string {
  let profondeur = 0
  let out = ''
  for (const c of expr) {
    if (c === '(') {
      out += profondeur === 0 ? c : ' '
      profondeur++
    } else if (c === ')') {
      profondeur = Math.max(0, profondeur - 1)
      out += profondeur === 0 ? c : ' '
    } else out += profondeur === 0 ? c : ' '
  }
  return out
}

export function familleDeCles(racine: string): FamilleDeCles {
  const dir = path.join(racine, 'scripts')
  const sources = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((f) => /^create_web_mv.*\.sql$/.test(f)).sort()
    : []
  const cles = new Set<string>()
  for (const f of sources) for (const c of clesDeComptageSql(lire(path.join(dir, f)))) cles.add(c)
  return { cles: [...cles].sort(), sources: sources.map((f) => path.join('scripts', f)) }
}

/**
 * ⛔ Le motif des clés, avec son garde-fou contre la famille VIDE. Un motif `\b(?:)\b` ne
 * serait pas inerte : il matcherait entre deux caractères de mot, donc accuserait toutes les
 * routes d'un coup (même piège que `previewCacheCablage`). On échoue fort, sur la cause.
 */
export function motifDesCles(famille: FamilleDeCles): RegExp {
  if (famille.cles.length === 0) {
    throw new Error(
      '⛔ Aucune colonne de comptage dérivée de `scripts/create_web_mv*.sql` : l’anneau 1 est DÉSARMÉ. ' +
        'Vérifier que les scripts existent et que leurs colonnes de comptage sont écrites `<agrégat>(…) AS <alias>`.'
    )
  }
  return new RegExp(`\\b(?:${famille.cles.join('|')})\\b`)
}

// ── Graphe d'appels par symbole ───────────────────────────────────────────────────────────

interface Morceau {
  /** Nom déclaré, ou `null` pour les instructions de premier niveau hors déclaration. */
  readonly nom: string | null
  readonly defaut: boolean
  /** Première ligne (0-indexée) dans le fichier. */
  readonly debut: number
  /** Texte sans commentaires (chaînes conservées) : pour suivre les identifiants. */
  readonly texte: string
  /** Code plus littéraux SQL (voir `vues`) : là où une clé de vue compte. */
  readonly lisible: string
  /** Littéraux SQL seuls : là où un agrégat compte. */
  readonly sql: string
}

interface Import {
  readonly local: string
  readonly importe: string // 'default', '*' ou le nom exporté
  readonly module: string // chemin absolu résolu
}

interface Module {
  readonly fichier: string
  readonly morceaux: readonly Morceau[]
  readonly imports: readonly Import[]
  /** `export { a as b } from 'x'` et `export * from 'x'`. */
  readonly reexports: readonly { readonly expose: string; readonly importe: string; readonly module: string }[]
  readonly etoiles: readonly string[]
}

const RE_DECLARATION =
  /^(export\s+)?(default\s+)?(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|var|class|interface|type|enum|abstract\s+class)\s+([A-Za-z_$][\w$]*)/
const RE_EXPORT_DEFAUT = /^export\s+default\b/
/** Première ligne d'une déclaration de données : `[export] const X[: T] = [` ou `= {` (ou `Object.freeze(`). */
const RE_DONNEES = /^(?:export\s+)?const\s+[\w$]+\s*(?::.+?)?=\s*(?:\[|\{|Object\.freeze\()/
const RE_IDENT = /[A-Za-z_$][\w$]*/g

function resoudre(depuis: string, spec: string, racine: string): string | null {
  let base: string
  if (spec.startsWith('@/')) base = path.join(racine, 'src', spec.slice(2))
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(depuis), spec)
  else return null
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (/\.tsx?$/.test(c) && fs.existsSync(c) && fs.statSync(c).isFile()) return c
  }
  return null
}

/** Un littéral de chaîne est du SQL s'il en porte la syntaxe (mots-clés en capitales, ou `select … from`). */
export function estDuSql(contenu: string): boolean {
  return (
    /\b(?:SELECT|FROM|WHERE|GROUP\s+BY|ORDER\s+BY|JOIN|UNION|HAVING|FILTER|DISTINCT)\b|\bAS\s+[a-z_]/.test(contenu) ||
    /\bselect\b[\s\S]*\bfrom\b/i.test(contenu) ||
    RE_AGREGAT.test(contenu)
  )
}

/**
 * Deux vues d'une source sans commentaires, de même longueur et aux sauts de ligne alignés :
 *   - `lisible` : le code, plus le contenu des SEULS littéraux SQL. Un `'nb_obs'` nu (nom de
 *     colonne dans un registre), un libellé, un message de journal y sont blanchis ;
 *   - `sql` : le contenu des seuls littéraux SQL, le reste blanchi.
 *
 * ⚠️ Pourquoi : mesuré le 2026-09-29, sans ce tri, cinq routes de configuration (`admin/config`,
 * `site-info`…) étaient accusées de servir un chiffre parce que le registre des statistiques
 * porte `tableColumns: ['label', 'nb_sp', 'nb_obs']` et une phrase d'aide qui cite `(nb_obs)`.
 * Une clé dans du CODE (`row.nb_obs`, `{ nb_obs: number }`) ou dans du SQL est une lecture ;
 * une clé dans une phrase ou un nom de colonne affiché n'en est pas une.
 */
export function vues(propre: string): { lisible: string; sql: string } {
  const masque = masqueChaines(propre)
  const lisible = masque.split('')
  const sql = propre.replace(/[^\n]/g, ' ').split('')
  let ouvert: { quote: string; debut: number } | null = null
  for (let i = 0; i < masque.length; i++) {
    const c = masque[i]
    if (ouvert) {
      if (c === ouvert.quote || (c === '\n' && ouvert.quote !== '`')) {
        const contenu = propre.slice(ouvert.debut + 1, i)
        if (estDuSql(contenu)) {
          for (let k = ouvert.debut + 1; k < i; k++) {
            lisible[k] = propre[k]
            sql[k] = propre[k]
          }
        }
        ouvert = null
      }
      continue
    }
    if (c === "'" || c === '"' || c === '`') ouvert = { quote: c, debut: i }
  }
  return { lisible: lisible.join(''), sql: sql.join('') }
}

export class Graphe {
  private readonly modules = new Map<string, Module>()
  constructor(private readonly racine: string) {}

  module(fichier: string): Module {
    const deja = this.modules.get(fichier)
    if (deja) return deja
    const propre = stripComments(lire(fichier))
    const { lisible, sql } = vues(propre)
    const lignes = propre.split('\n')
    const lignesLisibles = lisible.split('\n')
    const lignesSql = sql.split('\n')

    // Découpage en morceaux de premier niveau (colonne 0, mise en forme Prettier).
    const morceaux: Morceau[] = []
    let courant: { nom: string | null; defaut: boolean; debut: number } = { nom: null, defaut: false, debut: 0 }
    const clore = (fin: number) => {
      if (fin <= courant.debut) return
      morceaux.push({
        ...courant,
        texte: lignes.slice(courant.debut, fin).join('\n'),
        lisible: lignesLisibles.slice(courant.debut, fin).join('\n'),
        sql: lignesSql.slice(courant.debut, fin).join('\n'),
      })
    }
    lignes.forEach((l, i) => {
      const d = RE_DECLARATION.exec(l)
      const defaut = RE_EXPORT_DEFAUT.test(l)
      if (d || defaut || /^(import|export)\b/.test(l)) {
        clore(i)
        courant = { nom: d ? d[3] : null, defaut, debut: i }
      }
    })
    clore(lignes.length)

    const imports: Import[] = []
    const reexports: { expose: string; importe: string; module: string }[] = []
    const etoiles: string[] = []
    const reImport = /^import\s+(type\s+)?([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gm
    let m: RegExpExecArray | null
    while ((m = reImport.exec(propre)) !== null) {
      if (m[1]) continue // `import type` : aucun code atteint
      const mod = resoudre(fichier, m[3], this.racine)
      if (!mod) continue
      const clause = m[2].trim()
      const ns = /^\*\s+as\s+([\w$]+)$/.exec(clause)
      if (ns) {
        imports.push({ local: ns[1], importe: '*', module: mod })
        continue
      }
      const defaut = /^([\w$]+)\s*(?:,|$)/.exec(clause)
      if (defaut) imports.push({ local: defaut[1], importe: 'default', module: mod })
      const nommes = /\{([\s\S]*)\}/.exec(clause)
      if (nommes) {
        for (const brut of nommes[1].split(',')) {
          const spec = brut.trim()
          if (!spec || /^type\s/.test(spec)) continue
          const [importe, local] = spec.split(/\s+as\s+/).map((x) => x.trim())
          imports.push({ local: local ?? importe, importe, module: mod })
        }
      }
    }
    const reReexport = /^export\s+(type\s+)?(\*|\{[\s\S]*?\})\s+from\s+['"]([^'"]+)['"]/gm
    while ((m = reReexport.exec(propre)) !== null) {
      if (m[1]) continue
      const mod = resoudre(fichier, m[3], this.racine)
      if (!mod) continue
      if (m[2] === '*') {
        etoiles.push(mod)
        continue
      }
      for (const brut of m[2].slice(1, -1).split(',')) {
        const spec = brut.trim()
        if (!spec || /^type\s/.test(spec)) continue
        const [importe, expose] = spec.split(/\s+as\s+/).map((x) => x.trim())
        reexports.push({ expose: expose ?? importe, importe, module: mod })
      }
    }

    const mod: Module = { fichier, morceaux, imports, reexports, etoiles }
    this.modules.set(fichier, mod)
    return mod
  }

  /** Les morceaux qui définissent le symbole exporté `nom` d'un module (suit les ré-exports). */
  exporte(fichier: string, nom: string, vus = new Set<string>()): { fichier: string; morceau: Morceau }[] {
    const cle = `${fichier}#${nom}`
    if (vus.has(cle)) return []
    vus.add(cle)
    const mod = this.module(fichier)
    const trouves = mod.morceaux.filter((x) => (nom === 'default' ? x.defaut : x.nom === nom))
    if (trouves.length) return trouves.map((morceau) => ({ fichier, morceau }))
    // `export { a as b }` sans `from` : le symbole local `a`.
    const alias = new RegExp(`\\b([\\w$]+)\\s+as\\s+${nom.replace(/\$/g, '\\$')}\\b`).exec(
      mod.morceaux.filter((x) => x.nom === null && /^export\s*\{/.test(x.texte)).map((x) => x.texte).join('\n')
    )
    if (alias) return this.exporte(fichier, alias[1], vus)
    const re = mod.reexports.find((r) => r.expose === nom)
    if (re) return this.exporte(re.module, re.importe, vus)
    const importLocal = mod.imports.find((i) => i.local === nom)
    if (importLocal) return importLocal.importe === '*' ? [] : this.exporte(importLocal.module, importLocal.importe, vus)
    return mod.etoiles.flatMap((e) => this.exporte(e, nom, vus))
  }
}

export interface Preuve {
  /** Fichier (relatif à la racine) et ligne (1-indexée) où le signe a été vu. */
  readonly fichier: string
  readonly ligne: number
  readonly signe: 'cle-de-vue' | 'agregat' | 'point-de-passage'
  readonly extrait: string
}

/**
 * La première preuve qu'une route sert un chiffre, ou `null`. Parcours en largeur depuis le
 * fichier de route entier, de symbole en symbole.
 */
export function preuveDeComptage(racine: string, fichierRoute: string, cles: RegExp, graphe = new Graphe(racine)): Preuve | null {
  return preuvesDeComptage(racine, fichierRoute, cles, graphe, 1)[0] ?? null
}

/** Toutes les preuves (jusqu'à `max`), dans l'ordre du parcours : pour les diagnostics. */
export function preuvesDeComptage(
  racine: string,
  fichierRoute: string,
  cles: RegExp,
  graphe = new Graphe(racine),
  max = Infinity
): Preuve[] {
  const trouvees: Preuve[] = []
  const absolu = path.join(racine, fichierRoute)
  const passages = new Set(POINTS_DE_PASSAGE.map((p) => path.join(racine, p)))
  const vus = new Set<string>()
  const file: { fichier: string; morceau: Morceau }[] = graphe.module(absolu).morceaux.map((morceau) => ({ fichier: absolu, morceau }))
  const rel = (f: string) => path.relative(racine, f)

  while (file.length) {
    const { fichier, morceau } = file.shift()!
    const cle = `${fichier}#${morceau.debut}`
    if (vus.has(cle)) continue
    vus.add(cle)

    if (passages.has(fichier)) {
      trouvees.push({ fichier: rel(fichier), ligne: morceau.debut + 1, signe: 'point-de-passage', extrait: morceau.texte.split('\n')[0].trim() })
      if (trouvees.length >= max) return trouvees
    }
    const lignes = morceau.texte.split('\n')
    const lignesLisibles = morceau.lisible.split('\n')
    const lignesSql = morceau.sql.split('\n')
    for (let i = 0; i < lignes.length; i++) {
      const signe = cles.test(lignesLisibles[i]) ? 'cle-de-vue' : RE_AGREGAT.test(lignesSql[i]) ? 'agregat' : null
      if (signe) {
        trouvees.push({ fichier: rel(fichier), ligne: morceau.debut + i + 1, signe, extrait: lignes[i].trim() })
        if (trouvees.length >= max) return trouvees
      }
    }

    // Une structure de DONNÉES (`const X = [ … ]`, `{ … }`) est lue pour ses signes, mais on ne
    // suit pas les symboles qu'elle référence : nommer un registre n'exécute pas ses fonctions.
    // Mesuré le 2026-09-29 : sans cette coupure, cinq routes de configuration étaient accusées,
    // via `adminConfigEffective` → registre des statistiques → extracteurs client → `especeComptable`.
    // ⚠️ Limite assumée : une route qui APPELLERAIT une fonction rangée dans un registre serait
    // vue par ses autres signes (son SQL), pas par ce chemin-là.
    if (fichier !== absolu && RE_DONNEES.test(morceau.texte.split('\n')[0])) continue
    // Un bloc `import` nomme tous les symboles importés, appelés ou non : le suivre rendrait le
    // parcours « par import » au premier saut, ce que l'en-tête exclut. Un symbole importé est
    // suivi depuis le morceau qui l'APPELLE.
    if (morceau.nom === null && /^import\b/.test(morceau.texte)) continue

    const mod = graphe.module(fichier)
    const idents = new Set(morceau.texte.match(RE_IDENT) ?? [])
    for (const id of idents) {
      if (id === morceau.nom) continue
      for (const m of mod.morceaux) if (m.nom === id) file.push({ fichier, morceau: m })
      for (const imp of mod.imports.filter((x) => x.local === id)) {
        if (imp.importe === '*') {
          const reNs = new RegExp(`\\b${id.replace(/\$/g, '\\$')}\\.([\\w$]+)`, 'g')
          let n: RegExpExecArray | null
          while ((n = reNs.exec(morceau.texte)) !== null) file.push(...graphe.exporte(imp.module, n[1]))
        } else file.push(...graphe.exporte(imp.module, imp.importe))
      }
    }
  }
  return trouvees
}

// ── Valves ────────────────────────────────────────────────────────────────────────────────

export interface Valve {
  readonly ligne: number // 1-indexée
  readonly raison: string
  /** Posée sur (ou juste au-dessus d') une déclaration de handler HTTP. */
  readonly attachee: boolean
  /** Les verbes du handler qu'elle précède (vide si égarée). */
  readonly verbes: readonly string[]
}

const VERBES = 'GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS'
const RE_HANDLER = new RegExp(
  `^export\\s+(?:(?:async\\s+)?function\\s+(?:${VERBES})\\b|const\\s+(?:${VERBES})\\b|const\\s*\\{[^}]*\\b(?:${VERBES})\\b)`
)
const RE_VERBE = new RegExp(`\\b(?:${VERBES})\\b`, 'g')
/** Une ligne de commentaire : `//`, ou l'intérieur / la fin d'un bloc `/* … *\/`. */
const RE_LIGNE_COMMENTAIRE = /^\s*(?:\/\/|\/\*|\*)/

/** Les verbes d'une ligne de déclaration de handler (`export const { GET, POST } = …` en porte deux). */
function verbesDe(ligne: string): string[] {
  return RE_HANDLER.test(ligne) ? [...new Set(ligne.match(RE_VERBE) ?? [])] : []
}

/** Les verbes HTTP que le fichier de route exporte. */
export function handlers(source: string): string[] {
  return [...new Set(stripComments(source).split('\n').flatMap(verbesDe))].sort()
}

/**
 * Les valves d'un fichier de route. Bornée à la LIGNE (AC6) : elle vaut pour le handler qu'elle
 * précède (ou qu'elle suit sur la même ligne), des lignes de commentaire (`//` ou bloc JSDoc)
 * pouvant prolonger sa raison. Posée ailleurs, elle est ÉGARÉE, et la garde le dit plutôt que de
 * l'ignorer : une valve qui ne couvre rien se lit comme une valve qui couvre.
 */
export function valves(source: string): Valve[] {
  const lignes = source.split('\n')
  const out: Valve[] = []
  const texteDeCommentaire = (l: string) =>
    l
      .replace(/^\s*(?:\/\/+|\/\*+|\*(?!\/))\s?/, '')
      .replace(/\*\/\s*$/, '')
      .trim()
  lignes.forEach((l, i) => {
    const k = l.indexOf(VALVE)
    if (k < 0 || !/\/\/|\/\*|^\s*\*/.test(l.slice(0, k))) return
    const morceaux = [
      l
        .slice(k + VALVE.length)
        .replace(/\*\/\s*$/, '')
        .trim(),
    ]
    let verbes = verbesDe(l)
    if (verbes.length === 0) {
      let j = i + 1
      while (j < lignes.length && RE_LIGNE_COMMENTAIRE.test(lignes[j])) morceaux.push(texteDeCommentaire(lignes[j++]))
      verbes = j < lignes.length ? verbesDe(lignes[j]) : []
    }
    const raison = morceaux.filter(Boolean).join(' ')
    out.push({ ligne: i + 1, raison, attachee: verbes.length > 0, verbes })
  })
  return out
}

// ── Couverture par les paires ─────────────────────────────────────────────────────────────

/** Forme minimale d'une paire lue par l'anneau : ses surfaces, côté par côté. */
export interface PaireLue {
  readonly id: string
  readonly cotes: Record<'A' | 'B', { readonly nature: 'route' | 'sql'; readonly surfaces: readonly { readonly nom: string }[] }>
}

/** Les chemins `/api/…` qu'un nom de surface désigne (`GET /api/x/[id]/stats/?type=com` → `/api/x/[id]/stats`). */
export function cheminsCites(nom: string): string[] {
  return [...nom.matchAll(/\/api\/[^\s,)?]+/g)].map((m) => m[0].replace(/\/+$/, ''))
}

export interface Couverture {
  /** chemin de route → identifiants des paires qui la nomment. */
  readonly routes: ReadonlyMap<string, readonly string[]>
  /** Côtés de nature `route` dont AUCUNE surface ne désigne une route existante. */
  readonly anomalies: readonly string[]
}

/**
 * Les routes que les paires nomment, lues dans le NOM de leurs surfaces (convention du lot 0 :
 * « … (GET /api/…) »). ⚠️ Un côté de nature `route` qui ne nomme aucune route existante est une
 * anomalie : sinon un renommage de route, ou une faute de frappe dans le nom, retirerait la
 * route de la couverture en silence, et la garde la réclamerait ailleurs sans dire pourquoi.
 * La règle est par CÔTÉ, pas par surface : un côté peut porter une surface calculée côté client
 * sur le feed d'une route déjà nommée (P3, compteur de l'arbre de `/especes`).
 */
export function couverture(paires: readonly PaireLue[], cheminsExistants: ReadonlySet<string>): Couverture {
  const routes = new Map<string, string[]>()
  const anomalies: string[] = []
  for (const p of paires) {
    for (const cote of ['A', 'B'] as const) {
      if (p.cotes[cote].nature !== 'route') continue
      let nommees = 0
      for (const s of p.cotes[cote].surfaces) {
        for (const c of cheminsCites(s.nom)) {
          if (!cheminsExistants.has(c)) {
            anomalies.push(`${p.id}, côté ${cote} : « ${s.nom} » cite ${c}, qui n’est pas une route de src/app/api`)
            continue
          }
          nommees++
          const ids = routes.get(c) ?? []
          if (!ids.includes(p.id)) routes.set(c, [...ids, p.id])
        }
      }
      if (nommees === 0) {
        anomalies.push(`${p.id}, côté ${cote} : de nature « route », mais aucune de ses surfaces ne nomme une route de src/app/api (« … (GET /api/…) »)`)
      }
    }
  }
  return { routes, anomalies }
}

// ── Verdict ───────────────────────────────────────────────────────────────────────────────

export interface EtatRoute {
  readonly chemin: string
  readonly fichier: string
  readonly preuve: Preuve | null
  readonly valves: readonly Valve[]
  /** Les verbes HTTP exportés : une valve ne couvre que le handler qu'elle précède. */
  readonly handlers: readonly string[]
}

export function etatDesRoutes(racine: string, cles: RegExp): EtatRoute[] {
  const graphe = new Graphe(racine)
  return fichiersRoutes(racine).map((fichier) => {
    const source = lire(path.join(racine, fichier))
    return {
      chemin: cheminDeRoute(fichier),
      fichier,
      preuve: preuveDeComptage(racine, fichier, cles, graphe),
      valves: valves(source),
      handlers: handlers(source),
    }
  })
}

/**
 * Une raison est une phrase : au moins quatre mots DISTINCTS d'au moins deux lettres ou
 * chiffres. « RAS », « n/a », « x y z », « TODO TODO TODO » ou « pas de contradicteur »
 * (la tautologie de la valve elle-même) n'en sont pas. Un seuil, pas un juge : la relecture
 * humaine reste la vraie garde (AC9).
 */
export function raisonRecevable(raison: string | undefined): boolean {
  if (!raison) return false
  const mots = raison
    .toLowerCase()
    .split(/\s+/)
    .map((m) => m.replace(/[^\p{L}\d]/gu, ''))
    .filter((m) => m.length >= 2)
  return new Set(mots).size >= 4
}

/** La marche à suivre, dite UNE fois dans le rapport (D-C1-3 : la valve est la réponse normale). */
export const MARCHE_A_SUIVRE =
  'Pour chaque route qui sert un chiffre, trois réponses, toutes normales :\n' +
  '  1. une paire dans scripts/concordance/paires/ dont une surface la nomme « (GET /api/…) » ;\n' +
  `  2. « // ${VALVE} <raison> » juste au-dessus de son handler : la réponse ATTENDUE pour la plupart ` +
  'des routes, le dépôt en comptant près de 70 pour un plafond de 30 paires ;\n' +
  '  3. une entrée dans scripts/concordance/routesNonCouvertes.ts : un contradicteur existe dans le produit, sa paire est à écrire.\n' +
  '⛔ Le vert de cette garde ne dit PAS que les compteurs concordent : il dit que quelqu’un s’est prononcé.'

/**
 * Tous les manquements, chacun formulé comme ce qu'il faut FAIRE. Liste vide = anneau vert.
 * ⛔ Le vert ne prouve pas que les compteurs concordent (D-C1-7).
 */
export function manquements(
  etats: readonly EtatRoute[],
  cov: Couverture,
  inventaire: Readonly<Record<string, string>>
): string[] {
  const out: string[] = [...cov.anomalies]
  const parChemin = new Map(etats.map((e) => [e.chemin, e]))

  for (const e of etats) {
    const paires = cov.routes.get(e.chemin)
    const posees = e.valves.filter((v) => v.attachee)
    for (const v of e.valves) {
      if (!v.attachee) {
        out.push(`${e.fichier}:${v.ligne} : valve égarée. Elle ne vaut que posée juste au-dessus d’un handler (export GET/POST…).`)
      } else if (!raisonRecevable(v.raison)) {
        out.push(`${e.fichier}:${v.ligne} : valve sans raison. Écrire pourquoi ce chiffre n’a pas de contradicteur (une phrase).`)
      }
    }
    const dansInventaire = Object.prototype.hasOwnProperty.call(inventaire, e.chemin)
    // ⛔ Une valve ne couvre que le handler qu'elle précède : posée sur un `PUT` d'écriture,
    // elle ne doit pas exempter le `GET` du même fichier qui sert le chiffre.
    const couverts = new Set(posees.flatMap((v) => v.verbes))
    const nus = e.handlers.filter((h) => !couverts.has(h))
    if (e.preuve && !paires && !dansInventaire) {
      if (posees.length === 0) {
        out.push(
          `${e.chemin} sert un chiffre (${e.preuve.fichier}:${e.preuve.ligne}, ${e.preuve.signe} : ${e.preuve.extrait}) ` +
            'et personne ne s’est prononcé sur son contradicteur.'
        )
      } else if (nus.length > 0) {
        out.push(
          `${e.fichier} sert un chiffre et sa valve ne couvre pas ${nus.join(', ')} : une valve par handler, ` +
            'ou une paire, ou une entrée d’inventaire pour la route entière.'
        )
      }
    }
    if (!e.preuve && posees.length > 0) {
      out.push(`${e.fichier} porte une valve mais ne sert plus de chiffre : la retirer.`)
    }
    if (paires && posees.length > 0) {
      out.push(`${e.fichier} porte une valve alors que ${paires.join(', ')} la nomme : la valve dit le contraire, la retirer.`)
    }
    if (dansInventaire && posees.length > 0) {
      out.push(`${e.chemin} est à la fois à l’inventaire et sous valve : garder une seule déclaration.`)
    }
  }

  for (const [chemin, raison] of Object.entries(inventaire)) {
    const e = parChemin.get(chemin)
    if (!e) {
      out.push(`${chemin} figure à l’inventaire mais la route n’existe plus : la retirer consciemment de routesNonCouvertes.ts.`)
      continue
    }
    if (!e.preuve) out.push(`${chemin} figure à l’inventaire mais ne sert plus de chiffre : elle n’a plus à y figurer.`)
    const paires = cov.routes.get(chemin)
    if (paires) out.push(`${chemin} figure à l’inventaire alors que ${paires.join(', ')} la nomme : elle est drainée, la retirer.`)
    if (!raisonRecevable(raison)) out.push(`${chemin} figure à l’inventaire sans raison recevable (une phrase, pas « RAS »).`)
  }
  return out
}
