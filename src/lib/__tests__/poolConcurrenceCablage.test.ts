// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-concurrence-bornee-pool` (A4, lot A du cadrage perf fiches 2026) —
 * **GARDE STATIQUE de la concurrence bornée sur le pool `pg`** (AC1 à AC4, D3).
 *
 * ## Le mode d'échec, écrit une fois pour ne plus le redécouvrir
 *
 * `await Promise.all(entries.map((e) => uneRequête(e)))` **ne casse rien**. Les données
 * arrivent, la route rend 200, les tests passent, le build passe. Ce qu'il fait, c'est lancer
 * **autant de requêtes simultanées qu'il y a d'éléments** — sept, pour le repli cross-VM des
 * territoires — sur un pool dont `max` vaut **5**. Deux requêtes partent en file d'attente, et
 * les cinq autres **monopolisent le pool pour toute l'instance**, c'est-à-dire pour toutes les
 * autres pages en vol au même instant. Le symptôme est « le site est lent », sur une page qui
 * n'est pas celle qui a déclenché la salve. Aucun test ne peut le voir, aucun type ne peut le
 * voir : `Promise.all(xs)` et `mapAvecConcurrence(xs, n, f)` ont le même résultat.
 *
 * ⚠️ **Et le chemin fautif vit dans un `catch`** — celui du repli `42P01` des instances `mdv`
 * partielles (ex. 3 VMs sur 7). C'est le chemin **nominal** de ces tenants, et il n'a
 * **jamais** été mesuré sur aucune instance. Voir §F1 de la story.
 *
 * ## Le motif, et pourquoi il n'est PAS « `.map(` »
 *
 * Le cadrage (D3) proposait de détecter « un `Promise.all` dont l'argument est un `.map(` ».
 * Mesuré sur le dépôt le 2026-09-13, ce motif laisse filer trois variantes **naturelles** de la
 * même faute : `Promise.all(Array.from(…))`, `Promise.all([...xs])`, et surtout
 * `const ps = xs.map(f); await Promise.all(ps)` — la forme qu'écrit spontanément quiconque
 * déplie une ligne trop longue. Inventorier une famille par la *syntaxe qu'elle emploie
 * aujourd'hui* est la méthode dont `docs/admin-config/bac-a-sable-et-preview.md` garde deux cicatrices (l'inventaire
 * `grep "from 'next/link'"` de BAS-1bis, aveugle aux ancres et aux redirections, avec deux
 * fuites réelles dans son angle mort et la suite au vert).
 *
 * ⇒ Le motif retenu part de la **propriété qui compte**, pas de la syntaxe :
 *
 * | Argument de `Promise.all` | Longueur | Verdict |
 * |---|---|---|
 * | littéral `[a, b, c]` sans `...` | **connue à la lecture** | toléré si ≤ `POOL_MAX` |
 * | littéral `[a, b, c]` de plus de `POOL_MAX` entrées | connue, et trop grande | **rouge** |
 * | tout le reste (`xs.map(…)`, `Array.from(…)`, `ps`, `[...xs]`) | **inconnue** | **rouge sauf valve** |
 *
 * C'est volontairement grossier dans ce sens-là : un faux positif se lève par une valve motivée
 * en une ligne, un faux négatif se découvre en production sur le tenant d'un client.
 *
 * ## Périmètre : les fichiers qui atteignent `@/lib/db`, DIRECTEMENT OU NON (AC2)
 *
 * Un `Promise.all` ne devient un problème de pool que si ses promesses finissent en requêtes.
 * La garde construit donc le graphe d'imports de `src/**` et retient les fichiers d'où
 * `src/lib/db.ts` est **atteignable**, à n'importe quelle profondeur — 330 fichiers sur 737,
 * mesuré. ⛔ Se limiter aux 72 qui importent `pool` directement aurait été exactement
 * l'inventaire-par-l'import-d'aujourd'hui que la leçon ci-dessus interdit : les deux call-sites
 * de cette story passent par un *service*, et le prochain passera par un autre.
 *
 * ## Les angles morts, écrits plutôt que découverts
 *
 * 1. **Un `Promise.all` sur un littéral court dont un élément est lui-même une salve** n'est pas
 *    vu (`Promise.all([a(), b()])` où `a()` fait sept requêtes). Le rideau se déplace alors dans
 *    `a()`, où la garde le reverra — sauf si `a()` la contourne aussi.
 * 2. **`for (const x of xs) promesses.push(f(x))` puis `await Promise.all(promesses)`** est vu
 *    (argument non littéral), mais `await Promise.all([...promesses, autre])` **ne l'est pas**
 *    si le spread est compté comme un élément : le spread force donc le verdict « longueur
 *    inconnue », c'est pour cela qu'il est traité à part.
 * 3. Les angles morts HÉRITÉS de toutes les gardes statiques d'ici : un alias d'import
 *    (`const P = Promise`) contourne le motif, et `stripComments` n'est pas un parseur
 *    TypeScript. La garde couvre la faute **naturelle**, celle qu'on commet par copier-coller.
 * 4. ⛔ **Le motif voit la COMBINAISON des promesses, jamais leur LANCEMENT** — et ce sont les
 *    lancements qui prennent des clients. `const ps = entries.map(f); for (const p of ps) out.push(await p)`
 *    part à sept simultanément, attend en série, et ne porte **aucun** `Promise.*` : garde verte.
 *    Fermer cette famille demande de suivre le flux, pas un motif — item ouvert
 *    (`A4-revue-1` de `deferred-work.md`). C'est la limite de fond du dispositif, à connaître
 *    avant de lire son vert comme une absence de salve.
 * 5. ⚠️ **Le seuil tolère `POOL_MAX` entrées, pas `POOL_MAX - 1`** — asymétrie **délibérée**
 *    avec la borne que le remède applique, pas un oubli. Une longueur **connue** est une
 *    décision relisible en revue ; une longueur **inconnue** ne l'est pas, et c'est elle que le
 *    rideau existe pour attraper.
 *    ⛔ **RÉÉCRIT LE 2026-09-14 (revue de code d'A7) — les deux faits que ce paragraphe donnait
 *    en exemple sont MORTS, et `A4-revue-2` est fermé.** Il affirmait « deux routes de production
 *    prennent 5 clients sur 5 (`especes/[cd_ref]/stats`, `taxons/[rang]/[cd_ref]/stats`) » et
 *    « les border à 4 ajouterait un aller-retour » : A7/AC4 a fait exactement cela, **sans**
 *    l'aller-retour redouté — la route espèce est à 4 entrées (son 5ᵉ client, le seuil tenant,
 *    est désormais CACHÉ), et la route taxon passe par `mapAvecConcurrence(…, POOL_MAX - 1, …)`.
 *    Le seuil de CETTE garde, lui, n'a pas bougé et n'a pas à bouger ; ce qui a changé est le
 *    code qu'elle citait. ⚠️ C'est le premier texte que lira quiconque touchera ce rideau :
 *    l'y laisser périmé désignait deux routes déjà corrigées et un item déjà clos. La question
 *    du SEUIL de la garde reste ouverte, elle, dans `A7-suite-2`.
 * 6. ⚠️ **La valve est cherchée dans tout le corps de l'appel**, donc une valve posée sur un
 *    appel IMBRIQUÉ, ou un commentaire attenant qui ne fait que CITER la règle, exempte l'appel
 *    englobant. ⇒ Item ouvert (`A4-revue-3`).
 *
 * Valve : `pool-concurrence-exempt: <raison>` — **raison obligatoire et non vide** (AC3), sur
 * les lignes de l'appel ou dans le commentaire qui le précède immédiatement. ⛔ Jamais en tête
 * de fichier : une valve de fichier exempterait aussi ce qu'on y ajoutera demain.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments, masqueChaines } from '@/test/stripComments'
