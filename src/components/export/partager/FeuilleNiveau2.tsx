// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE NIVEAU 2 DE PARTAGER : un tiroir ouvert en ÉCRAN SUIVANT (backlog-smartphone-3, D6, P6-1).
 *
 * Revirement daté (2026-10-08) : 28-3.5 (D5) ouvrait chaque tiroir dans une SECONDE FEUILLE
 * empilée, basse et plafonnée à 85 %, avec son propre `role="dialog"`, son `FocusLock` imbriqué,
 * un voile, une croix « Retour » à droite et un pied « Terminé » en dégradé. Sous 1024 px, Partager
 * est désormais une feuille plein écran, et son niveau 2 est un écran suivant DANS cette feuille :
 * il glisse depuis la droite, porte « ← Retour » + le titre du tiroir, sans X ni pied, et on en
 * sort par Retour ou par Escape.
 *
 * Toute la mécanique vit dans la primitive `src/components/filters/FeuilleEcranSuivant.tsx`
 * (emplacement dans la feuille, `inert` sur le premier niveau, focus à l'arrivée et au retour,
 * inscription à la pile Escape, aucun `transform` résiduel). Ce fichier ne garde que le nom du
 * niveau 2 de Partager et son `data-testid`, que les specs 14-9 et 28-3.5 ciblent.
 *
 * ⛔ Pas de `createPortal` ici (D10 de 28-3.5, AC22) : le seul portail est celui de la primitive,
 * et il vise un nœud de la feuille, jamais `document.body`.
 * ⛔ Zéro poignée, zéro glisser (D8 de 28-3.5).
 * ⛔ Pas de scroll-lock : le corps de l'écran défile seul, en `overscroll-contain`.
 *
 * Hors d'une feuille (aucun `FeuilleEcranSuivant` au-dessus), ce composant ne rend rien : au
 * bureau, les tiroirs se déplient en place (`Disclosure`).
 */

import React from 'react'
import { EcranSuivant } from '@/components/filters/FeuilleEcranSuivant'

export interface FeuilleNiveau2Props {
  /** Le libellé du tiroir d'où l'on vient : il devient le titre ET le nom accessible. */
  titre: string
  onClose: () => void
  children: React.ReactNode
}

export default function FeuilleNiveau2({ titre, onClose, children }: FeuilleNiveau2Props) {
  return (
    <EcranSuivant titre={titre} onRetour={onClose} testId="feuille-niveau-2">
      {children}
    </EcranSuivant>
  )
}
