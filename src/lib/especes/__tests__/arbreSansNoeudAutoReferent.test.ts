// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC6 / AC7 — story backlog-comptage-especes-rangs-supra.
 *
 * Le nœud « auto-référent » — une feuille dont le nom EST celui d'un de ses propres
 * ancêtres (« Chiroptera » comme famille de l'ordre Chiroptera, « Inconnu » partout) —
 * n'existait que parce que la couche donnée baptisait espèce un taxon déterminé au genre
 * ou à l'ordre. Il doit disparaître **par construction**, sans aucune règle d'affichage
 * (décision D5 / AC négatif N3).
 *
 * ⚠️ Ce verrou est bon marché ET il attrape une VM NON RAFRAÎCHIE sur un tenant : si un
 * jour `cd_ref_sp` redevient non-null pour les taxons supra (COALESCE réintroduit, VM
 * d'un tenant restée en arrière), les nœuds auto-référents reviennent — et c'est ce test
 * qui le dit, pas une capture d'écran d'un client.
 *
 * ⚠️ MAIS le symptôme visible (feuille auto-référente, bucket « Inconnu ») ne couvre QUE
 * les taxons dont la colonne de famille est vide — c'est-à-dire les rangs ≥ famille. Le
 * cas DOMINANT du sur-comptage est ailleurs et il est INVISIBLE dans la forme de l'arbre :
 * un GENRE (1 062 des 1 460 taxons fautifs sur une base réelle) porte une famille renseignée, donc
 * l'ancien repli le glissait silencieusement dans le `Set` de sa famille — aucun nœud en
 * plus, aucun libellé étrange, juste `value` qui monte de 1. Une garde qui ne regarderait
 * que la FORME de l'arbre serait donc verte sur les deux tiers de la faute. D'où le
 * troisième cas ci-dessous, qui regarde la VALEUR — c'est lui qui tient la promesse
 * « VM non rafraîchie » du registre INV-004, pas les deux autres.
 */
import { describe, it, expect } from 'vitest'
import { buildTaxoTree, computeAggregates, type TaxonDatum } from '../buildTaxoTree'
import type { TaxoSpecies } from '@/components/dashboards/representations/types'

/** Ascendance complète d'un vrai taxon d'espèce. */
const CHIRO = {
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Mammalia',
  ordre: 'Chiroptera',
  famille: 'Vespertilionidae',
} as const

/**
 * Le cas réel : une observation déterminée à l'ORDRE. Ses colonnes `famille` est vide,
 * d'où le bucket « Inconnu » ; et son `cd_ref_sp` est `null` car un ordre n'atteint aucun
 * rang espèce en remontant TaxRef.
 */
const CHIRO_ORDRE_SEUL: TaxoSpecies = {
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Mammalia',
  ordre: 'Chiroptera',
  famille: null,
  cdRefSp: null,
}

/**
 * Le cas DOMINANT, et le seul que la forme de l'arbre ne trahit pas : un GENRE. Son
 * ascendance est COMPLÈTE (« Bombus sp. » est bien un Apidae), donc il ne produit ni
 * feuille auto-référente ni bucket « Inconnu » — il se contentait de gonfler le `value`
 * de sa famille de +1. 1 062 des 1 460 taxons sur-comptés d'une base réelle sont de cette forme.
 */
const BOMBUS_GENRE: TaxoSpecies = {
  regne: 'Animalia',
  phylum: 'Arthropoda',
  classe: 'Insecta',
  ordre: 'Hymenoptera',
  famille: 'Apidae',
  cdRefSp: null,
}

/** Une vraie espèce de la même famille — la seule qui doit être comptée. */
const BOMBUS_TERRESTRIS: TaxoSpecies = { ...BOMBUS_GENRE, cdRefSp: 52310 }

/** Valeur d'une feuille par son nom (les feuilles de l'arbre sont les FAMILLES). */
function valeurFeuille(root: TaxonDatum, nom: string): number | undefined {
  if (!root.children || root.children.length === 0) return root.name === nom ? root.value : undefined
  for (const c of root.children) {
    const v = valeurFeuille(c, nom)
    if (v !== undefined) return v
  }
  return undefined
}

/** Toutes les feuilles (nœuds sans enfants) avec leur chaîne d'ancêtres. */
function feuilles(root: TaxonDatum, chemin: string[] = []): { nom: string; ancetres: string[] }[] {
  if (!root.children || root.children.length === 0) return [{ nom: root.name, ancetres: chemin }]
  return root.children.flatMap((c) => feuilles(c, [...chemin, root.name]))
}

describe('AC7 — aucun nœud auto-référent dans l\'arbre construit', () => {
  it('un taxon déterminé à l\'ordre ne crée AUCUN nœud (ni feuille « Inconnu », ni branche)', () => {
    const speciesData = new Map<string, TaxoSpecies>([
      ['60295', CHIRO_ORDRE_SEUL], // « Chiroptera » — 1 930 obs réelles en base
    ])
    const root = buildTaxoTree(speciesData, new Set(['60295']))
    // Aucune espèce ⇒ pas d'arbre du tout. Pas un arbre à un nœud vide.
    expect(root).toBeNull()
  })

  it('les espèces réelles restent, le taxon supra disparaît — et le total est juste', () => {
    const speciesData = new Map<string, TaxoSpecies>([
      ['60418', { ...CHIRO, cdRefSp: 60418 }], // Myotis myotis (espèce)
      ['60419', { ...CHIRO, cdRefSp: 60418 }], // sa sous-espèce → même espèce
      ['60295', CHIRO_ORDRE_SEUL], // détermination à l'ordre → pas une espèce
    ])
    const root = buildTaxoTree(speciesData, new Set(['60418', '60419', '60295']))
    expect(root).not.toBeNull()
    computeAggregates(root!)

    // 1 seule espèce : la SSES est repliée, le taxon d'ordre n'est pas compté.
    expect(root!.value).toBe(1)

    // Aucune feuille dont le nom est celui d'un de ses ancêtres.
    const autoReferents = feuilles(root!).filter((f) => f.ancetres.includes(f.nom))
    expect(autoReferents, `nœuds auto-référents : ${JSON.stringify(autoReferents)}`).toEqual([])

    // Et aucun bucket « Inconnu » : il n'existait que par le taxon supra.
    const inconnus = feuilles(root!).filter((f) => f.nom === 'Inconnu' || f.ancetres.includes('Inconnu'))
    expect(inconnus).toEqual([])
  })

  it('le verrou saurait rougir : avec l\'ANCIEN repli, la feuille auto-référente revient', () => {
    // Anti-tautologie — on rejoue le bug : `cdRefSp` replié sur le cd_ref du taxon supra,
    // c'est-à-dire exactement ce que faisait `COALESCE(m.cd_ref_sp, tref.cd_nom)`.
    const bug: TaxoSpecies = { ...CHIRO_ORDRE_SEUL, ordre: 'Chiroptera', famille: 'Chiroptera', cdRefSp: 60295 }
    const root = buildTaxoTree(new Map([['60295', bug]]), new Set(['60295']))
    expect(root).not.toBeNull()
    const autoReferents = feuilles(root!).filter((f) => f.ancetres.includes(f.nom))
    expect(autoReferents.length).toBeGreaterThan(0) // le test SAIT voir la faute
  })

  it('un GENRE ne gonfle pas la valeur de sa famille — le cas que la FORME de l\'arbre ne trahit pas', () => {
    const speciesData = new Map<string, TaxoSpecies>([
      ['52310', BOMBUS_TERRESTRIS], // Bombus terrestris — la seule espèce
      ['52300', BOMBUS_GENRE], // « Bombus sp. » — déterminé au genre
    ])
    const root = buildTaxoTree(speciesData, new Set(['52310', '52300']))
    expect(root).not.toBeNull()
    computeAggregates(root!)

    // La famille existe (elle a une vraie espèce) et ne compte QUE celle-là.
    expect(valeurFeuille(root!, 'Apidae')).toBe(1)
    expect(root!.value).toBe(1)

    // Et le genre n'a laissé AUCUNE trace de forme : ni feuille en plus, ni « Inconnu ».
    // C'est précisément pour ça que les deux autres cas de ce fichier sont aveugles ici.
    expect(feuilles(root!).map((f) => f.nom)).toEqual(['Apidae'])
  })

  it('le verrou de VALEUR saurait rougir : avec l\'ANCIEN repli, le genre recompte', () => {
    // Anti-tautologie du cas dominant — on rejoue `COALESCE(m.cd_ref_sp, tref.cd_nom)`
    // sur un genre : `cdRefSp` replié sur son propre cd_ref, ascendance intacte.
    const bug = new Map<string, TaxoSpecies>([
      ['52310', BOMBUS_TERRESTRIS],
      ['52300', { ...BOMBUS_GENRE, cdRefSp: 52300 }],
    ])
    const root = buildTaxoTree(bug, new Set(['52310', '52300']))
    computeAggregates(root!)

    // 2 « espèces » pour 1 espèce réelle : c'est le +18,4 %, en miniature.
    expect(valeurFeuille(root!, 'Apidae')).toBe(2)
    // …et la forme est rigoureusement identique au cas sain — d'où l'assertion de valeur.
    expect(feuilles(root!).map((f) => f.nom)).toEqual(['Apidae'])
  })

  it('tenant non migré (`cdRefSp` absent) : l\'arbre reste complet, jamais vide', () => {
    // Le repli gracieux doit survivre à cette story — sinon une instance dont la VM ne
    // porte pas la colonne afficherait un arbre vide, silencieusement.
    const sansColonne = new Map<string, TaxoSpecies>([
      ['60418', { ...CHIRO }],
      ['60295', { ...CHIRO_ORDRE_SEUL, cdRefSp: undefined }],
    ])
    const root = buildTaxoTree(sansColonne, new Set(['60418', '60295']))
    expect(root).not.toBeNull()
    computeAggregates(root!)
    expect(root!.value).toBe(2) // comptage historique, inchangé
  })
})
