// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `FicheImagesContent` — **rendu unique** de la moitié « En images », pour toutes les
 * surfaces (spec `spec-parite-carrousels-photos-cadre-fiche`).
 *
 * Pendant de `useFicheImages` : le hook décide d'où viennent les images, ce composant
 * décide comment elles s'affichent. Les deux surfaces (cadre d'aperçu de l'arbre,
 * fiche) passent par ces deux points et par eux seuls — c'est la directive « défork »
 * du 2026-06-30 appliquée à cette couche : *improve once, benefit both*.
 *
 * ⚠️ **Ce composant ne rend QUE du contenu.** Il ne porte ni le squelette de
 * chargement, ni l'état vide, ni le masquage — et c'est délibéré : les deux surfaces
 * en ont des traitements LÉGITIMEMENT différents, qu'un composant partagé ne doit pas
 * écraser.
 *   · la **fiche** vit en duo demi-écran : une colonne sans donnée garde un cadre
 *     état-vide, pour rester appariée à sa jumelle (gémellité 18-19) ;
 *   · le **cadre** de l'arbre n'a pas de jumelle : il masque franchement, et un cadre
 *     état-vide y serait orphelin (D2 de 13-5).
 * Fusionner ces deux comportements ici obligerait à réintroduire un drapeau « je suis
 * la fiche / je suis le cadre » — c'est-à-dire à rebrancher la divergence dans le
 * composant censé l'interdire. L'appelant garde donc son enveloppe ; il ne partage
 * que le contenu.
 *
 * ⚠️ Aucun des deux carrousels n'est modifié : `EnfantsPhotoCarousel` (bulles
 * `role="tablist"`, légende cliquable vers `/espece/[cd_ref]`, `AttributionLine`) et
 * `PhotoCarousel` restent la source de vérité de leur propre rendu. Ce fichier est un
 * aiguillage typé, pas une réécriture.
 */

import type { FicheImagesState } from '@/hooks/useFicheImages'
import PhotoCarousel from './PhotoCarousel'
import EnfantsPhotoCarousel from './EnfantsPhotoCarousel'

interface Props {
  /** État résolu par `useFicheImages` — discriminé par le grain de la cible. */
  state: FicheImagesState
  /** Nom affiché, utilisé par le carrousel ESPÈCE (`alt`/`aria-label`). */
  taxonName: string
  /** Href de retour contextuel (`?from=`) propagé aux légendes d'espèces filles. */
  fromHref?: string | null
}

/**
 * Rend le carrousel correspondant au grain de la cible.
 *
 * ⚠️ L'appelant DOIT avoir vérifié `state.hasContent` : ce composant ne décide pas de
 * sa propre absence (cf. note d'en-tête). Appelé sans contenu, il rend le filet
 * `EtatSansPhoto` interne des carrousels, qui n'est pas le comportement attendu du
 * cadre.
 */
export default function FicheImagesContent({ state, taxonName, fromHref }: Props) {
  if (state.kind === 'enfants') {
    return (
      <EnfantsPhotoCarousel
        especes={state.especes}
        nbEspecesTotal={state.nbEspecesTotal}
        fromHref={fromHref}
      />
    )
  }
  return <PhotoCarousel photos={state.photos} taxonName={taxonName} />
}
