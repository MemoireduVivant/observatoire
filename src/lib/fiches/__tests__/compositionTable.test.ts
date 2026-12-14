// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-vue-tableau-6` (T3 ; AC1, AC2, AC3 ; D6-3) : l'Arbre de composition de la fiche
 * (clé `treemapTaxo`) et la Composition taxonomique (`sunburstTaxo`) se tabulent par rang, depuis
 * les props mêmes de leur présentation, avec le contexte de leur descripteur.
 *
 * `nbEspeces` s'ajoute à l'arbre sans en changer le grain (`cd_ref` brut) ni les valeurs
 * (`capTaxoHierarchyNonContact.test.ts`) : il compte, il ne regroupe pas.
 */
import { describe, it, expect } from 'vitest'
import { buildTaxoHierarchy, capTaxoHierarchy, type TaxoHierarchyNode } from '../heavyChartTransforms'
import { ficheStructureToTreemapProps, ficheStructureToSunburstProps } from '../ficheHeavyChartAdapters'
import { ficheContexteTable } from '../ficheChartHost'
import { projeterTable, LIBELLE_MESURE, REGROUPE } from '@/lib/charts/projeterTable'
import { proprietesTableTreemapTaxo } from '@/lib/charts/construire/treemapTaxo'
import type { TaxonStructureEspece } from '@/types/fiche-taxon'
import { insectaStructureFixture } from './taxoHierarchyFixtures'
import { CATALOGUE, OBSERVATIONS, commune, filtres } from '@/lib/charts/construire/__tests__/fixturesTerritoire'

const OBS = LIBELLE_MESURE.nb_obs
const ESP = LIBELLE_MESURE.nb_especes

function sp(cd_ref: string, nom_valide: string, nom_vern: string | null, ordre: string, famille: string, nb: number, cd_ref_sp: string | null = cd_ref): TaxonStructureEspece {
  return {
    cd_ref, cd_ref_sp, nom_valide, nom_vern, group2_inpn: 'Oiseaux',
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre, famille,
    annees: [{ an_obs: 2020, nb_obs: nb }],
  }
}

/** Fiche classe Aves miniature : un merle et sa sous-espèce, un rougegorge, un canard, un genre. */
const AVES: TaxonStructureEspece[] = [
  sp('4117', 'Turdus merula', 'Merle noir', 'Passeriformes', 'Turdidae', 10),
  sp('4118', 'Turdus merula merula', null, 'Passeriformes', 'Turdidae', 2, '4117'),
  sp('3967', 'Erithacus rubecula', 'Rougegorge familier', 'Passeriformes', 'Muscicapidae', 5),
  sp('1966', 'Anas platyrhynchos', 'Canard colvert', 'Anseriformes', 'Anatidae', 7),
  sp('190000', 'Anas', null, 'Anseriformes', 'Anatidae', 1, null),
]

function trouver(n: TaxoHierarchyNode, name: string): TaxoHierarchyNode | undefined {
  if (n.name === name) return n
  for (const c of n.children ?? []) {
    const r = trouver(c, name)
    if (r) return r
  }
  return undefined
}

describe('buildTaxoHierarchy : nbEspeces sur chaque nœud (D6-3)', () => {
  const arbre = buildTaxoHierarchy(AVES)

  it('compte par especeComptable : sous-espèce repliée, genre exclu', () => {
    expect(trouver(arbre, 'Turdidae')!.nbEspeces).toBe(1)
    expect(trouver(arbre, 'Anatidae')!.nbEspeces).toBe(1)
    expect(trouver(arbre, 'Aves')!.nbEspeces).toBe(3)
    expect(arbre.nbEspeces).toBe(3)
  })

  it('feuille espèce : 1 si c’est une espèce, 0 sinon ; nom vernaculaire porté', () => {
    const merle = trouver(arbre, 'Turdus merula')!
    expect(merle.nbEspeces).toBe(1)
    expect(merle.nomVern).toBe('Merle noir')
    expect(trouver(arbre, 'Anas')!.nbEspeces).toBe(0)
  })

  it('jamais une somme des enfants : la famille du merle compte 1, ses deux feuilles en comptent 2', () => {
    const turdidae = trouver(arbre, 'Turdidae')!
    expect(turdidae.children!.reduce((s, c) => s + (c.nbEspeces ?? 0), 0)).toBe(2)
    expect(turdidae.nbEspeces).toBe(1)
  })
})

describe('capTaxoHierarchy : le repli garde nbEspeces et marque ses feuilles (D6-2, D6-3)', () => {
  it('feuille repliée : nbEspeces de son sous-arbre, `regroupe`', () => {
    const replie = capTaxoHierarchy(buildTaxoHierarchy(AVES), 2) // 2 ordres ≤ 2 < 3 familles
    const passer = trouver(replie, 'Passeriformes')!
    expect(passer.children).toBeUndefined()
    expect(passer.regroupe).toBe(true)
    expect(passer.nbEspeces).toBe(2)
    expect(passer.value).toBe(17)
  })

  it('« Autres » compte l’UNION des espèces regroupées, jamais la somme', () => {
    // Le filet ne mord que si le rang branchant le plus grossier dépasse le budget : 4 règnes,
    // budget 2. Les deux règnes regroupés portent la même espèce (`cd_ref_sp` 500, données
    // incohérentes) : l'union vaut 1, la somme 2.
    const regne = (cd: string, r: string, nb: number, sp500 = false): TaxonStructureEspece => ({
      ...sp(cd, `${r} sp`, null, `O${r}`, `F${r}`, nb, sp500 ? '500' : cd), regne: r, phylum: `P${r}`, classe: `C${r}`,
    })
    const replie = capTaxoHierarchy(buildTaxoHierarchy([regne('1', 'R1', 9), regne('2', 'R2', 8), regne('3', 'R3', 3, true), regne('4', 'R4', 2, true)]), 2)
    const autres = replie.children!.find((c) => c.name === 'Autres')!
    expect(autres.value).toBe(5)
    expect(autres.nbEspeces).toBe(1)
    expect(autres.regroupe).toBe(true)
  })
})

