// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de CÂBLAGE de l'ordre des graphiques : une seule question, « par où passe l'ordre ? ».
 *
 * ## Le mode d'échec
 *
 * L'ordre et l'appartenance des graphiques vivent dans `admin_config['layout_config']`, lu par
 * `resolveLayoutConfig(monde, stored, historique)` (`src/lib/layoutConfig.ts`). Les champs `order`
 * de `stats_config` et de `visu_config` ne sont plus que la matière de la **dérivation historique**
 * de ce résolveur. Un lecteur neuf de `visuConfig.order.fiche` ou de `stats_config[].order` ne casse
 * rien : la page s'affiche, les tests passent, et l'ordre affiché ignore ce que l'admin a rangé dans
 * `layout_config`, dès qu'une ligne `layout_config` existe. Échec muet, que seul un scan voit.
 *
 * ## Ce qui protège vraiment
 *
 * Le **compilateur**, d'abord : `StatsConfigItem` et `AdminVisuConfig` sont déclarés sans champ
 * `order` (prouvé par un `Assert` à côté de chaque type). `cfg.order`, `cfg['order']`,
 * `const { order } = cfg` ne compilent pas. Aucun type de production ne porte plus `order` : les
 * types `…Stocke` de l'état (a) sont supprimés, et les tests qui fabriquent des lignes historiques
 * nomment `@/test/ordreHistorique`, hors du scan. R2 est le filet des `as any`. `@deprecated` n'est
 * qu'une information pour l'éditeur : aucune règle ESLint ne la lit.
 *
 * ## Les trois règles, en un seul parcours de `src`
 *
 * | Règle | Ce qu'elle refuse |
 * |---|---|
 * | R2 | un accès imbriqué à `order` (`x.order.fiche`, `x.order?.[ctx]`, `x['order'].y`), même coupé sur deux lignes, hors du site valvé de la dérivation historique |
 * | R3 | un accès à `layout_config` (`x.layout_config`, `x?.layout_config`, `x['layout_config']`) hors des fichiers listés |
 * | R4 | une mention d'`ordonnerPourAffichage` dans `src/store/**` : l'ordre affiché se dérive hors du store |
 *
 * R1 (le nom d'un type `…Stocke`) est supprimée avec ces types : il n'y a plus rien à nommer.
 *
 * Plus un bloc de **câblage du monde territoire** (story `backlog-sommaire-9`, AC8), maillon par
 * maillon : les trois pages résolvent et passent `layoutTerritoire`, les trois loaders le
 * transmettent sans le toucher, les trois clients le stabilisent et le passent à `initFromAdminConfig`.
 *
 * Et un bloc de **câblage du monde espece** (story `backlog-sommaire-10`, AC9) : les deux pages fiche
 * résolvent et passent `layoutEspece`, les loaders le transmettent sans le toucher, les deux PageClient
 * le stabilisent, `FicheTaxon` le relaie, chaque Content en dérive `ordreFiche` une fois et le passe à
 * ses destinataires nommés un par un (store, relais, explorable, puis chipset et hook).
 *
 * Valve : `layout-exempt: <raison>`, sur la ligne ou dans le commentaire immédiatement au-dessus
 * (une ligne de code entre les deux la coupe). Elle n'est admise que sur les sites de
 * `SITES_VALVE_PERMIS` : la dérivation historique de `src/lib/layoutConfig.ts`, seule lectrice
 * permanente de `order`. Jamais de valve de fichier. R3 et R4 n'ont pas de valve.
 *
 * La garde d'écriture (`layoutConfigEcriture.test.ts`) reste à part : elle répond à « qui écrit
 * `layout_config` ? ».
 *
 * ## Périmètre du scan
 *
 * `src/**\/*.{ts,tsx}`, hors `*.test.*`, `*.d.ts` et `**\/__tests__/**`. `src/test/**` est exclu :
 * des aides de test, hors bundle, comme pour les gardes voisines. Source découpée de ses commentaires
 * par `@/test/stripComments`, qui **garde les chaînes** : une chaîne de code contenant `order.fiche`
 * ou `.layout_config` est un faux positif. Le geste est de reformuler la chaîne, jamais de poser une
 * valve hors des sites permis.
 *
 * ## Ce que la garde ne voit pas
 *
 * - Les **lecteurs indirects** : un appelant qui passe une valeur publique à une fonction dont la
 *   signature prend le type stocké (`ficheGetAdminOrder`, `ficheRenderableVisus`, `getAdminOrder`…)
 *   ne nomme aucun type stocké. Ils se ferment au niveau de la fonction, quand elle cesse de lire
 *   `order`, jamais par cette garde. Elle ne prétend donc pas que l'ordre n'a plus qu'une porte.
 * - Une valeur `any` venue d'un `res.json()` lue sans accès imbriqué
 *   (`data.stats_config.sort((a, b) => a.order - b.order)`) : ni le compilateur ni R2 ne la voient.
 * - Un `as any` suivi d'un accès **non** imbriqué (`(s as any).order`) : R2 ne vise que l'accès
 *   imbriqué, parce que `.order` nu attrape tous les homonymes (`territories_config[].order`,
 *   `SortableItem.order`, `a.order - b.order`).
 * - L'alias d'import d'un type : même dette que les gardes voisines.
 *
 * ## Cycle de vie, en trois états
 *
 * - **(a) Transition** (révolu) : une liste nominative de lecteurs transitoires, comptée par
 *   fichier. Le store territoire en est sorti à la story `backlog-sommaire-9`, les fiches à la
 *   story `backlog-sommaire-10`, l'éditeur admin (`adminVisuEditor.ts`, `StatistiquesPanel.tsx`) à la
 *   story `backlog-sommaire-14a`, qui écrit `layout_config` et n'écrit plus `order`.
 * - **(b) Interdiction pure** (aujourd'hui, depuis la story `backlog-sommaire-14a`) : la liste, les
 *   types `…Stocke`, R1 et leurs valves sont supprimés. R2 n'admet plus que le site valvé de
 *   `src/lib/layoutConfig.ts` ; R3 et R4 ne changent pas.
 * - **(c) Arrêt** : quand toute instance du registre `docs/instances/parc.yaml` a une ligne
 *   `layout_config`, R2 et les champs `order` des schémas `statsConfigSchema` et `visuConfigSchema`
 *   partent dans le même diff. La dérivation historique de `layoutConfig.ts` perd alors son dernier
 *   usage : ce diff tranche son sort.
 *
 * ## Pas d'invariant
 *
 * Aucune ancre `@invariant` : le registre des invariants est réservé à ce qui casse un tenant
 * payant en silence, et aucun tenant payant n'existe au 2026-10-06 (`docs/invariants/README.md`).
 *
 * Doc : `docs/admin-config/layout-config.md#garde`. Décision : ADR-SOMMAIRE-01.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const VALVE = /layout-exempt:[ \t]*\S/
const DOC = '`docs/admin-config/layout-config.md#garde`'
const GESTE_ORDRE = `passer par \`resolveLayoutConfig(monde, stored, historique)\`, voir ${DOC}`

// ─── Les listes figées ───────────────────────────────────────────────────────

/**
 * Les seuls sites où la valve est admise : fichier, règle, et la ligne reconnue par son contenu. La
 * dérivation historique du résolveur, seule lectrice permanente de `order`. Rien d'autre.
 */
const SITES_VALVE_PERMIS: readonly { fichier: string; regle: 'R2'; ligne: RegExp }[] = [
  { fichier: 'lib/layoutConfig.ts', regle: 'R2', ligne: /^\s*const fiche = estObjet\(visuConfig\) && estObjet\(visuConfig\.order\) \? visuConfig\.order\.fiche : undefined\s*$/ },
]

/**
 * Les seuls fichiers qui accèdent à `layout_config` (R3). Pas de valve.
 *
 * Les fichiers qui manipulent la clé (`layoutConfig.ts` qui reçoit `stored` en argument,
 * `adminConfig.ts` qui la déclare et la nomme dans ses listes de clés, `adminSchemas.ts`,
 * `adminConfigEcriture.ts`, `previewCharge.ts`, les routes `admin/config` et `admin/reset`) la
 * nomment par une **chaîne** ou une **définition de propriété**, jamais par un accès `.`, `?.` ou
 * `[`. Seuls les lecteurs y sont : chaque page qui appelle
 * `resolveLayoutConfig(monde, adminConfig.layout_config, …)` entre ici nommément.
 */
const ACCES_LAYOUT_CONFIG_PERMIS: readonly string[] = [
  // Story `backlog-sommaire-9` : les trois pages du monde territoire.
  'app/territoire/[type]/[code]/page.tsx',
  'app/territoire/[type]/[code]/comparaison/page.tsx',
  'app/embed/[type]/[code]/[statKey]/page.tsx',
  // Story `backlog-sommaire-10` : les deux pages du monde espece.
  'app/espece/[cd_ref]/page.tsx',
  'app/taxon/[rang]/[id]/page.tsx',
  // Story `backlog-sommaire-14a` : l'écran Graphiques charge la ligne stockée, base de son brouillon.
  'app/admin/_graphiques/StatistiquesPanel.tsx',
]

/** Planchers anti-vide, relevés à la livraison (1046 fichiers sous `src`, 13 sous `src/store`), arrondis par défaut. */
const PLANCHER_FICHIERS_SRC = 1000
const PLANCHER_FICHIERS_STORE = 10

// ─── Les motifs ──────────────────────────────────────────────────────────────

const R2_ACCES_ORDER = /(?:\.order|\[\s*['"`]order['"`]\s*\])\s*(?:\?\.\s*\[|\?\.|\.|\[)/g
const R3_ACCES_LAYOUT = /(?:\?\.|\.)\s*layout_config\b|[\w$)\]](?:\?\.)?\[\s*['"`]layout_config['"`]\s*\]/g
const R4_COMPOSEUR = /\bordonnerPourAffichage\b/

// ─── Le parcours ─────────────────────────────────────────────────────────────

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      if (path.relative(SRC, p) === 'test') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !e.name.endsWith('.d.ts')) {
      acc.push(p)
    }
  }
  return acc
}

const ligneDe = (src: string, index: number) => src.slice(0, index).split('\n').length

/** Les lignes de commentaire contiguës immédiatement au-dessus de `index` (0-basé). */
function commentaireAttenant(lignes: string[], index: number): string[] {
  const out: string[] = []
  for (let i = index - 1; i >= 0 && /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(lignes[i]); i--) out.unshift(lignes[i])
  return out
}

interface Site {
  ligne: number
  regles: 'R2'[]
  valve: boolean
  extrait: string
}

/** R2 sur une source : un site par ligne, valve lue sur les lignes BRUTES. */
function sitesOrdre(brut: string): Site[] {
  const propre = stripComments(brut)
  const brutes = brut.split('\n')
  const propres = propre.split('\n')
  const lignes = new Set<number>()
  for (const m of propre.matchAll(R2_ACCES_ORDER)) lignes.add(ligneDe(propre, m.index!))
  return [...lignes]
    .sort((a, b) => a - b)
    .map((ligne) => {
      const i = ligne - 1
      const contexte = [...commentaireAttenant(brutes, i), brutes[i]].join('\n')
      return { ligne, regles: ['R2'], valve: VALVE.test(contexte), extrait: propres[i].trim().slice(0, 120) }
    })
}

/** R3 sur une source : les lignes des accès à `layout_config`. */
function accesLayout(brut: string): number[] {
  const propre = stripComments(brut)
  return [...new Set([...propre.matchAll(R3_ACCES_LAYOUT)].map((m) => ligneDe(propre, m.index!)))]
}

/** R4 sur une source : les lignes qui nomment le composeur. */
function mentionsComposeur(brut: string): number[] {
  return stripComments(brut)
    .split('\n')
    .flatMap((l, i) => (R4_COMPOSEUR.test(l) ? [i + 1] : []))
}

interface Releve {
  fichier: string
  sites: Site[]
  layout: number[]
  composeur: number[]
}

// Un seul parcours de `src`, partagé par les quatre règles.
const FICHIERS = fichiersTs(SRC).map((f) => path.relative(SRC, f).split(path.sep).join('/'))
const RELEVES: Releve[] = FICHIERS.map((fichier) => {
  const brut = fs.readFileSync(path.join(SRC, fichier), 'utf8')
  return { fichier, sites: sitesOrdre(brut), layout: accesLayout(brut), composeur: mentionsComposeur(brut) }
})
const FICHIERS_STORE = FICHIERS.filter((f) => f.startsWith('store/'))

const estPermis = (fichier: string, s: Site, brut: string) =>
  SITES_VALVE_PERMIS.some(
    (p) => p.fichier === fichier && s.regles.includes(p.regle) && p.ligne.test(brut.split('\n')[s.ligne - 1])
  )
const brutDe = (fichier: string) => fs.readFileSync(path.join(SRC, fichier), 'utf8')
const LISTE_VALVES = SITES_VALVE_PERMIS.map((p) => `${p.fichier} (${p.regle}, ${p.ligne})`).join(' ; ')

/** Les sites fautifs : tout site R2, sauf un site permis ET valvé. */
function sitesComptes(): Map<string, Site[]> {
  const out = new Map<string, Site[]>()
  for (const r of RELEVES) {
    const brut = r.sites.length ? brutDe(r.fichier) : ''
    const comptes = r.sites.filter((s) => !(s.valve && estPermis(r.fichier, s, brut)))
    if (comptes.length) out.set(r.fichier, comptes)
  }
  return out
}

const decrire = (fichier: string, sites: Site[]) =>
  sites.map((s) => `${fichier}:${s.ligne} [${s.regles.join('+')}]  ${s.extrait}`)

// ─── R2 ──────────────────────────────────────────────────────────────────────

describe('R2, l’accès à `order` de `stats_config` ou `visu_config` : interdiction pure (état b)', () => {
  it(`le parcours voit au moins ${PLANCHER_FICHIERS_SRC} fichiers sous src`, () => {
    expect(
      FICHIERS.length,
      `la garde ne voit que ${FICHIERS.length} fichiers sous \`src\` : le parcours est cassé (chemin, extension, exclusion trop large)`
    ).toBeGreaterThanOrEqual(PLANCHER_FICHIERS_SRC)
  })

  it('aucun accès imbriqué à `order` hors du site valvé de la dérivation historique', () => {
    const fautifs = [...sitesComptes()].flatMap(([fichier, sites]) => decrire(fichier, sites))
    expect(fautifs, `R2, accès à \`order\` :\n  ${fautifs.join('\n  ')}\n→ ${GESTE_ORDRE}`).toEqual([])
  })

  it('la valve n’est posée que sur les sites permis', () => {
    const refusees: string[] = []
    for (const r of RELEVES) {
      if (!r.sites.some((s) => s.valve)) continue
      const brut = brutDe(r.fichier)
      for (const s of r.sites) if (s.valve && !estPermis(r.fichier, s, brut)) refusees.push(...decrire(r.fichier, [s]))
    }
    expect(
      refusees,
      `valve refusée ici, seuls ces sites l'admettent : ${LISTE_VALVES}\n  ${refusees.join('\n  ')}\n→ ${GESTE_ORDRE}`
    ).toEqual([])
  })

  it('chaque site permis est vu, et vu valvé (anti-périmée des valves)', () => {
    const manquants = SITES_VALVE_PERMIS.filter((p) => {
      const r = RELEVES.find((x) => x.fichier === p.fichier)
      if (!r) return true
      const brut = brutDe(p.fichier)
      return !r.sites.some((s) => s.valve && s.regles.includes(p.regle) && p.ligne.test(brut.split('\n')[s.ligne - 1]))
    })
    expect(
      manquants.map((p) => `${p.fichier} (${p.regle}, ${p.ligne})`),
      'site permis absent ou sans valve `layout-exempt: <raison>` : retirer l’entrée de `SITES_VALVE_PERMIS` si le site a disparu, sinon reposer la valve'
    ).toEqual([])
  })

  it('anti-tautologie : R2 mord sur la faute, même coupée sur deux lignes', () => {
    const r2 = (src: string) => sitesOrdre(src).map((s) => s.ligne)
    expect(r2('const f = (cfg as any).order?.fiche')).toEqual([1])
    expect(r2('const f = cfg.order.fiche')).toEqual([1])
    expect(r2('const f = cfg.order?.[ctx]')).toEqual([1])
    expect(r2("const f = (cfg as any)['order'].fiche")).toEqual([1])
    expect(r2('const a = 1\nconst f = cfg.order\n  ?.fiche')).toEqual([2])
  })

  it('anti-tautologie : R2 épargne les homonymes et les commentaires', () => {
    expect(sitesOrdre('list.sort((a, b) => a.order - b.order)')).toEqual([])
    expect(sitesOrdre('const o = item.order')).toEqual([])
    expect(sitesOrdre('territoriesConfig.sort((a, b) => a.order - b.order)')).toEqual([])
    expect(sitesOrdre('// lit `visu_config.order.fiche`\n/* cfg.order?.[ctx] */')).toEqual([])
  })

  it('anti-tautologie : la valve se lit sur la ligne ou le commentaire attenant, une ligne de code la coupe', () => {
    expect(sitesOrdre('// layout-exempt: dérivation\nconst f = cfg.order.fiche')[0].valve).toBe(true)
    expect(sitesOrdre('const f = cfg.order.fiche // layout-exempt: dérivation')[0].valve).toBe(true)
    expect(sitesOrdre('// layout-exempt: dérivation\nconst a = 1\nconst f = cfg.order.fiche')[0].valve).toBe(false)
    expect(sitesOrdre('// layout-exempt:\nconst f = cfg.order.fiche')[0].valve).toBe(false)
  })

})

// ─── R3 ──────────────────────────────────────────────────────────────────────

describe('R3, l’accès à `layout_config` : seulement par les fichiers listés', () => {
  it('aucun accès à `layout_config` hors de la liste', () => {
    const fautifs = RELEVES.filter((r) => r.layout.length && !ACCES_LAYOUT_CONFIG_PERMIS.includes(r.fichier)).flatMap((r) =>
      r.layout.map((l) => `${r.fichier}:${l}`)
    )
    expect(
      fautifs,
      `R3, accès à \`layout_config\` :\n  ${fautifs.join('\n  ')}\n→ lire \`layout_config\` par \`resolveLayoutConfig\` ; seuls ces fichiers y accèdent : ${ACCES_LAYOUT_CONFIG_PERMIS.join(', ')}`
    ).toEqual([])
  })

  it('chaque fichier listé accède encore à `layout_config` (anti-périmée)', () => {
    const perimes = ACCES_LAYOUT_CONFIG_PERMIS.filter((f) => !RELEVES.find((r) => r.fichier === f)?.layout.length)
    expect(perimes, 'R3, ces fichiers listés n’accèdent plus à `layout_config` : retirer leur ligne de `ACCES_LAYOUT_CONFIG_PERMIS`').toEqual([])
  })

  it('anti-tautologie : R3 mord sur les accès, pas sur la clé logique voisine ni la chaîne nue', () => {
    expect(accesLayout('const s = cfg.layout_config')).toEqual([1])
    expect(accesLayout("const s = cfg?.['layout_config']")).toEqual([1])
    expect(accesLayout('const s = cfg?.layout_config')).toEqual([1])
    expect(accesLayout("const k = 'layout_config_monde'")).toEqual([])
    expect(accesLayout('const s = cfg.layout_config_monde')).toEqual([])
    expect(accesLayout("pool.query(sql, ['layout_config'])")).toEqual([])
    expect(accesLayout('// cfg.layout_config en commentaire')).toEqual([])
  })
})

// ─── R4 ──────────────────────────────────────────────────────────────────────

describe('R4, l’affichage ne remonte pas au store', () => {
  const GESTE_R4 =
    "l'ordre affiché se dérive hors du store : appeler `ordonnerPourAffichage` depuis un hook ou un composant, jamais depuis `src/store/**` (ADR-SOMMAIRE-01)"

  it(`le parcours voit au moins ${PLANCHER_FICHIERS_STORE} fichiers de src/store`, () => {
    expect(
      FICHIERS_STORE.length,
      `la garde ne voit que ${FICHIERS_STORE.length} fichiers sous \`src/store\` : le parcours est cassé (chemin, extension, exclusion trop large)`
    ).toBeGreaterThanOrEqual(PLANCHER_FICHIERS_STORE)
  })

  it('aucun fichier de src/store ne nomme `ordonnerPourAffichage`', () => {
    const fautifs = RELEVES.filter((r) => r.fichier.startsWith('store/') && r.composeur.length).flatMap((r) =>
      r.composeur.map((l) => `${r.fichier}:${l}`)
    )
    expect(fautifs, `R4 :\n  ${fautifs.join('\n  ')}\n→ ${GESTE_R4}`).toEqual([])
  })

  it('anti-tautologie : R4 mord sur les quatre formes d’import, pas sur un commentaire', () => {
    expect(mentionsComposeur("import { ordonnerPourAffichage } from '@/lib/charts/ordonnerPourAffichage'")).toEqual([1])
    expect(mentionsComposeur("import { ordonnerPourAffichage as o } from '@/lib/charts/ordonnerPourAffichage'")).toEqual([1])
    expect(mentionsComposeur("import * as m from '../../lib/charts/ordonnerPourAffichage'")).toEqual([1])
    expect(mentionsComposeur("const m = await import('@/lib/charts/ordonnerPourAffichage')")).toEqual([1])
    expect(mentionsComposeur('// ordonnerPourAffichage, cité en commentaire')).toEqual([])
  })
})

// ─── Câblage du monde territoire (story backlog-sommaire-9, AC8) ─────────────

/**
 * Les trois chaînes page → loader → client du monde territoire. Chaque maillon se coupe sans un
 * bruit : la page retombe sur l'ordre du tableau `stats_config`, ce que l'admin range dans
 * `layout_config` n'atteint plus le store, et aucun test de rendu ne le voit.
 */
const CHAINES_TERRITOIRE = [
  {
    page: 'app/territoire/[type]/[code]/page.tsx',
    loader: 'app/territoire/[type]/[code]/TerritoirePageClientLoader.tsx',
    client: 'app/territoire/[type]/[code]/TerritoirePageClient.tsx',
  },
  {
    page: 'app/territoire/[type]/[code]/comparaison/page.tsx',
    loader: 'app/territoire/[type]/[code]/comparaison/TerritoireComparisonClientLoader.tsx',
    client: 'app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx',
  },
  {
    page: 'app/embed/[type]/[code]/[statKey]/page.tsx',
    loader: 'app/embed/[type]/[code]/[statKey]/EmbedChartClientLoader.tsx',
    client: 'app/embed/[type]/[code]/[statKey]/EmbedChartClient.tsx',
  },
] as const

const propreDe = (fichier: string) => stripComments(brutDe(fichier))

/** Ce qui manque à une page : la config de la requête, la résolution, la projection, la prop. */
function fautesPage(src: string): string[] {
  const fautes: string[] = []
  if (!/const adminConfig = await getAdminConfigForRequest\(\)/.test(src)) fautes.push('`adminConfig` ne vient pas de `getAdminConfigForRequest()`')
  if (
    !/const \{ blocs, presentation, origine \} = resolveLayoutConfig\('territoire', adminConfig\.layout_config, \{\s*stats_config: adminConfig\.stats_config,\s*visu_config: adminConfig\.visu_config,?\s*\}\)/.test(src)
  )
    fautes.push("pas d'appel `resolveLayoutConfig('territoire', adminConfig.layout_config, { stats_config, visu_config })` projeté sur `{ blocs, presentation, origine }`")
  if (!/const layoutTerritoire = \{ blocs, presentation, origine \}/.test(src)) fautes.push('la projection publique `{ blocs, presentation, origine }` manque')
  if (!/\blayoutTerritoire=\{layoutTerritoire\}/.test(src)) fautes.push('`layoutTerritoire={layoutTerritoire}` manque')
  return fautes
}

/** Un loader est un maillon neutre : il transmet `{...props}` et ne nomme jamais `layoutTerritoire`. */
function fautesLoader(src: string): string[] {
  const fautes: string[] = []
  if (!/\{\.\.\.props\}/.test(src)) fautes.push('ne transmet plus `{...props}`')
  if (/\blayoutTerritoire\b/.test(src)) fautes.push('nomme `layoutTerritoire` : un maillon neutre ne le retire ni ne le refait')
  return fautes
}

/** Un client stabilise la prop, passe la valeur stable en dernier argument et en dépendance. */
function fautesClient(src: string): string[] {
  const fautes: string[] = []
  if (!/\blayoutTerritoire: LayoutMondePublic<'territoire'>/.test(src)) fautes.push('`layoutTerritoire` n’est pas une prop requise de type `LayoutMondePublic`')
  if (/\blayoutTerritoire\s*=/.test(src)) fautes.push('`layoutTerritoire` porte un défaut littéral')
  if (!/const layoutStable = useMondeStable\(layoutTerritoire\)/.test(src)) fautes.push('`useMondeStable(layoutTerritoire)` manque')
  if (!/initFromAdminConfig\([^()]*,\s*layoutStable\)/.test(src)) fautes.push("`initFromAdminConfig(…, layoutStable)` : la valeur stable n'est pas le dernier argument")
  if (!/\}, \[[^\]]*\blayoutStable\b[^\]]*\]\)/.test(src)) fautes.push("`layoutStable` n'est pas dans les dépendances de l'effet d'init")
  if (/\.\.\.\s*layout(Territoire|Stable)\b|\bresolveLayoutConfig\b/.test(src)) fautes.push('le monde est recomposé côté client (spread ou résolveur)')
  return fautes
}

