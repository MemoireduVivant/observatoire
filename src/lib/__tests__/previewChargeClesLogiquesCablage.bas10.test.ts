// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-10-cles-logiques-portables` (BAS-10) — **GARDES STATIQUES de
 * la traduction des clés d'API logiques** (T5 : AC6, AC8).
 *
 * ## Les trois modes d'échec, tous MUETS
 *
 * | Rideau | Ce qu'il scanne | Ce que coûterait son absence |
 * |---|---|---|
 * | G1 | toute clé de `CLES_LOGIQUES_API` a une traduction, ou une valve MOTIVÉE | ⛔ une **quatrième** clé logique ajoutée demain serait silencieusement écartée de la charge, exactement comme ces trois-là pendant six stories — et le retour terrain dit que c'est le RÉGLAGE qui manque, pas l'explication |
 * | G2 | la source de `valeurComplete` est un ÉTAT, jamais un appel | `resolveKpiPlacement` rend une CHAÎNE, `resolveStatutsConfig` du camelCase, `resolveLayersConfig` une forme **acceptée mais AMPUTÉE** : lien valide, démonstration fausse (la faute que BAS-5 a payée) |
 * | G3 | tout `save()` d'une clé logique PASSE une valeur complète | le repli est sûr (la clé retombe « hors périmètre ») mais **le réglage ne voyage plus** : la panne que cette story répare, revenue par la porte du câblage — écran normal, suite verte |
 *
 * Même famille que `previewChargeCablage.test.ts` : découpage des commentaires par
 * `@/test/stripComments` (jamais une copie), contrôle **anti-vide** (compter ce qui est SCANNÉ,
 * pas les violations) et contrôle **anti-tautologie** (rejouer la faute et vérifier qu'on la voit).
 *
 * Valve : `cle-logique-non-portable-exempt: <raison>`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import { CLES_LOGIQUES_API, TRADUCTION_CLE_LOGIQUE } from '@/lib/previewCharge'

const SRC = path.resolve(__dirname, '..', '..')
const PRODUCTEUR = 'lib/previewCharge.ts'
const VALVE = /cle-logique-non-portable-exempt:\s*\S/

const lire = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8')
const propre = (rel: string) => stripComments(lire(rel))

// ─── G1 — toute clé logique est TRADUITE, ou porte une valve motivée (AC8) ───

describe('BAS-10 / AC8 · G1 — ⛔ aucune clé logique ne peut rester silencieusement non portable', () => {
  /**
   * Le prédicat, **extrait pour être interrogeable** : c'est lui que la sonde anti-tautologie
   * rejoue avec une quatrième clé fictive. Une garde dont la logique n'est pas exerçable ne
   * peut pas prouver qu'elle mord.
   *
   * ⛔ La découverte part de `CLES_LOGIQUES_API`, **jamais d'un grep du littéral** : le motif
   * « prouver une whitelist par un grep de son fichier source » est déjà consigné comme faux
   * dans `docs/admin-config/share-config.md` — un tel test reste vert quand la clé est déplacée dans le même fichier.
   */
  function nonPrononcees(
    cles: readonly string[],
    table: Record<string, unknown>,
    source: string
  ): string[] {
    return cles.filter((cle) => {
      // ⛔ `Object.hasOwn` + lecture explicite, jamais `table[cle]` nu : l'accès nu traverse la
      // CHAÎNE DE PROTOTYPE, exactement ce que `traduireCleLogique` prend soin d'éviter. Une
      // garde qui commet la faute dont elle protège compte `constructor` ou `toString` comme
      // « traduites » et les écarte en silence (relevé en revue adverse, 2026-09-12).
      const entree = Object.hasOwn(table, cle) ? table[cle] : undefined
      if (entree) return false // traduite : rien à dire
      // Non traduite (absente, ou `null`) : elle DOIT porter sa raison sur sa ligne de la table.
      const ligne = source.split('\n').find((l) => new RegExp(`^\\s*${cle}\\s*:`).test(l))
      return !ligne || !VALVE.test(ligne)
    })
  }

  it('les trois clés du dépôt sont traduites', () => {
    // ⚠️ On lit le fichier BRUT : la valve vit dans un COMMENTAIRE, que `stripComments` retire.
    const orphelines = nonPrononcees(
      CLES_LOGIQUES_API,
      TRADUCTION_CLE_LOGIQUE as unknown as Record<string, unknown>,
      lire(PRODUCTEUR)
    )
    expect(
      orphelines,
      'Ces clés d’API LOGIQUES ne sont ni traduites, ni déclarées non portables :\n  ' +
        orphelines.join('\n  ') +
        '\n→ ajouter une entrée à `TRADUCTION_CLE_LOGIQUE` (@/lib/previewCharge) avec sa clé ' +
        'RÉELLE et sa forme de fusion, ou la déclarer `null` avec une valve ' +
        '`cle-logique-non-portable-exempt: <raison>` sur sa ligne.\n' +
        '⛔ Sans l’un des deux, le réglage est POSTÉ par un écran, REFUSÉ en bac à sable, puis ' +
        'ÉCARTÉ du lien — sans un mot. C’est la panne que BAS-10 répare.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : une QUATRIÈME clé logique non prononcée serait vue', () => {
    // ⛔ C'est le prédicat DE LA GARDE qu'on interroge, jamais une copie locale.
    expect(nonPrononcees(['features_arbre'], {}, lire(PRODUCTEUR))).toEqual(['features_arbre'])
    // …et une clé déclarée `null` AVEC sa raison passe.
    const avecValve = 'features_arbre: null, // cle-logique-non-portable-exempt: périmètre, pas apparence'
    expect(nonPrononcees(['features_arbre'], { features_arbre: null }, avecValve)).toEqual([])
    // …tandis qu'un `null` SANS raison ne passe pas : la valve exige de se prononcer.
    expect(nonPrononcees(['features_arbre'], { features_arbre: null }, 'features_arbre: null,')).toEqual([
      'features_arbre',
    ])
  })

  it('⚠️ contrôle anti-vide : la garde voit bien les trois clés du dépôt', () => {
    expect(CLES_LOGIQUES_API.length).toBeGreaterThanOrEqual(3)
  })
})

// ─── G2/G3 — le câblage des écrans (AC6, et la panne que la story répare) ────

/**
 * ⛔ **Tout `src/**`, jamais un répertoire présumé** (revue adverse du 2026-09-12).
 *
 * La version d'origine scannait `app/admin`, au motif que « les écrans de configuration sont les
 * seuls émetteurs de clés logiques ». C'était une **affirmation**, pas une preuve — et le dépôt
 * la contredit déjà à moitié : `SandboxChargeProvider` et `SandboxBanner` vivent dans
 * `components/admin`. Un panneau extrait demain dans `components/` (le refactor le plus ordinaire
 * qui soit) qui posterait `save('features_fiche', …)` sans valeur complète n'était vu par AUCUN
 * rideau : repli sûr, réglage qui ne voyage plus, suite verte. Le motif « inventorier une famille
 * par le répertoire qu'elle occupe aujourd'hui » est celui-là même que `docs/admin-config/bac-a-sable-et-preview.md` consigne
 * comme faux pour les liens (R4/R5 de `previewLiensCablage`).
 */
const ECRANS = ['']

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
 * Les appels `save(…)` ENTIERS, parenthèses équilibrées.
 *
 * ⛔ **Par appel, jamais par ligne**, et c'est le correctif que la garde de câblage de S6 a dû
 * subir : `save(\n  a,\n  b,\n)` — le style multi-ligne de Prettier, majoritaire dans le dépôt —
 * échappe à tout motif écrit sur une ligne. Une garde qui ne voit pas le style dominant du
 * dépôt laisse filer *exactement* la faute qu'elle existe pour attraper.
 */
export function appelsDeSave(source: string): string[] {
  const out: string[] = []
  const motif = /\bsave\s*\(/g
  let m: RegExpExecArray | null
  while ((m = motif.exec(source)) !== null) {
    let profondeur = 0
    let i = m.index + m[0].length - 1
    for (; i < source.length; i += 1) {
      if (source[i] === '(') profondeur += 1
      else if (source[i] === ')') {
        profondeur -= 1
        if (profondeur === 0) break
      }
    }
    out.push(source.slice(m.index, i + 1))
  }
  return out
}

/**
 * Les ENTRÉES de lot `{ key: …, data, options? }` ENTIÈRES, accolades équilibrées (story
 * backlog-admin-06).
 *
 * ⛔ `saveMany` reçoit ses clés logiques dans des objets, souvent bâtis loin de l'appel
 * (`lot.push({ … })`). Sans ce second découpage, une entrée `features_fiche` sans `valeurComplete`
 * échappait à G2 comme à G3 : le réglage ne voyage plus, suite verte, la panne que BAS-10 répare.
 */
export function entreesDeLot(source: string): string[] {
  const out: string[] = []
  const motif = /\{\s*key\s*:/g
  let m: RegExpExecArray | null
  while ((m = motif.exec(source)) !== null) {
    let profondeur = 0
    let i = m.index
    for (; i < source.length; i += 1) {
      if (source[i] === '{') profondeur += 1
      else if (source[i] === '}') {
        profondeur -= 1
        if (profondeur === 0) break
      }
    }
    out.push(source.slice(m.index, i + 1))
  }
  return out
}

/**
 * **Les identifiants qui DÉSIGNENT une clé logique**, résolus PAR FICHIER, imports compris.
 *
 * ⛔ **Dérivé, jamais nommé en dur** (revue adverse du 2026-09-12). La version d'origine testait
 * `/\bKPI_PLACEMENT\w*API_KEY\b/` — c'est-à-dire le nom que porte la constante d'AUJOURD'HUI.
 * Or `StatistiquesPanel` a précisément établi le patron « constante castée, aucun littéral au
 * site d'appel » : `KPI_PLACEMENT_API_KEY = KPI_PLACEMENT_SURFACE_API_KEY as AdminConfigKey`, la
 * chaîne remontant à `export const KPI_PLACEMENT_SURFACE_API_KEY = 'kpi_placement_surface'` dans
 * `lib/kpiPlacement.ts`. Une **quatrième** clé logique postée via, disons,
 * `FEATURES_ARBRE_API_KEY` échappait donc entièrement à G3, contrôle anti-vide compris — et D6
 * existe pour dire que la quatrième arrivera.
 *
 * ⚠️ **PAR FICHIER, jamais un index global d'identifiants.** Un point fixe global donne aux noms
 * courants (`key`, `cle`, `data`) une portée qu'ils n'ont pas : mesuré ici même, il classait
 * `save(key as …, data)` d'`IdentitePageClient` comme un post de clé logique. Une garde qui
 * confond les portées produit des faux positifs, donc des exemptions, donc plus de garde.
 */

/** Les constantes EXPORTÉES qui valent littéralement une clé logique (la graine des chaînes). */
function exportsDeClesLogiques(fichiers: string[]): Set<string> {
  const out = new Set<string>()
  for (const f of fichiers) {
    const src = stripComments(fs.readFileSync(f, 'utf8'))
    for (const m of src.matchAll(/export\s+const\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*(['"])([^'"]+)\2/g)) {
      if ((CLES_LOGIQUES_API as readonly string[]).includes(m[3])) out.add(m[1])
    }
  }
  return out
}

/** Les identifiants qui désignent une clé logique DANS CE FICHIER : imports + propagation locale. */
function aliasDansFichier(src: string, exportes: ReadonlySet<string>): Set<string> {
  const alias = new Set<string>()
  for (const imp of src.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from/g)) {
    for (const brut of imp[1].split(',')) {
      const [source, renomme] = brut.trim().split(/\s+as\s+/).map((x) => x.trim())
      if (source && exportes.has(source)) alias.add(renomme || source)
    }
  }
  let change = true
  while (change) {
    change = false
    for (const m of src.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*([^\n;]+)/g)) {
      const [, nom, valeur] = m
      if (alias.has(nom)) continue
      const designe =
        CLES_LOGIQUES_API.some((k) => valeur.includes(`'${k}'`) || valeur.includes(`"${k}"`)) ||
        [...alias].some((a) => new RegExp(`\\b${a}\\b`).test(valeur))
      if (designe) {
        alias.add(nom)
        change = true
      }
    }
  }
  return alias
}

/** Cet appel porte-t-il une clé d'API LOGIQUE — en littéral, ou par n'importe quel alias ? */
function porteUneCleLogique(appel: string, alias: ReadonlySet<string> = new Set()): boolean {
  if (CLES_LOGIQUES_API.some((k) => appel.includes(`'${k}'`) || appel.includes(`"${k}"`))) return true
  // ⚠️ Le PREMIER argument seulement : un alias qui apparaîtrait ailleurs dans l'appel (dans le
  // payload, dans une comparaison) ne désigne pas la clé postée. Pour une entrée de lot
  // (backlog-admin-06), c'est la valeur de `key:` qui tient ce rôle.
  const premier = /\bsave\s*\(\s*([A-Za-z_$][\w$]*)/.exec(appel) ?? /^\{\s*key\s*:\s*([A-Za-z_$][\w$]*)/.exec(appel)
  return premier !== null && alias.has(premier[1])
}

/** Tout le code source scanné (hors tests), lu une seule fois. */
const TOUS_FICHIERS = ECRANS.flatMap((racine) => fichiersTs(path.join(SRC, racine)))
const EXPORTS_CLES_LOGIQUES = exportsDeClesLogiques(TOUS_FICHIERS)

/** Les appels `save(…)` de tout le dépôt, chacun avec les alias valables DANS SON fichier. */
function tousLesAppels(): { fichier: string; src: string; brut: string; appel: string; logique: boolean }[] {
  const out: { fichier: string; src: string; brut: string; appel: string; logique: boolean }[] = []
  for (const f of TOUS_FICHIERS) {
    const brut = fs.readFileSync(f, 'utf8')
    const src = stripComments(brut)
    // Story backlog-admin-13b : une page migrée à la barre ne contient ni `save(` ni `saveMany(` ;
    // ses entrées de lot vivent dans un adaptateur `versLot` (`VersLot`). Sans ce troisième motif,
    // ces entrées échappaient à G2 comme à G3 (Territoires › Boutons et filtres, les Graphiques).
    if (!src.includes('save(') && !src.includes('saveMany(') && !src.includes('VersLot')) continue
    const alias = aliasDansFichier(src, EXPORTS_CLES_LOGIQUES)
    for (const appel of [...appelsDeSave(src), ...entreesDeLot(src)]) {
      out.push({ fichier: path.relative(SRC, f), src, brut, appel, logique: porteUneCleLogique(appel, alias) })
    }
  }
  return out
}

describe('BAS-10 / AC6 · G2 — ⛔ la valeur complète vient d’un ÉTAT, jamais d’un résolveur', () => {
  /**
   * Un identifiant NU (`ficheFeatures`, `kpiPlacementPersiste`), éventuellement suivi d'un accès
   * de propriété. ⛔ **Jamais un appel** : la parenthèse ouvrante est la signature d'un résolveur,
   * et c'est précisément ce que D1 interdit.
   */
  const SOURCE_LEGITIME = /valeurComplete:\s*([A-Za-z_$][\w$]*)(?:\.[A-Za-z_$][\w$]*)*\s*[,}]/
  const VALVE_G2 = /valeur-complete-exempt:\s*\S/

  /**
   * ⛔ **Le SECOND rideau, et c'est lui qui manquait** (revue adverse du 2026-09-12, mesuré).
   *
   * Le motif ci-dessus ne prouve qu'une chose : « aucun appel n'est écrit *à l'intérieur* de
   * l'objet d'options ». Il est donc aveugle au refactor le plus banal qui soit — l'affectation
   * une ligne plus haut :
   *
   * ```ts
   * const resolu = sanitizeStoredKpiPlacement(kpiPlacementPersiste)   // ⛔ la faute de BAS-5
   * await save(KPI_PLACEMENT_API_KEY, { [surface]: v }, { valeurComplete: resolu })
   * ```
   *
   * Vérifié : cette forme laissait la garde **9/9 verte**, alors que la forme en ligne la faisait
   * rougir. Une chaîne rendue par `resolveKpiPlacement` entrait alors dans la charge (`{ ...'flux' }`
   * donne `{0:'f',1:'l',…}`), la section était refusée et le réglage perdu — pendant que le message
   * d'échec du test affirmait couvrir ce cas. On remonte donc à la DÉCLARATION de l'identifiant.
   *
   * ⚠️ Un `useState` destructuré (`const [ficheFeatures, setFicheFeatures] = useState(…)`) n'est
   * pas une déclaration de cette forme : il n'est jamais trouvé, et l'identifiant passe — ce qui
   * est exactement le résultat voulu, l'état d'écran étant la seule source légitime (D1).
   */
  function declarationEstUnAppel(ident: string, src: string): boolean {
    const decl = new RegExp(`\\b(?:const|let|var)\\s+${ident}\\s*(?::[^=\\n]+)?=\\s*([^\\n;]+)`).exec(src)
    return decl !== null && /[A-Za-z_$][\w$]*\s*\(/.test(decl[1])
  }

  function sourcesDeValeurComplete(): { fichier: string; extrait: string; ok: boolean }[] {
    const out: { fichier: string; extrait: string; ok: boolean }[] = []
    for (const { fichier, src, brut, appel } of tousLesAppels()) {
      if (!appel.includes('valeurComplete')) continue
      const m = SOURCE_LEGITIME.exec(appel)
      out.push({
        fichier,
        extrait: appel.replace(/\s+/g, ' ').slice(0, 140),
        ok: VALVE_G2.test(brut) || (m !== null && !declarationEstUnAppel(m[1], src)),
      })
    }
    return out
  }

  it('aucune `valeurComplete` n’est la sortie d’un appel', () => {
    const fautifs = sourcesDeValeurComplete()
      .filter((o) => !o.ok)
      .map((o) => `${o.fichier}  ${o.extrait}`)
    expect(
      fautifs,
      'La valeur complète d’une clé logique doit être l’ÉTAT DE L’ÉCRAN (un `useState`), jamais ' +
        'la sortie d’un résolveur :\n  ' +
        fautifs.join('\n  ') +
        '\n⛔ `resolveKpiPlacement` rend une CHAÎNE et `resolveStatutsConfig` du camelCase — le ' +
        'schéma les REJETTE EN BLOC ; `resolveLayersConfig` et `getRepresentationsConfig` rendent ' +
        'une forme ACCEPTÉE MAIS AMPUTÉE — lien valide, démonstration fausse. Les résolveurs sont ' +
        'des juges de LECTURE, ils n’ont jamais eu à être ré-écrivables (BAS-5, D1).'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-vide ET anti-tautologie : le motif reconnaît le bon et rejette le fautif', () => {
    expect(sourcesDeValeurComplete().length).toBeGreaterThanOrEqual(3)
    expect(SOURCE_LEGITIME.test('save(K, f, { valeurComplete: ficheFeatures })')).toBe(true)
    expect(SOURCE_LEGITIME.test('save(K, f, { valeurComplete: kpiPlacementPersiste })')).toBe(true)
    // ⛔ La faute, écrite telle qu'elle le serait :
    expect(SOURCE_LEGITIME.test('save(K, f, { valeurComplete: resolveKpiPlacement(surface, x) })')).toBe(false)
    expect(SOURCE_LEGITIME.test('save(K, f, { valeurComplete: sanitizeStoredKpiPlacement(c) })')).toBe(false)
    // ⛔ Et LA forme qui passait, celle du second rideau : l'appel déplacé d'une ligne.
    const detour = 'const resolu = sanitizeStoredKpiPlacement(c)\nsave(K, f, { valeurComplete: resolu })'
    const idDetour = SOURCE_LEGITIME.exec(detour)
    expect(idDetour?.[1]).toBe('resolu')
    expect(declarationEstUnAppel('resolu', detour)).toBe(true)
    // …tandis qu'un état destructuré d'un `useState` n'est PAS une déclaration de cette forme.
    const etat = 'const [ficheFeatures, setFicheFeatures] = useState(DEFAULT_FEATURES)\nsave(K, f, { valeurComplete: ficheFeatures })'
    expect(declarationEstUnAppel('ficheFeatures', etat)).toBe(false)
  })
})

describe('BAS-10 · G3 — ⛔ tout `save()` d’une clé logique PASSE sa valeur complète', () => {
  function appelsLogiquesSansValeur(): { fichier: string; extrait: string }[] {
    const out: { fichier: string; extrait: string }[] = []
    for (const { fichier, appel, logique } of tousLesAppels()) {
      if (!logique || appel.includes('valeurComplete')) continue
      out.push({ fichier, extrait: appel.replace(/\s+/g, ' ').slice(0, 140) })
    }
    return out
  }

  it('les trois call-sites du dépôt la passent', () => {
    const muets = appelsLogiquesSansValeur().map((o) => `${o.fichier}  ${o.extrait}`)
    expect(
      muets,
      'Ces écrans postent une clé d’API LOGIQUE sans fournir la section complète :\n  ' +
        muets.join('\n  ') +
        '\n⛔ Le repli est SÛR (la clé retombe « hors périmètre », et le bandeau la nomme) mais ' +
        'le réglage NE VOYAGE PLUS dans le lien — c’est-à-dire la panne exacte que BAS-10 ' +
        'répare, revenue par la porte du câblage. Rien ne casse, rien ne rougit.\n' +
        '→ ajouter `{ valeurComplete: <état de l’écran> }` en 3ᵉ argument de `save`.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-vide : les trois call-sites sont bien VUS', () => {
    expect(tousLesAppels().filter((a) => a.logique).length).toBeGreaterThanOrEqual(3)
    // ⛔ Et la chaîne littéral → export → import → alias casté a bien été SUIVIE, sans quoi G3
    // était aveugle au seul call-site du dépôt qui n'écrit aucun littéral.
    expect(EXPORTS_CLES_LOGIQUES.has('KPI_PLACEMENT_SURFACE_API_KEY')).toBe(true)
    const statistiques = tousLesAppels().find((a) => a.fichier.includes('StatistiquesPanel'))
    expect(aliasDansFichier(statistiques!.src, EXPORTS_CLES_LOGIQUES).has('KPI_PLACEMENT_API_KEY')).toBe(true)
  })

  it('⚠️ contrôle anti-tautologie : un call-site NU serait vu, y compris en multi-ligne', () => {
    const nu = "await save('features_fiche' as AdminConfigKey, ficheOverrides)"
    expect(appelsDeSave(nu).some((a) => porteUneCleLogique(a) && !a.includes('valeurComplete'))).toBe(true)
    // ⛔ Le style de Prettier, celui qui a fait mentir la garde de câblage de S6 :
    const multiligne = "await save(\n  'features_especes' as AdminConfigKey,\n  { show_apropos_especes: true },\n)"
    expect(
      appelsDeSave(multiligne).some((a) => porteUneCleLogique(a) && !a.includes('valeurComplete'))
    ).toBe(true)
    // …et la constante castée de `StatistiquesPanel`, qui ne porte aucun littéral : ce sont les
    // alias RÉELLEMENT résolus dans ce fichier qui la reconnaissent, pas un nom deviné ici.
    const aliasStats = aliasDansFichier(
      tousLesAppels().find((a) => a.fichier.includes('StatistiquesPanel'))!.src,
      EXPORTS_CLES_LOGIQUES
    )
    expect(porteUneCleLogique('await save(KPI_PLACEMENT_API_KEY, { fiche: v })', aliasStats)).toBe(true)
    // ⛔ …et un identifiant QUELCONQUE du même fichier n'est pas pris pour une clé logique : un
    // index global confondait les portées et classait `save(key as …, data)` comme un post de
    // clé logique (mesuré le 2026-09-12).
    expect(porteUneCleLogique('await save(key as AdminConfigKey, data)', aliasStats)).toBe(false)
    // ⛔ …et une QUATRIÈME clé logique postée par une constante au nom inconnu — le cas que la
    // version d'origine (`/\bKPI_PLACEMENT\w*API_KEY\b/`) ne pouvait pas voir. L'index est
    // dérivé du littéral, donc le nom de la constante n'a plus à être deviné.
    const aliasFictif = new Set(['FEATURES_ARBRE_API_KEY'])
    expect(porteUneCleLogique('await save(FEATURES_ARBRE_API_KEY, { x: 1 })', aliasFictif)).toBe(true)
    expect(porteUneCleLogique('await save(AUTRE_CHOSE, { x: 1 })', aliasFictif)).toBe(false)
  })

  it('⚠️ contrôle anti-tautologie (backlog-admin-06) : une ENTRÉE de lot nue serait vue', () => {
    const nue = "lot.push({\n  key: 'features_fiche' as AdminConfigKey,\n  data: { chart_info: true },\n})"
    const entrees = entreesDeLot(nue)
    expect(entrees).toHaveLength(1)
    expect(porteUneCleLogique(entrees[0]) && !entrees[0].includes('valeurComplete')).toBe(true)
    // …une entrée qui porte sa valeur complète, accolades imbriquées comprises, passe.
    const habillee = "saveMany([{ key: 'features_fiche' as AdminConfigKey, data: f, options: { valeurComplete: ficheFeatures } }])"
    expect(entreesDeLot(habillee)[0]).toContain('valeurComplete: ficheFeatures')
    // …et une constante castée en `key:` est reconnue par ses alias.
    expect(porteUneCleLogique('{ key: FEATURES_ARBRE_API_KEY, data: x }', new Set(['FEATURES_ARBRE_API_KEY']))).toBe(true)
    // …et les entrées réelles du dépôt sont bien vues (sinon l'extension passerait à vide).
    expect(tousLesAppels().filter((a) => a.logique && a.appel.startsWith('{')).length).toBeGreaterThanOrEqual(3)
  })

  it('⛔ le POST du producteur ne connaît AUCUNE clé logique — elles meurent au point de capture', () => {
    // Un `fetch` qui enverrait la clé traduite rétablirait, sur une instance NORMALE, l'écrasement
    // que l'écriture path-scopée existe pour empêcher (AC5).
    const capteur = propre('hooks/useAdminConfig.ts')
    // Story backlog-admin-06 : le corps est un lot, `{ changes: [...] }`, et chaque entrée part avec
    // la clé POSTÉE par l'écran (logique ou réelle), jamais celle que `traduireCleLogique` rend.
    // Story backlog-sommaire-14a : le drapeau `ecraser_illisible` est le seul champ ajouté ; la clé
    // reste celle de l'entrée, jamais une traduction.
    expect(capteur).toMatch(
      /changes:\s*changes\.map\(\(\{\s*key,\s*data,\s*version,\s*ecraser_illisible\s*\}\)\s*=>\s*\(\{\s*key,\s*data,\s*\.\.\.\(version === undefined \? \{\} : \{ version \}\),\s*\.\.\.\(ecraser_illisible === true \? \{ ecraser_illisible: true \} : \{\}\),\s*\}\)\)/
    )
    expect(capteur).not.toMatch(/body:[^\n]*traduction/)
  })
})
