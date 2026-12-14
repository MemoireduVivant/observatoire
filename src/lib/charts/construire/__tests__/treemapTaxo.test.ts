// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-vue-tableau-6` (T2 ; AC2, AC4 ; D6-3, D6-4) : le constructeur du Treemap
 * taxonomique du territoire et le nœud affiché, dérivé des filtres. Le graphique et la table
 * appellent les mêmes fonctions : la table ne peut pas montrer autre chose que les rectangles.
 */
import { describe, it, expect } from 'vitest'
import {
  construireTreemapTaxo,
  vueTreemapTaxo,
  proprietesTableTreemapTaxo,
  RACINE_TREEMAP_TAXO,
} from '../treemapTaxo'
import { projeterTable, LIBELLE_MESURE, NON_RENSEIGNE, type ContexteTable } from '../../projeterTable'
import type { TaxoNode } from '@/components/dashboards/presentation/TreemapTaxonomiquePresentation'
import { CATALOGUE, OBSERVATIONS, commune, filtres } from './fixturesTerritoire'

const CTX: ContexteTable = { mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] }
const OBS = LIBELLE_MESURE.nb_obs
const ESP = LIBELLE_MESURE.nb_especes

function trouver(n: TaxoNode, id: string): TaxoNode | undefined {
  if (n.id === id) return n
  for (const c of n.children ?? []) {
    const r = trouver(c, id)
    if (r) return r
  }
  return undefined
}
function feuilles(n: TaxoNode): TaxoNode[] {
  return n.children && n.children.length > 0 ? n.children.flatMap(feuilles) : [n]
}
function sommeFeuilles(n: TaxoNode): number {
  return feuilles(n).reduce((s, f) => s + (f.value ?? 0), 0)
}

describe('construireTreemapTaxo (D6-3)', () => {
  const arbre = construireTreemapTaxo(commune(OBSERVATIONS), CATALOGUE, filtres())!

  it('règne → classe → ordre → famille, mesure = Σ Nb Obs, espèces hors catalogue écartées', () => {
    expect(arbre.id).toBe(RACINE_TREEMAP_TAXO)
    expect(arbre.children!.map((c) => c.id)).toEqual(['Animalia', 'Plantae'])
    expect(trouver(arbre, 'Turdidae')!.value).toBe(12)
    expect(sommeFeuilles(arbre)).toBe(32) // 9999 (50 obs.) n'est pas au catalogue
  })

  it('nbEspeces sur CHAQUE nœud, compté par especeComptable (sous-espèce repliée, genre exclu)', () => {
    expect(trouver(arbre, 'Turdidae')!.nbEspeces).toBe(1) // merula + merula merula
    expect(trouver(arbre, 'Anatidae')!.nbEspeces).toBe(1) // le genre Anas ne compte pas
    expect(trouver(arbre, 'Aves')!.nbEspeces).toBe(3)
    expect(arbre.nbEspeces).toBe(5)
  })

  it('jamais une somme des enfants : un nœud compte l’ensemble des espèces sous lui', () => {
    const passer = trouver(arbre, 'Passeriformes')!
    expect(passer.nbEspeces).toBe(2)
    expect(passer.children!.reduce((s, c) => s + (c.nbEspeces ?? 0), 0)).toBe(2)
  })

  it('sans filtres : toutes les observations', () => {
    expect(sommeFeuilles(construireTreemapTaxo(commune(OBSERVATIONS), CATALOGUE)!)).toBe(32)
  })

  it('aucune observation retenue ⇒ null', () => {
    expect(construireTreemapTaxo(commune([]), CATALOGUE, filtres())).toBeNull()
  })
})

