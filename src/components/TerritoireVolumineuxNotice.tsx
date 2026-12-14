// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Message HONNÊTE du mode dégradé territoire — story `backlog-fix-pnr-points-calendar-500` (A5).
 *
 * Rendu À LA PLACE de la carte de points ou de la grille du calendrier quand la route a refusé
 * d'exécuter sa requête (volume connu) ou s'est fait couper par la ceinture de route
 * (`TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS`).
 *
 * ⛔ **Pourquoi un message dédié plutôt qu'un bloc vide.** Sans lui, le PNR Baie de Somme rendait
 * une carte grise et une grille grise, sans erreur et sans un mot, sur un territoire qui porte
 * **509 447 observations**. Un affichage vide dit « il n'y a rien ici » : c'est faux, et c'est la
 * même famille de mensonge que le sur-comptage d'espèces d'INV-004 — un affichage plausible coûte
 * plus cher qu'un affichage dégradé et expliqué.
 *
 * ⛔ **Aucun échantillonnage n'est proposé en repli** (D4/AC13) : servir un point sur dix rendrait
 * une carte qui a l'air complète et qui ment sur la répartition. Le texte le dit explicitement,
 * parce que c'est la première chose que le visiteur va supposer.
 *
 * ⚠️ **Un seul markup, deux appelants** (`ObsMap`, `CalendarObservations`) : recopié aux deux
 * endroits, il divergerait en silence.
 *
 * a11y : le SENS passe par le TEXTE, jamais par la couleur seule ; icône décorative
 * (`aria-hidden`). Tailwind uniquement, composant présentationnel pur.
 */

import { Info } from 'lucide-react'
import type { DegradeTerritoire } from '@/lib/territoireVolumeCore'

/**
 * Ce que la vue aurait affiché. ⛔ **Union FERMÉE, pas `string`.** Le titre du cas
 * `'coupure'` a besoin de la forme contractée (« de la carte », « du calendrier ») : tant
 * que le type était ouvert, elle était déduite par un ternaire `surface === 'la carte'`,
 * et **toute** autre valeur retombait sur « du calendrier ». Un troisième appelant — ou une
 * simple retouche du libellé du premier — aurait donc affiché « Le chargement du calendrier
 * a été interrompu » **sur la carte**, sans qu'aucun test ni le compilateur ne bronche.
 * Désormais un troisième appelant ne compile pas tant qu'il n'a pas sa contraction.
 * Revue adverse du 2026-09-13.
 */
export type SurfaceDegradee = 'la carte' | 'le calendrier'

/** Forme contractée de chaque surface, nommée une seule fois. */
const SURFACE_CONTRACTEE: Record<SurfaceDegradee, string> = {
  'la carte': 'de la carte',
  'le calendrier': 'du calendrier',
}

export interface TerritoireVolumineuxNoticeProps {
  degrade: DegradeTerritoire
  surface: SurfaceDegradee
}

const formatNombre = (n: number) => n.toLocaleString('fr-FR')

export default function TerritoireVolumineuxNotice({
  degrade,
  surface,
}: TerritoireVolumineuxNoticeProps) {
  const parVolume = degrade.raison === 'volume'

  return (
    <div
      data-testid="territoire-volumineux-notice"
      className="modern-card mx-auto max-w-md p-4 flex flex-col gap-2 text-center"
    >
      <p className="flex items-center justify-center gap-2 text-sm font-semibold text-gray-700">
        <Info size={16} aria-hidden="true" className="shrink-0 text-amber-500" />
        {parVolume
          ? `Trop d'observations pour afficher ${surface}`
          : `Le chargement ${SURFACE_CONTRACTEE[surface]} a été interrompu`}
      </p>

      <p className="text-sm text-gray-600">
        {parVolume && degrade.nbObs !== null ? (
          <>
            Ce territoire porte <strong>{formatNombre(degrade.nbObs)} observations</strong>, au-delà
            du seuil de {formatNombre(degrade.seuil)} retenu pour cette vue. Les rassembler une à une
            demanderait plus d&apos;une minute : la requête n&apos;a pas été lancée.
          </>
        ) : parVolume ? (
          <>
            Ce territoire dépasse le seuil de {formatNombre(degrade.seuil)} observations retenu pour
            cette vue : la requête n&apos;a pas été lancée.
          </>
        ) : (
          <>
            Cette vue a dépassé le délai accordé et a été arrêtée. Les autres blocs de la page
            restent à jour.
          </>
        )}
      </p>

      <p className="text-xs text-muted-text italic">
        Aucun échantillon n&apos;est affiché à la place : une vue partielle donnerait une image
        fausse de ce territoire.
      </p>
    </div>
  )
}