describe('Arbre de composition : table par rang (AC1, AC2)', () => {
  const ctx = ficheContexteTable('treemapTaxo')

  it('descripteur : Nb d’observations dessiné, Nb d’espèces en annexe', () => {
    expect(ctx).toEqual({ mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] })
    expect(ficheContexteTable('sunburstTaxo')).toEqual({ mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] })
  })

  it('en-têtes français, Espèce et nom vernaculaire, plus de « Chemin »', () => {
    const t = projeterTable('treemap', ficheStructureToTreemapProps(AVES), ctx)!
    expect(t.headers).toEqual(['Règne', 'Embranchement', 'Classe', 'Ordre', 'Famille', 'Espèce', 'Nom français', OBS, ESP])
    expect(t.rows[0]).toEqual(['Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Turdidae', 'Turdus merula', 'Merle noir', 10, 1])
  })

  it('Composition taxonomique (sunburst) : la même table', () => {
    const s = projeterTable('sunburst', ficheStructureToSunburstProps(AVES), ficheContexteTable('sunburstTaxo'))!
    const t = projeterTable('treemap', ficheStructureToTreemapProps(AVES), ctx)!
    expect(s).toEqual(t)
  })

  it('AC2 : une ligne par feuille dessinée, somme des observations = valeur de la racine', () => {
    const t = projeterTable('treemap', ficheStructureToTreemapProps(AVES), ctx)!
    expect(t.rows).toHaveLength(AVES.length)
    expect(t.rows.reduce((s, r) => s + (r[7] as number), 0)).toBe(25)
  })

  it('AC2 sur un gros taxon replié (Insecta) : une ligne par ordre dessiné, masse conservée, « Regroupé » plus bas', () => {
    const insecta = insectaStructureFixture()
    const props = ficheStructureToTreemapProps(insecta)
    const t = projeterTable('treemap', props, ctx)!
    expect(t.headers).toEqual(['Règne', 'Embranchement', 'Classe', 'Ordre', 'Nom français', OBS, ESP])
    expect(t.rows).toHaveLength(30)
    const total = insecta.reduce((s, e) => s + e.annees.reduce((a, b) => a + b.nb_obs, 0), 0)
    expect(t.rows.reduce((s, r) => s + (r[5] as number), 0)).toBe(total)
    // Le repli n'ajoute pas de colonne fantôme : aucun rang plus fin n'est dessiné.
    expect(t.rows.flat()).not.toContain(REGROUPE)
  })
})

describe('AC3 : même table des deux côtés (Treemap territoire, Arbre de composition)', () => {
  /** Les mêmes espèces que la commune du territoire, au format du cube `/structure`. */
  const structure: TaxonStructureEspece[] = Array.from(CATALOGUE.values())
    .filter((e) => OBSERVATIONS.some((o) => o['Cd Ref'] === e.cdRef))
    .map((e) => {
      const o = OBSERVATIONS.find((x) => x['Cd Ref'] === e.cdRef)!
      return {
        cd_ref: e.cdRef, cd_ref_sp: o['Cd Ref Sp'], nom_valide: e.nomValide, nom_vern: e.nomVern || null,
        group2_inpn: e.group2, regne: e.regne, phylum: e.phylum || null, classe: e.classe || null,
        ordre: e.ordre, famille: e.famille, annees: [{ an_obs: 2022, nb_obs: o['Nb Obs'] }],
      }
    })

  it('seules diffèrent la colonne Embranchement et le grain des feuilles (Famille, Espèce)', () => {
    const fiche = projeterTable('treemap', ficheStructureToTreemapProps(structure), ficheContexteTable('treemapTaxo'))!
    // Territoire en drill sur Animalia : l'arbre entier jusqu'aux familles.
    const territoire = projeterTable(
      'treemap',
      proprietesTableTreemapTaxo(commune(OBSERVATIONS), CATALOGUE, filtres({ selectedRegne: 'Animalia' })),
      { mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] },
    )!
    expect(territoire.headers).toEqual(['Règne', 'Classe', 'Ordre', 'Famille', 'Nom français', OBS, ESP])
    expect(fiche.headers.filter((h) => !['Embranchement', 'Espèce'].includes(h))).toEqual(territoire.headers)
    // Même masse d'observations des deux côtés (le grain change, pas le total).
    const somme = (t: { headers: string[]; rows: (string | number)[][] }) =>
      t.rows.reduce((s, r) => s + (r[t.headers.indexOf(OBS)] as number), 0)
    const ficheAnimalia = { headers: fiche.headers, rows: fiche.rows.filter((r) => r[0] === 'Animalia') }
    expect(somme(ficheAnimalia)).toBe(somme(territoire))
  })
})