import { POOL_MAX } from '@/lib/db'

const SRC = path.resolve(__dirname, '..', '..')
const DB = path.join(SRC, 'lib', 'db.ts')

/** ⚠️ Raison NON VIDE exigée (AC3) : `pool-concurrence-exempt:` nu ne lève rien. */
const VALVE = /pool-concurrence-exempt:[ \t]*\S/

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

/** Résout un spécificateur d'import (`@/…` ou relatif) vers un fichier de `src/**`. */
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

/**
 * `src/lib/db.ts` est-il atteignable depuis ce fichier ? (AC2)
 *
 * Parcours mémoïsé tolérant aux cycles : un fichier déjà sur la pile courante rend `false` pour
 * CE chemin-là sans être mémoïsé négativement — sinon un cycle d'imports (fréquent entre un
 * service et ses types) blanchirait tout un pan du graphe, en silence.
 */
const ATTEINT = new Set<string>()
const VU_NEGATIF = new Set<string>()
function atteintDb(f: string, pile: Set<string> = new Set()): boolean {
  if (f === DB || ATTEINT.has(f)) return true
  if (pile.has(f)) return false
  pile.add(f)
  for (const d of ARETES.get(f) ?? []) {
    if (atteintDb(d, pile)) {
      ATTEINT.add(f)
      pile.delete(f)
      return true
    }
  }
  pile.delete(f)
  if (pile.size === 0) VU_NEGATIF.add(f)
  return false
}
for (const f of FICHIERS) {
  if (!VU_NEGATIF.has(f)) atteintDb(f)
}
// ⛔ **`db.ts` est dans son propre périmètre, et il faut l'y mettre à la main.** `atteintDb`
// court-circuite sur `f === DB` **avant** tout `ATTEINT.add`, donc le seul fichier qui atteint
// `db.ts` par définition en était le seul exclu : une salve écrite dans le module qui définit
// `max` (un préchauffage de VMs, par exemple) n'aurait levé **aucune** occurrence, suite verte.
// Aucune violation ne s'y cachait au 2026-09-13 — c'était une exposition, pas une faute active,
// exactement la figure déjà payée par le gardien d'INV-003 (cf. `stripComments`).
ATTEINT.add(DB)

