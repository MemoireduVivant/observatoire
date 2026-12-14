// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-2-routes-api` (BAS-2) — **LE LIVRABLE DURABLE : la garde des
 * en-têtes de cache PARTAGÉ sous preview** (AC7, décision D5).
 *
 * ## Ce que cette garde empêche, et pourquoi rien ne l'empêchait avant
 *
 * Toutes les constantes de `src/lib/cacheHeaders.ts` portent un `netlify-vary: query=…`
 * **fermé**, où `preview` n'apparaît pas. Le CDN Netlify ne garde donc dans sa clé que les
 * paramètres listés : `/api/x` et `/api/x?preview=<b64>` **collapsent sur la même entrée**, avec
 * `s-maxage=86400`. La configuration d'UN visiteur est alors servie à tous les autres pendant
 * 24 h — sans erreur, sans trace, avec toute la suite au vert.
 *
 * ⛔ **BAS-2 est exactement la story qui rend cette fuite réelle**, route par route, en faisant
 * porter le paramètre aux appels du navigateur. Trois revues successives ont fermé les huit
 * routes concernées à la main (BAS-1 en a trouvé deux, BAS-5 une troisième), mais **aucun test
 * du dépôt ne mentionnait `entetesSelonPreview` ni `CACHE_PREVIEW_PRIVE`** : la route suivante
 * qui lira une clé prévisualisable en oubliant le gate ne rougirait nulle part.
 *
 * Le rideau le plus proche (`previewCablage.test.ts`, détour `unstable_cache`) ne se déclenche
 * que sur `unstable_cache(` : il n'a jamais pu voir une route qui pose `CACHE_AGGREGATES` sans
 * gate — ni `territoires/badge`, qui écrivait son `s-maxage` **en littéral**.
 *
 * ## Trois choix de conception, chacun contre une manière de rendre la garde tautologique
 *
 * 1. **Les constantes de cache partagé sont AUTO-DÉCOUVERTES** dans `cacheHeaders.ts` (celles
 *    dont la valeur contient `s-maxage`), jamais recopiées ici. Une 7ᵉ constante ajoutée demain
 *    est couverte le jour de son ajout. `CACHE_PREVIEW_PRIVE` en est naturellement exclue : elle
 *    ne porte pas de `s-maxage`, elle **est** le remède.
 * 2. **Le littéral `s-maxage` compte autant que la constante.** Ne chercher que les constantes
 *    laisserait passer exactement la fuite qui a motivé ce rideau (D6) : `territoires/badge`
 *    n'importait aucune constante et n'avait aucun `netlify-vary`.
 * 3. **Les fichiers sont auto-découverts**, jamais listés. ⛔ Ne pas prouver cette règle par un
 *    grep de noms de routes : c'est la méthode qui a rendu l'inventaire de BAS-1bis aveugle à
 *    deux fuites réelles.
 *
 * ⚠️ **`stripComments` n'est pas un confort ici, il change le VERDICT** : `taxons/…/structure`
 * cite `getRegionRefCdSig` dans son en-tête pour dire qu'elle **ne l'appelle pas**. Sans
 * découpage, la garde accuserait une route qui ne varie pas — donc pousserait à lui poser une
 * valve, donc à normaliser la valve.
 *
 * Valve : `preview-cache-exempt: <raison>`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const API = path.join(SRC, 'app', 'api')
const VALVE = /preview-cache-exempt:/

/**
 * « Lit une clé prévisualisable » — appel direct à l'une des portes, ou import d'un service qui
 * le fait pour la route. La moitié des routes qui varient le font par un **helper**
 * (`getRegionRefCdSig`, `getListeLrPreferee`), c'est-à-dire par le chemin que l'inventaire de
 * BAS-1 avait justement isolé : ne chercher que la porte manquerait la moitié de la liste.
 *
 * ⚠️ **`getEffectiveAdminConfig` en fait partie, et son absence était un trou réel** (revue
 * adverse du 2026-09-04). C'est l'**aiguillage lui-même** : il est `export`é par
 * `adminConfigEffective.ts` et rien n'empêche une route de l'appeler directement plutôt que par
 * l'une des deux portes mémoïsées. Une telle route lirait la charge du visiteur **et** sortirait
 * du périmètre de ce rideau — c'est-à-dire exactement la fuite qu'il existe pour interdire, par
 * la porte d'à côté.
 *
 * ⚠️ **Le périmètre de règnes y est depuis la story `backlog-admin-04b`** : la clé est devenue
 * prévisualisable, et elle est lue par le résolveur ET par cinq services qui l'appliquent pour la
 * route (`getTaxonLbNom`, `getEspeceIdentite`, `getTaxonIdentite`, `resolveGroupeEspece` /
 * `sousEspecesObservees`, `fetchJournalier`). Le cas le plus coûteux est le plus discret : un taxon
 * hors du périmètre prévisualisé rend un payload VIDE, qui partirait 24 h au CDN pour tout le monde.
 * `fetchJournalierBySet` n'y est pas : il lit la VM densité sans filtre de règne.
 *
 * ⛔ **Cet axe-ci est le seul des trois qui reste une ÉNUMÉRATION**, alors que les fichiers et
 * les constantes sont auto-découverts. Ce n'est pas un oubli : « lire une clé prévisualisable »
 * n'a aucune signature syntaxique commune. C'est donc l'endroit où ce rideau vieillit — toute
 * nouvelle porte de lecture du preview doit être ajoutée ICI le jour où elle est écrite.
 */