describe('Câblage du monde territoire : page → loader → client → store, maillon par maillon (AC8)', () => {
  it.each(CHAINES_TERRITOIRE.map((c) => [c.page]))('%s résout le monde et passe `layoutTerritoire`', (page) => {
    expect(fautesPage(propreDe(page)), `${page} :`).toEqual([])
  })

  it.each(CHAINES_TERRITOIRE.map((c) => [c.loader]))('%s transmet la prop sans la toucher', (loader) => {
    expect(fautesLoader(propreDe(loader)), `${loader} :`).toEqual([])
  })

  it.each(CHAINES_TERRITOIRE.map((c) => [c.client]))('%s passe la valeur de `useMondeStable` à `initFromAdminConfig`', (client) => {
    expect(fautesClient(propreDe(client)), `${client} :`).toEqual([])
  })

  it('les trois pages sont nommées dans `ACCES_LAYOUT_CONFIG_PERMIS`', () => {
    for (const c of CHAINES_TERRITOIRE) expect(ACCES_LAYOUT_CONFIG_PERMIS).toContain(c.page)
  })

  it('anti-tautologie : chaque prédicat mord sur un maillon retiré ou recomposé', () => {
    const page = propreDe(CHAINES_TERRITOIRE[0].page)
    expect(fautesPage(page.replace('layoutTerritoire={layoutTerritoire}', ''))).toHaveLength(1)
    expect(fautesPage(page.replace('adminConfig.layout_config', 'undefined'))).toHaveLength(1)
    expect(fautesPage(page.replace('const adminConfig = await getAdminConfigForRequest()', 'const adminConfig = await getAdminConfig()'))).toHaveLength(1)
    const loader = propreDe(CHAINES_TERRITOIRE[0].loader)
    expect(fautesLoader(loader.replace('{...props}', '{...autres}'))).toHaveLength(1)
    expect(fautesLoader(loader.replace('...props }', 'layoutTerritoire, ...props }'))).toHaveLength(1)
    const client = propreDe(CHAINES_TERRITOIRE[0].client)
    expect(fautesClient(client.replace('useMondeStable(layoutTerritoire)', '{ ...layoutTerritoire }'))).toHaveLength(2)
    expect(fautesClient(client.replace('shareConfig, layoutStable)', 'shareConfig)'))).toHaveLength(1)
    expect(fautesClient(client.replace('betaFeatures, layoutStable, initFromAdminConfig', 'betaFeatures, initFromAdminConfig'))).toHaveLength(1)
    expect(fautesClient(client.replace('kpiEpingle = false, layoutTerritoire,', 'kpiEpingle = false, layoutTerritoire = DEFAUT,'))).toHaveLength(1)
  })
})

