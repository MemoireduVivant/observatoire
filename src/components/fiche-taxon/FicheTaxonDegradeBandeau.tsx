// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Bandeau dégradé volume de la fiche taxon supra (story opt-in #3, AC2/AC4/AC5).
 *
 * Rendu À L'INTÉRIEUR du `<FicheStoreProvider>` par `FicheTaxonSupraContent` (entre header et
 * stats, pleine largeur). Il lit l'état runtime d'opt-in du store et arbitre :
 *   - opt-in DÉSARMÉ (défaut) → bandeau honnête `FicheTropLargeNotice` + (si éligible) le bouton
 *     « Activer les filtres sur ce taxon » ;
 *   - opt-in ARMÉ → `null` : le bandeau s'efface, la barre de filtres de l'explorable prend le
 *     relais (AC4 — `lectureSeuleStricte` levée dans `FicheTaxonSupraExplorable`).
 *
 * Le bouton est offert dès que le tenant ne le masque pas (`optinMasque`, AC5 — vitrine en lecture
 * seule guidée). Sinon le bandeau reste purement informatif (lecture seule stricte conservée).
 *
 * story opt-in #5 (AC1) — le bouton est DÉCOUPLÉ de `tooLarge`. L'ancien gate `!tooLarge` partait
 * de l'idée « un taxon trop large n'a aucun chip à proposer » : FAUX (constat du 2026-06-23). Le
 * filtrage SERVEUR (Chemin 2) est rapide même sur Aves (spike 50–130 ms) ; seuls les DOMAINES de
 * filtre étaient sautés en dégradé — désormais sourcés sans `/territoires` (mois statiques, années
 * KPI, LR/statut/sous-taxon via les cubes /statuts + /structure). Le lieu reste l'unique exception
 * (réellement adossé au découpage territoires) : en `tooLarge` il est désactivé honnêtement par la
 * barre, pas masqué silencieusement. `tooLarge` n'est donc plus un signal du bandeau.
 */

import React from 'react'
import { FicheBandeLecture } from './FicheShell'
import FicheTropLargeNotice from './FicheTropLargeNotice'
import FicheOptInBouton from './FicheOptInBouton'
import { useFicheStore } from '@/store/FicheStoreProvider'

export interface FicheTaxonDegradeBandeauProps {
  /** Nombre de combinaisons territoire × période (affiché si connu) — `derived.count`. */
  count?: number | null
  /** Flag tenant `fiche_config.optin_interactivite_masque` (AC5) — `true` masque le bouton. */
  optinMasque?: boolean
}

export default function FicheTaxonDegradeBandeau({ count, optinMasque }: FicheTaxonDegradeBandeauProps) {
  const interactiviteOptIn = useFicheStore((s) => s.interactiviteOptIn)
  const setInteractiviteOptIn = useFicheStore((s) => s.setInteractiviteOptIn)

  // Opt-in armé → la barre de filtres remplace le bandeau (AC4). On s'efface complètement.
  if (interactiviteOptIn) return null

  // story opt-in #5 (AC1) — le bouton ne dépend plus de `tooLarge` (domaines désormais sourçables
  // sans `/territoires`). Seul le flag tenant `optinMasque` (vitrine lecture seule guidée) le masque.
  const showBouton = !optinMasque
  return (
    <FicheBandeLecture>
      <FicheTropLargeNotice
        count={count}
        action={showBouton ? <FicheOptInBouton onActivate={() => setInteractiviteOptIn(true)} /> : undefined}
      />
    </FicheBandeLecture>
  )
}
