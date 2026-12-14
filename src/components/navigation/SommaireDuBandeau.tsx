// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE SOMMAIRE DU BANDEAU LATÉRAL (story `backlog-bandeau-5`, D5-6, AC9). La même `ListeSommaire`
 * que le panneau et le menu, branchée par `sommaireBranche.ts` : en disposition `lateral`, sommaire
 * et chipset fusionnent en un arbre (pilules toujours, aucune description, `reglagesSommaireLus`).
 *
 * Rien à fermer : choisir une entrée ouvre la section (accordéon) ou y saute (« Toutes »), et le
 * focus va sur son titre. La section courante est lue de l'unique observateur de la page
 * (`useSectionCouranteObservee`, D11) : ce composant n'en monte aucun.
 *
 * « Tout effacer » de section (correctif D-S37, AC12 bis) : en `lateral`, la rangée de pilules de la
 * page est cachée à partir de 1024 px, son « Tout effacer » rejoint le nœud de section de l'arbre, ici
 * seulement (ni le menu, ni le panneau). L'hôte passe le `masquerStats` de son store.
 *
 * Sans store : l'hôte passe les données, comme au menu. Surface `sidebar-overlay-solid`, celle du
 * panneau et du menu : les jetons `--color-toc-*` de la liste y ont été mesurés (story 3a), pas sur
 * une carte vitrée.
 */

import React, { useCallback, useId } from 'react'
import { useSectionCouranteObservee } from '@/hooks/useCurrentSection'
import ListeSommaire from './ListeSommaire'
import { allerALaSection, brancherAccordeon, couranteDuSommaire, sommaireRendu, type SommaireDeLaPage } from './sommaireBranche'

export default function SommaireDuBandeau({
  sommaire,
  onToutEffacer,
}: {
  sommaire: SommaireDeLaPage | undefined
  /** « Tout effacer » d'une section : le `masquerStats` du store de la page, comme `GroupePage`. */
  onToutEffacer?: (cles: readonly string[]) => void
}) {
  const idBase = useId()
  const observee = useSectionCouranteObservee()
  const accordeon = sommaire?.accordeon
  const courante = couranteDuSommaire(accordeon, observee)
  const choisir = useCallback(
    (section: string, actif: boolean) => {
      if (!actif) return
      allerALaSection(section, accordeon)
    },
    [accordeon],
  )

  if (!sommaireRendu(sommaire)) return null
  return (
    <section aria-labelledby={`${idBase}-sommaire`} data-testid="bandeau-lateral-sommaire" className="sidebar-overlay-solid rounded-2xl shadow-xl p-marge-cadre flex flex-col gap-1">
      <h3 id={`${idBase}-sommaire`} className="data-label-unified text-xs">
        Sommaire
      </h3>
      <ListeSommaire
        sections={sommaire.sections}
        courante={courante}
        description={sommaire.dispositif.sommaire.description}
        onBasculer={sommaire.dispositif.sommaire.pilules ? sommaire.onBasculer : undefined}
        onChoisir={choisir}
        idBase={idBase}
        onToutEffacer={onToutEffacer}
        {...brancherAccordeon(accordeon, courante)}
      />
    </section>
  )
}
