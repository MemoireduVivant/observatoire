// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fix-netlify-vary-params` — **la garde de la CLÉ DE CACHE CDN**.
 *
 * ## Ce que cette garde empêche, et pourquoi rien ne l'empêchait avant
 *
 * Les constantes de `src/lib/cacheHeaders.ts` portent un `netlify-vary: query=…` **fermé** :
 * le CDN Netlify ne garde dans sa clé QUE les paramètres qui y sont nommés. Tout paramètre lu
 * par une route mais absent de cette liste fait **collapser** des URLs sémantiquement
 * différentes sur une seule entrée de cache, servie `s-maxage=86400` — donc 24 h.
 *
 * ⛔ **C'est la TROISIÈME occurrence de cette famille**, et les deux premières sont
 * documentées dans `cacheHeaders.ts` lui-même (`?type=com` vs `?type=znieff` ; `?mois=5` vs
 * `?mois=6`). Les deux ont été fermées **à la main**, sans garde : la route suivante qui lirait
 * un paramètre neuf ne rougirait nulle part. La troisième est arrivée exactement ainsi — le
 * choroplèthe est passé du contrat 4D (`group2|ordre|famille|cd_ref`, présent dans le vary) au
 * contrat 1D (`rang|valeur`, jamais ajouté), et `/api/choropleth/suggestions` est née avec
 * `q`/`parent`. Mesuré en production le 2026-09-14 sur le tenant INTERREG :
 * `?type=com&q=lari` renvoyait la liste des GROUPES (`cache-status: "Netlify Durable"; hit`),
 * et `/api/territoires/choropleth?rang=classe&valeur=Amphibia` peignait la carte avec les
 * chiffres d'un AUTRE filtre — donnée fausse présentée comme vraie.
 *
 * ⚠️ **Le défaut est INVISIBLE hors CDN Netlify** : sur une instance Coolify,
 * `netlify-vary` est inerte et la query entière fait la clé. Un tenant Netlify casse
 * pendant que le tenant de développement fonctionne, sur le MÊME commit. Aucun test de route,
 * aucun E2E, aucun type ne peut voir ça : la faute ne vit pas dans la réponse, elle vit dans
 * l'accord entre la réponse et son en-tête.
 *
 * ## Trois choix de conception, chacun contre une manière de rendre la garde aveugle
 *
 * 1. **Les constantes ET leur `netlify-vary` sont AUTO-DÉCOUVERTS** dans `cacheHeaders.ts`,
 *    jamais recopiés ici — spreads résolus (`{...CACHE_AGGREGATES}` hérite du vary de sa base
 *    tant qu'il ne le redéfinit pas). Une constante ajoutée demain est couverte le jour même.
 * 2. **Les paramètres lus sont suivis À TRAVERS LES HELPERS.** C'est le cœur de la garde, et
 *    l'angle mort qui a doublé la taille du défaut : un premier inventaire par `searchParams.get`
 *    dans les seules routes voyait 4 trous ; en suivant `parseGeoFilterParams`
 *    (`@/lib/fiches/geoFilterParams`, 7 routes) apparaissent `liste_rouge`, `statut_regl`,
 *    `taxo`, `taxo_col`, `groupe` — cinq axes de filtre qu'aucun vary ne nomme. ⛔ Ne jamais
 *    inventorier une famille par la seule forme syntaxique qu'elle emploie aujourd'hui : c'est
 *    la méthode qui a rendu l'inventaire de BAS-1bis aveugle à deux fuites réelles.
 * 3. **Les fichiers sont auto-découverts**, jamais listés.
 *
 * ⛔ **`preview` est EXCLU, et ce n'est pas un oubli** : l'ajouter au `netlify-vary` serait une
 * clé de cache par lien partagé (cardinalité non bornée). Son remède est ailleurs et il existe
 * déjà — `entetesSelonPreview()`, gardé par `previewCacheCablage.test.ts`. Les deux rideaux
 * sont voisins et ne disent PAS la même chose : celui-ci exige la présence au vary, l'autre
 * exige l'absence de cache partagé. Les confondre casserait les deux.
 *
 * Valve : `cache-vary-exempt: <raison>` (bornée au fichier, raison obligatoire).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const API = path.join(SRC, 'app', 'api')
const VALVE = /cache-vary-exempt:/

/**
 * ⛔ Paramètres délibérément HORS clé de cache partagé. Toute entrée ici est une décision
 * documentée, pas une commodité pour faire taire la garde.
 */
const HORS_CLE = new Set([
  // Remède = `entetesSelonPreview` (cache privé), jamais une clé de cache par lien partagé.
  'preview',
])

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

/** Corps `{ … }` équilibré d'une déclaration, à partir de l'index d'ouverture. */
function corpsAccolade(src: string, depuis: number): string {
  const debut = src.indexOf('{', depuis)
  if (debut < 0) return ''
  let profondeur = 0
  for (let i = debut; i < src.length; i++) {
    if (src[i] === '{') profondeur++
    else if (src[i] === '}') {
      profondeur--
      if (profondeur === 0) return src.slice(debut, i + 1)
    }
  }
  return ''
}

interface Constante {
  vary: string[] | null
  spread: string | null
  partage: boolean
}

/**
 * Constantes de `cacheHeaders.ts` : leur `netlify-vary` propre, leur spread éventuel, et si
 * elles écrivent dans un cache PARTAGÉ (`s-maxage`, hérité par spread).
 */
function constantesDeCache(): Map<string, Constante> {
  const src = stripComments(fs.readFileSync(path.join(SRC, 'lib', 'cacheHeaders.ts'), 'utf8'))
  const out = new Map<string, Constante>()

  /**
   * ⚠️ Les `const` de CHAÎNE du module (exportées ou non) sont résolues, car un
   * `netlify-vary` peut légitimement s'écrire `` `query=${VARY_FILTRES_FICHE}` ``. Sans cette
   * substitution la garde ne LIT PAS le vary, retombe sur celui de la constante spreadée et
   * accuse 7 routes à tort : un faux positif est bruyant, donc réparable, mais il pousse à
   * poser des valves — c'est-à-dire à désarmer le rideau pour le faire taire.
   */
  const locales = new Map<string, string>()
  const reLocale = /(?:export\s+)?const\s+([A-Z][A-Z0-9_]*)(?:\s*:\s*string)?\s*=\s*\n?\s*['"`]([^'"`]*)['"`]/g
  let ml: RegExpExecArray | null
  while ((ml = reLocale.exec(src)) !== null) locales.set(ml[1], ml[2])
  const resoudre = (v: string) =>
    v.replace(/\$\{([A-Z][A-Z0-9_]*)\}/g, (_, n) => locales.get(n) ?? `\u0000INCONNU_${n}`)

  const re = /export\s+const\s+([A-Z][A-Z0-9_]*)\s*(?::[^=]*)?=\s*\{/g
  let m: RegExpExecArray | null
  while ((m = re.exec(src)) !== null) {
    const corps = corpsAccolade(src, m.index)
    const vary = /['"]netlify-vary['"]\s*:\s*[`'"]query=([^`'"]*)[`'"]/.exec(corps)
    const spread = /\.\.\.([A-Z][A-Z0-9_]*)/.exec(corps)
    out.set(m[1], {
      vary: vary ? resoudre(vary[1]).split('|').map((s) => s.trim()).filter(Boolean) : null,
      spread: spread ? spread[1] : null,
      partage: /s-maxage/.test(corps) || spread !== null,
    })
  }
  return out
}