// ─── Extraction des occurrences ──────────────────────────────────────────────

interface Occurrence {
  fichier: string
  ligne: number
  forme: 'litteral' | 'inconnue'
  taille: number | null
  extrait: string
  valve: boolean
}

/** Fin de l'expression parenthésée ouverte à `debut` (index du `(`), parenthèses équilibrées. */
export function finAppel(src: string, debut: number): number {
  // ⛔ **Sur la source MASQUÉE** : une parenthèse vue dans une chaîne (`regexp_replace(x, ')', '')`
  // en SQL) déséquilibre le compteur et ferme l'appel trop tôt — l'argument extrait est tronqué et
  // le verdict peut basculer en **vert** sur une vraie salve. Faux négatif, donc muet.
  const m = masqueChaines(src)
  let profondeur = 0
  for (let i = debut; i < m.length; i++) {
    if (m[i] === '(') profondeur++
    else if (m[i] === ')') {
      profondeur--
      if (profondeur === 0) return i
    }
  }
  return src.length - 1
}

const ligneDe = (src: string, index: number) => src.slice(0, index).split('\n').length

/** Les lignes de commentaire **contiguës** immédiatement au-dessus de `index` (0-basé). */
export function commentaireAttenant(lignes: string[], index: number): string[] {
  const out: string[] = []
  for (let i = index - 1; i >= 0 && /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(lignes[i]); i--) out.unshift(lignes[i])
  return out
}

/**
 * Analyse l'argument d'un `Promise.all` : longueur CONNUE (littéral sans spread) ou INCONNUE.
 *
 * ⛔ Un `...spread` dans le littéral force `'inconnue'` : `[...xs, a]` a l'air d'avoir deux
 * entrées et peut en avoir mille. C'est l'angle mort n°2 du bandeau de tête, fermé ici.
 */
export function analyserArgument(argument: string): { forme: 'litteral' | 'inconnue'; taille: number | null } {
  // ⛔ **Structure lue sur la source MASQUÉE** : une virgule vue dans une chaîne
  // (`['a,b', p(), q()]`) compte une entrée de trop, et un crochet vu dans une chaîne déplace le
  // corps du littéral. Sur une garde dont le seuil EST un nombre d'entrées, c'est le troisième
  // exemplaire de la famille déjà corrigée deux fois (virgule finale de Prettier, spread imbriqué).
  const a = masqueChaines(argument).trim()
  if (!a.startsWith('[')) return { forme: 'inconnue', taille: null }
  // Corps du littéral, borné par son crochet fermant apparié.
  let profondeur = 0
  let fin = -1
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '[') profondeur++
    else if (a[i] === ']') {
      profondeur--
      if (profondeur === 0) { fin = i; break }
    }
  }
  if (fin === -1) return { forme: 'inconnue', taille: null }
  // Un littéral suivi d'autre chose (`[a,b].concat(xs)`) n'est plus un littéral.
  // ⚠️ **Sauf `as const`**, qui ne change NI la longueur NI le contenu : c'est l'idiome TypeScript
  // standard pour typer le tuple d'un `Promise.all`, et le refuser accusait un littéral de deux
  // entrées de « longueur inconnue ». Même famille que les deux faux positifs déjà corrigés : il
  // vise les call-sites **les mieux typés**, c'est-à-dire ceux qu'on veut le moins décourager.
  const apres = a.slice(fin + 1).trim()
  if (apres !== '' && !/^as\s+const$/.test(apres)) return { forme: 'inconnue', taille: null }
  const corps = a.slice(1, fin)
  if (corps.trim() === '') return { forme: 'litteral', taille: 0 }
  // ⚠️ **Virgule finale**. Prettier en pose une sur tout littéral multi-ligne, c'est-à-dire sur
  // la silhouette exacte qu'on scanne ici. Compter « virgules de niveau 0 + 1 » donnait donc
  // SIX à un littéral de cinq entrées — mesuré le 2026-09-13 sur
  // `app/api/especes/[cd_ref]/stats/route.ts`, que la garde accusait à tort. ⛔ Un faux positif
  // de +1 n'est pas anodin sur une garde dont le seuil EST un nombre d'entrées : il accuse
  // exactement les call-sites qui se tiennent à la limite, c'est-à-dire les mieux écrits.
  const entrees: string[] = []
  let d = 0
  let debut = 0
  let spreadDeNiveau0 = false
  for (let i = 0; i < corps.length; i++) {
    const c = corps[i]
    if ('([{'.includes(c)) d++
    else if (')]}'.includes(c)) d--
    else if (c === ',' && d === 0) {
      entrees.push(corps.slice(debut, i))
      debut = i + 1
    } else if (c === '.' && d === 0 && corps.startsWith('...', i)) spreadDeNiveau0 = true
  }
  entrees.push(corps.slice(debut))
  // ⚠️ **Le spread ne compte QUE de niveau 0.** `[pool.query(sql, [cd, ...params]), autre()]` a
  // deux entrées et une longueur parfaitement connue : le `...` y vit dans les PARAMÈTRES d'une
  // requête, pas dans le tableau de promesses. Un test naïf sur la chaîne entière le déclarait
  // « longueur inconnue » — mesuré le 2026-09-13 sur `especes/[cd_ref]/stats/route.ts`, dont le
  // littéral de cinq entrées était accusé pour un spread de paramètres SQL. ⛔ C'est le pire
  // genre de faux positif pour cette garde : il vise les routes les mieux paramétrées, celles
  // qui n'interpolent rien dans leur SQL.
  if (spreadDeNiveau0) return { forme: 'inconnue', taille: null }
  return { forme: 'litteral', taille: entrees.filter((e) => e.trim() !== '').length }
}

