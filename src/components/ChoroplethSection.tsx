// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useMemo } from 'react'
import { Layers, AlertTriangle } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { DEFAULT_CHOROPLETH_CONFIG } from '@/lib/choroplethColors'
import ChoroplethControls, { type ChoroplethConfig } from './ChoroplethControls'

// Clone : `DEFAULT_CHOROPLETH_CONFIG` est readonly + frozen.
const DEFAULT_CONFIGS: ChoroplethConfig[] = DEFAULT_CHOROPLETH_CONFIG.map(c => ({ ...c }))

// ⚠️ UI PURE (story backlog-choropleth-d) — le CYCLE DE DONNÉES du choroplèthe accueil (rampes,
// bootstrap auto-activé, fetch filtré/non-filtré) a quitté ce composant pour `useChoroplethData`
// (monté dans `HomePageClient`, TOUJOURS présent). Raison : ce composant n'est monté que lorsque
// la card « Couches » est DÉPLIÉE — y garder le fetch empêcherait la carte de se peindre sur le
// défaut tenant DÈS le chargement (l'intention même de la story). Cette section ne fait que
// rendre les contrôles/recherche et lire l'état du store.
//
// ⚠️ Converti de PANNEAU en SECTION inline par la story 25-5 (ADR-25-03). Le contenu
// a survécu intégralement ; seule l'enveloppe de panneau est morte avec `activePanel` : header à
// bouton « Fermer », `containerClass` double desktop/mobile, `role="dialog"`, `FocusLock` et
// listener Escape. Ces trois derniers étaient la CONSÉQUENCE d'une modale plein écran mobile —
// il n'y a plus de couche modale par-dessus la page, donc plus de piège de focus à défaire.
// Renommé (et pas seulement vidé) : un composant nommé `Panel` qui n'est plus un panneau est le
// mode d'échec que l'Epic 25 a déjà rencontré trois fois.
interface ChoroplethSectionProps {
  /**
   * Blocs ENFANTS du bloc `choropleth` dans la composition tenant (story
   * backlog-couches-composition-admin, ADR-05). Défaut `true` = statu quo : ce composant
   * rend exactement ce qu'il rendait avant la story quand l'appelant ne dit rien.
   *
   * ⚠️ Reçus en PROPS et non relus du store : la décision est prise UNE fois, au seul
   * endroit qui connaît la composition (`Sidebar`). Un second lecteur du store ici ferait
   * deux chemins à tenir d'accord — et le désaccord serait muet.
   */
  showOpacity?: boolean
  showFiltres?: boolean
}

export default function ChoroplethSection({
  showOpacity = true,
  showFiltres = true,
}: ChoroplethSectionProps) {
  const { choroplethError, choroplethConfigRows } = useAppStore()

  // Rampes des swatches : alimentées par `useChoroplethData` dans le store (fallback défauts).
  const configs = useMemo<ChoroplethConfig[]>(
    () => (choroplethConfigRows && choroplethConfigRows.length ? choroplethConfigRows : DEFAULT_CONFIGS),
    [choroplethConfigRows],
  )

  return (
    <div className="mt-4">
      {/* `h5` et non `h4` : cette section vit SOUS le `h4` « Couches » du
          `CollapsibleSidebarCard` (hiérarchie h4 → h5 « Choroplèthe » → h5 « Filtres »
          — plate mais sans saut de niveau). */}
      <h5 className="flex items-center gap-2 text-sm font-bold mb-2">
        <Layers size={18} color="var(--color-accent-ink-site)" aria-hidden="true" />
        <span className="text-gradient">Choroplèthe</span>
      </h5>

      {/* Options métriques (boutons obs / espèces avec swatches de rampes) */}
      <ChoroplethControls
        configs={configs}
        defaultConfigs={DEFAULT_CONFIGS}
        showOpacity={showOpacity}
        showFiltres={showFiltres}
      />

      {/* Bandeau d'erreur fetch (patch P1 code review 7-15).
          ⚠️ `role="status"` et NON `role="alert"` depuis la story `backlog-choropleth-g1` :
          `alert` est implicitement `aria-live="assertive"`, or cette story a fait de la
          légende un second canal — poli — pour le même incident (AC7 : « on ne coupe pas la
          parole à un lecteur d'écran pour une couche de carte »). Les deux surfaces étant
          visibles ensemble quand la card « Couches » est dépliée, garder `alert` ici faisait
          annoncer la même panne deux fois, dont une en coupant la parole : la lettre d'AC7
          était respectée sur la légende, son motif contredit à trois mètres de là. */}
      {choroplethError && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-800"
        >
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{choroplethError}</span>
        </div>
      )}

      {/* ⚠️ Le champ de filtre taxonomique ET le bouton « Désactiver la carte
          choroplèthe » ont QUITTÉ cette section (story
          backlog-choroplethe-analyses-generiques, T3) : ils vivent désormais dans la
          ligne d'actions rendue SOUS l'analyse active, par `ChoroplethControls`.
          Déplacement, pas duplication — les remettre ici brancherait deux surfaces
          concurrentes sur le même état du store.

          Conséquence VOULUE : sans analyse active, il n'y a ni filtre ni sortie à
          afficher. Un filtre qui ne filtre aucune carte est un contrôle mort, même
          doctrine que le curseur d'opacité. */}
    </div>
  )
}
