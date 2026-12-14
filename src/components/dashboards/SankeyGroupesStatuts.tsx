// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState, useMemo, useCallback } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { getContrastTextColor } from '../../utils/colors'
import { translateTaxonLabel } from '../../utils/formatters'
import { RACINE_RETOUR_TERRITOIRE } from '../../hooks/useDrillBack'
import NoDataAnimation from '../NoDataAnimation'
import type { EtatVue } from '@/lib/statsRegistry/types'
import SankeyPresentation from './presentation/SankeyPresentation'
import type { ChartSelection } from './presentation/types'
import {
  construireSankeyStatuts, especesParValeurEtNoeudLR, filtresHorsPropre, niveauAfficheSankey, noeudLrSankey, sankeyVisible,
} from '@/lib/charts/construire/sankeyStatuts'

// Le calcul, `noeudLrSankey` et `filtresHorsPropre` vivent dans le constructeur de la Vue tableau
// (story backlog-vue-tableau-7, D7-1) ; réexportés pour leurs tests historiques.
export { filtresHorsPropre, noeudLrSankey }

interface SankeyGroupesStatutsProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
  /** Story `backlog-vue-tableau-7` : le bouton « Non évalué », publié pour la Vue tableau. */
  onEtatVue?: (etat: EtatVue) => void
}

/**
 * Conteneur territoire (story 16-6, T5) : dérivation store-couplée (Sankey groupe→LR +
 * miroir comparaison + drilldown taxo + toggle « Non évalué ») et délégation du rendu à
 * `SankeyPresentation`. Geste neutre → `applyFilterEvent` (nœud LR →
 * `selectedRedListCategory` ; nœud groupe / lien → `groupFilterKey` dynamique ; lien
 * biaxial = 2 gestes). `activeGroupe`/`activeLR` dérivés des filtres courants.
 */