const LECTEURS =
  /\bgetAdminConfigForRequest(?:Frais)?\s*\(|\bgetEffectiveAdminConfig\s*\(|\bgetRegionRefCdSig\s*\(|\bgetListeLrPreferee\s*\(|\bgetStatutsConfig\s*\(|observationsFiltrablesService|statutFilterService|\bgetPerimetreRegnes\s*\(|\bgetPerimetrePrevisualise\s*\(|\bgetTaxonLbNom\s*\(|\bgetEspeceIdentite\s*\(|\bgetTaxonIdentite\s*\(|\bresolveGroupeEspece\s*\(|\bsousEspecesObservees\s*\(|\bfetchJournalier\s*\(|\bgetSeuilEmprise\s*\(|\bgetSeuilEmprisePrevisualise\s*\(|\bresoudreFiltreAccueil\s*\(|\bfiltreAccueilDeRequete\s*\(/

const GATE = /\bentetesSelonPreview\s*\(/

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
 * Les constantes de `cacheHeaders.ts` qui écrivent dans un cache **PARTAGÉ**, lues dans le
 * fichier source lui-même : `export const NOM ... = { … 's-maxage' … }`.
 */
function constantesDeCachePartage(): string[] {
  const src = stripComments(fs.readFileSync(path.join(SRC, 'lib', 'cacheHeaders.ts'), 'utf8'))
  const out: string[] = []
  // ⚠️ L'annotation de type est **optionnelle** dans ce motif, et ce détail décide de la
  // couverture : les 6 constantes d'aujourd'hui portent toutes `: Record<string, string>`, mais
  // `export const CACHE_X = { … }` (sans annotation, forme la plus naturelle en TS) est
  // parfaitement légal. Exiger le `:` faisait échapper une 7ᵉ constante à l'auto-découverte —
  // en silence, et en ne laissant dans le périmètre du rideau que les routes qui écrivent leur
  // `s-maxage` à la main, c'est-à-dire précisément celles qui n'emploient PAS la constante.
  // Relevé en revue adverse le 2026-09-04, contre la promesse écrite ci-dessus.
  const re = /export\s+const\s+([A-Z][A-Z0-9_]*)\s*(?::[^=]*)?=\s*\{/g
  let m: RegExpExecArray | null
  while ((m = re.exec(src)) !== null) {
    let profondeur = 0
    let fin = m.index
    for (let i = src.indexOf('{', m.index); i < src.length; i++) {
      if (src[i] === '{') profondeur++
      else if (src[i] === '}') {
        profondeur--
        if (profondeur === 0) {
          fin = i
          break
        }
      }
    }
    const corps = src.slice(m.index, fin + 1)
    // Un spread (`...CACHE_AGGREGATES`) hérite du `s-maxage` de sa base : il compte.
    if (/s-maxage/.test(corps) || /\.\.\.[A-Z][A-Z0-9_]*/.test(corps)) out.push(m[1])
  }
  return out
}

interface Route {
  fichier: string
  lit: boolean
  partage: boolean
  gate: boolean
  valve: boolean
  admin: boolean
}

/**
 * ⛔ **Le motif « pose un cache partagé », avec son garde-fou contre la liste VIDE.**
 *
 * Si l'auto-découverte ne rend rien (renommage de `cacheHeaders.ts`, refactor de sa forme
 * d'export), `new RegExp('\\b(?:)\\b|s-maxage')` ne devient pas inerte : `\\b(?:)\\b` matche
 * **entre deux caractères de mot**, donc TOUTES les routes deviennent « à cache partagé » d'un
 * coup. Le rideau ne se tait pas, il hurle sur tout le dépôt — et la sortie de crise évidente
 * est alors de poser des valves partout. On échoue donc **fort et tôt**, sur la cause.
 */
function motifCachePartage(constantes: string[]): RegExp {
  if (constantes.length === 0) {
    throw new Error(
      "⛔ Aucune constante de cache partagé découverte dans `cacheHeaders.ts` : le rideau AC7 " +
        'est DÉSARMÉ. Vérifier la forme des exports (`export const NOM[: type] = { … }`) — un ' +
        'motif vide dégénérerait sinon en « toutes les routes sont à cache partagé ».'
    )
  }
  return new RegExp(`\\b(?:${constantes.join('|')})\\b|s-maxage`)
}

function routes(): Route[] {
  const constantes = constantesDeCachePartage()
  const rePartage = motifCachePartage(constantes)
  return fichiersTs(API).map((f) => {
    const brut = fs.readFileSync(f, 'utf8')
    const propre = stripComments(brut)
    const rel = path.relative(SRC, f)
    return {
      fichier: rel,
      lit: LECTEURS.test(propre),
      partage: rePartage.test(propre),
      gate: GATE.test(propre),
      valve: VALVE.test(brut),
      admin: rel.startsWith(path.join('app', 'api', 'admin') + path.sep),
    }
  })
}

describe('BAS-2 / AC7 — aucune réponse PRÉVISUALISÉE ne part dans un cache PARTAGÉ', () => {
  it('toute route qui lit une clé prévisualisable ET pose un cache partagé porte le gate', () => {
    const fautifs = routes()
      .filter((r) => r.lit && r.partage && !r.gate && !r.valve && !r.admin)
      .map((r) => r.fichier)
    expect(
      fautifs,
      'Ces routes déposent la configuration d’UN visiteur dans le cache CDN PARTAGÉ :\n  ' +
        fautifs.join('\n  ') +
        '\n→ `const enPreview = await requetePorteUnPreview()` puis ' +
        '`entetesSelonPreview(BASE, enPreview)` (@/lib/cacheHeaders).\n' +
        '⚠️ Si la route porte un ETag, le neutraliser aussi sous preview : `entetesSelonPreview` ' +
        'REMPLACE le régime de cache et ne connaît RIEN au 304.\n' +
        '⛔ Ne JAMAIS fermer cette classe en ajoutant `preview` au `netlify-vary` : ce serait une ' +
        'clé de cache par lien partagé, la cardinalité non bornée que l’aiguillage écarte.'
    ).toEqual([])
  })

  it('la garde voit bien des routes qui lisent le preview (sinon elle passerait à vide)', () => {
    // ⚠️ Occurrences SCANNÉES (gate compris), jamais les violations.
    expect(routes().filter((r) => r.lit).length).toBeGreaterThanOrEqual(8)
  })

  it('…et des routes réellement PROTÉGÉES : le gate existe et il est posé', () => {
    expect(routes().filter((r) => r.lit && r.partage && r.gate).length).toBeGreaterThanOrEqual(8)
  })

  it('⛔ la branche `/api/admin` est CLASSÉE, pas trouée — et le classement est VÉRIFIÉ VIDE', () => {
    // Le middleware efface `x-preview-config` sur toute la branche admin : `requetePorteUnPreview()`
    // y est toujours faux, et un écran de configuration doit de toute façon lire la base RÉELLE
    // (BAS-0, décision 5). L'exemption `!r.admin` du premier test s'appuie sur cela.
    //
    // ⛔ **La version d'origine de ce test était VRAIE PAR CONSTRUCTION** (relevé par deux
    // relecteurs indépendants le 2026-09-04) : elle filtrait sur `r.admin`, puis vérifiait que
    // chaque élément retenu commençait par `app/api/admin` — c'est-à-dire le prédicat qui venait
    // de servir au filtre, et vrai à vide de surcroît. Elle ne pouvait échouer sous AUCUNE
    // circonstance, alors qu'elle prétendait empêcher que l'exemption devienne un oubli. C'est
    // exactement la catégorie de test que ce lot dénonce ailleurs.
    //
    // ⇒ Ce qui est affirmé désormais est FALSIFIABLE : **aucune route admin n'est aujourd'hui
    // dans la catégorie exemptée**, donc l'exemption est INERTE. Le jour où une route
    // `/api/admin` se met à lire la porte ET à poser un cache partagé, ce test rougit et force
    // une décision explicite — poser le gate, ou poser la valve avec sa raison.
    const admin = routes().filter((r) => r.admin && r.lit && r.partage && !r.gate && !r.valve)
    expect(
      admin.map((r) => r.fichier),
      '⛔ Une route de `/api/admin` lit désormais une clé prévisualisable ET pose un cache ' +
        'PARTAGÉ. L’exemption `!r.admin` du premier test la couvre en SILENCE : elle reposait ' +
        'sur le fait que le middleware efface `x-preview-config` sur cette branche. Vérifier ' +
        'que c’est encore vrai pour CETTE route, puis poser `entetesSelonPreview(` ou la valve ' +
        '`preview-cache-exempt: <raison>`.'
    ).toEqual([])
  })

  it('⚠️ ANTI-TAUTOLOGIE — le motif attrape un `s-maxage` écrit À LA MAIN', () => {
    // ⛔ C'est LA propriété qui distingue ce rideau d'un rideau décoratif. `territoires/badge`
    // n'importait AUCUNE constante `CACHE_*` : un rideau qui ne chercherait que les constantes
    // serait resté vert sur la seule fuite franche de l'inventaire — celle qui l'a motivé.
    const rePartage = motifCachePartage(constantesDeCachePartage())
    const badgeAvantCorrectif = `
      const adminConfig = await getAdminConfigForRequestFrais()
      return new Response(pngBuffer, {
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
        },
      })`
    expect(LECTEURS.test(badgeAvantCorrectif)).toBe(true)
    expect(rePartage.test(badgeAvantCorrectif)).toBe(true)
    expect(GATE.test(badgeAvantCorrectif)).toBe(false) // ⇒ la fuite rougirait
  })

  it('⚠️ ANTI-TAUTOLOGIE — le motif attrape aussi la substitution d’une constante par son littéral', () => {
    // Sonde de mutation T12(5) : remplacer `CACHE_AGGREGATES` par son `Cache-Control` équivalent
    // écrit à la main ne doit PAS faire sortir la route du périmètre du rideau.
    const rePartage = motifCachePartage(constantesDeCachePartage())
    expect(rePartage.test('return NextResponse.json(p, { headers: CACHE_AGGREGATES })')).toBe(true)
    expect(
      rePartage.test(
        "headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800' }"
      )
    ).toBe(true)
  })

  it('⚠️ ANTI-TAUTOLOGIE — les constantes sont bien AUTO-DÉCOUVERTES, et le remède est exclu', () => {
    const constantes = constantesDeCachePartage()
    expect(constantes).toContain('CACHE_AGGREGATES')
    expect(constantes).toContain('CACHE_GEOMETRIES')
    // Les dérivées par spread héritent du `s-maxage` de leur base : elles doivent compter.
    expect(constantes).toContain('CACHE_AGGREGATES_GEO')
    expect(constantes).toContain('CACHE_AGGREGATES_STATS')
    expect(constantes).toContain('CACHE_AGGREGATES_ADMIN')
    // ⛔ `CACHE_PREVIEW_PRIVE` n'est PAS un cache partagé : c'est le remède.
    expect(constantes).not.toContain('CACHE_PREVIEW_PRIVE')
  })

  it('⚠️ `stripComments` change le VERDICT, il n’est pas cosmétique', () => {
    // Un en-tête de route qui NIE l'appel le cite quand même. `taxons/…/structure` en est
    // l'exemple vivant (« pas de `getRegionRefCdSig` ni de `classifyStatuts` »), et deux gardes
    // du dépôt ont déjà payé cette classe d'erreur.
    //
    // ⚠️ Deux défenses se superposent ici, et il faut savoir laquelle porte quoi : le motif
    // exige la **parenthèse d'appel**, ce qui écarte déjà la citation adossée de `structure` ;
    // `stripComments` est ce qui écarte la mention qui, elle, écrit l'appel en entier — la forme
    // la plus naturelle quand on documente ce qu'on a délibérément choisi de ne pas faire.
    const citationAdossee = ' * source `gn_synthese`, pas de `getRegionRefCdSig` ni de `classifyStatuts`'
    expect(LECTEURS.test(citationAdossee), 'la parenthèse manque ⇒ déjà écarté par le motif').toBe(false)

    const mentionAppelante = " // on n'appelle plus getRegionRefCdSig() ici, le périmètre est résolu en amont"
    expect(LECTEURS.test(mentionAppelante), 'sans découpage, cette route serait ACCUSÉE à tort').toBe(true)
    expect(LECTEURS.test(stripComments(mentionAppelante))).toBe(false)

    // Et le verdict réel sur la route qui a motivé ce test : elle cite `getRegionRefCdSig` sans
    // l'appeler. ⚠️ Depuis la story `backlog-admin-04b`, elle LIT pourtant le preview (le périmètre
    // de règnes, par `getTaxonLbNom`) et porte donc le gate : la preuve porte sur la citation seule.
    const structureRel = path.join('app', 'api', 'taxons', '[rang]', '[cd_ref]', 'structure', 'route.ts')
    const structureBrut = fs.readFileSync(path.join(SRC, structureRel), 'utf8')
    expect(structureBrut).toMatch(/getRegionRefCdSig/)
    expect(/\bgetRegionRefCdSig\s*\(/.test(stripComments(structureBrut))).toBe(false)
    const structure = routes().find((r) => r.fichier === structureRel)
    expect(structure?.lit && structure.gate).toBe(true)
  })
})