// ─── Câblage du monde espece (story backlog-sommaire-10, AC9) ────────────────

/**
 * Les deux chaînes des fiches : page → loader → PageClient → `FicheTaxon` → Content, puis `ordreFiche`
 * jusqu'au store, à l'explorable, au chipset et au hook. Chaque maillon se coupe sans un bruit : la
 * fiche retombe sur l'ordre de lecture A.8, ce que l'admin range dans `layout_config` n'y arrive plus.
 */
const CHAINES_FICHES = [
  {
    page: 'app/espece/[cd_ref]/page.tsx',
    loader: 'app/espece/[cd_ref]/EspecePageClientLoader.tsx',
    client: 'app/espece/[cd_ref]/EspecePageClient.tsx',
  },
  {
    page: 'app/taxon/[rang]/[id]/page.tsx',
    loader: 'app/taxon/[rang]/[id]/TaxonPageClientLoader.tsx',
    client: 'app/taxon/[rang]/[id]/TaxonPageClient.tsx',
  },
] as const

const FICHE_TAXON = 'components/fiche-taxon/FicheTaxon.tsx'
const CONTENT_ESPECE = 'components/fiche-taxon/FicheEspeceContent.tsx'
const CONTENT_TAXON = 'components/fiche-taxon/FicheTaxonSupraContent.tsx'
const EXPLORABLE_ESPECE = 'components/fiche-taxon/FicheEspeceExplorable.tsx'
const EXPLORABLE_TAXON = 'components/fiche-taxon/FicheTaxonSupraExplorable.tsx'
const STORE = 'store/FicheStoreProvider.tsx'
const CHIPSET = 'components/fiche-taxon/FicheStatsToggle.tsx'
const HOOK = 'hooks/useFicheTaxonComposeStatsOrder.ts'

