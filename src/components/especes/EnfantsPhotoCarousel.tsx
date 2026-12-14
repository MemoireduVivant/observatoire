// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `EnfantsPhotoCarousel` — carrousel « galerie des espèces filles » du bloc « En
 * quelques mots », côté fiche TAXON supra uniquement (story 18-24). Une seule photo
 * visible à la fois, plein cadre `aspect-[3/2]` — **exactement le style** du
 * `PhotoCarousel` espèce (décision directeur « demi-page, exact même style »), avec
 * deux ajouts seulement :
 *   1. une **légende cliquable** (nom de l'espèce → sa fiche `/espece/[cd_ref]`) ;
 *   2. un **micro-label** récapitulatif sous le carrousel (« N illustrées sur M »).
 *
 * Modèle de slide ENRICHI : chaque slide porte sa propre identité espèce
 * (`EspeceEnfantMedia` : cdRef, nom, nomValide, photo) — l'`alt` et la légende sont
 * **par-slide**, contrairement à `PhotoCarousel` qui partage un `taxonName` global.
 * C'est pourquoi ce composant est DÉDIÉ et non une prop de `PhotoCarousel` (dont la
 * signature `photos: MediaPhoto[]` + `taxonName` reste ISO, AC8).
 *
 * La **mécanique** (clamp d'index, `deadUrls`/`onError` qui retire la slide morte,
 * dots `role="tab"`, clavier ←/→, `aria-live`, filet `EtatSansPhoto`) est reprise
 * de `PhotoCarousel` et la ligne d'attribution (`AttributionLine`) + le filet
 * `EtatSansPhoto` sont **réutilisés** (exportés), pas dupliqués (story 18-24).
 *
 * Noms (série `backlog-noms-fr`, D-N1, D-N4, D-N10) : la route sert le `nom_vern` TaxRef BRUT
 * (`nom`, une LISTE « Citron (Le), Limon (Le), … ») et le `nomValide`. Le nom de chaque slide est
 * `nomAffichableTaxon` : le nom français en principal, le latin en italique en second ; sans nom
 * français, le latin seul, une fois, en italique. Une réponse en cache d'avant la série (`nom =
 * nomValide`) donne le même rendu : un nom « français » identique au latin n'est pas un second nom.
 * La légende, l'`alt` et le nom accessible lisent le même nom (miroir du header de fiche, mémoire
 * `feedback_fiche_taxon_header_pattern`).
 */

import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { FicheTaxonLink } from '@/components/FicheTaxonLink'
import { heritageDepuisAccueil } from '@/lib/especes/accueilVersFiche'
import { AttributionLine, EtatSansPhoto } from './PhotoCarousel'
import { PhotoSlide } from './PhotoLightbox'
import type { EspeceEnfantMedia } from '@/hooks/useEnfantsMedia'
import { CIBLE_TACTILE_ISOLEE, CIBLE_TACTILE_GROUPEE } from '@/lib/responsive/touchTargets'
import { nomAffichableTaxon, type NomAffichable } from '@/lib/nomsFr/nomAffichableTaxon'

interface Props {
  /** Espèces filles illustrées (1 photo chacune), triées `nb_obs DESC` (route 18-23). */
  especes: EspeceEnfantMedia[]
  /** Total d'espèces filles du taxon (illustrées ou non) — micro-label « N sur M ». */
  nbEspecesTotal: number
  /** Href de retour contextuel propagé à la légende (`?from=`), optionnel. */
  fromHref?: string | null
}

/** Le nom affichable d'une espèce fille (cf. note d'en-tête). */
function nomEnfant(espece: EspeceEnfantMedia): NomAffichable {
  return nomAffichableTaxon({ rang: 'espece', latin: espece.nomValide.trim(), nomVern: espece.nom, cdRef: espece.cdRef })
}

/**
 * Libellé récapitulatif « N illustrées sur M » (AC5). `null` si aucune espèce
 * illustrée (l'état vide prend la main). Si toutes les espèces filles sont
 * illustrées (`n >= total`), formulation propre « M espèces ». Accords corrects.
 */
export function enfantsMicroLabel(n: number, total: number): string | null {
  if (n === 0) return null
  if (n >= total) {
    return `${total} ${total > 1 ? 'espèces' : 'espèce'}`
  }
  const mot = n > 1 ? 'espèces illustrées' : 'espèce illustrée'
  return `${n} ${mot} sur ${total}`
}

/** Légende cliquable d'une slide : nom de l'espèce → fiche `/espece/[cd_ref]`. */
function SlideLegende({ espece, fromHref }: { espece: EspeceEnfantMedia; fromHref?: string | null }) {
  const { cdRef } = espece
  const nom = nomEnfant(espece)
  const displayName = nom.principal
  // Story `backlog-filtres-especes-11-heritage-fiche` : comme la card, la fiche hérite des filtres.
  const heritage = useMemo(() => heritageDepuisAccueil(fromHref, { rang: 'espece' }), [fromHref])

  return (
    <FicheTaxonLink
      cdRef={cdRef}
      ariaLabel={`Voir la fiche de ${displayName}`}
      variant="legend"
      fromHref={fromHref}
      heritage={heritage}
      stopPropagation={false}
    >
      {nom.secondaire !== null ? (
        <span className="flex flex-col text-left leading-tight">
          <span className="font-semibold">{nom.principal}</span>
          <span className="text-xs italic opacity-80">{nom.secondaire}</span>
        </span>
      ) : (
        <span className="font-semibold italic">{nom.principal}</span>
      )}
    </FicheTaxonLink>
  )
}

export default function EnfantsPhotoCarousel({ especes, nbEspecesTotal, fromHref }: Props) {
  const [index, setIndex] = useState(0)
  const [deadUrls, setDeadUrls] = useState<ReadonlySet<string>>(() => new Set())

  // Signature des URLs reçues : un changement de taxon (nouvelle liste) réinitialise
  // l'index + les URLs mortes (sinon une URL morte d'un taxon précédent persisterait).
  const especesSig = especes.map((e) => e.photo.url).join('|')
  useEffect(() => {
    setIndex(0)
    setDeadUrls(new Set())
  }, [especesSig])

  const alive = useMemo(
    () => especes.filter((e) => !deadUrls.has(e.photo.url)),
    [especes, deadUrls]
  )

  const safeIndex = alive.length === 0 ? 0 : Math.min(index, alive.length - 1)

  // Filet D8 — toutes les espèces ont une URL morte (ou liste vide) : état sans-photo
  // digne, jamais d'icône brisée. Pas de micro-label dans l'état vide (AC5/AC6).
  if (alive.length === 0) {
    return <EtatSansPhoto />
  }

  const current = alive[safeIndex]
  const hasControls = alive.length > 1
  const label = enfantsMicroLabel(especes.length, nbEspecesTotal)

  const go = (delta: number) => {
    setIndex((i) => {
      const base = Math.min(i, alive.length - 1)
      return (base + delta + alive.length) % alive.length
    })
  }

  const handleError = (url: string) => {
    setDeadUrls((prev) => {
      const next = new Set(prev)
      next.add(url)
      return next
    })
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!hasControls) return
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      go(-1)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      go(1)
    }
  }

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- widget composite : ←/→ délégués depuis les boutons focalisables du carrousel (photo, précédente, suivante)
    <div
      className="flex flex-col gap-2"
      role="group"
      aria-roledescription="carrousel"
      aria-label="Galerie des espèces illustrées"
      onKeyDown={onKeyDown}
    >
      <div className="relative">
        <figure className="m-0">
          {/* Image inline cliquable → lightbox plein écran (AC1/AC2, story 18-40).
              Déclencheur factorisé partagé avec PhotoCarousel ; `onError` préservé
              (retrait de slide morte). `key` sur le déclencheur (remonte l'image +
              réinitialise l'état ouvert au changement d'espèce). */}
          <PhotoSlide
            key={current.photo.url}
            photo={current.photo}
            alt={`Photo de ${nomEnfant(current).principal}`}
            triggerLabel={`Agrandir la photo de ${nomEnfant(current).principal}`}
            onError={() => handleError(current.photo.url)}
            // 18-45 — liste vivante complète + position : navigation ←/→ plein écran
            // dans la lightbox. `alt` par-slide (chaque espèce fille a son nom).
            slides={alive.map((e) => ({ photo: e.photo, alt: `Photo de ${nomEnfant(e).principal}` }))}
            index={safeIndex}
          />
          {/* Légende (nom cliquable, 18-24) + attribution alignées sur la même ligne
              quand la largeur le permet, le crédit repassant proprement dessous en
              débordement (AC7/AC8, story 18-40). `items-baseline` aligne le crédit
              sur le nom ; `AttributionLine className=""` retire sa marge propre (le
              conteneur porte `mt-2`). */}
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
            <SlideLegende espece={current} fromHref={fromHref} />
            <AttributionLine photo={current.photo} className="" />
          </div>
        </figure>

        {hasControls && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Photo précédente"
              className={`absolute left-2 top-[40%] -translate-y-1/2 rounded-full bg-white/85 p-1.5 text-gray-700 shadow-md transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 inline-flex items-center justify-center ${CIBLE_TACTILE_ISOLEE}`}
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Photo suivante"
              className={`absolute right-2 top-[40%] -translate-y-1/2 rounded-full bg-white/85 p-1.5 text-gray-700 shadow-md transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 inline-flex items-center justify-center ${CIBLE_TACTILE_ISOLEE}`}
            >
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {hasControls && (
        <div className="flex flex-wrap items-center justify-center gap-1.5" role="tablist" aria-label="Sélection d'espèce">
          {alive.map((e, i) => (
            <button
              key={e.cdRef}
              type="button"
              role="tab"
              aria-selected={i === safeIndex}
              aria-label={`Espèce ${i + 1} sur ${alive.length}`}
              onClick={() => setIndex(i)}
              className={`${CIBLE_TACTILE_GROUPEE} group inline-flex items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full transition-colors ${
                  i === safeIndex ? 'bg-[var(--color-primary)]' : 'bg-gray-300 group-hover:bg-gray-400'
                }`}
              />
            </button>
          ))}
        </div>
      )}

      {/* Ajout 2 (AC5) : micro-label « N illustrées sur M », discret, sous le carrousel. */}
      {label && <p className="text-center text-xs text-muted-text">{label}</p>}

      {/* Annonce du changement de slide pour les lecteurs d'écran (AC7). */}
      <span className="sr-only" aria-live="polite">
        Espèce {safeIndex + 1} sur {alive.length}
      </span>
    </div>
  )
}
