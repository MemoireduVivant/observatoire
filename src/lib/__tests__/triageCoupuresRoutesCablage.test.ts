// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-triage-coupures-routes-territoires` (B11) — **GARDE STATIQUE du triage des
 * coupures d'infrastructure** (AC06, D8).
 *
 * ## Le mode d'échec, écrit une fois pour ne plus le redécouvrir
 *
 * `POOL_MAX` vaut **5**, une page territoire lance **≈ 14 requêtes**, et les deux routes lourdes
 * retiennent leur client **30 s**. Les suivantes sont donc rejetées à 5 s **sans `code`**.
 * `motifCoupure` sait les classer depuis A7 — mais **quinze routes sur dix-sept ne l'appelaient
 * pas** : leur `catch` rendait `{ error: 'Erreur serveur' }, 500`. Le visiteur attendait cinq
 * secondes et obtenait un trou ; l'exploitant lisait `Erreur API territoires/stats: 500`, et rien
 * d'autre. ⛔ Littéralement « une erreur 500 que personne ne sait rattacher à rien », c'est-à-dire
 * ce que la décision D4 d'A7 existe pour tuer, laissé ouvert sur quinze routes.
 *
 * ## ⛔ Pourquoi une garde STATIQUE, et pas quinze tests de comportement
 *
 * La cible du cadrage est « **zéro route de `src/app/api/territoires/` qui rende une erreur non
 * triée** ». Quinze tests de rendu prouveraient quinze routes et **ne verraient pas la seizième,
 * ajoutée demain** — c'est-à-dire précisément le mode d'échec que ce dépôt a déjà payé plusieurs
 * fois (l'inventaire `grep "from 'next/link'"` de BAS-1bis, aveugle aux ancres et aux
 * redirections, **deux fuites réelles dans son angle mort et la suite au vert**).
 *
 * ⇒ La garde **s'auto-découvre** : elle lit le répertoire, pas une liste de chemins.
 *
 * ## Le motif : un `catch` qui rend un `5xx` doit avoir CONSULTÉ le juge
 *
 * Pas « contient `motifCoupure` » (on peut le lire sans en rien faire), pas « contient 503 » (on
 * peut rendre un 503 pour une autre raison, comme le `native-unavailable` de `gpkg`). La
 * propriété est : **ce `catch` passe par `reponseCoupure()` ou `journaliserCoupureRoute()`**,
 * les deux seules portes du triage.
 *
 * ⚠️ Et quand c'est `reponseCoupure`, **son résultat doit être RENDU**. L'appeler et jeter sa
 * valeur journaliserait la coupure puis rendrait quand même le `500` : une garde verte, un
 * journal juste, et un statut faux — le pire des trois états possibles, parce qu'il a l'air
 * corrigé.
 *
 * ## Le périmètre : les routes qui atteignent `@/lib/db`, DIRECTEMENT OU NON
 *
 * Un `catch` ne peut attraper une coupure que si la requête part de là. La garde construit donc
 * le graphe d'imports de `src/**` et retient les routes d'où `src/lib/db.ts` est **atteignable**,
 * à n'importe quelle profondeur. ⛔ Se limiter à celles qui importent `pool` directement serait
 * l'inventaire-par-l'import-d'aujourd'hui que la leçon ci-dessus interdit.
 *
 * ## Les angles morts, écrits plutôt que découverts
 *
 * 1. **Un `catch` qui ne rend AUCUN `5xx`** n'est pas vu — par construction : il ne peut pas
 *    rendre une erreur non triée. Un `catch` qui avale et rend `200` est un autre débat
 *    (le mensonge muet de D4), et il n'appartient pas à ce rideau.
 * 2. **Un `catch` IMBRIQUÉ dans un autre** est compté deux fois : l'extérieur voit l'appel de
 *    l'intérieur et se croit trié. Aucun cas au 2026-09-15 dans ce répertoire ; si l'un
 *    apparaît, c'est ici qu'il faudra le fermer.
 * 3. **Le `5xx` rendu par une fonction appelée depuis le `catch`** (`return erreurServeur()`)
 *    n'est pas vu : le motif lit le corps du `catch`, pas le graphe d'appels.
 * 4. Angles morts HÉRITÉS de toutes les gardes statiques d'ici : `stripComments` n'est pas un
 *    parseur TypeScript, et un alias contourne tout motif. La garde couvre la faute
 *    **naturelle**, celle qu'on commet en recopiant le `catch` du voisin.
 *
 * Valve : `coupure-exempt: <raison>` — **raison obligatoire et non vide**, sur les lignes du
 * `catch` ou dans le commentaire qui le précède immédiatement. ⛔ Jamais en tête de fichier :
 * une valve de fichier exempterait aussi ce qu'on y ajoutera demain.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments, masqueChaines } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const DB = path.join(SRC, 'lib', 'db.ts')
