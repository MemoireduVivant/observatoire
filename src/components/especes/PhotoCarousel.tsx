// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `PhotoCarousel` — carrousel de photos d'illustration d'un taxon (story 13-5,
 * D3/D4/D8). Une seule photo visible à la fois + navigation prev/next (souris +
 * clavier) et pagination par dots dès qu'il y a plusieurs photos. `N = 1` → aucun
 * contrôle (image simple). **Pas de défilement automatique** : il n'y a donc aucune
 * animation à gater pour `prefers-reduced-motion` (AC6) — la transition est un
 * simple échange d'image.
 *
 * Attribution (D4, obligatoire CC) : sous chaque photo, **une ligne discrète**
 * « © Auteur · CC BY-NC-SA · iNaturalist » (lien sur la page source iNat), jamais un
 * pavé légal. La route 13-3 a déjà filtré les licences selon le tenant — l'UI
 * affiche, ne re-filtre pas.
 *
 * Robustesse runtime (D8, risque prod #1) : les URLs S3 iNat sont hotlinkées et
 * peuvent disparaître (404/403). `onError` retire la slide morte ; si **toutes**
 * échouent, on retombe sur l'état sans-photo digne (`EtatSansPhoto`) — JAMAIS
 * l'icône d'image brisée du navigateur.
 */

import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react'
import type { MediaPhoto } from '@/lib/taxonMedia'
import { PhotoSlide } from './PhotoLightbox'
import { CIBLE_TACTILE_ISOLEE, CIBLE_TACTILE_GROUPEE } from '@/lib/responsive/touchTargets'

interface Props {
  /** Photos déjà triées (rang ASC) et filtrées par tenant (route 13-3). */
  photos: MediaPhoto[]
  /** Nom du taxon — alimente le `alt` descriptif de chaque image (AC3). */
  taxonName: string
}

/**
 * Formate un `license_code` iNat (minuscules, ex. `cc-by-nc-sa`) en libellé lisible
 * (`CC BY-NC-SA`, `CC0`). Retourne `null` si le code est absent/non classable —
 * l'attribution se contente alors de l'auteur + la source. Pure (testable).
 */
export function formatLicense(code: string | null | undefined): string | null {
  if (typeof code !== 'string') return null
  const c = code.trim().toLowerCase()
  if (!c) return null
  if (c === 'cc0') return 'CC0'
  if (c.startsWith('cc-')) return `CC ${c.slice(3).toUpperCase()}`
  return c.toUpperCase()
}

/**
 * État sans-photo **digne** (D5) : visuel neutre de marque, jamais un cadre cassé.
 * Rendu quand toutes les photos ont échoué au runtime (D8). Au niveau du bloc, le
 * carrousel est simplement masqué quand il n'y a aucune photo (D2) — ce composant
 * ne sert donc que de filet runtime.
 *
 * `message`/`ariaLabel` sont optionnels : SANS argument, le rendu est **identique**
 * à l'historique (ISO espèce, AC8 de 18-24). La galerie d'espèces filles (18-24)
 * passe un libellé taxon dédié pour son cadre état-vide jumeau.
 */
export function EtatSansPhoto({
  message = 'Pas encore de photo',
  ariaLabel = 'Aucune photo disponible pour ce taxon',
}: { message?: string; ariaLabel?: string } = {}) {
  return (
    <div
      // theme-color-exempt: état vide sur son propre fond gris, hors lot (story 34)
      className="flex aspect-[3/2] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-200 bg-gray-50/60 text-gray-400"
      role="img"
      aria-label={ariaLabel}
    >
      <ImageOff size={28} aria-hidden="true" style={{ color: 'var(--color-accent-ink-site)' }} />
      <span className="text-xs">{message}</span>
    </div>
  )
}

/**
 * Ligne d'attribution discrète sous la photo (D4). **Exportée** (story 18-24) pour
 * être partagée par `EnfantsPhotoCarousel` sans dupliquer les 4 champs CC.
 *
 * Story 18-40 (AC8) : le `truncate` de racine est remplacé par `min-w-0 shrink
 * truncate` pour cohabiter avec le conteneur `flex items-baseline` de la légende
 * d'`EnfantsPhotoCarousel` (un `truncate` seul force `block` + largeur figée → le
 * crédit ne pourrait jamais partager la ligne du nom). `min-w-0 shrink` sont des
 * utilitaires d'enfant flex **inertes hors flex** → le rendu seul côté fiche espèce
 * reste un bloc tronqué identique (AC9). La marge `mt-2` est paramétrable
 * (`className`) : par défaut `mt-2` (espace sous l'image, fiche espèce) ;
 * `EnfantsPhotoCarousel` passe `''` car son conteneur flex porte déjà la marge.
 */
export function AttributionLine({
  photo,
  className = 'mt-2',
}: {
  photo: MediaPhoto
  className?: string
}) {
  const license = formatLicense(photo.license)
  const credit = photo.author?.trim() || photo.attribution?.trim() || null

  return (
    <figcaption
      className={`${className} min-w-0 shrink truncate text-xs text-muted-text`}
      title={credit ?? undefined}
    >
      {credit && <span>© {credit}</span>}
      {license && <span>{credit ? ' · ' : ''}{license}</span>}
      <span>{credit || license ? ' · ' : ''}</span>
      {photo.source_url ? (
        <a
          href={photo.source_url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="underline hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-1"
        >
          iNaturalist
        </a>
      ) : (
        <span>iNaturalist</span>
      )}
    </figcaption>
  )
}

export default function PhotoCarousel({ photos, taxonName }: Props) {
  const [index, setIndex] = useState(0)
  const [deadUrls, setDeadUrls] = useState<ReadonlySet<string>>(() => new Set())

  // Signature des URLs reçues : un changement de taxon (nouvelle liste) réinitialise
  // l'index + les URLs mortes (sinon une URL morte d'un taxon précédent persisterait).
  const photosSig = photos.map((p) => p.url).join('|')
  useEffect(() => {
    setIndex(0)
    setDeadUrls(new Set())
  }, [photosSig])

  const alive = useMemo(() => photos.filter((p) => !deadUrls.has(p.url)), [photos, deadUrls])

  // Clamp de l'index dans les bornes de la liste vivante (retrait d'une slide).
  const safeIndex = alive.length === 0 ? 0 : Math.min(index, alive.length - 1)

  // D8 — toutes les photos ont échoué : état sans-photo digne, jamais d'icône brisée.
  if (alive.length === 0) {
    return <EtatSansPhoto />
  }

  const current = alive[safeIndex]
  const hasControls = alive.length > 1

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
      aria-label={`Photos de ${taxonName}`}
      onKeyDown={onKeyDown}
    >
      <figure className="m-0">
        {/* Conteneur `relative` limité à l'image seule : les flèches se centrent
            ainsi sur l'image (`top-1/2`) et non sur la figure entière (image +
            ligne d'attribution), qui décalait le centre vers le haut (ex-`top-[40%]`). */}
        <div className="relative">
          {/* Image inline cliquable → lightbox plein écran (AC1/AC2). Le `key` est
              porté par le déclencheur : remonte l'image + réinitialise l'état
              ouvert au changement de slide (miroir du `key` historique). */}
          <PhotoSlide
            key={current.url}
            photo={current}
            alt={`Photo de ${taxonName}`}
            triggerLabel={`Agrandir la photo de ${taxonName}`}
            onError={() => handleError(current.url)}
            // 18-45 — liste vivante complète + position : active la navigation ←/→
            // plein écran dans la lightbox (parcours de toutes les photos sans fermer).
            slides={alive.map((p) => ({ photo: p, alt: `Photo de ${taxonName}` }))}
            index={safeIndex}
          />

          {hasControls && (
            <>
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label="Photo précédente"
                className={`absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/85 p-1.5 text-gray-700 shadow-md transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 inline-flex items-center justify-center ${CIBLE_TACTILE_ISOLEE}`}
              >
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label="Photo suivante"
                className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/85 p-1.5 text-gray-700 shadow-md transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 inline-flex items-center justify-center ${CIBLE_TACTILE_ISOLEE}`}
              >
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
        <AttributionLine photo={current} />
      </figure>

      {hasControls && (
        <div className="flex flex-wrap items-center justify-center gap-1.5" role="tablist" aria-label="Sélection de photo">
          {alive.map((p, i) => (
            <button
              key={p.url}
              type="button"
              role="tab"
              aria-selected={i === safeIndex}
              aria-label={`Photo ${i + 1} sur ${alive.length}`}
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

      {/* Annonce du changement de slide pour les lecteurs d'écran (AC6). */}
      <span className="sr-only" aria-live="polite">
        Photo {safeIndex + 1} sur {alive.length}
      </span>
    </div>
  )
}
