// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useCallback, useState } from 'react'
import type { RepresentationProps } from './types'
import TreeTaxonomique, { type TreeNodeSelection } from '@/components/dashboards/TreeTaxonomique'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { Spinner } from '@/components/ui/Spinner'

/**
 * Epic 23 (story 23-3) — représentation ARBRE (dendrogramme `@nivo/tree`), extraite de
 * l'ex-`Zone4Arbre` local d'`EspecesPageClient`. Elle **enveloppe** le `TreeTaxonomique`
 * existant en mode espèce (INCHANGÉ) et l'expose comme une entrée de registre uniforme
 * (`REPRESENTATIONS_REGISTRY.tree.component`) — c'est ce qui rend le catalogue `Record<
 * RepresentationId, Entry>` **total** : toute repr a un `component`.
 *
 * ⚠️ **Option de repli assumée (Dev Notes §Le rewire du host).** Le contrat `RepresentationProps`
 * (source/activeSelection/onFilterNode/onNavigateSpecies/onHover) ne suffit PAS à piloter le
 * dendrogramme : il lui faut aussi `loading`/`error` (état catalogue) et `focusKey` (highlight
 * lignée, dérivé de TOUS les filtres taxo — pas seulement du nœud actif). De plus, le wiring du
 * clic-nœud DIVERGE de celui de la table : le tree pose son chip LUI-MÊME (store) puis émet
 * `onNodeSelect({rang,lbNom,cdRef})` que le container traduit en `setActiveNode` (KPI) — là où la
 * table passe par `onFilterNode` (setLineageFocus + setActiveNode). Forcer le tree à travers
 * `onFilterNode` changerait ce comportement et casserait les intouchables `couplage.test.tsx` /
 * `EspecesPageClient.test.tsx`. On conserve donc le wiring exact via des **props supplémentaires
 * OPTIONNELLES** (`loading`/`error`/`focusKey`/`onNodeSelect`) : le composant reste assignable à
 * `React.ComponentType<RepresentationProps>` (les extras sont optionnels), le container le rend
 * avec son câblage historique — **zéro changement de comportement**.
 *
 * La contrainte dure : `TreeTaxonomique.tsx` reste **inchangé** (on l'enveloppe). L'entorse
 * `if (repr === 'tree')` du host est confinée au LEGACY (les reprs neuves 23-6→23-9 restent
 * contract-native, montées par le registre sans `if`).
 *
 * Rendu sous `aria-hidden="true"` par le host (le backbone clavier/AT est la TABLE `.sr-only`).
 * Le seul focusable du sous-arbre (bouton drill-back) porte `tabIndex={-1}` (WCAG 4.1.2).
 */
export interface TreeRepresentationProps extends RepresentationProps {
  /** État catalogue (hors contrat) — skeleton pendant le chargement. */
  loading?: boolean
  /** État catalogue (hors contrat) — message brandé si le catalogue n'a pu charger. */
  error?: string | null
  /** Story 10-3 — clé focus dérivée des filtres taxo actifs (highlight lignée). Hors contrat. */
  focusKey?: string | null
  /** Clic-nœud legacy (rang supra) — le container le traduit en `setActiveNode` (KPI). Hors contrat. */
  onNodeSelect?: (selection: TreeNodeSelection) => void
}

export default function TreeRepresentation({ source, loading, error, onNodeSelect, focusKey }: TreeRepresentationProps) {
  const [drillBack, setDrillBack] = useState<{ label: string; onBack: () => void } | null>(null)
  const handleDrillChange = useCallback(
    (label: string | null, onBack: (() => void) | null) => {
      setDrillBack(label && onBack ? { label, onBack } : null)
    },
    []
  )

  if (loading) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center text-center p-6">
        <Spinner taille={40} surface="arbre" className="mb-4" />
        <p className="data-label-unified font-medium text-sm">Construction de l&apos;arbre du vivant…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center text-center p-6 text-gray-600">
        <p className="data-label-unified font-medium text-sm">
          L&apos;arbre du vivant n&apos;a pas pu être chargé.
        </p>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      {drillBack && (
        <div className="shrink-0 px-4 pt-3 pb-1 flex items-center gap-2">
          {/* Story 23-2 (code-review) — focusable sous `aria-hidden` (host) ⇒ `tabIndex={-1}`
              (WCAG 4.1.2). Clic SOURIS intact ; l'équivalent clavier du drill-back vit dans la
              TABLE (← / re-filtrer). Seul focusable du sous-arbre visible. */}
          <button
            type="button"
            tabIndex={-1}
            onClick={drillBack.onBack}
            className="inline-flex items-center gap-1 h-6 text-xs font-medium rounded-full px-2 whitespace-nowrap"
            style={{ color: 'var(--color-accent-ink-site)', border: '1px solid var(--color-accent-ink-site)' }}
          >
            ← {drillBack.label}
          </button>
        </div>
      )}
      <div className="flex-1 min-h-0 px-2 pb-2">
        <DashboardErrorBoundary statKey="treeTaxoEspece">
          <TreeTaxonomique
            codeZone=""
            treeSource={source}
            onDrillChange={handleDrillChange}
            onNodeSelect={onNodeSelect}
            focusKey={focusKey}
          />
        </DashboardErrorBoundary>
      </div>
    </div>
  )
}
