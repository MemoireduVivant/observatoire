// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `FiltresOverlay` — point d'entrée + panneau de filtrage taxonomique `/especes`
 * (story prep-postepic10-13, T1/T2/V1/V2/V3). Remplace l'ancien `NouveauFiltrePopover`
 * dans le header interne de la card arbre.
 *
 * Deux pièces, un seul composant auto-géré (état d'ouverture interne) :
 *  - **`FiltresTrigger`** (V1) — bouton icône entonnoir (`ListFilter`, D1) + « Filtres »
 *    + **pastille chiffrée** du nombre de filtres taxo actifs (≥1 ; masquée à 0). a11y :
 *    `aria-haspopup="dialog"` + `aria-expanded` + `aria-controls` ; le compteur est
 *    annoncé via une région `aria-live="polite"` visuellement masquée (la pastille
 *    visible est `aria-hidden`).
 *  - **`FiltresDialog`** (V2/V3) — panneau en surimpression couvrant la zone de l'arbre
 *    (`absolute inset-0`, backdrop flou inspiré de l'overlay sélecteur de territoire,
 *    `sidebar-overlay-gradient`). Contrat **dialog** (tranché, PAS `role=listbox`):
 *    `role="dialog"` + `aria-modal` + `<FocusLock returnFocus>` + Escape + croix ;
 *    clic-extérieur ferme **en complément** (ignore les listbox portalisés des
 *    `CustomSelect`). `usePrefersReducedMotion` gate la transition d'ouverture.
 *
 * Le positionnement `absolute inset-0` se résout contre le plus proche ancêtre
 * `position: relative` — le wrapper de la zone arbre dans `EspecesPageClient`. Le
 * contenu (chips + « Tout effacer » + dropdowns) est délégué à `FiltresPanel` (V6 :
 * même composant desktop/mobile).
 */
import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import FocusLock from 'react-focus-lock'
import { ListFilter, Trash2, X } from 'lucide-react'
import FiltresPanel from './FiltresPanel'
import type { ParametresRaccourcis } from '@/lib/especes/raccourcisParametres'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import type { TypeLieuAccueil } from '@/lib/especes/filtresAccueilUrl'

interface FiltresTriggerProps {
  /** Nombre de filtres taxo actifs (pastille + annonce). 0 ⇒ pas de pastille. */
  count: number
  open: boolean
  onToggle: () => void
  /** Id du dialog contrôlé (aria-controls quand ouvert). */
  controlsId: string
  /** Vide tous les filtres sans ouvrir le dialog (icône poubelle). */
  onClearAll?: () => void
}

/** Bouton déclencheur (entonnoir + « Filtres » + pastille + poubelle). Exporté pour les tests. */
export function FiltresTrigger({ count, open, onToggle, controlsId, onClearAll }: FiltresTriggerProps) {
  const annonce = count > 0 ? `${count} filtre${count > 1 ? 's' : ''} actif${count > 1 ? 's' : ''}` : 'aucun filtre actif'
  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={onToggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? controlsId : undefined}
        aria-label={`Filtres — ${annonce}`}
        data-tour="especes.filtres"
        className="relative inline-flex items-center gap-1.5 text-sm font-medium rounded px-1 focus-visible:outline-2 focus-visible:outline-offset-1"
      >
        <ListFilter size={16} strokeWidth={2.5} color="var(--color-accent-ink-site)" aria-hidden="true" />
        <span className="text-gradient whitespace-nowrap">Filtres</span>
        {count > 0 && (
          <span
            aria-hidden="true"
            className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-(--color-on-accent) text-xs font-bold leading-[18px] text-center"
            style={{ background: 'var(--color-accent)' }}
          >
            {count}
          </span>
        )}
        {/* Annonce a11y du compteur (pastille visuelle aria-hidden ci-dessus). */}
        <span aria-live="polite" className="sr-only">
          {annonce}
        </span>
      </button>
      {count > 0 && onClearAll && (
        <button
          type="button"
          onClick={onClearAll}
          aria-label="Vider tous les filtres"
          className="w-6 h-6 flex items-center justify-center rounded-full opacity-60 hover:opacity-100 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-1"
        >
          <Trash2 size={16} strokeWidth={2.5} color="var(--color-accent-ink-site)" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

interface FiltresDialogProps {
  id: string
  open: boolean
  onClose: () => void
  /** Story 12-2b — clés arbre activées/ordonnées par l'admin (SSR-hint `filters_config_arbre`). */
  arbreFilterKeys?: ArbreFilterKey[]
  /** Story `backlog-filtres-especes-9` : types de lieu proposés (`territories_config`). */
  typesLieu?: readonly TypeLieuAccueil[]
  /** Story `backlog-filtres-especes-10` (gate du 2026-10-02) : un rang (règne → famille) vient
   *  d'être choisi dans le panneau. La page y répond en zoomant l'arbre dessus. */
  onRangChoisi?: () => void
  /** Story `backlog-filtres-especes-13` : paramètres N des raccourcis, que le panneau rend désormais. */
  parametresRaccourcis?: ParametresRaccourcis
}

/** Panneau-dialog plein-cadre arbre (chips + dropdowns). Exporté pour les tests. */
export function FiltresDialog({ id, open, onClose, arbreFilterKeys, typesLieu, onRangChoisi, parametresRaccourcis }: FiltresDialogProps) {
  const reducedMotion = usePrefersReducedMotion()
  const contentRef = useRef<HTMLDivElement>(null)

  // Escape + clic-extérieur (complément V3). Une liste portalisée sur `document.body` est
  // hors du panneau : on ignore ses clics, sinon sélectionner une option fermerait le dialog
  // (même garde que l'ex-NouveauFiltrePopover). Depuis backlog-filtres-especes-4, la seule
  // liste portalisée est celle du champ unifié (`RechercheTaxonUnifiee`), dont le cadre porte
  // aussi des titres de section et un message « rien trouvé » HORS du listbox : on l'ignore
  // donc entier, par son conteneur.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Element | null
      if (target?.closest('[role="listbox"], [data-testid="recherche-taxo-unifiee-dropdown"]')) return
      if (contentRef.current && !contentRef.current.contains(target as Node)) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <FocusLock returnFocus>
      <div
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label="Filtres taxonomiques"
        className={`absolute inset-0 z-40 flex flex-col ${
          reducedMotion ? '' : 'fade-in-scale'
        }`}
      >
        <div ref={contentRef} className="modern-card modern-card-solid shadow-xl flex flex-col h-full overflow-hidden">
          {/* En-tête dialog : titre + croix */}
          <div className="shrink-0 flex items-center justify-between px-4 pt-3 pb-2">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <ListFilter size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
              <span className="text-gradient">Filtres</span>
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer les filtres"
              // Visite guidée (story `backlog-visites-6-v2-herpeto`) : ce panneau est une modale ; la
              // bulle d'une cible qu'il recouvre désigne ce contrôle (`src/lib/visites/cible.ts`).
              data-tour-fermer=""
              className="w-8 h-8 rounded-full flex items-center justify-center transition-colors bg-black/5 hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-offset-1"
            >
              <X size={18} strokeWidth={2.5} color="var(--color-accent-ink-site)" aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4">
            <FiltresPanel arbreFilterKeys={arbreFilterKeys} typesLieu={typesLieu} onRangChoisi={onRangChoisi} parametresRaccourcis={parametresRaccourcis} />
          </div>
        </div>
      </div>
    </FocusLock>
  )
}

interface FiltresOverlayProps {
  /** Nombre de filtres taxo actifs (pastille + annonce). */
  count: number
  /** Vide tous les filtres sans ouvrir le dialog (icône poubelle sur la pastille). */
  onClearAll?: () => void
  /** Story 12-2b — clés arbre activées/ordonnées par l'admin (SSR-hint `filters_config_arbre`). */
  arbreFilterKeys?: ArbreFilterKey[]
  /** Story `backlog-filtres-especes-9` : types de lieu proposés (`territories_config`). */
  typesLieu?: readonly TypeLieuAccueil[]
  /** Story `backlog-filtres-especes-10` (gate du 2026-10-02) : un rang (règne → famille) vient
   *  d'être choisi dans le panneau. La page y répond en zoomant l'arbre dessus. */
  onRangChoisi?: () => void
  /** Story `backlog-filtres-especes-13` : paramètres N des raccourcis, que le panneau rend désormais. */
  parametresRaccourcis?: ParametresRaccourcis
}

/**
 * Composant auto-géré : trigger entonnoir + dialog plein-cadre arbre. Monté dans le
 * header interne de la card arbre (le dialog s'étend sur la zone arbre via `absolute
 * inset-0` relatif au wrapper `relative` parent).
 */
export default function FiltresOverlay({ count, onClearAll, arbreFilterKeys, typesLieu, onRangChoisi, parametresRaccourcis }: FiltresOverlayProps) {
  const [open, setOpen] = useState(false)
  const dialogId = useId()
  const handleClose = useCallback(() => setOpen(false), [])
  const handleToggle = useCallback(() => setOpen((v) => !v), [])
  return (
    <>
      <FiltresTrigger
        count={count}
        open={open}
        onToggle={handleToggle}
        controlsId={dialogId}
        onClearAll={onClearAll}
      />
      <FiltresDialog id={dialogId} open={open} onClose={handleClose} arbreFilterKeys={arbreFilterKeys} typesLieu={typesLieu} onRangChoisi={onRangChoisi} parametresRaccourcis={parametresRaccourcis} />
    </>
  )
}
