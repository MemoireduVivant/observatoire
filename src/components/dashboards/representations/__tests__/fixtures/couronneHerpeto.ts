// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-couronne-labels-2` : **la Couronne montée comme en production**, sur deux arbres.
 *
 *  · `HERPETO` : un catalogue herpéto de forme réelle (base réelle d'une instance herpéto, capture du
 *    2026-10-27) : amphibiens rangés sous leur classe, squamates et tortues SANS classe (trou de
 *    TaxRef), familles aux noms longs (`Sphaerodactylidae`, `Phyllodactylidae`) voisines de noms
 *    courts (`Bufonidae`). C'est la frange où la police rétrécie se voyait.
 *  · `GRAND_ARBRE` : l'arbre synthétique de 26-13 (~913 nœuds rendus, calibré sur une base réelle).
 *
 * ⚠️ **Le pipeline est celui de `RadialTreeRepresentation`, pas celui de `mesureLabels.tsx`** :
 * profondeur tenant par défaut (`famille`, clampée par le budget), repli des chaînes
 * (`replierChaines`), rayon `min(innerW, innerH) / 2` sans réserve de `LABEL_RUN`. La fixture de
 * 26-13 garde son propre montage (sans repli, rayon réservé) : ses AC portent sur ce montage-là.
 *
 * ⚠️ Depuis `backlog-couronne-labels-4`, `layoutCouronne` est le disque PLEIN, plus le rayon de base
 * de la représentation (qui laisse leur place au cadre aux noms de frange, `cadrageCouronne.ts`) :
 * les tests des stories 2 et 3 portent sur la typographie, pas sur le cadrage. Pour la Couronne
 * montée entière, passer par `SOURCE_HERPETO` et `SOURCE_GRAND_ARBRE`.
 */
import { buildTaxoTree, computeAggregates, type TaxonDatum } from '@/lib/especes/buildTaxoTree'
import { buildRadialTree, type RadialDatum } from '@/lib/especes/radialTreeAdapter'
import { replierChaines } from '@/lib/especes/radialChaines'
import { radialTreeLayout, type RadialTreeLayoutResult } from '@/lib/especes/radialTreeLayout'
import { DEFAULT_RADIAL_DEPTH, RADIAL_DEPTH_LEVEL, measureSkeletons, resolveRadialDepth } from '@/lib/especes/radialTreeDepth'
import type { HierarchySource, TaxoSpecies } from '@/components/dashboards/representations/types'
import { arbreVivantSynthetique } from './arbreVivantSynthetique'

/** Familles herpéto par (classe, ordre), avec leur nombre d'espèces. `classe: null` = trou de TaxRef. */
const FAMILLES_HERPETO: ReadonlyArray<{ classe: string | null; ordre: string; familles: ReadonlyArray<[string, number]> }> = [
  {
    classe: 'Amphibia',
    ordre: 'Anura',
    familles: [
      ['Ranidae', 8], ['Bufonidae', 3], ['Hylidae', 3], ['Alytidae', 3], ['Pelobatidae', 2],
      ['Bombinatoridae', 2], ['Pelodytidae', 1], ['Eleutherodactylidae', 3], ['Leptodactylidae', 2],
    ],
  },
  { classe: 'Amphibia', ordre: 'Urodela', familles: [['Salamandridae', 10], ['Plethodontidae', 2]] },
  {
    classe: null,
    ordre: 'Squamata',
    familles: [
      ['Lacertidae', 12], ['Colubridae', 8], ['Natricidae', 3], ['Viperidae', 4], ['Anguidae', 2],
      ['Scincidae', 3], ['Gekkonidae', 4], ['Phyllodactylidae', 2], ['Sphaerodactylidae', 3],
      ['Dactyloidae', 5], ['Iguanidae', 2], ['Typhlopidae', 1], ['Boidae', 2],
    ],
  },
  {
    classe: null,
    ordre: 'Testudines',
    familles: [['Emydidae', 2], ['Testudinidae', 3], ['Cheloniidae', 4], ['Geoemydidae', 1], ['Dermochelyidae', 1]],
  },
]

function sourceHerpeto(): HierarchySource {
  const speciesData = new Map<string, TaxoSpecies>()
  const observed = new Set<string>()
  let cdRef = 5000
  for (const { classe, ordre, familles } of FAMILLES_HERPETO) {
    for (const [famille, n] of familles) {
      for (let s = 0; s < n; s++) {
        const id = String(cdRef++)
        speciesData.set(id, { regne: 'Animalia', phylum: 'Chordata', classe, ordre, famille, cdRefSp: Number(id) } as TaxoSpecies)
        observed.add(id)
      }
    }
  }
  return { speciesData, observedCdRefs: observed, cdRefByNode: new Map() }
}

function arbreDe(source: HierarchySource): TaxonDatum {
  const root = buildTaxoTree(source.speciesData, source.observedCdRefs)!
  computeAggregates(root)
  return root
}

/** Story `backlog-couronne-labels-4` : les sources, pour monter `RadialTreeRepresentation` entière. */
export const SOURCE_HERPETO: HierarchySource = sourceHerpeto()
const SYNTHETIQUE = arbreVivantSynthetique()
export const SOURCE_GRAND_ARBRE: HierarchySource = SYNTHETIQUE.source

export const HERPETO: TaxonDatum = arbreDe(SOURCE_HERPETO)
export const GRAND_ARBRE: TaxonDatum = SYNTHETIQUE.root

/** Cadre de l'écran du porteur (26-8) et marges de la Couronne (`ESPECES_RADIAL_MARGINS`). */
export const CADRE_COURONNE = { width: 1149, height: 582 }
export const MARGES_COURONNE = { top: 10, right: 10, bottom: 10, left: 10 }

/** Layout de la vue GLOBALE, comme `RadialTreeRepresentation` le calcule sans filtre. */
export function layoutCouronne(root: TaxonDatum): RadialTreeLayoutResult<RadialDatum> {
  const baseLevel = RADIAL_DEPTH_LEVEL[resolveRadialDepth(DEFAULT_RADIAL_DEPTH, measureSkeletons(root))]
  const tree = replierChaines(buildRadialTree(root, { baseLevel, racine: null }))
  const innerW = CADRE_COURONNE.width - MARGES_COURONNE.left - MARGES_COURONNE.right
  const innerH = CADRE_COURONNE.height - MARGES_COURONNE.top - MARGES_COURONNE.bottom
  return radialTreeLayout<RadialDatum>(tree, Math.min(innerW, innerH) / 2)
}
