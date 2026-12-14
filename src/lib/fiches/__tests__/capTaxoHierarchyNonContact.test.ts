// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de **NON-CONTACT** du contrat de parité — story S1 du lot
 * `backlog-fiche-taxon-supra-gel-navigateur` (T7 / D4).
 *
 * Le repli de rang (`capTaxoHierarchy`) borne le nombre de marks des formes hiérarchiques.
 * Il s'insère dans la chaîne `structure → buildTaxoHierarchy → projection Nivo`, qui est
 * **disjointe** de la chaîne du représentant d'espèce (`foldEspecesByRepr` /
 * `buildFicheSpeciesRepr` côté client, `buildTaxonEspecesSql` côté serveur) — le lynchpin de
 * parité cold↔filtré des stories 18-37/18-56.
 *
 * ⚠️ Cette disjonction est un **fait vérifié par lecture du code**, et c'est précisément
 * pourquoi elle a besoin d'une preuve exécutable : elle est vraie aujourd'hui, elle ne se
 * défend pas toute seule. Un futur repli qui voudrait « dédupliquer les sous-espèces dans
 * l'arbre » toucherait `cd_ref_sp` et casserait le tri de parité **en silence** — l'arbre
 * paraîtrait plus propre et la table « Espèces de ce taxon » divergerait de son miroir SQL.
 *
 * Test **statique et pur** (lecture de source, patron de `ficheParityContract.test.ts`) :
 * aucun mock DB, aucun rendu React. Il mord sur l'ÉCRITURE d'un couplage, pas sur son effet —
 * un test comportemental serait aveugle tant que le couplage reste correct par chance.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import { capTaxoHierarchy, buildTaxoHierarchy, type TaxoHierarchyNode } from '../heavyChartTransforms'
import { insectaStructureFixture, petiteFamilleFixture } from './taxoHierarchyFixtures'

const src = (rel: string): string => readFileSync(join(process.cwd(), rel), 'utf8')

const HIERARCHY_CHAIN = [
  'src/lib/fiches/heavyChartTransforms.ts',
  'src/lib/fiches/ficheHeavyChartAdapters.ts',
]

/**
 * Section HIÉRARCHIQUE de `heavyChartTransforms.ts` — de la bannière « Hiérarchie
 * taxonomique » à la fin du fichier (`buildTaxoHierarchy` + `capTaxoHierarchy` + helpers).
 *
 * ⚠️ **Le fichier entier ne convient PAS** comme périmètre : il héberge aussi les transfos
 * STATUTS (sankey/bump), qui replient légitimement sur `cd_ref_sp` au titre d'INV-004
 * (comptage d'espèces). Assertion sur le fichier ⇒ rouge permanent sur du code correct, donc
 * un test qu'on finirait par assouplir. Le périmètre juste est la section.
 */
const HIERARCHY_SECTION_MARKER = 'Hiérarchie taxonomique'
function hierarchySection(): string {
  const code = src('src/lib/fiches/heavyChartTransforms.ts')
  const start = code.indexOf(HIERARCHY_SECTION_MARKER)
  // Sans cette garde, un renommage de bannière rendrait la section VIDE et le test
  // vert-par-construction — l'ancre-test tautologique que la couche adverse doit attraper.
  if (start < 0) throw new Error(`Bannière « ${HIERARCHY_SECTION_MARKER} » introuvable : périmètre du test perdu.`)
  return code.slice(start)
}