/**
 * ⚠️ **`race` EST du nombre, et l'exclure était une erreur de catégorie** (revue de code,
 * 2026-09-13). La justification d'origine — « il n'ajoute aucune promesse, il en choisit une » —
 * est vraie du **résultat** et fausse du **pool** : `Promise.race(entries.map((e) => pool.query(…)))`
 * lance les sept requêtes, et n'en attend qu'une. C'est exactement le mode d'échec que ce fichier
 * décrit dans son bandeau — en pire, puisque les six autres continuent après la réponse.
 *
 * ⚠️ **Le paramètre de type explicite aussi** : `Promise.all<number>(xs.map(f))` est du TypeScript
 * parfaitement légal, et le motif d'origine exigeait la parenthèse immédiatement après le nom.
 * Zéro occurrence au 2026-09-13 — c'est-à-dire précisément la situation que la doctrine citée
 * trois fois plus haut décrit comme dangereuse : l'inventaire d'aujourd'hui ne voit pas la forme
 * de demain. Gratuit à fermer, donc fermé.
 */
const MOTIF = /Promise\s*\.\s*(?:all|allSettled|any|race)\s*(?:<[^<>()]*>)?\s*\(/

/** Toutes les occurrences de `Promise.all/allSettled/any` des fichiers qui atteignent `db.ts`. */
export function occurrences(): Occurrence[] {
  const out: Occurrence[] = []
  for (const f of FICHIERS) {
    if (!ATTEINT.has(f)) continue
    const brut = SOURCES.get(f) as string
    const lignesBrutes = brut.split('\n')
    const propre = stripComments(brut)
    const re = new RegExp(MOTIF.source, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(propre)) !== null) {
      const ouvrante = m.index + m[0].length - 1
      const fin = finAppel(propre, ouvrante)
      const debutLigne = ligneDe(propre, m.index)
      const finLigne = ligneDe(propre, fin)
      const argument = propre.slice(ouvrante + 1, fin)
      const brutesDeLAppel = [
        ...commentaireAttenant(lignesBrutes, debutLigne - 1),
        ...lignesBrutes.slice(debutLigne - 1, finLigne),
      ].join('\n')
      const { forme, taille } = analyserArgument(argument)
      out.push({
        fichier: path.relative(SRC, f),
        ligne: debutLigne,
        forme,
        taille,
        extrait: propre.slice(m.index, fin + 1).replace(/\s+/g, ' ').slice(0, 110),
        valve: VALVE.test(brutesDeLAppel),
      })
    }
  }
  return out
}

/** Une occurrence est fautive si sa longueur est inconnue, ou connue et supérieure à `POOL_MAX`. */
const estFautive = (o: Occurrence) =>
  !o.valve && (o.forme === 'inconnue' || (o.taille !== null && o.taille > POOL_MAX))

const rapport = (o: Occurrence[]) => o.map((x) => `${x.fichier}:${x.ligne}  ${x.extrait}`)

// ─── AC1 / AC2 / AC4 — le rideau ─────────────────────────────────────────────

