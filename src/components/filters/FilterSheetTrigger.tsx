// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Déclencheur du panneau de filtres plein écran (story 28-3.3, D5) — le bouton qui,
 * sous les gabarits `petit` et `moyen`, remplace la carte de filtres repliée.
 *
 * ⛔ **Il PORTE UN COMPTE, et c'est sa raison d'être.** Avant cette story, sur téléphone,
 * `useMobileInitialCollapse` repliait la barre après hydratation — et la rangée de pastilles
 * actives partageait la garde `isOpen` (`FilterBar.tsx:620`). Un lien partagé portant des
 * filtres arrivait donc sur un téléphone où PLUS RIEN ne disait qu'il y en avait. Le compte
 * sur ce bouton est ce qui ferme ce trou : il n'existe plus d'état où des filtres sont actifs
 * et où rien à l'écran ne le dit (AC7).
 *
 * Couche `src/components/filters/` : DUMB (props + callbacks), ZÉRO import de store
 * (`storeAgnostic.test.ts`) et ZÉRO import de seuil — la décision de monter la feuille
 * appartient aux deux barres, pas à cette primitive (D10 : aucun fichier de ce dossier
 * n'entre dans la whitelist G10).
 *
 * a11y recopiée de `FiltresOverlay.tsx:47-73`, le précédent en production : la pastille
 * visible est `aria-hidden`, le compte est annoncé par une région `aria-live="polite"` en
 * `sr-only`, et `aria-controls` n'est posé QUE lorsque le panneau est ouvert (l'élément
 * référencé n'existe pas tant qu'il est fermé).
 */

import React from 'react'
import { SlidersHorizontal, type LucideIcon } from 'lucide-react'
import type { AncreVisite } from '@/lib/visites/types'

export interface FilterSheetTriggerProps {
  /** Nombre de filtres ACTIFS. 0 ⇒ pas de pastille (mais l'annonce reste faite). */
  count: number
  open: boolean
  onOpen: () => void
  /** Id du panneau contrôlé — posé en `aria-controls` uniquement quand `open`. */
  controlsId: string
  /** Libellé visible (défaut « Filtres »). */
  label?: string
  /**
   * Ce que le lecteur d'écran entend à la place de « N filtres actifs » (story 28-3.4).
   *
   * ⚠️ Le déclencheur du chipset compte des STATISTIQUES AFFICHÉES, pas des filtres actifs :
   * lui laisser l'annonce par défaut aurait fait dire « Statistiques : 15 filtres actifs » à un
   * bouton qui n'en porte aucun. Absente ⇒ `annonceFiltresActifs(count)`, à l'octet.
   */
  annonce?: string
  /** Icône. Défaut `SlidersHorizontal` (les filtres). */
  icone?: LucideIcon
  /** `data-testid`. Défaut `filter-sheet-trigger` — ⛔ inchangé pour les call-sites de 28-3.3. */
  testId?: string
  className?: string
  /** Ancre de visite guidée (story `backlog-visites-3-ancres`), posée par la seule barre de filtres. */
  dataTour?: AncreVisite
}

/** Annonce lue par les lecteurs d'écran — pluriel `> 1` (convention majoritaire, F9). */
export function annonceFiltresActifs(count: number): string {
  if (count <= 0) return 'aucun filtre actif'
  return `${count} filtre${count > 1 ? 's' : ''} actif${count > 1 ? 's' : ''}`
}

export default function FilterSheetTrigger({
  count,
  open,
  onOpen,
  controlsId,
  label = 'Filtres',
  annonce: annonceFournie,
  icone: Icone = SlidersHorizontal,
  testId = 'filter-sheet-trigger',
  className = '',
  dataTour,
}: FilterSheetTriggerProps) {
  const annonce = annonceFournie ?? annonceFiltresActifs(count)

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? controlsId : undefined}
      /* ⚠️ **Le même id, TOUJOURS posé, et il n'est là que pour être VÉRIFIABLE** (revue adverse
         du 2026-09-07). `aria-controls` est volontairement absent tant que le panneau est fermé
         (il désignerait un élément inexistant), mais l'unicité des id entre deux instances du
         MÊME chipset — le cas mesuré de la page de comparaison, où le composant est monté deux
         fois et où une seule instance est cliquable — devenait de ce fait improuvable : la garde
         lisait deux chaînes vides, les filtrait, et comparait deux ensembles vides. Elle serait
         restée verte avec un id écrit en dur des deux côtés. Ce `data-` ne porte aucune
         sémantique d'accessibilité et n'est lu que par les gardes. */
      data-controls={controlsId}
      /* ⚠️ Deux-points, JAMAIS un tiret cadratin : un `aria-label` est du texte lu à voix
         haute, donc du texte user-facing, et le tiret cadratin en apposition est un
         anglicisme typographique proscrit dans tout le produit. */
      aria-label={`${label} : ${annonce}`}
      data-testid={testId}
      data-tour={dataTour}
      /* Cible tactile ≥ 44 px (R4 de l'Epic) : `min-h-11` = 44 px, jamais un padding qui
         « fait à peu près ». `w-full` sur téléphone, la barre n'a rien d'autre à porter. */
      className={`relative inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-field-border/50 input-search-bg px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-1 ${className}`.trim()}
    >
      <Icone size={18} strokeWidth={2.5} color="var(--color-accent-ink-site)" aria-hidden="true" />
      <span className="text-gradient">{label}</span>
      {count > 0 && (
        <span
          aria-hidden="true"
          /* ⛔ **DÉRIVÉ du `testId` du bouton, jamais un littéral** (revue adverse du 2026-09-12,
             dette `28-2.5-B`). Écrit en dur, ce testId devenait AMBIGU dès que 28-3.4 a monté un
             second déclencheur sur la page territoire (« Filtres » et « Statistiques ») : la spec
             `e2e/mobile/panneau-filtres-28-3-3.spec.ts:147` le sélectionne au niveau PAGE et
             tombait en *strict mode violation* sur deux éléments — suite `mobile` rouge, alors que
             le bouton, lui, avait bien été paramétré. La dérivation préserve le défaut à l'octet
             (`filter-sheet-trigger` ⇒ `filter-sheet-trigger-count`) : aucune spec de 28-3.3 n'a à
             bouger, et les deux chipsets obtiennent `stats-sheet-trigger-count`. */
          data-testid={`${testId}-count`}
          className="ml-0.5 min-w-[20px] h-5 px-1.5 rounded-full text-(--color-on-accent) text-xs font-bold leading-5 text-center"
          style={{ background: 'var(--color-accent)' }}
        >
          {count}
        </span>
      )}
      {/* Annonce a11y du compteur (la pastille visuelle ci-dessus est `aria-hidden`). */}
      <span aria-live="polite" className="sr-only">
        {annonce}
      </span>
    </button>
  )
}