const RACINE_ROUTES = path.join(SRC, 'app', 'api', 'territoires')

/** ⚠️ Raison NON VIDE exigée : `coupure-exempt:` nu ne lève rien. */
const VALVE = /coupure-exempt:[ \t]*\S/

/** Les DEUX seules portes du triage. */
const PORTES = /\b(reponseCoupure|journaliserCoupureRoute)\s*\(/

// ─── Découverte des fichiers et graphe d'imports ─────────────────────────────

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

function resoudre(spec: string, depuis: string): string | null {
  let base: string
  if (spec.startsWith('@/')) base = path.join(SRC, spec.slice(2))
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(depuis), spec)
  else return null
  for (const c of [base + '.ts', base + '.tsx', path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (fs.existsSync(c)) return c
  }
  return null
}

const FICHIERS = fichiersTs(SRC)
const SOURCES = new Map<string, string>(FICHIERS.map((f) => [f, fs.readFileSync(f, 'utf8')]))
const ARETES = new Map<string, Set<string>>()
for (const f of FICHIERS) {
  const out = new Set<string>()
  for (const m of (SOURCES.get(f) as string).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
    const r = resoudre(m[1], f)
    if (r) out.add(r)
  }
  ARETES.set(f, out)
}

/** `src/lib/db.ts` est-il atteignable depuis ce fichier ? Mémoïsé, tolérant aux cycles. */
const ATTEINT = new Set<string>([DB])
const VU_NEGATIF = new Set<string>()
function atteintDb(f: string, pile: Set<string> = new Set()): boolean {
  if (ATTEINT.has(f)) return true
  if (pile.has(f)) return false
  pile.add(f)
  for (const d of ARETES.get(f) ?? []) {
    if (atteintDb(d, pile)) { ATTEINT.add(f); pile.delete(f); return true }
  }
  pile.delete(f)
  if (pile.size === 0) VU_NEGATIF.add(f)
  return false
}

const ROUTES = fichiersTs(RACINE_ROUTES).filter((f) => path.basename(f) === 'route.ts')
const ROUTES_DB = ROUTES.filter((f) => atteintDb(f))

// ─── Analyse d'un fichier ────────────────────────────────────────────────────

export interface CatchNonTrie {
  ligne: number
  extrait: string
}

/** Fin du bloc `{ … }` ouvert à `debut` (index du `{`), accolades équilibrées, sur source masquée. */
function finBloc(nu: string, debut: number): number {
  const m = masqueChaines(nu)
  let profondeur = 0
  for (let i = debut; i < m.length; i++) {
    if (m[i] === '{') profondeur++
    else if (m[i] === '}') { profondeur--; if (profondeur === 0) return i }
  }
  return nu.length - 1
}

/** Les lignes de commentaire **contiguës** immédiatement au-dessus de `index` (0-basé). */
function commentaireAttenant(lignes: string[], index: number): string[] {
  const out: string[] = []
  for (let i = index - 1; i >= 0 && /^\s*(\/\/|\*|\/\*)/.test(lignes[i]); i--) out.unshift(lignes[i])
  return out
}

/**
 * Rend les `catch` qui rendent un `5xx` **sans** avoir consulté une porte du triage, valve
 * absente. Exportée pour le contrôle anti-tautologie ci-dessous.
 */
export function catchNonTries(source: string): CatchNonTrie[] {
  const nu = stripComments(source)
  const lignesBrutes = source.split('\n')
  const out: CatchNonTrie[] = []
  // ⚠️ Le groupe `(?:\s*\([^)]*\))?` consomme la liaison du `catch`, PARENTHÈSES COMPRISES,
  // avant de chercher le `{` du bloc. Sans lui, une liaison déstructurée (`catch ({ code }) {`)
  // fait matcher `[^{]*` sur le `{` de la déstructuration : `finBloc` referme alors sur CE
  // sous-bloc, `corpsNu` ne contient plus jamais le vrai corps du `catch`, et il est ignoré sans
  // qu'aucun test ne rougisse — exactement l'angle mort qu'AC06/D8 interdit de laisser découvrir.
  for (const m of masqueChaines(nu).matchAll(/\bcatch\b(?:\s*\([^)]*\))?\s*\{/g)) {
    const debutBloc = m.index! + m[0].length - 1
    const fin = finBloc(nu, debutBloc)
    const corpsNu = nu.slice(debutBloc, fin + 1)
    // 1. Ce `catch` peut-il rendre une erreur serveur ? Sinon il est hors sujet.
    if (!/status:\s*5\d\d/.test(masqueChaines(corpsNu))) continue
    // 2. A-t-il consulté une porte du triage ? Masqué : une chaîne qui MENTIONNE
    //    `reponseCoupure(` (log, commentaire redevenu du texte après `stripComments`) ne doit
    //    pas compter comme un appel — sinon le `catch` est classé « trié » à tort.
    const triage = PORTES.test(masqueChaines(corpsNu))
    // 3. ⚠️ Si c'est `reponseCoupure`, son résultat doit être RENDU — l'appeler et jeter sa
    //    valeur donnerait un journal juste et un statut faux, c'est-à-dire l'état qui a l'air
    //    corrigé. Deux formes admises : `return reponseCoupure(…)` et `const x = … ; return x`.
    let rendu = true
    if (triage && /\breponseCoupure\s*\(/.test(corpsNu)) {
      const affectation = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*reponseCoupure\s*\(/.exec(corpsNu)
      rendu = /\breturn\s+reponseCoupure\s*\(/.test(corpsNu) ||
        (affectation !== null && new RegExp(`\\breturn\\s+${affectation[1]}\\b`).test(corpsNu))
    }
    if (triage && rendu) continue
    // 4. Valve ? Cherchée dans la source BRUTE (les commentaires y vivent encore).
    const ligneDebut = source.slice(0, debutBloc).split('\n').length
    const ligneFin = source.slice(0, fin).split('\n').length
    const zone = [
      ...commentaireAttenant(lignesBrutes, ligneDebut - 1),
      ...lignesBrutes.slice(ligneDebut - 1, ligneFin),
    ].join('\n')
    if (VALVE.test(zone)) continue
    out.push({ ligne: ligneDebut, extrait: lignesBrutes[ligneDebut - 1].trim() })
  }
  return out
}

// ─── Les assertions ──────────────────────────────────────────────────────────

describe('AC06 — zéro route de `src/app/api/territoires/` ne rend une erreur NON TRIÉE', () => {
  it('le périmètre est auto-découvert, et il n’est pas vide (garde non tautologique)', () => {
    // ⛔ Si ce compte tombe à zéro, tout le reste de ce fichier est vert pour la MAUVAISE
    // raison. Mesuré le 2026-09-15 : 17 fichiers de route, 17 atteignant `@/lib/db`.
    expect(ROUTES.length, 'aucune route découverte — le répertoire a-t-il bougé ?').toBeGreaterThanOrEqual(17)
    expect(ROUTES_DB.length, 'aucune route n’atteint `@/lib/db` — le graphe d’imports est cassé').toBeGreaterThanOrEqual(15)
  })

  it.each(ROUTES_DB.map((f) => [path.relative(SRC, f), f]))('%s trie ses coupures', (_rel, fichier) => {
    const violations = catchNonTries(SOURCES.get(fichier) as string)
    expect(
      violations,
      violations.length === 0 ? '' :
        `\n⛔ ${path.relative(SRC, fichier)} : ${violations.length} \`catch\` rend un 5xx sans avoir trié.\n` +
        violations.map((v) => `   · ligne ${v.ligne} — ${v.extrait}`).join('\n') +
        `\n\n   Une panne d'infrastructure y sort en 500 ANONYME : le visiteur voit un trou, et\n` +
        `   l'exploitant lit un code qu'il ne peut rattacher à rien. Appeler \`reponseCoupure()\`\n` +
        `   (et RENDRE son résultat), ou \`journaliserCoupureRoute()\` si la route a déjà sa\n` +
        `   réponse dégradée. Si ce \`catch\` n'attrape aucune requête de base, poser la valve\n` +
        `   \`// coupure-exempt: <raison>\` — la raison est obligatoire.`,
    ).toEqual([])
  })

  it('les DEUX portes du triage existent et sont exportées par le module unique', () => {
    const helper = fs.readFileSync(path.join(SRC, 'lib', 'reponseCoupure.ts'), 'utf8')
    expect(helper).toMatch(/export function reponseCoupure\s*\(/)
    expect(helper).toMatch(/export function journaliserCoupureRoute\s*\(/)
  })
})

describe('AC06 — contrôle ANTI-TAUTOLOGIE : le scan MORD réellement', () => {
  // ⛔ Une garde statique qui ne détecte rien est verte pour la même raison qu'une garde
  // correcte, et rien ne les distingue. C'est la leçon de la revue de B1 : « trois gardes ne
  // pouvaient pas rougir ». Les cas ci-dessous sont des `catch` FABRIQUÉS, jamais lus du dépôt.

  const nu = `export async function GET() {
  try { return await f() } catch (error) {
    console.error('Erreur API territoires/x:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}`

  it('détecte le `catch` NU — la forme exacte des quinze routes d’avant B11', () => {
    const v = catchNonTries(nu)
    expect(v).toHaveLength(1)
    expect(v[0].extrait).toContain('catch')
  })

  it('détecte le `catch {` SANS liaison — la forme de `badge/`, la plus piégeuse des dix-sept', () => {
    const sansLiaison = `try { r = await pool.query(s) } catch {
  return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
}`
    expect(catchNonTries(sansLiaison)).toHaveLength(1)
  })

  it('⛔ détecte l’appel dont le RÉSULTAT EST JETÉ : journal juste, statut faux', () => {
    // La forme qui a l'air corrigée. Elle journalise la coupure, puis rend quand même le 500.
    const jete = `try { await f() } catch (error) {
  reponseCoupure(error, { route: 'territoires/x' })
  return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
}`
    expect(catchNonTries(jete)).toHaveLength(1)
  })

  it('accepte les DEUX formes de triage correctes, et la valve motivée', () => {
    const direct = `try { await f() } catch (error) {
  const coupure = reponseCoupure(error, { route: 'territoires/x' })
  if (coupure) return coupure
  return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
}`
    const degrade = `try { await f() } catch (error) {
  const motif = journaliserCoupureRoute(error, { route: 'territoires/x', suite: 'dégradé' })
  if (motif) return degradee()
  return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
}`
    const valve = `try { await f() } catch {
  // coupure-exempt: rendu PNG, aucune requête de base
  return NextResponse.json({ error: 'Erreur rendu' }, { status: 500 })
}`
    expect(catchNonTries(direct)).toEqual([])
    expect(catchNonTries(degrade)).toEqual([])
    expect(catchNonTries(valve)).toEqual([])
  })

  it('⛔ une valve SANS RAISON ne lève rien', () => {
    const nue = `try { await f() } catch {
  // coupure-exempt:
  return NextResponse.json({ error: 'x' }, { status: 500 })
}`
    expect(catchNonTries(nue)).toHaveLength(1)
  })

  it('ignore un `catch` qui ne rend AUCUN 5xx (il ne peut pas rendre une erreur non triée)', () => {
    const quatreCent = `try { await f() } catch {
  return NextResponse.json({ error: 'Paramètre invalide' }, { status: 400 })
}`
    expect(catchNonTries(quatreCent)).toEqual([])
  })

  it('⛔ un `status: 500` vu dans une CHAÎNE n’est pas un rendu (masquage des littéraux)', () => {
    // Sans `masqueChaines`, ce `catch` serait accusé à tort — et un faux positif sur une garde
    // se « corrige » par une valve, c'est-à-dire en creusant un trou là où il n'y avait rien.
    const chaine = `try { await f() } catch (e) {
  logger.debug('la route rendait { status: 500 } avant B11')
}`
    expect(catchNonTries(chaine)).toEqual([])
  })

  it('⛔ mentionner `reponseCoupure(` dans une CHAÎNE ne vaut pas l’avoir appelé', () => {
    // Le pendant du test ci-dessus, côté « porte du triage » : une chaîne qui PARLE de
    // `reponseCoupure(` (log, message d'erreur) ne doit pas classer le `catch` comme trié.
    const chaineDecoy = `try { await f() } catch (error) {
  console.error('utiliser reponseCoupure(error, ctx) ici')
  return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
}`
    expect(catchNonTries(chaineDecoy)).toHaveLength(1)
  })

  it('⛔ détecte le `catch` NON TRIÉ à liaison DÉSTRUCTURÉE', () => {
    // `catch ({ code })` : la parenthèse de la liaison contient elle-même un `{`. Un scanner qui
    // s'arrête à la première `{` après `catch` referme sur CETTE accolade — celle du motif de
    // déstructuration, pas celle du bloc — et ne voit jamais le vrai corps du `catch`.
    const destructure = `try { await f() } catch ({ code, message }) {
  console.error('Erreur API territoires/x:', message)
  return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
}`
    expect(catchNonTries(destructure)).toHaveLength(1)
  })
})