describe('A4 / AC1-AC2-AC4 — aucune salve non bornée sur le pool `pg`', () => {
  it('tout `Promise.all` de longueur inconnue (ou > POOL_MAX) passe par `mapAvecConcurrence`', () => {
    const fautifs = rapport(occurrences().filter(estFautive))
    expect(
      fautifs,
      `Ces attentes groupées peuvent lancer plus de ${POOL_MAX} requêtes SIMULTANÉES sur un pool ` +
        `\`max: ${POOL_MAX}\` :\n  ` +
        fautifs.join('\n  ') +
        '\n→ conduite à tenir, DANS CET ORDRE :\n' +
        '  1. Ces promesses partent-elles vers la BASE, ou vers le réseau ? Un `Promise.all` de ' +
        '`fetch` côté navigateur ne prend AUCUN client de ce pool — le périmètre suit aussi les ' +
        'chaînes de TYPES, donc des fichiers client sont scannés. Erreur de catégorie ⇒ valve ' +
        '(modèle : `src/lib/data/admin.ts`).\n' +
        '  2. `Promise.all` ⇒ `mapAvecConcurrence(items, POOL_MAX - 1, fn)` (@/lib/concurrence) : ' +
        'ordre et sémantique d’erreur identiques. ⛔ **PAS pour `allSettled` / `any` / `race`**, ' +
        'dont le contrat diffère (aucune erreur ne remonte / premier succès / première réponse) : ' +
        'y appliquer ce remède est une RÉGRESSION fonctionnelle, pas une borne. Là, borner le ' +
        'LANCEMENT en amont, ou valver.\n' +
        '  3. Longueur bornée par construction ⇒ valve `pool-concurrence-exempt: <raison>` sur ' +
        'l’appel ou le commentaire qui le précède immédiatement.\n' +
        '⚠️ Échec MUET : les données arrivent, la route rend 200, et c’est une AUTRE page de ' +
        'l’instance qui attend un client du pool.'
    ).toEqual([])
  })

  it('la garde voit bien des attentes groupées (sinon elle passerait à vide)', () => {
    // ⚠️ Occurrences SCANNÉES (valves comprises), jamais les violations : sinon l'assertion
    // devient rouge par construction une fois l'AC satisfaite.
    // ⚠️ **Plancher à 15, pas au compte du jour.** Il était à 25 pour 26 occurrences réelles :
    // fusionner deux `Promise.all` d'un même écran — nettoyage parfaitement légitime — faisait
    // rougir un rideau qui parle de salves, alors que rien n'avait régressé. Un anti-vide doit
    // détecter un scan VIDE (périmètre cassé, motif cassé), pas ratifier un inventaire.
    expect(occurrences().length).toBeGreaterThanOrEqual(15)
  })

  it('AC2 — le périmètre couvre les fichiers qui n’importent `pool` qu’INDIRECTEMENT', () => {
    // Un importeur DIRECT est dans le périmètre…
    expect(ATTEINT.has(path.join(SRC, 'lib', 'fiches', 'territoiresService.ts'))).toBe(true)
    // …et `app/page.tsx` y est AUSSI sans importer `db` : il y arrive par `getAppMode` → `appMode`.
    const page = path.join(SRC, 'app', 'page.tsx')
    expect(ATTEINT.has(page)).toBe(true)
    expect([...(ARETES.get(page) ?? [])]).not.toContain(DB)

    // ⛔ Et la portée indirecte CONTRIBUE réellement des occurrences — sans quoi le périmètre
    // élargi serait décoratif et personne ne s'en apercevrait. Une garde dont la moitié du
    // périmètre ne scanne rien est une garde à moitié fausse.
    const indirectes = occurrences().filter(
      (o) => ![...(ARETES.get(path.join(SRC, o.fichier)) ?? [])].includes(DB),
    )
    expect(
      indirectes.map((o) => `${o.fichier}:${o.ligne}`),
      'aucune occurrence ne vient d’un fichier n’important pas `db` directement',
    ).not.toEqual([])
  })

  it('AC2 — les trois formes `all` / `allSettled` / `any` sont couvertes', () => {
    expect(MOTIF.test('await Promise.all(ps)')).toBe(true)
    expect(MOTIF.test('await Promise.allSettled(ps)')).toBe(true)
    expect(MOTIF.test('await Promise.any(ps)')).toBe(true)
    // ⛔ `Promise.race` est DANS le périmètre depuis la revue de code : il n'ajoute aucune
    // promesse au RÉSULTAT, mais il les LANCE toutes, et ce sont les lancements qui prennent des
    // clients. L'assertion inverse verrouillait l'exclusion, donc la fermeture exigeait de la
    // défaire — un test qui grave une décision fausse coûte plus cher que pas de test.
    expect(MOTIF.test('await Promise.race(ps)')).toBe(true)
    // ⚠️ Et le paramètre de type explicite ne doit pas servir de porte dérobée.
    expect(MOTIF.test('await Promise.all<number>(ps)')).toBe(true)
    // `Promise.resolve` / `Promise.reject` restent hors sujet : une seule promesse, déjà là.
    expect(MOTIF.test('await Promise.resolve(x)')).toBe(false)
  })
})

// ─── AC5 — `POOL_MAX` est une vérité UNIQUE ──────────────────────────────────

