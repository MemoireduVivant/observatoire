// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `PhotoLightbox` + `PhotoSlide` — agrandissement plein écran d'une photo de
 * carrousel de fiche (story 18-40). Deux exports complémentaires :
 *
 *   - `PhotoSlide` : **déclencheur factorisé** partagé par les deux carrousels
 *     (`PhotoCarousel` espèce + `EnfantsPhotoCarousel` espèces filles, décision G).
 *     Il enveloppe l'`<img>` inline dans un `<button>` accessible (clavier
 *     Enter/Espace natif) portant un `aria-label` nommant le taxon, gère son propre
 *     état ouvert/fermé, et **préserve le mécanisme `onError`** de retrait de slide
 *     morte (le `onError` est passé tel quel à l'image inline, AC9). L'inline reste
 *     `object-cover` recentré `object-center` (AC1/AC2) — le « vrai format » vit dans
 *     la lightbox (décision A).
 *
 *   - `PhotoLightbox` : la modale plein écran elle-même. **Copie** le pattern a11y
 *     `docs/accessibility.md` §3 (`role="dialog"` + `aria-modal` + `FocusLock` +
 *     Escape document + clic backdrop ; focus restitué au déclencheur par `PhotoSlide`)
 *     — on NE réutilise PAS
 *     `ChartFullscreenDialog` (couplé au `ChartRenderContext`/Nivo, décision D).
 *     Image simple centrée (`object-contain`), PAS de zoom/pan/pinch (décision C).
 *     Backdrop flouté du même cliché pour combler les bandes latérales d'un portrait
 *     (AC6, décision E). Full-résolution par substitution d'URL `/medium.`→`/original.`
 *     avec fallback `onError` silencieux sur l'`url` d'origine (AC5, décision F).
 *     Bandeau crédit lisible (`≥ text-sm`) + lien retour iNaturalist (AC10).
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import FocusLock from 'react-focus-lock'
import { X, Maximize2, ChevronLeft, ChevronRight } from 'lucide-react'
import type { MediaPhoto } from '@/lib/taxonMedia'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { formatLicense } from './PhotoCarousel'

/** Une diapo de lightbox : la photo + son `alt` descriptif (par-slide, story 18-45). */
export interface LightboxSlide {
  photo: MediaPhoto
  alt: string
}

/**
 * Tente l'URL haute définition iNaturalist en substituant le jeton de taille
 * `medium` → `original` (AC5). Les photos `*-nd` sont déjà stockées en `original`
 * (cf. `pickPhotoUrl`/D6) → le `.replace` y est un no-op sain. Pure (testable).
 */
export function toOriginalUrl(url: string): string {
  return url.replace('/medium.', '/original.')
}

interface LightboxProps {
  /** Photo courante à agrandir (porte url + crédit + source_url) — mode mono-photo. */
  photo?: MediaPhoto
  /** Texte alternatif descriptif (réutilise l'`alt` de la slide) — mode mono-photo. */
  alt?: string
  /**
   * Liste complète des diapos pour la **navigation plein écran** (story 18-45).
   * Si fournie (et > 1 élément), la lightbox affiche les contrôles ←/→ et navigue
   * en INTERNE entre les photos sans se fermer. Rétro-compat : absente → mono-photo
   * dérivée de `photo`/`alt`. [Décision 18-45]
   */
  slides?: LightboxSlide[]
  /** Index initial dans `slides` (position de la diapo cliquée). */
  index?: number
  /** Fermeture demandée (Escape, backdrop, croix) — restitue le focus au déclencheur. */
  onClose: () => void
}

export function PhotoLightbox({ photo, alt, slides, index = 0, onClose }: LightboxProps) {
  // 18-45 — normalisation : `slides` (navigable) prime, sinon mono-photo dérivée de
  // `photo`/`alt` (rétro-compat 18-44). La liste vit côté carrousel (déjà filtrée des
  // URLs mortes) → toutes les diapos reçues sont vivantes.
  const allSlides: LightboxSlide[] =
    slides && slides.length > 0
      ? slides
      : photo
        ? [{ photo, alt: alt ?? '' }]
        : []

  // 18-45 — index courant géré EN INTERNE (uncontrolled). Le déclencheur `PhotoSlide`
  // est `key`-é sur l'url de la slide du carrousel ; piloter l'index depuis le parent
  // remonterait `PhotoSlide` à chaque navigation → fermeture. On garde donc l'index
  // local à la lightbox : navigation fluide, focus et état préservés.
  const [i, setI] = useState(() => Math.min(Math.max(index, 0), Math.max(allSlides.length - 1, 0)))
  const current = allSlides[i] ?? allSlides[0]
  const hasNav = allSlides.length > 1

  // AC5 — on tente l'original ; `onError` rebascule SILENCIEUSEMENT sur l'url medium
  // d'origine (jamais d'icône brisée, jamais de placeholder). Une seule rebascule.
  const [src, setSrc] = useState(() => toOriginalUrl(current.photo.url))

  // 18-45 — au changement de diapo (navigation), on re-tente l'URL haute définition
  // de la NOUVELLE photo (le state `src` ne suit pas automatiquement la prop).
  useEffect(() => {
    setSrc(toOriginalUrl(current.photo.url))
  }, [current.photo.url])

  // AC5 — le flou de page est un ÉTAT (pas une animation) : il n'est pas neutralisé
  // par le `@media (prefers-reduced-motion)` global → on le gate ici en JS. Sous
  // reduced-motion (ou navigateur sans `backdrop-filter`), on retombe sur un voile
  // sombre léger seul (le sens « le contexte est encore là » est porté par
  // l'assombrissement). La transition d'ouverture (`.fade-in-scale`) est, elle, déjà
  // gâtée par le media global → rien à faire pour la partie animation. [Décision E]
  const prefersReducedMotion = usePrefersReducedMotion()

  const goPrev = () => setI((p) => (p - 1 + allSlides.length) % allSlides.length)
  const goNext = () => setI((p) => (p + 1) % allSlides.length)

  // AC4 — Escape ferme (handler document, pattern docs/accessibility.md §3).
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [onClose])

  const license = formatLicense(current.photo.license)
  const credit = current.photo.author?.trim() || current.photo.attribution?.trim() || null

  const handleError = () => {
    // Rebascule unique sur l'url d'origine (medium agrandi) — pas de boucle.
    if (src !== current.photo.url) setSrc(current.photo.url)
  }

  // AC2 (18-44) + nav (18-45) — handler clavier CIBLÉ (≠ `stopPropagation` global de
  // 18-40). Le portal sort le dialog de l'arbre DOM du carrousel, MAIS les events
  // React bubblent le long de l'arbre REACT (pas DOM) — ils traversent donc le portal.
  // Les flèches doivent (a) NAVIGUER en lightbox quand il y a plusieurs photos, et
  // (b) ne JAMAIS remonter au `onKeyDown` de navigation du carrousel (qui changerait
  // la slide → remontée de `PhotoSlide` via `key` → fermeture brutale). On neutralise
  // donc UNIQUEMENT les flèches (les autres touches continuent de bubbler). [Décision B]
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      e.stopPropagation()
      if (hasNav) goPrev()
    } else if (e.key === 'ArrowRight') {
      e.stopPropagation()
      if (hasNav) goNext()
    }
  }

  // AC1 — portal vers `document.body` : sort le sous-arbre de la modale de tout
  // stacking context d'une `.modern-card` parente (qui en crée un via
  // `backdrop-filter`/`transform`/`isolation`) → le `z-[60]` redevient comparable
  // globalement, plus aucune carte voisine ne chevauche la lightbox. [Décision A]
  return createPortal(
    <FocusLock>
      {/* Conteneur dialog : clic backdrop ferme (AC4). */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- fond de modale : au clavier, Échap (écouteur keydown ci-dessus) et « Fermer la photo agrandie » ferment */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Photo agrandie — ${current.alt}`}
        className="fixed inset-0 z-[60] flex items-center justify-center p-4"
        onClick={onClose}
        onKeyDown={handleKeyDown}
      >
        {/* AC3 (18-44) + flou transparent (18-45) : backdrop = flou de la PAGE
            (`backdrop-filter`) SANS teinte sombre — le DOM vivant derrière le portal
            reste visible, simplement flouté, sans voile noir. Fallback reduced-motion
            (ou navigateur sans `backdrop-filter`) : un voile sombre LÉGER seul, pour
            conserver une séparation visuelle quand le flou n'est pas disponible. */}
        <div
          aria-hidden="true"
          className={prefersReducedMotion ? 'absolute inset-0 bg-black/50' : 'absolute inset-0 backdrop-blur-md'}
        />

        {/* Carte pop-up centrée (clic intérieur ne ferme pas). Entrée fade + léger
            scale via `.fade-in-scale` — auto-neutralisée sous reduced-motion par le
            `@media` global de globals.css (AC5, partie transition). */}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- aucun geste propre : arrête la remontée du clic vers le fond, qui fermerait */}
        <div
          className="fade-in-scale relative z-10 flex max-h-[90dvh] max-w-[90vw] flex-col items-center"
          onClick={(e) => e.stopPropagation()}
        >
          {/* AC3/AC4 — la « scène » bornée : photo nette `object-contain` centrée,
              avec le cliché flou color-matched DERRIÈRE elle (confiné à la scène, pas
              plein écran → la page floutée reste visible autour). Empilement : page
              floutée (overlay) → voile sombre (overlay) → cliché flou → photo nette. */}
          <figure className="relative m-0 flex max-h-[80dvh] max-w-[90vw] items-center justify-center overflow-hidden rounded-lg shadow-2xl">
            {/* AC4 — blur-du-cliché 18-40 CONSERVÉ : comble les bandes latérales d'un
                portrait. Décoratif, sous la photo nette, zéro CLS. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={current.photo.url}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover blur-2xl"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              onError={handleError}
              alt={current.alt}
              // max-h-[80dvh] (pas 90) : réserve l'écart au bandeau crédit rendu DESSOUS (AC10),
              // et au débord vers le haut de la croix de fermeture (`-translate-y-1/2`, ~18 px).
              // ⚠️ Cette réserve est PROPORTIONNELLE (un dixième de la hauteur visible) alors que
              // ce qu'elle doit couvrir est FIXE (~44 px de bandeau + ~18 px de croix) : elle ne
              // suffit qu'au-dessus d'environ 440 px de hauteur visible. Le portrait est couvert ;
              // le PAYSAGE téléphone (~317 px barres déployées) ne l'est pas, et la croix y reste
              // rognée. Constat de la revue adverse 28-1.5 (2026-09-05), routé vers 28-1.6 avec
              // les zones sûres : le remède est un plancher en pixels, pas une unité de viewport.
              className="relative max-h-[80dvh] max-w-[90vw] object-contain"
            />
          </figure>
          {/* AC10 — crédit lisible + lien retour iNaturalist sur bandeau sombre. */}
          <figcaption className="mt-3 max-w-[90vw] rounded-full bg-black/60 px-4 py-1.5 text-center text-sm text-white/90">
            {credit && <span>© {credit}</span>}
            {license && (
              <span>
                {credit ? ' · ' : ''}
                {license}
              </span>
            )}
            {current.photo.source_url && (
              <span>
                {credit || license ? ' · ' : ''}
                <a
                  href={current.photo.source_url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  aria-label="Voir la photo sur iNaturalist (nouvel onglet)"
                  className="underline hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  iNaturalist
                </a>
              </span>
            )}
          </figcaption>

          {/* AC4 — croix de fermeture visible. */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la photo agrandie"
            className="absolute right-0 top-0 -translate-y-1/2 translate-x-1/2 rounded-full bg-white/90 p-2 text-gray-800 shadow-lg transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* 18-45 — navigation plein écran : flèches ←/→ aux bords de l'écran (le dialog
            couvre `inset-0`) pour parcourir TOUTES les photos sans fermer. Rendues
            seulement s'il y a plusieurs photos. `stopPropagation` au clic : sinon le clic
            remonterait au backdrop (fermeture). Le compteur de position double l'info
            ←/→ en clair. */}
        {hasNav && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                goPrev()
              }}
              aria-label="Photo précédente"
              className="absolute left-3 top-1/2 z-20 -translate-y-1/2 rounded-full bg-white/90 p-2.5 text-gray-800 shadow-lg transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 sm:left-6"
            >
              <ChevronLeft size={24} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                goNext()
              }}
              aria-label="Photo suivante"
              className="absolute right-3 top-1/2 z-20 -translate-y-1/2 rounded-full bg-white/90 p-2.5 text-gray-800 shadow-lg transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 sm:right-6"
            >
              <ChevronRight size={24} aria-hidden="true" />
            </button>
            <div className="absolute bottom-[calc(1rem_+_env(safe-area-inset-bottom))] left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white/90">
              {i + 1} / {allSlides.length}
            </div>
            <span className="sr-only" aria-live="polite">
              Photo {i + 1} sur {allSlides.length}
            </span>
          </>
        )}
      </div>
    </FocusLock>,
    document.body
  )
}

interface PhotoSlideProps {
  /** Photo de la slide courante (url + crédit). */
  photo: MediaPhoto
  /** Texte alternatif de l'image inline (réutilisé par la lightbox). */
  alt: string
  /** `aria-label` du déclencheur — DOIT contenir le nom du taxon (AC2). */
  triggerLabel: string
  /** Handler `onError` du carrousel parent (retrait de slide morte, AC9). */
  onError: () => void
  /**
   * Liste complète des diapos vivantes (story 18-45) — transmise telle quelle à la
   * lightbox pour activer la navigation ←/→ plein écran. Optionnelle (rétro-compat
   * 18-44 : absente → la lightbox n'agrandit que `photo`).
   */
  slides?: LightboxSlide[]
  /** Index de la diapo courante dans `slides` (point d'entrée de la navigation). */
  index?: number
}

/**
 * Déclencheur factorisé (décision G) : l'image inline `object-cover object-center`
 * (AC1) enveloppée dans un `<button>` qui ouvre la lightbox (AC2). L'`onError`
 * du parent est préservé tel quel sur l'image (AC9). Le parent doit poser
 * `key={photo.url}` sur ce composant (réinitialise l'état ouvert + remonte l'image
 * au changement de slide — miroir du `key` historique sur l'`<img>`).
 */
export function PhotoSlide({ photo, alt, triggerLabel, onError, slides, index }: PhotoSlideProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  // AC4 — restitution du focus au déclencheur à la fermeture (contrat modale
  // docs/accessibility.md §3). On NE délègue PAS au `returnFocus` de `FocusLock` :
  // celui-ci court avec l'unmount du lock (et reste muet en jsdom). On restitue
  // après le commit (FocusLock démonté, plus de lutte sur `activeElement`) →
  // déterministe en navigateur ET sous test.
  useEffect(() => {
    if (wasOpen.current && !open) triggerRef.current?.focus()
    wasOpen.current = open
  }, [open])

  const handleClose = () => setOpen(false)

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={triggerLabel}
        // `group relative` : ancre la pastille `Maximize2` et permet sa nuance
        // d'opacité au survol/focus SANS la masquer au repos (AC6).
        className="group relative block w-full cursor-zoom-in rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo.url}
          alt={alt}
          loading="lazy"
          onError={onError}
          className="aspect-[3/2] w-full rounded-xl bg-gray-100 object-cover object-center"
        />
        {/* AC6/AC7 — affordance « voir en grand » TOUJOURS visible (découvrable sur
            tactile : jamais `opacity-0`). Décorative (`aria-hidden`) et
            `pointer-events-none` → le clic la TRAVERSE vers le `<button>` parent
            (pas de bouton imbriqué, un seul focusable, un seul `aria-haspopup`).
            Nuance desktop tolérée : ~80 % au repos → 100 % au survol/focus, jamais 0.
            [Décisions G + H] */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-2 flex items-center justify-center rounded-full bg-black/50 p-1.5 text-white opacity-80 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          <Maximize2 size={16} />
        </span>
      </button>
      {open && (
        <PhotoLightbox
          photo={photo}
          alt={alt}
          slides={slides}
          index={index}
          onClose={handleClose}
        />
      )}
    </>
  )
}
