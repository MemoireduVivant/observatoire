// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useDrillLock } from '../../hooks/useDrillLock'
import { construireTreemapTaxo, vueTreemapTaxo, RACINE_TREEMAP_TAXO } from '@/lib/charts/construire/treemapTaxo'
import NoDataAnimation from '@/components/NoDataAnimation'
import { nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import type { FilterState } from '@/types'
import TreemapTaxonomiquePresentation from './presentation/TreemapTaxonomiquePresentation'
import type { TaxoNode, TaxoNodeSelection } from './presentation/TreemapTaxonomiquePresentation'

interface TreemapTaxonomiqueProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
}

/** Le nom français d'une cible du drill (règne, classe, ordre), latin sans traduction. */
function nomDeCible(noeud: TaxoNode): string {
  const rang = noeud._level === 'root' || noeud._level === 'nom_valide' ? null : noeud._level
  return nomAffichableValeur(noeud.id, rang).principal
}

// Map plat id → total agrégé (lookup tooltip miroir, tous niveaux).
function buildIdValueMap(node: TaxoNode): Map<string, number> {
  const map = new Map<string, number>()
  function traverse(n: TaxoNode): number {
    if (!n.children || n.children.length === 0) {
      const v = n.value ?? 0
      map.set(n.id, v)
      return v
    }
    const total = n.children.reduce((sum, child) => sum + traverse(child), 0)
    map.set(n.id, total)
    return total
  }
  traverse(node)
  return map
}

/**
 * Conteneur territoire (story 16-6, T5) : construction de l'arbre store-couplée
 * (`construireTreemapTaxo`) + miroir comparaison, et délégation du rendu à
 * `TreemapTaxonomiquePresentation`. Le geste structural `{level,id}` est traduit en filtre
 * (`applyFilterEvent`, filterKey dynamique par niveau).
 *
 * Story `backlog-vue-tableau-6` (D6-4) : le nœud affiché se DÉDUIT des filtres de rang
 * (`vueTreemapTaxo`), que la Vue tableau appelle aussi ; il n'y a plus de pile de drill locale.
 * Le filtre posé par le clic EST le drill, et le retour retire le dernier filtre de rang posé.
 */
export default function TreemapTaxonomique({ codeZone, comparisonCode, currentTerritoireLabel, comparisonTerritoireLabel, onDrillChange }: TreemapTaxonomiqueProps) {
  const { communeData, speciesData, filters, applyFilterEvent, removeFilter } = useAppStore()
  const isDrillLocked = useDrillLock()

  const fullTree = useMemo(() => {
    if (!communeData || !speciesData || !codeZone) return null
    const commune = communeData.get(codeZone)
    if (!commune) return null
    return construireTreemapTaxo(commune, speciesData, filters)
  }, [communeData, speciesData, codeZone, filters])

  const comparisonValueMap = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compCommune = communeData.get(comparisonCode)
    if (!compCommune) return new Map()
    const tree = construireTreemapTaxo(compCommune, speciesData, filters)
    if (!tree) return new Map()
    return buildIdValueMap(tree)
  }, [comparisonCode, communeData, speciesData, filters])

  // Nœud affiché : déduit des filtres de rang (D6-4), la même fonction que la Vue tableau.
  const vue = useMemo(() => vueTreemapTaxo(fullTree, filters), [fullTree, filters])

  // Retour : retire le dernier filtre de rang qui a fait descendre la vue. Le libellé nomme ce
  // vers quoi l'on remonte (la cible précédente, ou la racine).
  // Série `backlog-noms-fr` (story 4, D-N1) : le libellé nomme la cible en français (« ← Animaux ») ;
  // le filtre retiré reste la clé latine de la cible (D-N2).
  const derniereCible = vue && vue.cibles.length > 0 ? vue.cibles[vue.cibles.length - 1].cle : null
  const parentLabel = vue && vue.cibles.length > 0
    ? (vue.cibles.length === 1 ? RACINE_TREEMAP_TAXO : nomDeCible(vue.cibles[vue.cibles.length - 2].noeud))
    : null
  useEffect(() => {
    if (!onDrillChange) return
    // Vue figée : `removeFilter` est refusé, un Retour affiché serait un bouton mort.
    if (!derniereCible || !parentLabel || isDrillLocked) { onDrillChange(null, null); return }
    onDrillChange(parentLabel, () => removeFilter(derniereCible))
  }, [derniereCible, parentLabel, isDrillLocked, onDrillChange, removeFilter])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const handleNodeSelect = ({ level, id }: TaxoNodeSelection) => {
    // Vue figée (`?lock=1`) : le geste est INERTE. `applyFilterEvent` est déjà refusé par le
    // store ; la garde reste ici, sur le geste, en défense en profondeur (le drill dérive des
    // filtres depuis `backlog-vue-tableau-6`, D6-4). Voir `useDrillLock`.
    if (isDrillLocked) return

    const filterKeyMap: Partial<Record<typeof level, keyof FilterState>> = {
      famille: 'selectedFamille',
      ordre: 'selectedOrdre',
      classe: 'selectedClasse',
      regne: 'selectedRegne',
    }
    const filterKey = filterKeyMap[level]
    if (filterKey) {
      applyFilterEvent({ filterKey, value: id, source: 'TreemapTaxonomique' })
    }
  }

  if (!fullTree || !vue) {
    return <NoDataAnimation message="Aucune donnée taxonomique disponible" portee="territoire" />
  }

  return (
    <TreemapTaxonomiquePresentation
      data={vue.noeud}
      // ⚠️ En vue figée on ne se contente pas de rendre le geste inerte : on cesse de le
      // PROMETTRE. `isFilterable = !!onNodeSelect` côté présentation gouverne à la fois le
      // `onClick` Nivo, le curseur d'action et le hint « Cliquez pour filtrer et zoomer ». Sans
      // ça, le visiteur d'un lien partagé lit une invitation, clique, reclique — et rien, sans
      // un mot : indiscernable d'une page cassée. La garde en tête de `handleNodeSelect` reste
      // (défense en profondeur : elle couvre tout appelant futur qui recâblerait le callback).
      onNodeSelect={isDrillLocked ? undefined : handleNodeSelect}
      comparisonValueMap={hasComparison ? comparisonValueMap : undefined}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
    />
  )
}
