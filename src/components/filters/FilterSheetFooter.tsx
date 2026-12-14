// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * PIED du panneau de filtres plein écran (story 28-3.3, AC9) — markup UNIQUE des deux mondes.
 *
 * « Tout effacer » à gauche, « Fermer · N observations » à droite.
 *
 * ⛔ **Ce composant ne CALCULE pas N, et c'est structurel.** Le chiffre doit être celui du
 * bandeau de chiffres clés, à l'octet : côté territoire il est LA MÊME VARIABLE que celle du
 * bandeau d'en-tête (`filteredStats.totalObs`, `TerritoirePageClient.tsx`, produite par
 * `sommeNbObs` — la source unique de la somme, partagée avec `KpiCards` et la grille de
 * comparaison) ; côté fiche il vient du hook du bandeau (`useEspeceKpiValues` /
 * `useTaxonKpiValues`), monté par un wrapper dédié.
 * ⛔ **Jamais `useFicheDerivedData().count`** : il compte des COMBINAISONS territoire × période
 * (`territoiresQuery.ts:167`), il vaut `null` dans tous les cas nominaux, et son seul usage
 * d'interface l'écrit lui-même (`FicheTropLargeNotice.tsx:39`). Le suivre afficherait
 * « Fermer · 1 284 observations » pour 1 284 combinaisons. C'est le mode d'échec le plus
 * coûteux de la story : le type est bon, le rendu est propre, et le chiffre ment.
 *
 * Couche `src/components/filters/` : DUMB, ZÉRO import de store (`storeAgnostic.test.ts`).
 */

import React from 'react'
import ClearAllButton from './ClearAllButton'
import { usePublierCompteFeuille } from './FeuilleEcranSuivant'
import { formatNumberFull } from '@/utils/formatters'

export interface FilterSheetFooterProps {
  /**
   * Nombre d'observations que les filtres courants laissent — LE chiffre du bandeau KPI.
   *
   * ⛔ **OPTIONNEL, et le repli est « pas de nombre », JAMAIS `0`.** Un `nbObs ?? 0` au
   * call-site rendrait « Fermer · 0 observation » sur une page qui en affiche des milliers :
   * c'est le mode d'échec exact que cette story existe pour tuer — un nombre faux, plausible
   * et stable, est pire que pas de nombre. Le call-site concerné est la GRILLE DE COMPARAISON
   * (`ComparisonHeader.tsx:63` / `:77`), qui filtre DEUX territoires à la fois : un chiffre
   * unique y désignerait un territoire que rien ne nomme.
   */
  nbObs?: number
  onClose: () => void
  /**
   * Vide tous les filtres. Omis ⇒ **pas de bouton**. Deux cas : la vue verrouillée (D12), et
   * l'absence de tout filtre actif — les deux barres larges gatent déjà « Tout effacer » sur
   * `activeFilterEntries.length > 0` / `!isEmpty`, le panneau ne doit pas offrir d'effacer ce
   * qui n'existe pas.
   */
  onClearAll?: () => void
  /**
   * Nom accessible du bouton « Tout effacer ». Défaut « Tout effacer les filtres ».
   *
   * ⚠️ Ouvert par 28-3.4 (AC14, WCAG 2.4.6) : le pied de la feuille du chipset efface des
   * STATISTIQUES, pas des filtres. Deux boutons au même nom accessible sur une même page sont
   * indésignables à la commande vocale — et la page territoire en porte déjà deux
   * (`deferred-work.md`). Le troisième ne devait pas naître homonyme.
   * ⛔ Le nom doit CONTENIR le libellé visible « Tout effacer » (WCAG 2.5.3).
   */
  clearAllAriaLabel?: string
  /**
   * `'menu'` : le pied du menu plein écran de la page (story backlog-bandeau-3, D3-11, D-S26). UN
   * seul bouton, pleine largeur, sur l'accent : « Voir N observations », qui ferme le menu ; à 0
   * avec un filtre actif (`onClearAll` posé), « Effacer les filtres », qui efface et laisse le menu
   * ouvert ; sans nombre, « Fermer ». Pas de « Tout effacer » : il vit dans le résumé des filtres du
   * menu. Défaut `'feuille'` : le pied de toujours, inchangé.
   */
  variante?: 'feuille' | 'menu'
  /**
   * Story backlog-bandeau-7 (D7-9) : un compte qui n'est pas d'observations, le nombre d'espèces de
   * l'accueil Espèces (« Voir 1 106 espèces »). `libelle` est déjà formé par l'hôte (le chiffre de
   * sa cellule « Espèces », D7 de backlog-smartphone-4) ; `n` sert au cas « à 0 ». Prioritaire sur
   * `nbObs`, lu en variante `menu` seulement. ⛔ Absent tant que l'hôte n'a pas de chiffre : le pied
   * dit alors « Fermer », jamais « Voir 0 espèce ».
   */
  compte?: { n: number; libelle: string }
}

/**
 * « 0 observation » · « 1 observation » · « 2 observations ».
 *
 * ⚠️ Pluriel `> 1` — la convention de HUIT des neuf sites du dépôt (le neuvième,
 * `ObsMapOverlays.tsx:27`, teste `!== 1` et écrit donc « 0 observations »). Le cadrage tranche
 * pour le singulier à zéro. ⛔ Ne pas ouvrir la campagne d'unification des neuf sites : hors
 * périmètre. Le dixième doit simplement ne pas être un dixième dialecte.
 */