/** Les balises ouvrantes `<Comp …>` d'une source, accolades JSX comprises. */
function balises(src: string, comp: string): string[] {
  const out: string[] = []
  for (const m of src.matchAll(new RegExp(`<${comp}(?=[\\s/>])`, 'g'))) {
    let profondeur = 0
    let j = m.index! + m[0].length
    for (; j < src.length; j++) {
      const c = src[j]
      if (c === '{') profondeur++
      else if (c === '}') profondeur--
      else if (c === '>' && profondeur === 0) break
    }
    out.push(src.slice(m.index!, j + 1))
  }
  return out
}

/** Les arguments (texte brut entre parenthèses) de chaque appel `fn(…)` d'une source. */
function appels(src: string, fn: string): string[] {
  const out: string[] = []
  for (const m of src.matchAll(new RegExp(`\\b${fn}\\(`, 'g'))) {
    let profondeur = 1
    let j = m.index! + m[0].length
    for (; j < src.length && profondeur > 0; j++) {
      if ('([{'.includes(src[j])) profondeur++
      else if (')]}'.includes(src[j])) profondeur--
    }
    out.push(src.slice(m.index! + m[0].length, j - 1).replace(/\s+/g, ' ').trim())
  }
  return out
}

/** Chaque balise de `comp` porte `attendu` ; aucune balise trouvée est aussi une faute. */
function fautesBalises(src: string, comp: string, attendu: string): string[] {
  const tags = balises(src, comp)
  if (!tags.length) return [`aucune balise \`<${comp}>\``]
  return tags.filter((t) => !t.includes(attendu)).map(() => `\`<${comp}>\` sans \`${attendu}\``)
}