describe('capTaxoHierarchy — non-contact du contrat de parité (T7 / D4)', () => {
  it('la chaîne hiérarchique n’IMPORTE ni foldEspecesByRepr ni buildFicheSpeciesRepr', () => {
    for (const file of HIERARCHY_CHAIN) {
      const code = src(file)
      expect(code, `${file} ne doit pas importer le repli d'espèce`).not.toMatch(/foldEspecesByRepr/)
      expect(code, `${file} ne doit pas importer le représentant d'espèce`).not.toMatch(/buildFicheSpeciesRepr/)
    }
  })

  it('la chaîne hiérarchique ne référence AUCUN `cd_ref_sp` (grain = cd_ref brut)', () => {
    // `compositionTaxoFromRows` groupe sur le `cd_ref` BRUT : l'arbre n'a jamais connu le repli
    // infra-spécifique, et le plafond ne doit pas l'y introduire par la bande.
    const section = hierarchySection()
    expect(section.length).toBeGreaterThan(500) // le périmètre existe vraiment
    expect(section, 'la section hiérarchique ne doit pas manipuler cd_ref_sp').not.toMatch(/cd_ref_sp/)
    expect(src('src/lib/fiches/ficheHeavyChartAdapters.ts')).not.toMatch(/cd_ref_sp/)
  })

  it('le tie-break d’ordre du miroir SERVEUR est intact (lynchpin 18-37/18-56)', () => {
    const sql = src('src/lib/taxonStatsQueries.ts')
    // ⚠️ Espaces TOLÉRANTS (`\s+`) sur tout le motif. Ce fichier n'appartient pas à la story :
    // exiger une indentation exacte le ferait rougir sur un simple reformatage du template SQL,
    // sans le moindre changement sémantique — et un test qui rougit pour du reformatage finit
    // assoupli ou supprimé, ce qui est exactement le sort qu'on ne veut pas pour un lynchpin de
    // parité. Ce qui doit mordre, c'est l'ORDRE des clés de tri, pas la mise en page.
    // Le représentant : `array_agg(cd_ref ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC))[1]`.
    expect(sql).toMatch(/array_agg\(\s*cd_ref\s+ORDER\s+BY\s+\(\s*cd_ref\s*=\s*cd_ref_sp\s*\)\s+DESC\s*,\s*cd_ref\s+ASC\s*\)\s*\)\s*\[1\]/)
    // L'ORDRE de sortie : `cd_ref_sp::int ASC` — et PAS le cd_ref représentatif. C'est ce
    // tie-break-là que la parité cold↔filtré exige, et il est indépendant du repli de rang.
    expect(sql).toMatch(/ORDER\s+BY\s+SUM\(\s*nb_obs\s*\)\s+DESC\s*,\s*cd_ref_sp::int\s+ASC/)
  })

  /**
   * Preuve COMPORTEMENTALE complémentaire de la garde statique : effacer `cd_ref_sp` ne change
   * rien à l'arbre produit — donc le repli infra-spécifique n'entre pas dans la chaîne.
   *
   * ⚠️ Deux pièges dans lesquels la première version de ce test était tombée (revue adverse
   * 2026-08-02), et qui la rendaient **vide par construction** :
   *   1. `cd_ref_sp` est OPTIONNEL dans `TaxonStructureEspece` et la fixture ne le posait pas :
   *      l'effacer comparait `undefined` à `undefined`. La fixture le pose désormais VRAIMENT,
   *      avec une valeur différente du `cd_ref` — sans quoi il n'y a rien à effacer.
   *   2. La comparaison ne portait que sur Insecta, c'est-à-dire APRÈS un repli à l'ordre qui
   *      jette toutes les feuilles `espece` : les identités effacées ne pouvaient pas différer
   *      puisqu'elles ne survivaient pas. On teste donc aussi la PETITE fixture, qui reste au
   *      grain espèce — c'est elle qui verrait un repli `cd_ref_sp` fusionner deux feuilles.
   *
   * `cd_ref` n'est PAS effacé : il alimente légitimement `cdRef` sur les feuilles `espece`
   * (désambiguïsation des homonymes). L'effacer testerait autre chose, et masquerait le point.
   */
  it('effacer `cd_ref_sp` ne change RIEN à l’arbre — au grain espèce comme après repli', () => {
    const sansRepliSp = <T extends { cd_ref_sp?: string }>(e: T): T => ({ ...e, cd_ref_sp: undefined })
    // Story `backlog-vue-tableau-6` (D6-3) : chaque nœud porte `nbEspeces`, compté par
    // `especeComptable` (INV-004), donc légitimement sensible à `cd_ref_sp`. C'est un COMPTE posé
    // sur l'arbre, pas un regroupement : le GRAIN (noms, niveaux, valeurs, `cdRef`, ordre) est ce
    // que cette garde fige, et on le compare sans lui. Sa dépendance à `cd_ref_sp` est vérifiée
    // plus bas, pour que retirer le compte ne passe pas pour un retour au grain.
    const sansCompte = (n: TaxoHierarchyNode): unknown => {
      const { nbEspeces: _n, children, ...reste } = n
      return children ? { ...reste, children: children.map(sansCompte) } : reste
    }

    // Garde de la garde : la fixture pose bien un `cd_ref_sp` distinct du `cd_ref`, sinon
    // l'assertion ci-dessous serait un no-op silencieux.
    const insecta = insectaStructureFixture()
    expect(insecta.some((e) => e.cd_ref_sp && e.cd_ref_sp !== e.cd_ref)).toBe(true)

    // (a) Petite fiche : AUCUN repli, les feuilles `espece` survivent avec leur `cdRef`.
    //     Si la chaîne dédupliquait sur `cd_ref_sp`, les 12 feuilles fusionneraient ici.
    const petite = petiteFamilleFixture().map((e, i) => ({ ...e, cd_ref_sp: String(300_000 + (i - (i % 3))) }))
    expect(sansCompte(buildTaxoHierarchy(petite.map(sansRepliSp)))).toEqual(sansCompte(buildTaxoHierarchy(petite)))
    expect(sansCompte(capTaxoHierarchy(buildTaxoHierarchy(petite.map(sansRepliSp)))))
      .toEqual(sansCompte(capTaxoHierarchy(buildTaxoHierarchy(petite))))

    // (b) Gros taxon : le repli à l'ordre ne réintroduit pas non plus le grain `cd_ref_sp`.
    expect(sansCompte(capTaxoHierarchy(buildTaxoHierarchy(insecta.map(sansRepliSp)))))
      .toEqual(sansCompte(capTaxoHierarchy(buildTaxoHierarchy(insecta))))

    // (c) Le compte, lui, suit `cd_ref_sp` (INV-004) : 12 feuilles, 4 espèces repliées.
    expect(buildTaxoHierarchy(petite).nbEspeces).toBe(4)
    expect(buildTaxoHierarchy(petite.map(sansRepliSp)).nbEspeces).toBe(12)
  })
})