describe('A4 / AC5 — aucune seconde vérité sur la taille du pool', () => {
  it('⛔ un `POOL_MAX` recopié dans un mock de test ne peut pas diverger de `db.ts`', () => {
    // ⚠️ Un mock de `@/lib/db` DOIT fournir `POOL_MAX` (Vitest refuse le module sinon — bruyant,
    // donc sûr). Mais rien n'oblige la valeur recopiée à rester la bonne : le jour où `max`
    // bougera, une suite verte exercerait une borne que le produit n'a plus. C'est exactement la
    // divergence muette que F3 existe pour empêcher, déplacée d'un cran dans les tests.
    const racineTests = path.resolve(__dirname, '..', '..')
    const fichiersTest: string[] = []
    const parcours = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) parcours(p)
        else if (/\.test\.tsx?$/.test(e.name)) fichiersTest.push(p)
      }
    }
    parcours(racineTests)

    const divergents: string[] = []
    let vus = 0
    for (const f of fichiersTest) {
      const propre = stripComments(fs.readFileSync(f, 'utf8'))
      // ⚠️ **Les DEUX formes d'un mock** : `POOL_MAX: 5` dans l'objet rendu par la factory, et
      // `const POOL_MAX = 5` suivi du raccourci `{ …, POOL_MAX }` — la forme qu'écrit
      // spontanément quiconque réutilise la valeur deux fois dans le même fichier. Le motif
      // d'origine ne voyait que la première, et le commentaire du mock affirmait pourtant qu'un
      // `5` recopié « ne peut pas » diverger en silence.
      for (const m of propre.matchAll(/POOL_MAX\s*[:=]\s*([0-9]+)/g)) {
        vus++
        if (Number(m[1]) !== POOL_MAX) {
          divergents.push(`${path.relative(racineTests, f)} → POOL_MAX: ${m[1]} (db.ts dit ${POOL_MAX})`)
        }
      }
    }
    expect(divergents, `Mock(s) désynchronisé(s) de \`db.ts\` :\n  ${divergents.join('\n  ')}`).toEqual([])
    // Anti-vide : si plus aucun mock ne fournit la constante, cette garde ne prouve plus rien.
    expect(vus, 'aucun mock ne fournit `POOL_MAX` — la garde est devenue décorative').toBeGreaterThanOrEqual(1)
  })

  it('`POOL_MAX` est un entier utilisable comme borne (et `POOL_MAX - 1` reste ≥ 1)', () => {
    expect(Number.isInteger(POOL_MAX)).toBe(true)
    expect(POOL_MAX - 1).toBeGreaterThanOrEqual(1)
  })
})

// ─── AC3 — la valve, et ses bornes ───────────────────────────────────────────

describe('A4 / AC3 — la VALVE est bornée, et exige une raison', () => {
  it('⛔ une valve SANS raison ne lève rien', () => {
    expect(VALVE.test('// pool-concurrence-exempt:')).toBe(false)
    expect(VALVE.test('// pool-concurrence-exempt:   ')).toBe(false)
    expect(VALVE.test('// pool-concurrence-exempt: borné à 2 par construction')).toBe(true)
  })

  it('⚠️ une ligne de code entre le commentaire et l’appel COUPE la valve', () => {
    const lignes = [
      '// pool-concurrence-exempt: raison légitime',
      'await Promise.all(a.map(f))',
      'await Promise.all(b.map(f))',
    ]
    expect(commentaireAttenant(lignes, 1)).toEqual(['// pool-concurrence-exempt: raison légitime'])
    expect(commentaireAttenant(lignes, 2)).toEqual([])
  })
})

// ─── Contrôle anti-tautologie ────────────────────────────────────────────────

