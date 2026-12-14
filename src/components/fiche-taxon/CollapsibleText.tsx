// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Composant générique « Lire la suite / Replier » (story 18-28).
 *
 * Replie une longue description paragraphée à un aperçu de 5 lignes, avec un
 * bouton pour tout déplier puis replier. Conçu pour la section « À propos » des
 * fiches `/espece` et `/taxon` ([TaxonAPropos.tsx]) ; réutilisable ailleurs mais
 * branché uniquement là dans cette story.
 *
 * Décisions de cadrage (2026-06-21) :
 * - **Déclenchement en caractères** (stable, testable sans layout), **repli visuel
 *   en lignes** (`line-clamp-5`) : les deux cohabitent. Seuil par défaut = 400 car
 *   sur le texte brut concaténé (espaces normalisés). Sous le seuil → rendu nu,
 *   ZÉRO chrome (pas de bouton, pas de clamp, pas de mask, pas d'`aria-expanded`).
 * - **Fondu via `mask-image`** plutôt qu'overlay coloré : `.modern-card` est un
 *   glassmorphism translucide sans couleur de fond solide à matcher — on fait
 *   fondre le TEXTE lui-même vers transparent, background-agnostique. Statique
 *   (pas une animation) → pas de gate reduced-motion.
 * - **a11y** (`docs/accessibility.md`) : `<button aria-expanded aria-controls>` +
 *   conteneur `id` ; focus jamais déplacé (le bouton persiste) ; chevron SVG
 *   `aria-hidden`, rotation gatée par `usePrefersReducedMotion()`.
 */

import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'

/** Seuil de déclenchement en caractères (texte brut). Const figée — PAS réglage admin (YAGNI). */
export const SEUIL_APROPOS = 400

/**
 * Longueur du texte brut concaténé, espaces normalisés. Pur et déterministe —
 * aucun `useRef` ni mesure de hauteur (fragile, SSR-hostile).
 */
export function longueurTexteBrut(paragraphs: string[]): number {
  return paragraphs.join(' ').replace(/\s+/g, ' ').trim().length
}

/** Le bloc doit-il être repliable ? `true` si la longueur dépasse STRICTEMENT le seuil. */
export function depasseSeuil(paragraphs: string[], seuil: number = SEUIL_APROPOS): boolean {
  return longueurTexteBrut(paragraphs) > seuil
}

interface Props {
  /** Paragraphes (sortie de `splitDescriptionParagraphs`). */
  paragraphs: string[]
  /** Seuil de déclenchement en caractères. Défaut : 400. */
  seuil?: number
}

export default function CollapsibleText({ paragraphs, seuil = SEUIL_APROPOS }: Props) {
  const [open, setOpen] = useState(false)
  const prefersReducedMotion = usePrefersReducedMotion()
  const contentId = useId()

  const collapsible = depasseSeuil(paragraphs, seuil)

  const paras = paragraphs.map((para, i) => (
    <p key={i} className="text-sm leading-relaxed text-gray-700">
      {para}
    </p>
  ))

  // Sous le seuil : rendu nu, zéro chrome (règle « invisible quand rien à plier »).
  if (!collapsible) {
    return <div className="space-y-3">{paras}</div>
  }

  // Fondu sur le texte (mask-image) appliqué uniquement à l'état replié.
  const clampClasses =
    'line-clamp-5 [mask-image:linear-gradient(to_bottom,black_60%,transparent)] [-webkit-mask-image:linear-gradient(to_bottom,black_60%,transparent)]'

  return (
    <div>
      <div id={contentId} className={`space-y-3${open ? '' : ` ${clampClasses}`}`}>
        {paras}
      </div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={contentId}
        className="mt-2 inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        style={{ color: 'var(--color-primary-ink-site)' }}
      >
        {open ? 'Replier' : 'Lire la suite'}
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={`${prefersReducedMotion ? '' : 'transition-transform'} ${open ? 'rotate-180' : ''}`}
        />
      </button>
    </div>
  )
}