/** Chaque appel de `fn` porte `ordreFiche` à la position de l'ordre (juste après `visuConfig`). */
function fautesAppels(src: string, fn: string, motif: RegExp): string[] {
  const args = appels(src, fn)
  if (!args.length) return [`aucun appel \`${fn}(…)\``]
  return args.filter((a) => !motif.test(a)).map((a) => `\`${fn}(${a})\` ne passe pas \`ordreFiche\` après \`visuConfig\``)
}

const APRES_VISU = /^[^,]+, visuConfig(?: \?\? (?:EMPTY_VISU_CONFIG|\{\}))?, ordreFiche\b/

function fautesPageFiche(src: string): string[] {
  const fautes: string[] = []
  if (!/const adminConfig = await getAdminConfigForRequest\(\)/.test(src)) fautes.push('`adminConfig` ne vient pas de `getAdminConfigForRequest()`')
  if (
    !/const \{ blocs, presentation, origine \} = resolveLayoutConfig\('espece', adminConfig\.layout_config, \{\s*stats_config: adminConfig\.stats_config,\s*visu_config: adminConfig\.visu_config,?\s*\}\)/.test(src)
  )
    fautes.push("pas d'appel `resolveLayoutConfig('espece', adminConfig.layout_config, { stats_config, visu_config })` projeté sur `{ blocs, presentation, origine }`")
  if (!/const layoutEspece = \{ blocs, presentation, origine \}/.test(src)) fautes.push('la projection publique `{ blocs, presentation, origine }` manque')
  if (!/\blayoutEspece=\{layoutEspece\}/.test(src)) fautes.push('`layoutEspece={layoutEspece}` manque')
  return fautes
}