describe('A4 — ⚠️ contrôle anti-tautologie : la faute rougit, sous ses quatre formes', () => {
  const argumentDe = (s: string) => {
    const i = s.indexOf('(')
    return s.slice(i + 1, finAppel(s, i))
  }

  it('les quatre silhouettes de longueur INCONNUE sont vues', () => {
    const fautes = [
      'await Promise.all(entries.map((e) => countOneType(e, whereCol, whereParam)))',
      'await Promise.all(Array.from(entries, (e) => countOneType(e)))',
      'await Promise.all(promesses)',
      'await Promise.all([...promesses])',
    ]
    for (const f of fautes) {
      expect(MOTIF.test(f), f).toBe(true)
      expect(analyserArgument(argumentDe(f)).forme, f).toBe('inconnue')
    }
  })

  it('⛔ la faute historique de `territoiresService` est bien détectée, EN MULTI-LIGNE', () => {
    // Le code exact qui vivait dans le `catch` de `countBreakdown` avant cette story.
    const faute = 'const counts = await Promise.all(\n  entries.map((e) => countOneType(e, whereCol, whereParam)),\n)'
    const ouvrante = faute.indexOf('(', faute.search(MOTIF))
    expect(analyserArgument(faute.slice(ouvrante + 1, finAppel(faute, ouvrante))).forme).toBe('inconnue')
    // ⛔ Une garde ligne à ligne n'aurait jamais vu l'argument, qui est sur la ligne suivante.
    expect(faute.split('\n')[0]).not.toMatch(/\.map\(/)
  })

  it('un littéral COURT est épargné, un littéral LONG ne l’est pas', () => {
    expect(analyserArgument('[getAppMode(), getDefaultWorld(), searchParams]')).toEqual({ forme: 'litteral', taille: 3 })
    expect(analyserArgument('[a(x, y), b({ p: 1, q: 2 }), c()]')).toEqual({ forme: 'litteral', taille: 3 })
    expect(analyserArgument('[a, b, c, d, e, f, g]')).toEqual({ forme: 'litteral', taille: 7 })
    // ⛔ La virgule finale de Prettier ne compte pas pour une entrée (défaut mesuré le 2026-09-13).
    expect(analyserArgument('[\n  a(),\n  b(),\n  c(),\n  d(),\n  e(),\n]')).toEqual({ forme: 'litteral', taille: 5 })
    expect(estFautive({ fichier: 'x', ligne: 1, forme: 'litteral', taille: 7, extrait: '', valve: false })).toBe(true)
    expect(estFautive({ fichier: 'x', ligne: 1, forme: 'litteral', taille: 3, extrait: '', valve: false })).toBe(false)
  })

  it('⛔ un littéral SUIVI d’une opération n’est plus un littéral', () => {
    expect(analyserArgument('[a, b].concat(autres)').forme).toBe('inconnue')
  })

  it('⛔ le SPREAD ne compte qu’au niveau 0 du tableau de promesses', () => {
    // Spread de PROMESSES : longueur inconnue, rouge.
    expect(analyserArgument('[...promesses, autre()]').forme).toBe('inconnue')
    // Spread de PARAMÈTRES SQL, imbriqué : longueur parfaitement connue (défaut du 2026-09-13).
    expect(analyserArgument('[pool.query(sql, [cd, ...params]), autre()]')).toEqual({
      forme: 'litteral',
      taille: 2,
    })
  })

  it('⚠️ une MENTION en commentaire ne compte jamais', () => {
    expect(stripComments('// on évite `Promise.all(xs.map(f))` ici').includes('Promise.all')).toBe(false)
  })
})

// ─── Le remède lui-même — la garde ne regardait pas sa propre prescription ────

describe('A4 — ⛔ la BORNE passée à `mapAvecConcurrence` est elle-même gardée', () => {
  /**
   * ⛔ **Le trou que la revue de code a trouvé, et il désarmait tout le reste en silence.**
   *
   * Le rideau ci-dessus ne connaît que `Promise.*`. Un call-site qui écrit
   * `mapAvecConcurrence(entries, entries.length, fn)` — ou `POOL_MAX`, ou `42` — lève **zéro**
   * occurrence, la suite est verte, et les sept requêtes repartent simultanément. Autrement dit :
   * le remède prescrit par la garde pouvait être neutralisé sans que la garde le voie.
   *
   * ⚠️ C'est aussi ce qui rend inoffensive l'asymétrie du module lui-même (`concurrence.ts:60`) :
   * `Infinity` replie sur 1, mais `1e9` ou `items.length` donnent `Math.min(limite, n) === n`,
   * c'est-à-dire la salve entière. Le module ne peut pas s'en défendre — il est **pur**, il ne
   * connaît pas `POOL_MAX`. C'est donc au call-site d'être gardé, et c'est ici.
   */
  it('tout appel passe `POOL_MAX - 1` (jamais une longueur, jamais un littéral recopié)', () => {
    const fautifs: string[] = []
    let vus = 0
    for (const f of FICHIERS) {
      const propre = stripComments(SOURCES.get(f) as string)
      // ⚠️ Une constante locale EST une borne légitime — à condition qu'elle dérive de `POOL_MAX`.
      // `territoiresService.ts` nomme la sienne `LIMITE_REPLI_CROSS_VM` pour porter son commentaire :
      // exiger le littéral `POOL_MAX - 1` au call-site punirait le seul call-site documenté.
      const alias = new Set<string>()
      for (const a of propre.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*POOL_MAX\s*-\s*1\b/g)) {
        alias.add(a[1])
      }
      const re = /mapAvecConcurrence\s*(?:<[^<>()]*>)?\s*\(/g
      let m: RegExpExecArray | null
      while ((m = re.exec(propre)) !== null) {
        // ⛔ La DÉCLARATION du helper n'est pas un appel : `function mapAvecConcurrence<T, R>(` a
        // pour « 2ᵉ argument » le paramètre `limite: number`. L'accuser rendait la garde rouge sur
        // le module qu'elle protège.
        if (/\b(?:function|const|let|var)\s*$/.test(propre.slice(Math.max(0, m.index - 40), m.index))) continue
        vus++
        const ouvrante = m.index + m[0].length - 1
        const argument = masqueChaines(propre.slice(ouvrante + 1, finAppel(propre, ouvrante)))
        // 2ᵉ argument, au niveau 0 des parenthèses/crochets/accolades.
        let d = 0
        let debut = -1
        let fin = -1
        let k = 0
        for (let i = 0; i < argument.length; i++) {
          const c = argument[i]
          if ('([{'.includes(c)) d++
          else if (')]}'.includes(c)) d--
          else if (c === ',' && d === 0) {
            k++
            if (k === 1) debut = i + 1
            else if (k === 2) { fin = i; break }
          }
        }
        const borne = (debut === -1 ? '' : argument.slice(debut, fin === -1 ? undefined : fin)).trim()
        if (!/^POOL_MAX\s*-\s*1$/.test(borne) && !alias.has(borne)) {
          fautifs.push(`${path.relative(SRC, f)}:${ligneDe(propre, m.index)}  borne = \`${borne}\``)
        }
      }
    }
    expect(
      fautifs,
      'Ces appels bornent la concurrence sur autre chose que `POOL_MAX - 1` :\n  ' +
        fautifs.join('\n  ') +
        '\n→ la borne DOIT dériver de `db.ts` (une seconde vérité ne suivrait pas le jour où `max` ' +
        'bouge), et laisser UNE connexion au reste du process. ⚠️ `items.length`, `POOL_MAX` nu ou ' +
        'un entier absurde rendent la salve ENTIÈRE : `Math.min(limite, n)` vaut alors `n`, ' +
        'c’est-à-dire exactement le `Promise.all` que ce module remplace — sans repli ni bruit.'
    ).toEqual([])
    // Anti-vide : si plus personne n'appelle le helper, cette garde ne prouve plus rien.
    expect(vus, 'aucun appel à `mapAvecConcurrence` — la garde est devenue décorative').toBeGreaterThanOrEqual(2)
  })
})

// ─── La dépendance implicite dont DEUX gardes dépendent, enfin assertée ──────

describe('A4 — ⚠️ le découpage préserve les LIGNES (sinon la valve accuse un innocent)', () => {
  /**
   * ⛔ **Rien ne verrouillait cette propriété, et deux mécanismes en dépendent.**
   *
   * `occurrences()` calcule ses numéros de ligne sur la source **strippée** (`ligneDe(propre, …)`)
   * puis lit la valve et l'extrait sur la source **brute** (`lignesBrutes`). Si `stripComments`
   * cessait un jour de préserver le nombre de lignes, les deux sens sont mauvais et l'un est muet :
   * soit les valves existantes ne sont plus trouvées (rouge sur des call-sites légitimes, bruyant),
   * soit **la valve d'un AUTRE appel est trouvée par décalage** — rideau vert sur une vraie salve.
   */
  it('`stripComments` et `masqueChaines` conservent la longueur et le compte de lignes', () => {
    const echantillon = [
      "const a = 'texte avec /* faux bloc */ et ) et , dedans'",
      '/* bloc',
      '   multi-ligne */',
      'const b = `gabarit',
      "  sur deux lignes avec ' apostrophe`",
      "// commentaire citant `Promise.all(xs.map(f))`",
      "const c = \"chaîne \\\" échappée\"",
      "const d = <p>l’encart</p>",
    ].join('\n')
    for (const [nom, f] of [['stripComments', stripComments], ['masqueChaines', masqueChaines]] as const) {
      const out = f(echantillon)
      expect(out.length, `${nom} : longueur`).toBe(echantillon.length)
      expect(out.split('\n').length, `${nom} : compte de lignes`).toBe(echantillon.split('\n').length)
    }
    // ⛔ Et `masqueChaines` efface bien le CONTENU — sans quoi il serait l'identité, donc décoratif,
    // et les deux assertions de longueur ci-dessus passeraient pour la pire des raisons.
    expect(masqueChaines("x(')', ',')")).toBe("x(' ', ' ')")
  })

  it('⛔ une parenthèse ou une virgule vue dans une chaîne ne compte plus', () => {
    // Faux NÉGATIF fermé : la parenthèse de la chaîne fermait l'appel trop tôt.
    const faute = `await Promise.all(entries.map((e) => pool.query("SELECT regexp_replace(x, ')', '')")))`
    const ouvrante = faute.indexOf('(', faute.search(MOTIF))
    expect(analyserArgument(faute.slice(ouvrante + 1, finAppel(faute, ouvrante))).forme).toBe('inconnue')
    // Faux POSITIF fermé : la virgule de la chaîne comptait une entrée de trop.
    expect(analyserArgument(`['a,b', p(), q(), r(), s()]`)).toEqual({ forme: 'litteral', taille: 5 })
  })

  it('⚠️ `as const` ne transforme pas un littéral court en « longueur inconnue »', () => {
    expect(analyserArgument('[a(), b()] as const')).toEqual({ forme: 'litteral', taille: 2 })
  })
})