export function libelleObservations(n: number): string {
  return `${formatNumberFull(n)} observation${n > 1 ? 's' : ''}`
}

export default function FilterSheetFooter({
  nbObs,
  onClose,
  onClearAll,
  clearAllAriaLabel = 'Tout effacer les filtres',
  variante = 'feuille',
  compte,
}: FilterSheetFooterProps) {
  const compteMenu = variante === 'menu' ? compte : undefined
  // Le pied d'un écran de choix multiple dit LE MÊME nombre (backlog-smartphone-5, D6), ou rien
  // quand celui-ci n'en a pas (comparaison). ⛔ Aucun `?? 0`.
  usePublierCompteFeuille(compteMenu ? compteMenu.libelle : nbObs === undefined ? null : libelleObservations(nbObs))
  if (variante === 'menu') {
    // ⚠️ « Voir », que l'AC9 de 28-3.3 écarte pour la feuille de filtres, est ici la décision D-S26
    // (2026-10-17) : le menu est la porte de la page, et le bouton y RAMÈNE.
    const n = compteMenu ? compteMenu.n : nbObs
    const libelleVoir = compteMenu ? compteMenu.libelle : nbObs === undefined ? null : libelleObservations(nbObs)
    const vider = n === 0 && onClearAll !== undefined
    return (
      <div
        data-testid="filter-sheet-footer"
        data-variante="menu"
        className="sticky bottom-0 z-10 shrink-0 border-t border-black/10 sidebar-overlay-solid px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
      >
        <button
          type="button"
          onClick={vider ? onClearAll : onClose}
          data-testid="filter-sheet-close-footer"
          className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-(--color-accent) px-5 text-base font-bold text-(--color-on-accent) transition-shadow hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {vider ? 'Effacer les filtres' : libelleVoir === null ? 'Fermer' : `Voir ${libelleVoir}`}
        </button>
      </div>
    )
  }
  return (
    <div
      data-testid="filter-sheet-footer"
      /* `sticky bottom-0` : le pied reste lisible pendant que le corps défile.
         ⚠️ `pb-[calc(…+env(safe-area-inset-bottom))]` est le PREMIER usage de
         `env(safe-area-inset-*)` du dépôt (aucune occurrence avant cette story, F14) — sans
         lui, sur un iPhone à encoche, la barre d'accueil du système recouvre le bouton
         « Fermer », c'est-à-dire la seule sortie du panneau. Déclaré ici comme une première,
         pas glissé. */
      className="sticky bottom-0 z-10 flex shrink-0 items-center justify-between gap-3 border-t border-black/10 sidebar-overlay-solid px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      {/* ⚠️ **L'enveloppe n'est pas décorative, elle répare un débordement MESURÉ de 128,03 px**
          (détecteur `collectOverflowers`, 390 px, 2026-09-05). `ClearAllButton` porte
          `w-full sm:w-auto` ET `shrink-0` : sous 640 px il réclame donc 100 % de la ligne et
          refuse de céder, ce qui pousse « Fermer · N observations » — la seule sortie du
          panneau — hors de l'écran. Le wrapper rétrécissable rend au bouton sa largeur de
          contenu sans toucher à la primitive partagée, dont les deux autres call-sites
          (territoire, fiche) la veulent pleine largeur sur leur propre ligne. */}
      {onClearAll ? (
        <div className="min-w-0 shrink">
          <ClearAllButton
            onClick={onClearAll}
            type="button"
            /* ⚠️ Le nom accessible CONTIENT le libellé visible (« Tout effacer »), WCAG 2.5.3
               « Label in Name » : « Effacer tous les filtres » ne le contenait pas, ce qui
               rendait inopérante la commande vocale « clique sur Tout effacer ». Il reste
               DISTINCT du « Tout effacer » du chipset Statistiques de la même page. */
            aria-label={clearAllAriaLabel}
          />
        </div>
      ) : (
        <span />
      )}

      <button
        type="button"
        onClick={onClose}
        data-testid="filter-sheet-close-footer"
        /* Cible tactile ≥ 44 px (R4). ⛔ Jamais le mot « Voir » (AC9) : le bouton FERME, il
           ne navigue pas — les filtres sont déjà appliqués, il n'y a aucun résultat à aller
           chercher. */
        className="inline-flex min-h-11 items-center justify-center rounded-full bg-gradient-primary px-5 text-sm font-medium text-white transition-all hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-1"
      >
        {/* ⛔ `nbObs` ABSENT ⇒ « Fermer » NU, jamais « Fermer · 0 observation » : un zéro
            fabriqué par un `?? 0` est un chiffre FAUX, et c'est exactement l'excuse
            (« attention, ce nombre-là ne veut pas dire la même chose ») que la condition
            d'arrêt de l'Epic 28 compte. Le test de non-régression vit dans
            `FilterBarFeuille.28-3.3.test.tsx`. */}
        {nbObs === undefined ? 'Fermer' : <>Fermer&nbsp;· {libelleObservations(nbObs)}</>}
      </button>
    </div>
  )
}