export default function SankeyGroupesStatuts({ codeZone, comparisonCode, currentTerritoireLabel, comparisonTerritoireLabel, onDrillChange, onEtatVue }: SankeyGroupesStatutsProps) {
  const { communeData, speciesData, filters, applyFilterEvent, removeFilter } = useAppStore()

  const [showNonEvalue, setShowNonEvalue] = useState(true)

  // Bouton retour : hiérarchie propre au Sankey (mélange INPN + taxonomie scientifique). Le clic
  // retire le filtre le plus profond ; le libellé nomme le niveau où il ramène (le filtre actif
  // suivant, sinon le group2 hors chaîne qui reste posé, sinon la racine), jamais celui qu'on quitte.
  const backConfig = useMemo(() => {
    const chaine = [
      ['selectedFamille', filters.selectedFamille],
      ['selectedOrdre', filters.selectedOrdre],
      ['selectedClasse', filters.selectedClasse],
      ['selectedPhylum', filters.selectedPhylum],
      ['selectedGroupe', filters.selectedGroupe],
      ['selectedRegne', filters.selectedRegne],
    ] as const
    const actifs = chaine.filter(([, valeur]) => !!valeur)
    if (actifs.length === 0) return null
    const destination = actifs[1]?.[1] ?? filters.selectedGroup2
    return {
      label: destination ? translateTaxonLabel(destination) : RACINE_RETOUR_TERRITOIRE,
      filterKey: actifs[0][0],
    }
  }, [filters.selectedFamille, filters.selectedOrdre, filters.selectedClasse, filters.selectedPhylum, filters.selectedGroupe, filters.selectedRegne, filters.selectedGroup2])

  const handleBack = useCallback(() => {
    if (!backConfig) return
    removeFilter(backConfig.filterKey)
  }, [backConfig, removeFilter])

  useEffect(() => {
    if (!onDrillChange) return
    if (!backConfig) { onDrillChange(null, null); return }
    onDrillChange(backConfig.label, handleBack)
  }, [backConfig, onDrillChange, handleBack])

  // Clé de filtre du niveau de regroupement affiché (clic groupe + highlight-filter)
  const groupFilterKey = niveauAfficheSankey(filters).cleFiltre

  // Maps node/link pour le territoire comparé (lookup O(1) dans les tooltips miroir)
  const comparisonMaps = useMemo<{ nodeMap: Map<string, number>; linkMap: Map<string, number> }>(() => {
    const nodeMap = new Map<string, number>()
    const linkMap = new Map<string, number>()
    if (!comparisonCode || !communeData || !speciesData) return { nodeMap, linkMap }
    const compCommune = communeData.get(comparisonCode)
    if (!compCommune) return { nodeMap, linkMap }
    especesParValeurEtNoeudLR(compCommune.observations, speciesData, filters).forEach((parLR, groupe) => {
      let groupeTotal = 0
      parLR.forEach((n, cat) => {
        groupeTotal += n
        linkMap.set(`${groupe}→${cat}`, n)
        nodeMap.set(cat, (nodeMap.get(cat) ?? 0) + n)
      })
      nodeMap.set(groupe, groupeTotal)
    })
    return { nodeMap, linkMap }
  }, [comparisonCode, communeData, speciesData, filters])

  // Le filtre propre et la LR surlignent. Le constructeur est celui de la Vue tableau
  // (story backlog-vue-tableau-7, D7-1).
  const sankeyData = useMemo(() => {
    if (!communeData || !speciesData || !codeZone) return null
    const commune = communeData.get(codeZone)
    if (!commune) return null
    const s = construireSankeyStatuts(commune.observations, speciesData, filters)
    return s ? { nodes: s.nodes, links: s.links } : null
  }, [communeData, speciesData, codeZone, filters])

  // Données filtrées selon le toggle "Non évalué"
  const visibleData = useMemo(() => (sankeyData ? sankeyVisible(sankeyData, !showNonEvalue) : null), [sankeyData, showNonEvalue])

  // La Vue tableau masque ce que le bouton masque.
  useEffect(() => {
    onEtatVue?.({ masquerNonEvalue: !showNonEvalue })
  }, [onEtatVue, showNonEvalue])

  const handleSelect = useCallback((sel: ChartSelection) => {
    if (sel.dim === 'redListCategory') {
      applyFilterEvent({ filterKey: 'selectedRedListCategory', value: sel.value, source: 'SankeyGroupesStatuts' })
    } else {
      // dim 'groupe' (axe gauche) → groupFilterKey dynamique
      applyFilterEvent({ filterKey: groupFilterKey, value: sel.value, source: 'SankeyGroupesStatuts' })
    }
  }, [applyFilterEvent, groupFilterKey])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  // Pas de données du tout → no-data complet
  if (!sankeyData) {
    return <NoDataAnimation message="Aucune donnée de statut disponible" portee="territoire" />
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header avec toggle "Non évalué" — toujours rendu quand sankeyData existe */}
      <div className="flex items-center justify-end mb-2 shrink-0">
        <button
          data-sankey-non-evalue-toggle
          onClick={() => setShowNonEvalue(prev => !prev)}
          className={`text-xs px-3 py-1 rounded-full border transition-colors border-[#999999] ${
            showNonEvalue ? 'bg-[#999999]' : 'bg-transparent text-[#666]'
          }`}
          style={showNonEvalue ? { color: getContrastTextColor('#999999') } : undefined}
        >
          {showNonEvalue ? 'Masquer' : 'Afficher'} &quot;Non évalué&quot;
        </button>
      </div>

      {/* Chart — ou message si le toggle masque toutes les données */}
      {visibleData ? (
        <div style={{ height: 'calc(100% - 36px)' }}>
          <SankeyPresentation
            nodes={visibleData.nodes}
            links={visibleData.links}
            onSelect={handleSelect}
            activeGroupe={filters[groupFilterKey] as string | number | Array<string | number> | null}
            activeLR={filters.selectedRedListCategory}
            comparisonNodeMap={hasComparison ? comparisonMaps.nodeMap : undefined}
            comparisonLinkMap={hasComparison ? comparisonMaps.linkMap : undefined}
            currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
            comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
          />
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-center px-4">
          <p className="text-sm text-gray-400">
            Toutes les espèces sont dans la catégorie &quot;Non évalué&quot;.
            <br />
            Cliquez sur &quot;Afficher&quot; pour les visualiser.
          </p>
        </div>
      )}
    </div>
  )
}
