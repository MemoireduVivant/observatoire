// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import { useAppStore } from '@/store/useAppStore'
import { track } from '@/lib/analytics/track'
import type { ShareClickTarget } from '@/lib/analytics/shareTargets'

interface SocialShareButtonsProps {
  url: string
  title: string
}

export default function SocialShareButtons({ url, title }: SocialShareButtonsProps) {
  const isDisabled = !url

  // Analytics (story analytics-2, AC3) — le `target` est un mot de la liste fermée, passé en
  // 2ᵉ paramètre. 🔴 JAMAIS `shareUrl` : le lien enrichi porte `?meta=` (texte libre de
  // l'utilisateur). L'émission est APRÈS la garde `isDisabled` — un bouton désactivé ne
  // partage rien, donc ne compte pas. Elle reste AVANT `window.open` : la popup peut être
  // bloquée par le navigateur, mais l'intention de partage, elle, a bien eu lieu.
  const handleSocial = (shareUrl: string, target: ShareClickTarget) => {
    if (isDisabled) return
    track('share_click', { target })
    // preview-lien-exempt: lien SORTANT (réseau social tiers) — le décor du prospect n'a rien à faire chez Facebook/X, et `avecPreview` refuserait de toute façon une URL absolue (AC7)
    const popup = window.open(shareUrl, '_blank', 'width=600,height=400,noopener,noreferrer')
    if (!popup) {
      useAppStore.getState().notify({ type: 'warning', message: 'La fenêtre de partage a été bloquée. Autorisez les popups pour ce site.' })
    }
  }

  const handleEmail = () => {
    if (isDisabled) return
    track('share_click', { target: 'email' satisfies ShareClickTarget })
    // preview-lien-exempt: `mailto:` — schéma refusé par `avecPreview` (D3), et l'URL partagée par mail ne doit JAMAIS porter le décor d'un prospect (AC7)
    window.location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(title)}%0A%0A${encodeURIComponent(url)}`
  }

  const btnBase = 'p-3 rounded-xl hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed transition-all'
  // Story backlog-admin-24 : sur l'aplat `--color-primary`, l'icône lit `--color-on-primary`. Les
  // autres crans de la rampe n'ont pas de variable « on » : ils gardent le blanc.
  const btnBlanc = `${btnBase} text-white`

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-gray-600">Partager sur…</span>
      <div className="flex items-center gap-2">
        {/* Email — EN TÊTE (§4ter, story 14-3) : c'est le canal réellement utilisé pour envoyer un
            lien naturaliste à un collègue ou à un élu, très loin devant les réseaux. Il était en
            dernier, et `PartageRapideTab` compensait par un « Envoyer par email » DUPLIQUÉ (mort
            avec son composant — AC10). Un seul bouton mail, bien placé. La couleur reste
            `primary-end` : c'est la rampe qui ordonne les teintes, pas la position. */}
        <button
          type="button"
          disabled={isDisabled}
          onClick={handleEmail}
          className={btnBlanc}
          style={{ backgroundColor: 'var(--color-primary-end)' }}
          title="Partager par email"
          aria-label="Partager par email"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect width="20" height="16" x="2" y="4" rx="2" />
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
          </svg>
        </button>

        {/* Twitter/X — couleur primary (début de rampe) */}
        <button
          type="button"
          disabled={isDisabled}
          onClick={() =>
            handleSocial(
              `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`,
              'twitter'
            )
          }
          className={`${btnBase} text-(--color-on-primary)`}
          style={{ backgroundColor: 'var(--color-primary)' }}
          title="Partager sur Twitter/X"
          aria-label="Partager sur Twitter/X"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.748l7.73-8.835L1.254 2.25H8.08l4.259 5.63L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z" />
          </svg>
        </button>

        {/* LinkedIn — couleur primary-light (milieu de rampe) */}
        <button
          type="button"
          disabled={isDisabled}
          onClick={() =>
            handleSocial(
              `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
              'linkedin'
            )
          }
          className={btnBlanc}
          style={{ backgroundColor: 'var(--color-primary-light)' }}
          title="Partager sur LinkedIn"
          aria-label="Partager sur LinkedIn"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
          </svg>
        </button>

        {/* Facebook — couleur entre primary-light et primary-end */}
        <button
          type="button"
          disabled={isDisabled}
          onClick={() =>
            handleSocial(
              `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
              'facebook'
            )
          }
          className={btnBlanc}
          style={{ backgroundColor: 'color-mix(in srgb, var(--color-primary-light) 50%, var(--color-primary-end))' }}
          title="Partager sur Facebook"
          aria-label="Partager sur Facebook"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
          </svg>
        </button>
      </div>
    </div>
  )
}
