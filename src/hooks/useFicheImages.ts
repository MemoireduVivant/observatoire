// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook — **source unique** de la moitié « En images », pour toutes les surfaces
 * (spec `spec-parite-carrousels-photos-cadre-fiche`).
 *
 * ┌────────────────────────────────────────────────────────────────────────────┐
 * │ C'est le SEUL endroit du code où se décide « d'où viennent les photos ».    │
 * └────────────────────────────────────────────────────────────────────────────┘
 *
 * Avant lui, l'arbitrage était écrit DEUX fois — et les deux écritures avaient
 * divergé :
 *   · fiche (`FicheEnQuelquesMotsDuo`)  → taxon supra = `/enfants-media` (10 espèces
 *     filles × 1 photo) ;
 *   · cadre d'aperçu (`CadreTaxonInline`) → taxon supra = `/media`, c'est-à-dire les
 *     photos de l'UNIQUE espèce représentative (`nb_obs DESC LIMIT 1`).
 *
 * Constaté en prod le 2026-08-03 : **Aphididae** → cadre vide (son espèce dominante
 * n'est pas seedée dans `taxon_media`) ; **Arthropodes** → 5 photos du seul Vulcain
 * au lieu de 10 espèces. Le fond photo n'était pas en cause (couverture mesurée à
 * 77 %) : la sélection était trop étroite, et sa probabilité de tomber à vide est
 * STRUCTURELLE — `LIMIT 1` sur une table d'enrichissement partiellement peuplée.
 *
 * ⚠️ **Le grain espèce passe ici AUSSI, alors qu'il était déjà à parité.** Ce n'est pas
 * de la cérémonie : tant que l'un des deux grains garde son câblage propre, la surface
 * qui le porte reste un second point de décision, et la prochaine retouche le fera
 * diverger comme le grain taxon l'a fait. La garde statique
 * (`ficheImagesCablage.test.ts`) verrouille cette propriété — un test de RENDU, lui,
 * resterait vert avec deux implémentations jumelles-mais-séparées.
 *
 * ⚠️ **État DISCRIMINÉ, jamais liste aplatie** : les deux grains n'ont pas la même
 * unité (une photo d'espèce vs une espèce fille + sa photo, avec nom et lien propres).
 * Aplatir obligerait le rendu à re-deviner le grain — c'est-à-dire à ré-introduire
 * l'arbitrage à l'endroit exact qu'on unifie.
 *
 * ⚠️ `hasContent` est dérivé ICI. Laissé aux appelants, il redevient le même test
 * écrit deux fois — la faute d'origine, en plus discret.
 *
 * ⚠️ Les DEUX hooks sous-jacents sont appelés INCONDITIONNELLEMENT (règles des hooks) ;
 * c'est leur ARGUMENT qui porte le court-circuit (`null` ⇒ repos, zéro fetch). Un seul
 * travaille à chaque rendu.
 */

import { useEnfantsMedia, type EnfantsMediaTarget, type EspeceEnfantMedia } from './useEnfantsMedia'
import { useTaxonMedia, type MediaTarget } from './useTaxonMedia'
import type { MediaPhoto } from '@/lib/taxonMedia'

/** Champs communs aux deux grains — ce que tout appelant peut lire sans discriminer. */
interface FicheImagesCommon {
  loading: boolean
  /** Y a-t-il quelque chose à rendre ? Dérivé ici, jamais recalculé par l'appelant. */
  hasContent: boolean
  error: string | null
}

/**
 * État résolu de la moitié « En images », discriminé par le GRAIN DE LA CIBLE.
 *
 * ⚠️ Au repos (`target === null`), le grain est `'photos'` et le contenu est vide.
 * Ce choix est **inobservable** : `hasContent` vaut `false`, donc aucun rendu n'a lieu.
 * Ne pas s'appuyer sur `kind` pour détecter le repos — lire `hasContent`/`loading`.
 */
export type FicheImagesState =
  | (FicheImagesCommon & {
      kind: 'enfants'
      /** Espèces filles illustrées (1 photo chacune), ordre serveur (route 18-23). */
      especes: EspeceEnfantMedia[]
      /** Total d'espèces filles, illustrées ou non — micro-label « N sur M ». */
      nbEspecesTotal: number
    })
  | (FicheImagesCommon & {
      kind: 'photos'
      /** Photos de l'espèce, ordre `rang ASC` (default_photo en tête). */
      photos: MediaPhoto[]
    })

/**
 * Résout la moitié « En images » d'une cible. `null` ⇒ aucun fetch (état de repos).
 *
 * Taxon supra ⇒ galerie des espèces filles ; espèce ⇒ photos de l'espèce. Les deux
 * surfaces (cadre de l'arbre, fiche) obtiennent ainsi le MÊME contenu pour la MÊME
 * cible : même route, mêmes paramètres, donc même entrée de cache HTTP et même
 * sélection hebdomadaire (le seed du round-robin reste calculé serveur).
 */
export function useFicheImages(target: MediaTarget | null): FicheImagesState {
  // ⚠️ Tests écrits en toutes lettres (`target !== null && target.kind === …`) plutôt
  // qu'un booléen intermédiaire : c'est ce qui donne à TypeScript le rétrécissement de
  // type sur la branche taxon (`target.rang`), sans cast ni `!`.
  const enfantsTarget: EnfantsMediaTarget | null =
    target !== null && target.kind === 'taxon' ? { rang: target.rang, cdRef: target.cdRef } : null
  const photosTarget: MediaTarget | null =
    target !== null && target.kind === 'espece' ? target : null

  const enfants = useEnfantsMedia(enfantsTarget)
  const photos = useTaxonMedia(photosTarget)

  if (target !== null && target.kind === 'taxon') {
    return {
      kind: 'enfants',
      especes: enfants.especes,
      nbEspecesTotal: enfants.nbEspecesTotal,
      loading: enfants.loading,
      hasContent: enfants.especes.length > 0,
      error: enfants.error,
    }
  }

  return {
    kind: 'photos',
    photos: photos.photos,
    loading: photos.loading,
    hasContent: photos.photos.length > 0,
    error: photos.error,
  }
}