describe('vueTreemapTaxo : le nœud affiché se déduit des filtres (D6-4)', () => {
  it('sans filtre de rang : la racine coupée à 3 niveaux, feuilles = ordres regroupés', () => {
    const plein = construireTreemapTaxo(commune(OBSERVATIONS), CATALOGUE, filtres())!
    const vue = vueTreemapTaxo(plein, filtres())!
    expect(vue.noeud.id).toBe(RACINE_TREEMAP_TAXO)
    expect(vue.cibles).toEqual([])
    const f = feuilles(vue.noeud)
    expect(f.map((n) => n._level)).toEqual(['ordre', 'ordre', 'ordre', 'ordre'])
    expect(f.every((n) => n.regroupe === true)).toBe(true)
    expect(trouver(vue.noeud, 'Passeriformes')!.nbEspeces).toBe(2)
  })

  it('selectedClasse = Aves : le nœud Aves, entier, et la chaîne de ses ancêtres', () => {
    const f = filtres({ selectedClasse: 'Aves' })
    const vue = vueTreemapTaxo(construireTreemapTaxo(commune(OBSERVATIONS), CATALOGUE, f)!, f)!
    expect(vue.noeud.id).toBe('Aves')
    expect(vue.chaine.map((n) => n.id)).toEqual([RACINE_TREEMAP_TAXO, 'Animalia', 'Aves'])
    expect(vue.cibles.map((c) => c.cle)).toEqual(['selectedClasse'])
    expect(feuilles(vue.noeud).map((n) => n._level)).toEqual(['famille', 'famille', 'famille'])
  })

  it('le drill suit le filtre le plus profond posé (règne puis classe puis ordre)', () => {
    const f = filtres({ selectedRegne: 'Animalia', selectedClasse: 'Aves', selectedOrdre: 'Passeriformes' })
    const vue = vueTreemapTaxo(construireTreemapTaxo(commune(OBSERVATIONS), CATALOGUE, f)!, f)!
    expect(vue.noeud.id).toBe('Passeriformes')
    expect(vue.cibles.map((c) => c.cle)).toEqual(['selectedRegne', 'selectedClasse', 'selectedOrdre'])
  })

  it('filtre à plusieurs valeurs : aucun nœud unique à afficher ⇒ la racine', () => {
    const f = filtres({ selectedClasse: ['Aves', 'Mammalia'] as unknown as string })
    const vue = vueTreemapTaxo(construireTreemapTaxo(commune(OBSERVATIONS), CATALOGUE, f)!, f)!
    expect(vue.noeud.id).toBe(RACINE_TREEMAP_TAXO)
    expect(vue.cibles).toEqual([])
  })
})

describe('table du Treemap territoire (AC2, AC4)', () => {
  it('AC2 : une ligne par rectangle dessiné, somme des Nb d’observations = valeur de la racine', () => {
    const f = filtres()
    const plein = construireTreemapTaxo(commune(OBSERVATIONS), CATALOGUE, f)!
    const dessin = vueTreemapTaxo(plein, f)!.noeud
    const t = projeterTable('treemap', proprietesTableTreemapTaxo(commune(OBSERVATIONS), CATALOGUE, f), CTX)!
    expect(t.headers).toEqual(['Règne', 'Classe', 'Ordre', 'Nom français', OBS, ESP])
    expect(t.rows).toHaveLength(feuilles(dessin).length)
    const iObs = t.headers.indexOf(OBS)
    expect(t.rows.reduce((s, r) => s + (r[iObs] as number), 0)).toBe(sommeFeuilles(dessin))
  })

  it('AC4 : selectedClasse = Aves ⇒ les rectangles affichés sous Aves, Classe = Aves partout', () => {
    const f = filtres({ selectedClasse: 'Aves' })
    const t = projeterTable('treemap', proprietesTableTreemapTaxo(commune(OBSERVATIONS), CATALOGUE, f), CTX)!
    expect(t.headers).toEqual(['Règne', 'Classe', 'Ordre', 'Famille', 'Nom français', OBS, ESP])
    expect(t.rows.map((r) => r[1])).toEqual(['Aves', 'Aves', 'Aves'])
    expect(t.rows.map((r) => r[3])).toEqual(['Turdidae', 'Muscicapidae', 'Anatidae'])
    expect(t.rows[0]).toEqual(['Animalia', 'Aves', 'Passeriformes', 'Turdidae', 'Turdidés', 12, 1])
  })

  it('classe vide de la plante ⇒ « Non renseigné », jamais « Inconnu »', () => {
    const t = projeterTable('treemap', proprietesTableTreemapTaxo(commune(OBSERVATIONS), CATALOGUE, filtres()), CTX)!
    const plante = t.rows.find((r) => r[0] === 'Plantae')!
    expect(plante[1]).toBe(NON_RENSEIGNE)
    expect(t.rows.flat()).not.toContain('Inconnu')
  })

  it('aucune observation ⇒ pas d’arbre', () => {
    expect(proprietesTableTreemapTaxo(commune([]), CATALOGUE, filtres())).toEqual({ data: null })
  })
})
