// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story B2 (`backlog-perf-catalogue-poids-mort-et-barre-oblique`, D5/AC10/AC10-bis) —
 * **GARDE STATIQUE de la barre oblique finale des URL d'API.**
 *
 * ## Le défaut, et pourquoi c'est une CLASSE et pas une ligne
 *
 * [`next.config.js`](../../../next.config.js) déclare `trailingSlash: true`. Toute URL `/api/…`
 * écrite **sans** barre finale reçoit donc un **308** avant d'atteindre sa route. Vérifié en
 * production le 2026-09-16 sur `bas-biodivhdf.memoireduvivant.com` :
 *
 * ```
 * HEAD /api/especes/catalogue   → HTTP/2 308, location: /api/especes/catalogue/
 * HEAD /api/especes/catalogue/  → HTTP/2 200
 * ```
 *
 * Le harnais l'a compté sur les **deux** ouvertures consécutives de `/especes/` (`nb_3xx: 2`,
 * identique sur ESP-1 et ESP-2) : l'aller-retour n'est **jamais amorti** par le cache navigateur,
 * il est repayé à chaque visite, et il tombe devant la requête la plus lourde de la page.
 *
 * ⛔ **Le dépôt avait déjà payé ce défaut trois fois sans jamais poser de garde** : les hooks de
 * fiche (corrigés story par story, par des assertions d'URL exactes), puis l'**AC16 de la matrice
 * A6** — *« 20 réponses HTTP 308, la sonde interrogeait `/api/health` »*, **0 relevé exploitable**,
 * et un résumé automatique qui a publié un « max waitingCount : 0 » qui était une invention. Le
 * dépôt compte **trente-huit** gardes de câblage (les fichiers `…Cablage….test.ts`) — preview, cache,
 * triage des coupures, périmètre de règnes, grille de mailles — et **aucune** ne regardait la
 * barre finale. C'est pourquoi le défaut est revenu trois fois : on corrigeait l'exemplaire
 * signalé, jamais la classe.
 *
 * ⚠️ **Échec MUET de bout en bout.** Rien ne casse : la réponse arrive, avec un aller-retour de
 * plus. Aucun test, aucun type, aucun lint ne peut le voir — `fetch('/api/x')` et
 * `fetch('/api/x/')` ont la même signature et le même résultat.
 *
 * ## Ce que la garde exige, et où
 *
 * Tout littéral d'URL `/api/…` de `src/**` porte sa barre finale **avant** la query string
 * (forme `/api/x/?y=1`, celle qu'emploie déjà `useFicheEspeceData.ts`). ⚠️ La barre APRÈS le `?`
 * (`/api/x?y=1/`) est une autre URL, pas une correction : le chemin testé est donc toujours la
 * partie qui précède `?` et `#`.
 *
 * Valve : `barre-oblique-exempt: <raison>`, **bornée à la ligne** (ou au commentaire attenant) —
 * jamais en tête de fichier, qui exempterait aussi ce qu'on y ajoutera demain.
 *
 * ⛔ **`src/app/api/**` est hors périmètre** : ces fichiers *sont* les routes, pas leurs
 * appelants, et les URL qu'on y lit sont des chemins de tiers ou des motifs de comparaison.
 *
 * ## ⛔ Les QUATRE exemptions vivent DANS LE CODE, jamais en valves (AC10-bis)
 *
 * Une garde qu'on désarme sept fois le premier jour est une garde que personne ne rallume. Et
 * deux de ces familles ne sont pas du confort : **slasher l'une casse l'URL, slasher l'autre
 * désarme une garde de sécurité**.
 *
 * | # | Famille | Ce que la barre casserait |
 * |---|---|---|
 * | E1 | **Commentaires** (`stripComments`) | ⛔ Sans lui le balayage remonte **217** littéraux pour **70** réels : les trois quarts sont de la prose (en-têtes de module, tables de renvoi, documentation de type). Garde inutilisable, et c'est la première chose qu'on lui reprocherait. Leçon AC14 de B12b, précédent `cacheAdminGouverne.test.ts`. |
 * | E2 | **Chemins à extension de fichier** (`/api/…/{z}/{x}/{y}.png`, gabarit de tuiles) | Hors normalisation `trailingSlash`. Aucun aujourd'hui : le proxy de tuiles HOT, seul cas, a été supprimé (backlog-carte-credits-1). |
 * | E3 | **Bases concaténées plus loin** (`` const base = `/api/taxons/${rang}/${cdRef}` ``) | Le call-site réel est `` `${base}/stats/` ``, **déjà correct**. Slasher la base rendrait `` …/cdRef//stats/ ``. |
 * | E4 | **Tests de préfixe et clés de table normalisée** | ⛔ `proxy.ts` et `previewLien.ts` sont des **gardes de sécurité** : les slasher laisserait passer `/api/admin` nu. Et les clés de `MARQUEUR_PAR_ROUTE` sont comparées **après** `marqueurDeLaRoute()`, qui retire la barre — les slasher rendrait la table **inatteignable**, donc le classement du bac à sable muet. |
 *
 * ⚠️ **E3 et E4 sont prouvées par MUTATION** ci-dessous : une base ou un préfixe réellement
 * slashé doit faire rougir. Sans ce contrôle, une exemption trop large serait indistinguable
 * d'une garde qui marche.
 *
 * ⛔ **CORRECTIF (revue adverse) : E3 exemptait la DÉCLARATION sans jamais vérifier le
 * CALL-SITE.** `URL_API` ne cherche que les littéraux qui CONTIENNENT `/api/` — or
 * `` `${base}/stats/` `` ne contient nulle part le texte `/api/` (il vit dans `base`, une
 * variable), donc ce littéral n'était **jamais scanné du tout**, qu'il porte ou non sa barre.
 * L'ancienne preuve de mutation ne testait que la DÉCLARATION, jamais un usage. `usagesDeBase`
 * ci-dessous ferme ce trou : pour toute base confirmée (déclarée **et** utilisée en `${X}/`
 * au moins une fois), **chaque** usage `` `${X}<suite>` `` est scanné et sa suite doit porter
 * sa barre — sans quoi l'exemption ne prouverait que la base, jamais ce qu'elle sert à
 * construire.
 *
 * ⚠️ **Angle mort résiduel, borné et assumé** : un littéral `/api/…` **multi-lignes** (un
 * template literal étalé sur plusieurs lignes) échappe à `LITTERAL`, dont la classe exclut
 * `\n` pour les guillemets simples/doubles (corrects, un vrai littéral `'…'`/`"…"` ne peut pas
 * contenir un retour à la ligne brut) mais aussi, par construction du même motif, pour les
 * template literals à accent grave — qui, eux, le peuvent légalement. Vérifié le 2026-09-16 :
 * **aucun call-site réel de `src/**` n'a cette forme** aujourd'hui (les deux seuls faux positifs
 * d'un balayage naïf sont des exemples de code en commentaire JSDoc de `db.ts`, déjà retirés par
 * `stripComments`). Un template literal `/api/…` qui se scinderait sur plusieurs lignes demain y
 * échapperait. **Condition de réouverture : le jour où `prettier` ou un développeur enjambe un
 * littéral `/api/…` sur plusieurs lignes** — peu probable (aucune règle de formatage du dépôt
 * ne le provoque), mais réel tant que `LITTERAL` reste mono-ligne.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const VALVE = /barre-oblique-exempt:/

interface Occurrence {
  fichier: string
  ligne: number
  url: string
  chemin: string
  valve: boolean
  exemption: string | null
}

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

/**
 * Tout littéral de chaîne (simple, double ou template) mono-ligne.
 *
 * ⛔ **La garde ne cherche PAS les littéraux qui COMMENCENT par `/api/`, et c'est délibéré.**
 * Le premier jet le faisait, et il était aveugle à `` `${baseUrl}/api/communes/geojson…` ``
 * (`geojsonLoader.ts`) — un appel réel, sans barre, qu'un inventaire par le préfixe ne voit
 * jamais. Même leçon que B11 et BAS-1bis : *ne jamais inventorier une famille par la seule
 * forme qu'elle prend aujourd'hui.* Le segment `/api/` est donc cherché **dans** la valeur,
 * en tête ou juste après une interpolation.
 *
 * ⚠️ **Angle mort hérité, borné et assumé** (commun à toutes les gardes statiques du dépôt) :
 * un littéral qui contient une quote **à l'intérieur d'une interpolation**
 * (`` `${c ? '/api/a' : '/api/b'}` ``) est coupé au premier délimiteur. Aucun call-site du
 * dépôt n'a cette forme ; le jour où l'un l'aura, il échappera au scan.
 */
const LITTERAL = /(['"`])([^'"`\n]*)\1/

/** Le segment `/api/…` d'une valeur de littéral : en tête, ou juste après une interpolation. */
const URL_API = /(?:^|\})(\/api\/[^\s]*)$/

/** Le chemin d'une URL : ce qui précède la query string et le fragment. */
const cheminDe = (url: string) => url.split('?')[0].split('#')[0]

/** Les lignes de commentaire **contiguës** immédiatement au-dessus de `index` (0-basé). */
function commentaireAttenant(lignes: string[], index: number): string[] {
  const out: string[] = []
  for (let i = index - 1; i >= 0 && /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(lignes[i]); i--) out.unshift(lignes[i])
  return out
}

/**
 * La famille d'exemption STRUCTURELLE d'une occurrence, ou `null` si elle doit porter sa barre.
 *
 * ⚠️ Les quatre familles sont reconnues à leur **forme**, jamais à une liste de fichiers ni de
 * numéros de ligne : une liste se périme en silence, et un call-site ajouté demain dans la même
 * forme doit être exempté sans qu'on ait à toucher ce fichier.
 *
 * ⛔ **`E1` (commentaires) n'apparaît pas ici** : il est appliqué en amont, par `stripComments`,
 * parce qu'une prose n'est pas une occurrence à classer — c'est une occurrence à ne pas voir.
 */
function exemptionStructurelle(chemin: string, avant: string, apres: string, source: string): string | null {
  // E2 — chemin à extension de fichier : hors normalisation `trailingSlash`.
  if (/\.[a-z0-9]{2,5}$/i.test(chemin)) return 'E2 extension de fichier'

  // E3 — base concaténée plus loin : `const X = <littéral>` puis `${X}/` ailleurs dans le fichier.
  // ⚠️ Les DEUX moitiés sont exigées : une constante d'URL passée telle quelle à un `fetch`
  // (`const ROUTE_RESET = '/api/admin/reset/'`) n'est PAS une base, et doit porter sa barre.
  const decl = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*$/.exec(avant)
  if (decl && new RegExp('\\$\\{' + decl[1] + '\\}/').test(source)) return 'E3 base concaténée'

  // E4a — test de préfixe ou comparaison de chemin : `startsWith('/api/admin')`, `=== '/api/admin'`.
  // ⛔ Gardes de SÉCURITÉ (`proxy.ts`, `previewLien.ts`) : slasher laisserait passer l'URL nue.
  if (/(?:startsWith|endsWith|includes|indexOf|match|test)\s*\($/.test(avant)) return 'E4 test de préfixe'
  if (/[!=]==?\s*$/.test(avant)) return 'E4 comparaison de chemin'

  // E4b — clé de table normalisée : le littéral OUVRE son expression et est suivi de `:`.
  // ⚠️ « ouvre son expression » (précédé de `{`, `,` ou rien) est ce qui distingue une clé d'objet
  // de la branche d'un ternaire écrit sur une ligne (`c ? '/api/a' : '/api/b'`), où le littéral est
  // précédé d'un `?` et suivi d'un `:` — donc exempté à tort sans cette condition.
  if (/(?:^|[{,])\s*$/.test(avant) && /^\s*:/.test(apres)) return 'E4 clé de table'

  return null
}

/**
 * Les identifiants déclarés `const/let/var X = <littéral '/api/…'>` d'un fichier, **confirmés**
 * comme base E3 (le second membre du prédicat de `exemptionStructurelle` : utilisés au moins
 * une fois ailleurs en `${X}/`). Une déclaration jamais réutilisée comme base n'entre pas ici —
 * elle doit porter sa propre barre, et `exemptionStructurelle` le lui refuse déjà.
 */
export function basesConfirmees(propre: string): string[] {
  const decl = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(['"`])\/api\/[^'"`\n]*\2/g
  const out: string[] = []
  let m: RegExpExecArray | null
  while ((m = decl.exec(propre)) !== null) {
    if (new RegExp('\\$\\{' + m[1] + '\\}/').test(propre)) out.push(m[1])
  }
  return out
}

/**
 * Tous les usages `` `${ident}<suite>` `` d'une base confirmée. `suite` est tout ce qui suit
 * l'interpolation jusqu'à la fin du template literal — chaînes d'interpolations comprises
 * (`` `${base}/${sub}/` `` capture `/${sub}/`, dont `cheminDe` ne regarde que la fin).
 *
 * ⛔ **C'est le correctif du trou trouvé en revue adverse** : avant, seule la DÉCLARATION de
 * `base` était vue par le scan (parce qu'elle contient littéralement `/api/`), jamais ses
 * usages `` `${base}/stats/` `` (qui ne contiennent PAS le texte `/api/`, `/api/` vivant dans
 * la variable). Un usage qui perdrait sa barre finale ne faisait donc rougir personne.
 */
export function usagesDeBase(ident: string, propre: string): { suite: string; index: number }[] {
  const re = new RegExp('\\$\\{' + ident + '\\}([^`]*)', 'g')
  const out: { suite: string; index: number }[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(propre)) !== null) out.push({ suite: m[1], index: m.index })
  return out
}

function occurrences(): Occurrence[] {
  const out: Occurrence[] = []
  for (const f of fichiersTs(SRC)) {
    const rel = path.relative(SRC, f)
    // ⛔ Les routes elles-mêmes, pas leurs appelants.
    if (rel.startsWith('app' + path.sep + 'api' + path.sep)) continue
    const brut = fs.readFileSync(f, 'utf8')
    const lignesBrutes = brut.split('\n')
    const propre = stripComments(brut)
    const re = new RegExp(LITTERAL.source, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(propre)) !== null) {
      const dans = URL_API.exec(m[2])
      if (!dans) continue
      const ligne = propre.slice(0, m.index).split('\n').length
      const debutLigne = propre.lastIndexOf('\n', m.index - 1) + 1
      const finLigne = propre.indexOf('\n', m.index)
      const avant = propre.slice(debutLigne, m.index)
      const apres = propre.slice(m.index + m[0].length, finLigne === -1 ? undefined : finLigne)
      const chemin = cheminDe(dans[1])
      out.push({
        fichier: rel,
        ligne,
        url: dans[1],
        chemin,
        valve: VALVE.test(
          [...commentaireAttenant(lignesBrutes, ligne - 1), lignesBrutes[ligne - 1] ?? ''].join('\n')
        ),
        exemption: exemptionStructurelle(chemin, avant, apres, propre),
      })
    }

    // Les USAGES des bases confirmées : le trou qu'une exemption sur la seule déclaration
    // laissait ouvert (voir le docstring de `usagesDeBase`).
    // ⚠️ `new Set` : `basesConfirmees` rend un NOM par déclaration, pas par identifiant unique
    // (un fichier peut déclarer `const base = …` dans deux fonctions, cas réel de
    // `useFicheTaxonData.ts:127,193`) — sans la déduplication, `usagesDeBase` rescannerait le
    // FICHIER ENTIER une fois par déclaration et compterait chaque usage en double.
    for (const ident of new Set(basesConfirmees(propre))) {
      for (const { suite, index } of usagesDeBase(ident, propre)) {
        const ligne = propre.slice(0, index).split('\n').length
        const chemin = cheminDe(suite)
        out.push({
          fichier: rel,
          ligne,
          url: '${' + ident + '}' + suite,
          chemin,
          valve: VALVE.test(
            [...commentaireAttenant(lignesBrutes, ligne - 1), lignesBrutes[ligne - 1] ?? ''].join('\n')
          ),
          exemption: null,
        })
      }
    }
  }
  return out
}

const fautives = () =>
  occurrences().filter((o) => !o.chemin.endsWith('/') && !o.valve && o.exemption === null)

describe('B2 / AC09-AC10 — toute URL `/api/…` de `src/**` porte sa barre finale', () => {
  it('aucune URL sans barre finale, sauf exemption structurelle ou valve', () => {
    const rapport = fautives().map((o) => `${o.fichier}:${o.ligne}  ${o.url}`)
    expect(
      rapport,
      'Ces URL déclenchent un 308 AVANT d’atteindre leur route (`trailingSlash: true`) :\n  ' +
        rapport.join('\n  ') +
        '\n→ ajouter la barre finale AVANT la query string (`/api/x/?y=1`), ou poser la valve ' +
        '`barre-oblique-exempt: <raison>` sur la ligne.\n' +
        '⚠️ Échec MUET : la réponse arrive quand même, avec un aller-retour de plus, repayé à ' +
        'chaque visite (le cache navigateur ne l’amortit pas).'
    ).toEqual([])
  })

  it('la garde voit bien des URL d’API (sinon elle passerait à vide)', () => {
    // ⚠️ Occurrences SCANNÉES (exemptions comprises), jamais les violations : une assertion sur
    // les violations deviendrait rouge par construction une fois l'AC satisfaite.
    expect(occurrences().length).toBeGreaterThanOrEqual(70)
  })
})

describe('B2 / AC10-bis — les quatre exemptions, prouvées une à une', () => {
  it('E1 — sans `stripComments`, la prose noierait la garde (217 littéraux pour 70 réels)', () => {
    const prose = [
      "/** En-tête de module qui cite `/api/especes/catalogue` dans sa doc. */",
      "// Table de renvoi : /api/territoires/stats, /api/territoires/pheno",
      "const url = '/api/especes/catalogue'",
    ].join('\n')
    const urls = (s: string) =>
      [...s.matchAll(new RegExp(LITTERAL.source, 'g'))].filter((m) => URL_API.test(m[2]))
    expect(urls(prose)).toHaveLength(2) // le littéral + le backtick de la prose
    expect(urls(stripComments(prose))).toHaveLength(1) // le littéral seul
  })

  it('⛔ le scan voit une URL bâtie sur une BASE ABSOLUE, pas seulement celles en tête', () => {
    // La forme que le premier jet de cette garde manquait (`geojsonLoader.ts`) : un inventaire
    // par « le littéral commence par /api/ » est aveugle à `${baseUrl}/api/…`.
    expect(URL_API.exec('${baseUrl}/api/communes/geojson${query}')?.[1]).toBe(
      '/api/communes/geojson${query}'
    )
  })

  it('E2 — un chemin à extension de fichier est exempté, un chemin nu ne l’est pas', () => {
    expect(exemptionStructurelle('/api/tuiles/{z}/{x}/{y}.png', 'tileUrl: ', ',', '')).toMatch(/^E2/)
    expect(exemptionStructurelle('/api/especes/catalogue', 'fetchApi(', ', signal)', '')).toBeNull()
  })

  it('⛔ E3 — une BASE est exemptée, une constante d’URL passée telle quelle NE L’EST PAS', () => {
    const source = 'const base = `/api/taxons/x`\nfetch(`${base}/stats/`)'
    expect(exemptionStructurelle('/api/taxons/x', 'const base = ', '', source)).toMatch(/^E3/)
    // ⚠️ La seconde moitié du prédicat : sans `${ROUTE}/` ailleurs, ce n'est pas une base.
    expect(
      exemptionStructurelle('/api/admin/choropleth-config', 'const ROUTE = ', '', 'const ROUTE = …\nfetch(ROUTE)')
    ).toBeNull()
  })

  it('⛔ E4 — un test de préfixe est exempté ; un `fetch` sur la même route ne l’est pas', () => {
    expect(exemptionStructurelle('/api/admin', "if (nu.startsWith(", ')) return true', '')).toMatch(/^E4/)
    expect(exemptionStructurelle('/api/admin', 'if (pathname === ', ') {', '')).toMatch(/^E4/)
    expect(exemptionStructurelle('/api/admin', 'fetch(', ')', '')).toBeNull()
  })

  it('⛔ E4 — une clé de table est exemptée ; la branche d’un ternaire NE L’EST PAS', () => {
    expect(exemptionStructurelle('/api/admin/stat-info', '  ', ": 'stat_info_overrides',", '')).toMatch(/^E4/)
    // ⚠️ Le piège : `c ? '/api/a' : '/api/b'` a lui aussi un `:` derrière son premier littéral.
    expect(exemptionStructurelle('/api/a', 'const u = c ? ', " : '/api/b'", '')).toBeNull()
  })

  it('⛔ MUTATION — une base ou un préfixe réellement slashé cesse d’être exempté', () => {
    // Si ces deux-là restaient exemptés, l'exemption ne serait pas bornée à sa forme : elle
    // blanchirait aussi la faute qu'elle prétend seulement épargner.
    const source = 'const base = `/api/taxons/x/`\nfetch(`${base}/stats/`)'
    expect(exemptionStructurelle('/api/taxons/x/', 'const base = ', '', source)).toMatch(/^E3/)
    expect(cheminDe('/api/taxons/x/').endsWith('/')).toBe(true) // ⇒ jamais compté fautif
  })

  it('⛔ CORRECTIF revue adverse — `usagesDeBase` voit le CALL-SITE, pas seulement la déclaration', () => {
    // Le trou trouvé : `URL_API` ne matche que les littéraux qui contiennent `/api/`. Un usage
    // `${base}/stats/` ne le contient jamais (le préfixe vit dans `base`), donc l'ancienne garde
    // ne le scannait pas du tout — ni pour l'approuver, ni pour le faire rougir.
    const correct = "const base = `/api/taxons/${rang}/${cdRef}`\nfetch(`${base}/stats/`)"
    expect(basesConfirmees(correct)).toEqual(['base'])
    expect(usagesDeBase('base', correct)).toEqual([{ suite: '/stats/', index: expect.any(Number) }])
    expect(cheminDe('/stats/').endsWith('/')).toBe(true) // ⇒ jamais compté fautif

    // ⛔ MUTATION : le call-site perd sa barre. `basesConfirmees` continue de voir la base
    // (rien n'a changé à sa déclaration ni à `${base}/` ailleurs), mais l'USAGE doit rougir.
    const casse = "const base = `/api/taxons/${rang}/${cdRef}`\nfetch(`${base}/stats`)"
    expect(basesConfirmees(casse)).toEqual(['base'])
    const usages = usagesDeBase('base', casse)
    expect(usages).toHaveLength(1)
    expect(cheminDe(usages[0].suite).endsWith('/')).toBe(false) // ⇒ compté fautif par `occurrences()`
  })

  it('un usage à plusieurs interpolations reste vérifié sur sa FIN, pas son milieu', () => {
    const source = "const base = `/api/x/${a}`\nfetch(`${base}/${sub}/`)"
    expect(basesConfirmees(source)).toEqual(['base'])
    const [{ suite }] = usagesDeBase('base', source)
    expect(suite).toBe('/${sub}/')
    expect(cheminDe(suite).endsWith('/')).toBe(true)
  })
})

describe('B2 / R10 — la barre va AVANT la query string, jamais après', () => {
  it('`/api/x/?y=1` est correct, `/api/x?y=1` et `/api/x?y=1/` ne le sont pas', () => {
    expect(cheminDe('/api/especes/catalogue/?a=1').endsWith('/')).toBe(true)
    expect(cheminDe('/api/especes/catalogue?a=1').endsWith('/')).toBe(false)
    // ⛔ La faute que R10 nomme : la barre posée après le `?` désigne une AUTRE ressource.
    expect(cheminDe('/api/especes/catalogue?a=1/').endsWith('/')).toBe(false)
  })
})

describe('B2 / AC10 — la valve est bornée à la ligne', () => {
  it('une ligne de code entre le commentaire et l’URL COUPE la valve', () => {
    const lignes = ["// barre-oblique-exempt: raison légitime", "fetch('/api/a')", "fetch('/api/b')"]
    expect(commentaireAttenant(lignes, 1)).toEqual(['// barre-oblique-exempt: raison légitime'])
    expect(commentaireAttenant(lignes, 2)).toEqual([])
  })
})
