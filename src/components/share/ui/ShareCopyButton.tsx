// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import { Link, Check, Copy, Loader2 } from 'lucide-react'

/**
 * Bouton « Copier le lien » — l'UNIQUE CTA plein de l'onglet Partager (§4bis, AC8).
 *
 * Brique PURE : aucun store, aucune URL, aucun presse-papiers. Elle rend un état et remonte un
 * clic ; c'est `PartagerTab` qui lit `enrichedUrl` AU CLIC (AC3 — le lien est vivant, jamais
 * mémorisé pour la copie).
 *
 * Les 3 états viennent de D6 (feedback par COMPARAISON, pas par mémoïsation) :
 *  - `normal`   : ACCENT UNI (`--color-accent`). Jamais `.bg-gradient-primary`.
 *  - `copied`   : l'URL copiée est encore celle du lien courant — reste en `--color-secondary`
 *                 (sauge), DISTINCT de l'accent : le succès se lit par changement de teinte (AC2).
 *  - `restale`  : une option a changé depuis la copie ⇒ « Lien modifié — recopier », en OUTLINE
 *                 primary (invite basse-intensité, ne rivalise pas avec le CTA accent).
 *                 Non bloquant : le bouton reste cliquable (AC4).
 *
 * ⚠️ REVIREMENT AC8 (story 14-3, §4bis) — assumé le 2026-07-19 par la story 14-10 : l'état `normal`
 * passe de `--color-primary` à `--color-accent`. Décision produit : NE PAS
 * re-basculer vers primary. Le risque « bi-teinte » est neutralisé par la FORME et le POIDS (bouton
 * plein saillant vs pastille logée dans un rail — cf. ScopeSegmented), pas par la teinte.
 *
 * `hover` assombrit l'accent via `color-mix` (le token `--color-accent` est PLAT — aucune nuance
 * `-950`, et il est TENANT-INJECTÉ depuis `adminConfig.theme.accent_color`) au lieu d'un
 * `opacity-90` : un CTA translucide sur le glassmorphism laisse voir le fond et perd son poids.
 *
 * ⚠️ a11y (AC5) : le libellé blanc sur accent tient AA (≥ 4.5:1) sur l'accent PAR DÉFAUT
 * (`#a76528` ≈ 4.7:1). Un tenant qui injecte un `accent_color` trop clair casse ce contraste — sa
 * responsabilité (hors périmètre 14-10, D4) : `accent_color` doit rester assez foncé pour du texte
 * blanc.
 */

export type ShareCopyState = 'normal' | 'copied' | 'restale'

export interface ShareCopyButtonProps {
  state: ShareCopyState
  onCopy: () => void
  /** AC5 — `false` pendant l'upload d'une image d'en-tête (`isLinkReady` remonté de l'Étage 1). */
  disabled?: boolean
  /** Affiche un indicateur d'attente à la place de l'icône (AC5). */
  busy?: boolean
}

const BASE =
  'flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold ' +
  'transition-all shadow-sm hover:shadow-md active:scale-[0.98] ' +
  'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-(--color-primary-light) focus-visible:ring-offset-2 ' +
  'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 disabled:shadow-sm'

const BY_STATE: Record<ShareCopyState, string> = {
  // ACCENT UNI + assombrissement au survol via color-mix (token accent PLAT : pas de nuance -950).
  // Jamais d'opacité, jamais de gradient. AC8 (14-3) reviré 2026-07-19 par 14-10.
  normal:
    'bg-(--color-accent) hover:bg-[color-mix(in_srgb,var(--color-accent)_82%,black)] text-(--color-on-accent)',
  // Vert sauge + texte très foncé : l'état de succès se lit sans dépendre de la couleur seule
  // (l'icône Check porte aussi le sens).
  copied: 'bg-(--color-secondary) hover:bg-(--color-secondary) text-(--color-primary-950)',
  // Outline : « recopier » est une invitation, pas une alerte — il ne doit pas peser autant
  // qu'un CTA plein ni crier comme une erreur.
  restale:
    'bg-transparent border border-(--color-primary-200) text-(--color-primary-ink-site) hover:bg-(--color-primary-50)',
}

const LABEL: Record<ShareCopyState, string> = {
  normal: 'Copier le lien',
  copied: 'Copié',
  restale: 'Lien modifié — recopier',
}

export default function ShareCopyButton({ state, onCopy, disabled, busy }: ShareCopyButtonProps) {
  const Icon = state === 'copied' ? Check : state === 'restale' ? Copy : Link
  return (
    <button
      type="button"
      onClick={onCopy}
      disabled={disabled}
      className={`${BASE} ${BY_STATE[state]}`}
    >
      {busy ? (
        <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
      ) : (
        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
      )}
      {LABEL[state]}
    </button>
  )
}