/** `netlify-vary` EFFECTIF d'une constante (spread résolu). `null` = aucun vary ⇒ hors périmètre. */
function varyEffectif(nom: string, tout: Map<string, Constante>, vus = new Set<string>()): string[] | null {
  const c = tout.get(nom)
  if (!c || vus.has(nom)) return null
  vus.add(nom)
  if (c.vary) return c.vary
  return c.spread ? varyEffectif(c.spread, tout, vus) : null
}

/** `s-maxage` EFFECTIF (spread résolu) : une constante qui ÉCRASE `Cache-Control` en privé sort. */
function partagePersistant(nom: string, tout: Map<string, Constante>): boolean {
  const c = tout.get(nom)
  if (!c) return false
  const src = stripComments(fs.readFileSync(path.join(SRC, 'lib', 'cacheHeaders.ts'), 'utf8'))
  const re = new RegExp(`export\\s+const\\s+${nom}\\s*(?::[^=]*)?=\\s*\\{`)
  const m = re.exec(src)
  const corps = m ? corpsAccolade(src, m.index) : ''
  // Un `Cache-Control` réécrit APRÈS le spread décide : `private, no-store` n'est pas partagé.
  const cc = /['"]Cache-Control['"]\s*:\s*['"]([^'"]*)['"]/.exec(corps)
  if (cc && /private|no-store/.test(cc[1])) return false
  if (/s-maxage/.test(corps)) return true
  return c.spread ? partagePersistant(c.spread, tout) : false
}

const RE_PARAM = /searchParams\s*\.\s*(?:get|getAll|has)\(\s*['"]([^'"]+)['"]/g
const RE_PARAM_SP = /\bsp\s*\.\s*(?:get|getAll|has)\(\s*['"]([^'"]+)['"]/g

function paramsDuTexte(propre: string): string[] {
  const out = new Set<string>()
  for (const re of [RE_PARAM, RE_PARAM_SP]) {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(propre)) !== null) out.add(m[1])
  }
  return [...out]
}

/** Résout un import local (`@/lib/x`, `./x`) vers un fichier réel. */
function resoudreModule(spec: string, depuis: string): string | null {
  const base = spec.startsWith('@/')
    ? path.join(SRC, spec.slice(2))
    : spec.startsWith('.')
      ? path.resolve(path.dirname(depuis), spec)
      : null
  if (!base) return null
  for (const cand of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
    if (fs.existsSync(cand)) return cand
  }
  return null
}

/**
 * Paramètres lus par une route, **helpers compris**. Granularité MODULE : si un symbole importé
 * d'un module local est réellement APPELÉ dans la route, tous les paramètres lus par ce module
 * comptent. Un module de parse de filtres est cohérent (`geoFilterParams` lit ses 11 axes par
 * deux fonctions qui s'appellent l'une l'autre) ; raisonner par fonction y produirait des trous
 * transitifs sans supprimer un seul faux positif.
 */
function paramsLus(fichier: string, profondeur = 2, vus = new Set<string>()): Set<string> {
  const out = new Set<string>()
  if (vus.has(fichier) || profondeur < 0) return out
  vus.add(fichier)
  const propre = stripComments(fs.readFileSync(fichier, 'utf8'))
  for (const p of paramsDuTexte(propre)) out.add(p)

  const reImport = /import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g
  let m: RegExpExecArray | null
  while ((m = reImport.exec(propre)) !== null) {
    const symboles = m[1].split(',').map((s) => s.split(' as ')[0].trim()).filter(Boolean)
    const cible = resoudreModule(m[2], fichier)
    if (!cible) continue
    const appele = symboles.some((s) => new RegExp(`\\b${s}\\s*\\(`).test(propre))
    if (!appele) continue
    for (const p of paramsLus(cible, profondeur - 1, vus)) out.add(p)
  }
  return out
}

interface Faute {
  route: string
  constante: string
  manquants: string[]
}

function fautes(): Faute[] {
  const constantes = constantesDeCache()
  const noms = [...constantes.keys()]
  if (noms.length === 0) {
    throw new Error(
      '⛔ Aucune constante découverte dans `cacheHeaders.ts` : le rideau est DÉSARMÉ. ' +
        'Vérifier la forme des exports (`export const NOM[: type] = { … }`).'
    )
  }
  const out: Faute[] = []
  for (const f of fichiersTs(API)) {
    const brut = fs.readFileSync(f, 'utf8')
    if (VALVE.test(brut)) continue
    const propre = stripComments(brut)
    const rel = path.relative(SRC, f)
    const params = [...paramsLus(f)].filter((p) => !HORS_CLE.has(p))
    if (params.length === 0) continue
    for (const nom of noms) {
      // La constante doit être ÉMISE par la route (et pas seulement citée en import groupé).
      if (!new RegExp(`\\b${nom}\\b`).test(propre)) continue
      if (!partagePersistant(nom, constantes)) continue
      const vary = varyEffectif(nom, constantes)
      if (!vary) continue // aucun `netlify-vary` ⇒ le CDN varie sur la query entière ⇒ sûr
      const manquants = params.filter((p) => !vary.includes(p))
      if (manquants.length) out.push({ route: rel, constante: nom, manquants: manquants.sort() })
    }
  }
  return out
}

describe('clé de cache CDN — tout paramètre qui change la réponse est dans le `netlify-vary`', () => {
  it('aucune route ne lit un paramètre absent de la clé de cache partagé qu’elle émet', () => {
    const f = fautes()
    const rapport = f
      .map((x) => `  ${x.route}  [${x.constante}]  hors clé: ${x.manquants.join(', ')}`)
      .join('\n')
    expect(
      f,
      'Ces routes servent une réponse qui dépend de paramètres ABSENTS de leur clé de cache CDN.\n' +
        'Sur un tenant Netlify, des URLs différentes collapsent sur UNE entrée servie 24 h :\n' +
        rapport +
        '\n→ ajouter le paramètre au `netlify-vary` de la constante (ou lui donner une constante ' +
        'dédiée, patron `CACHE_AGGREGATES_GEO`/`_STATS`).\n' +
        '⛔ Ne pas répondre par une valve : le symptôme est une donnée FAUSSE affichée comme vraie, ' +
        'invisible hors CDN Netlify.'
    ).toEqual([])
  })

  it('la garde voit bien des routes à cache partagé (sinon elle passerait à vide)', () => {
    const constantes = constantesDeCache()
    const avecVary = [...constantes.keys()].filter(
      (n) => partagePersistant(n, constantes) && varyEffectif(n, constantes)
    )
    expect(avecVary.length).toBeGreaterThanOrEqual(4)
  })

  it('le suivi des helpers est ACTIF (sinon 5 axes de filtre redeviennent invisibles)', () => {
    const route = path.join(API, 'taxons', '[rang]', '[cd_ref]', 'stats', 'route.ts')
    const params = paramsLus(route)
    // Ces cinq-là ne sont lus QUE par `parseGeoFilterParams`, jamais dans le fichier de route.
    for (const p of ['liste_rouge', 'statut_regl', 'taxo', 'taxo_col', 'groupe']) {
      expect(params.has(p), `\`${p}\` doit être vu à travers le helper de parse des filtres`).toBe(true)
    }
  })
  // Story `backlog-fiche-espece-perimetre-sous-especes` (AC18) : `sse` est lu à travers DEUX helpers
  // (`parseGeoFilterParams` et `lireSousEspeces`) et doit être dans les deux familles de clé : celle
  // des filtres de fiche (carte, stats) ET celle de `CACHE_AGGREGATES` (territoires, journalier,
  // observations, obs-distinctes). Témoin qui rougit si l'une des deux listes le perd.
  it('le périmètre de la fiche espèce (`sse`) est vu à travers ses helpers ET figure dans les clés', () => {
    for (const r of ['stats', 'territoires', 'journalier', 'mailles', 'points', 'observations']) {
      const route = path.join(API, 'especes', '[cd_ref]', r, 'route.ts')
      expect(paramsLus(route).has('sse'), `\`sse\` doit être vu dans especes/${r}`).toBe(true)
    }
    const constantes = constantesDeCache()
    for (const nom of ['CACHE_AGGREGATES', 'CACHE_AGGREGATES_GEO', 'CACHE_AGGREGATES_STATS']) {
      expect(varyEffectif(nom, constantes), nom).toContain('sse')
    }
  })
})