function fautesLoaderFiche(src: string): string[] {
  const fautes: string[] = []
  if (!/\{\.\.\.props\}/.test(src)) fautes.push('ne transmet plus `{...props}`')
  if (/\blayoutEspece\b/.test(src)) fautes.push('nomme `layoutEspece` : un maillon neutre ne le retire ni ne le refait')
  return fautes
}

function fautesClientFiche(src: string): string[] {
  const fautes: string[] = []
  if (!/\blayoutEspece: LayoutMondePublic<'espece'>/.test(src)) fautes.push('`layoutEspece` n’est pas une prop requise de type `LayoutMondePublic`')
  // Un défaut s'écrit `layoutEspece = …` dans la déstructuration ; la prop JSX, `layoutEspece={…}`.
  if (/\blayoutEspece(?:\s+=|=(?!\{))/.test(src)) fautes.push('`layoutEspece` porte un défaut littéral')
  if (!/const layoutStable = useMondeStable\(layoutEspece\)/.test(src)) fautes.push('`useMondeStable(layoutEspece)` manque')
  fautes.push(...fautesBalises(src, 'FicheTaxon', 'layoutEspece={layoutStable}'))
  if (/\.\.\.\s*layout(Espece|Stable)\b|\bresolveLayoutConfig\b|\baplatirMonde\b/.test(src)) fautes.push('le monde est recomposé côté client')
  return fautes
}

function fautesFicheTaxon(src: string): string[] {
  const fautes: string[] = []
  if (!/\blayoutEspece: LayoutMondePublic<'espece'>/.test(src)) fautes.push('`layoutEspece` n’est pas une prop requise de type `LayoutMondePublic`')
  for (const comp of ['FicheTaxonBranche', 'FicheEspeceContent', 'FicheTaxonSupraContent'])
    fautes.push(...fautesBalises(src, comp, 'layoutEspece={layoutEspece}'))
  if (/\buseMondeStable\b|\bresolveLayoutConfig\b|\baplatirMonde\b|\.\.\.\s*layoutEspece\b/.test(src)) fautes.push('le monde est stabilisé ou recomposé hors de son maillon')
  return fautes
}

/** Un Content : la prop, la dérivation UNIQUE sous `useMemo`, et ses destinataires nommés. */
function fautesContent(src: string, destinataires: readonly string[]): string[] {
  const fautes: string[] = []
  if (!/\blayoutEspece: LayoutMondePublic<'espece'>/.test(src)) fautes.push('`layoutEspece` n’est pas une prop requise de type `LayoutMondePublic`')
  if (!/const ordreFiche = useMemo\(\(\) => aplatirMonde\(layoutEspece\), \[layoutEspece\]\)/.test(src))
    fautes.push('la dérivation `useMemo(() => aplatirMonde(layoutEspece), [layoutEspece])` manque')
  if ((src.match(/\baplatirMonde\(/g) ?? []).length !== 1) fautes.push('`aplatirMonde(` doit apparaître une seule fois')
  fautes.push(...fautesAppels(src, 'ficheRenderableDefaultOrder', APRES_VISU))
  for (const comp of destinataires) fautes.push(...fautesBalises(src, comp, 'ordreFiche={ordreFiche}'))
  return fautes
}

/** En aval du Content : `ordreFiche` reçu, jamais le monde, jamais réaplati. */
function fautesAval(src: string): string[] {
  return /\blayoutEspece\b|\baplatirMonde\b|\buseMondeStable\b/.test(src) ? ['le monde descend sous le Content, ou y est réaplati'] : []
}

function fautesExplorable(src: string, taxon: boolean): string[] {
  const fautes = [
    ...fautesAval(src),
    ...fautesBalises(src, 'FicheStatsToggle', 'ordreFiche={ordreFiche}'),
    ...fautesAppels(src, 'ficheUnifiedSlots', APRES_VISU),
    ...fautesAppels(src, 'ficheGetAdminOrder', APRES_VISU),
  ]
  if (taxon) {
    const arg = appels(src, 'useFicheTaxonComposeStatsOrder')
    if (!arg.length || !arg.every((a) => /\bordreFiche,/.test(a))) fautes.push('`useFicheTaxonComposeStatsOrder({ … ordreFiche, … })` manque')
  }
  return fautes
}

const DESTINATAIRES_CONTENT: readonly [string, readonly string[]][] = [
  [CONTENT_ESPECE, ['FicheStoreProvider', 'FicheEspeceCorps', 'FicheEspeceExplorable']],
  [CONTENT_TAXON, ['FicheStoreProvider', 'FicheTaxonSupraExplorable']],
]

describe('Câblage du monde espece : page → loader → client → FicheTaxon → Content → store, explorable, chipset, hook (AC9)', () => {
  it.each(CHAINES_FICHES.map((c) => [c.page]))('%s résout le monde et passe `layoutEspece`', (page) => {
    expect(fautesPageFiche(propreDe(page)), `${page} :`).toEqual([])
  })

  it.each(CHAINES_FICHES.map((c) => [c.loader]))('%s transmet la prop sans la toucher', (loader) => {
    expect(fautesLoaderFiche(propreDe(loader)), `${loader} :`).toEqual([])
  })

  it.each(CHAINES_FICHES.map((c) => [c.client]))('%s stabilise le monde et passe la valeur stable à `FicheTaxon`', (client) => {
    expect(fautesClientFiche(propreDe(client)), `${client} :`).toEqual([])
  })

  it('`FicheTaxon` relaie `layoutEspece` à la branche, puis aux deux Content', () => {
    expect(fautesFicheTaxon(propreDe(FICHE_TAXON))).toEqual([])
  })

  it.each(DESTINATAIRES_CONTENT)('%s dérive `ordreFiche` une fois et le passe à chaque destinataire', (content, dest) => {
    expect(fautesContent(propreDe(content), dest), `${content} :`).toEqual([])
  })

  it.each([
    [EXPLORABLE_ESPECE, false],
    [EXPLORABLE_TAXON, true],
  ] as const)('%s passe `ordreFiche` au chipset, aux slots, au sommaire (et au hook)', (explorable, taxon) => {
    expect(fautesExplorable(propreDe(explorable), taxon), `${explorable} :`).toEqual([])
  })

  it('le store, le chipset et le hook passent `ordreFiche` juste après `visuConfig`', () => {
    const store = propreDe(STORE)
    expect([
      ...fautesAval(store),
      ...fautesAppels(store, 'seedFicheVisibilityAdmin', APRES_VISU),
      ...fautesAppels(store, 'ficheOrderVisibleStats', APRES_VISU),
    ]).toEqual([])
    const chipset = propreDe(CHIPSET)
    expect([...fautesAval(chipset), ...fautesAppels(chipset, 'ficheAnalyticalKeys', APRES_VISU)]).toEqual([])
    const hook = propreDe(HOOK)
    expect([...fautesAval(hook), ...fautesAppels(hook, 'ficheComposeStatsOrder', /^'taxon', visuConfig \?\? \{\}, ordreFiche,/)]).toEqual([])
  })

  it('les deux pages sont nommées dans `ACCES_LAYOUT_CONFIG_PERMIS`', () => {
    for (const c of CHAINES_FICHES) expect(ACCES_LAYOUT_CONFIG_PERMIS).toContain(c.page)
  })

  it('anti-tautologie : chaque prédicat mord sur un maillon retiré, filtré ou recomposé', () => {
    const page = propreDe(CHAINES_FICHES[0].page)
    expect(fautesPageFiche(page.replace('layoutEspece={layoutEspece}', ''))).toHaveLength(1)
    expect(fautesPageFiche(page.replace("resolveLayoutConfig('espece', adminConfig.layout_config", "resolveLayoutConfig('espece', undefined"))).toHaveLength(1)
    const loader = propreDe(CHAINES_FICHES[1].loader)
    expect(fautesLoaderFiche(loader.replace('{...props}', '{...autres}'))).toHaveLength(1)
    expect(fautesLoaderFiche(loader.replace('{...props}', '{...props} layoutEspece={undefined}'))).toHaveLength(1)
    const client = propreDe(CHAINES_FICHES[0].client)
    expect(fautesClientFiche(client.replace('layoutEspece={layoutStable}', 'layoutEspece={layoutEspece}'))).toHaveLength(1)
    expect(fautesClientFiche(client.replace('useMondeStable(layoutEspece)', '{ ...layoutEspece }'))).toHaveLength(2)
    expect(fautesClientFiche(client.replace('visuConfig, layoutEspece, kpiPlacement', 'visuConfig, layoutEspece = DEFAUT, kpiPlacement'))).toHaveLength(1)
    const fiche = propreDe(FICHE_TAXON)
    expect(fautesFicheTaxon(fiche.replace(/(<FicheTaxonSupraContent[\s\S]*?)layoutEspece=\{layoutEspece\}/, '$1'))).toHaveLength(1)
    // Un Content qui oublie UN destinataire sur trois : la leçon de `kpiPlacementCablage.test.ts`.
    const content = propreDe(CONTENT_ESPECE)
    expect(fautesContent(content.replace(/(<FicheStoreProvider[\s\S]*?)ordreFiche=\{ordreFiche\}/, '$1'), DESTINATAIRES_CONTENT[0][1])).toHaveLength(1)
    expect(fautesContent(content.replace(/(<FicheEspeceExplorable[\s\S]*?)ordreFiche=\{ordreFiche\}/, '$1'), DESTINATAIRES_CONTENT[0][1])).toHaveLength(1)
    expect(fautesContent(content.replace('useMemo(() => aplatirMonde(layoutEspece), [layoutEspece])', 'aplatirMonde(layoutEspece)'), DESTINATAIRES_CONTENT[0][1])).toHaveLength(1)
    const explorable = propreDe(EXPLORABLE_TAXON)
    expect(fautesExplorable(explorable.replace(/(<FicheStatsToggle[\s\S]*?)ordreFiche=\{ordreFiche\}/, '$1'), true)).toHaveLength(1)
    expect(fautesExplorable(explorable.replace(/(useFicheTaxonComposeStatsOrder\(\{[\s\S]*?)ordreFiche,/, '$1'), true)).toHaveLength(1)
    expect(fautesExplorable(explorable.replace('ordreFiche, rang),', '[], rang),'), true)).toHaveLength(1)
    expect(fautesAval('const o = aplatirMonde(layoutEspece)')).toHaveLength(1)
  })
})
