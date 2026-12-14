// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { Leaf, Search, Eye, Home, LandPlot, TreePine, Trees, Shield, Building2, LayoutGrid, type LucideIcon } from 'lucide-react'
import type { TerritoireStats } from '@/utils/csvLoader'
import { formatNumberFull } from '@/utils/formatters'
import { libelleCompteEspeces } from '@/lib/compteZone'

const TERRITOIRE_ICONS: Record<string, LucideIcon> = {
  com: Home,
  znieff: LandPlot,
  ens: TreePine,
  pnr: Trees,
  rnn: Shield,
  epci: Building2,
  mailles: LayoutGrid,
}

interface Props {
  typeLabel: string
  type: string
  zones: TerritoireStats[]
  searchTerm: string
  onSearchChange: (valeur: string) => void
  selectedCode: string
  onSelect: (code: string) => void
  /** Classe de hauteur complète, posée au call-site (voir le commentaire de `TerritoireComparisonClient`). */
  hauteurClasse: string
}

/**
 * Le cadre de choix du second territoire de la comparaison.
 *
 * ⛔ Story backlog-smartphone-14 (D14-2, F1) : ce composant vit au niveau du MODULE, jamais dans
 * le corps de `TerritoireComparisonClient`. Déclaré dans le rendu du parent, il recevait un
 * nouveau type à chaque rendu : React remontait tout le sous-arbre à chaque lettre tapée, le
 * champ perdait le focus (le clavier d'iOS se refermait) et la liste sa position. Un `useMemo`
 * ou un `useCallback` autour ne répare rien : sa dépendance `searchTerm` change à chaque lettre.
 */
export default function ZoneSelector({ typeLabel, type, zones, searchTerm, onSearchChange, selectedCode, onSelect, hauteurClasse }: Props) {
  const Icon = TERRITOIRE_ICONS[type]
  return (
    <div data-selecteur-comparaison className={`modern-card shadow-xl fade-in-up flex flex-col p-4 ${hauteurClasse}`}>
      <h3 className="text-xl font-bold mb-4 flex items-center gap-3 shrink-0">
        <span className="text-gradient">{typeLabel}</span>
      </h3>
      {/* D14-3 : sous 1024, une ligne sans cadre, qui tient à 360 px ; au-delà, l'encadré d'origine. */}
      <p className="lg:hidden mb-3 shrink-0 text-sm font-medium text-gradient">
        Choisissez un territoire à comparer
      </p>
      <div className="hidden lg:block mb-4 p-4 rounded-xl border border-field-border/50 shrink-0 input-search-bg">
        <p className="text-center font-medium text-gradient">
          Sélectionner un territoire pour commencer la comparaison
        </p>
      </div>
      <div className="mb-4 shrink-0">
        <div className="relative">
          <Search size={16} color="var(--color-accent-ink-site)" className="absolute left-3 top-1/2 transform -translate-y-1/2" />
          {/* D14-4 : fait pour être tapé. 16 px sous 1024, sinon Safari iOS zoome la page au focus
              (F7) ; pas de correction automatique, qui réécrit les noms de communes ; pas
              d'`autoFocus` (P9-2). `type="text"` : `search` ajouterait une croix native. */}
          <input
            type="text"
            placeholder="Nom du territoire"
            aria-label="Rechercher un territoire à comparer"
            enterKeyHint="search"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            className="rounded-xl border border-field-border/50 px-3 py-2 text-base lg:text-sm focus:outline-hidden focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500/50 font-medium w-full pl-10 pr-4 input-search-bg input-commune"
          />
        </div>
      </div>
      {/* P9-1 : seule la liste défile, et son défilement ne se propage pas à la page. */}
      <div data-selecteur-liste className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100">
        <div className="space-y-2">
          {zones.map((zone) => {
            const isSelected = selectedCode === zone.code
            // Même libellé que la liste de l'accueil : « 1 taxon » pour une zone sans espèce identifiée.
            const compte = libelleCompteEspeces(zone)
            return (
              <button
                key={zone.code}
                onClick={() => onSelect(zone.code)}
                className={`w-full text-left p-3 rounded-xl transition-all duration-200 overflow-hidden ${
                  isSelected ? 'bg-gradient-primary text-(--color-on-degrade) shadow-lg' : 'bg-white/50 hover:bg-white/70 text-gray-700'
                }`}
              >
                <div className="font-medium mb-1 truncate pr-2 flex items-center gap-2" title={zone.nom ?? zone.code}>
                  {Icon ? <Icon size={14} color={isSelected ? 'var(--color-on-degrade)' : 'var(--color-icon-ink-site)'} /> : null}
                  <span style={!isSelected ? { color: 'var(--color-icon-ink-site)' } : undefined}>{zone.nom ?? zone.code}</span>
                </div>
                <div className="text-xs opacity-80 flex items-center gap-3">
                  <span className="whitespace-nowrap flex items-center gap-1">
                    <Eye size={11} color={isSelected ? 'var(--color-on-degrade)' : 'var(--color-icon-ink-site)'} />
                    {formatNumberFull(zone.nb_obs)} obs.
                  </span>
                  <span className="whitespace-nowrap flex items-center gap-1">
                    <Leaf size={11} color={isSelected ? 'var(--color-on-degrade)' : 'var(--color-icon-ink-site)'} />
                    {formatNumberFull(compte.valeur)} {compte.unite}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
