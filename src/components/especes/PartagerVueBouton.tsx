// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story `backlog-especes-partage-vue-filtree` (D8, T3) : **le geste « Partager cette vue » de
 * `/especes`.** Même geste que le bouton Partager de la fiche (`FicheActionsBar`) : feuille de
 * partage native (`navigator.share`) quand elle existe, copie dans le presse-papiers sinon.
 *
 * ⛔ **Pas la modale Partager** : `share_config` ne connaît que les surfaces `territoire | fiche`
 * (INV-002), et ses onglets (PDF, Données) n'ont pas de sens ici.
 *
 * ⚠️ **Le lien est calculé AU CLIC** (`lireLien`, AC24), jamais figé au rendu : la page le construit
 * depuis `useAppStore.getState()` et la ref de racine. Ce composant ne lit pas le store.
 *
 * ⚠️ **Sa propre région `role="status"`, montée en PERMANENCE.** Le `Toaster` global n'a ni
 * `role="status"` ni `aria-live` : son toast n'est probablement pas annoncé. Et une région insérée
 * avec son contenu n'est jamais annoncée : elle doit exister, vide, avant le clic.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Share2 } from 'lucide-react'
import { useNotify } from '@/hooks/useNotify'
import { track } from '@/lib/analytics/track'
import type { ShareClickTarget } from '@/lib/analytics/shareTargets'
import { CIBLE_TACTILE_ETENDUE } from '@/lib/responsive/touchTargets'

export const ANNONCE_LIEN_COPIE = 'Lien copié'

export interface PartagerVueBoutonProps {
  /** Rend le lien de la vue COURANTE. Appelé au clic, jamais au rendu. */
  lireLien: () => string
  /** `large` : icône + libellé (famille visuelle de « Filtres ») ; `etroit` : icône seule. */
  variant: 'large' | 'etroit'
}

/** L'utilisateur a refermé la feuille de partage : ce n'est pas un échec. */
const estAnnulation = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError'

export default function PartagerVueBouton({ lireLien, variant }: PartagerVueBoutonProps) {
  const notify = useNotify()
  const [annonce, setAnnonce] = useState('')
  const minuteurRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (minuteurRef.current !== null) clearTimeout(minuteurRef.current)
  }, [])

  /**
   * ⚠️ `navigator.clipboard` est `undefined` hors contexte sécurisé : l'accès LÈVE
   * SYNCHRONEMENT, avant qu'aucune promesse n'existe, donc un `.catch()` chaîné ne l'attrape pas.
   * Le `try` englobe l'accès (patron `writeClipboard` de `PartagerTab`).
   */
  const copier = useCallback(
    async (url: string): Promise<boolean> => {
      try {
        await navigator.clipboard.writeText(url)
        return true
      } catch {
        notify({ type: 'error', message: 'Impossible de copier dans le presse-papiers' })
        return false
      }
    },
    [notify]
  )

  /**
   * Annonce « Lien copié » dans la région permanente. Vidée d'abord puis remplie au tour suivant :
   * deux copies de suite écriraient sinon le même texte, et un texte inchangé n'est pas relu.
   */
  const annoncer = useCallback(() => {
    setAnnonce('')
    if (minuteurRef.current !== null) clearTimeout(minuteurRef.current)
    minuteurRef.current = setTimeout(() => {
      minuteurRef.current = null
      setAnnonce(ANNONCE_LIEN_COPIE)
    }, 50)
  }, [])

  const handleClick = useCallback(async () => {
    const url = lireLien()
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: document.title, url })
        // ⚠️ APRÈS la résolution seulement : compter un partage annulé mentirait au tenant.
        // 🔴 Le mot de la liste fermée, JAMAIS l'URL (INV-006 : elle porte des noms choisis).
        track('share_click', { target: 'vue_especes' satisfies ShareClickTarget })
        return
      } catch (e) {
        if (estAnnulation(e)) return
        // Feuille indisponible (autre erreur que l'annulation) : on se rabat sur la copie
        // plutôt que d'échouer en silence.
      }
    }
    if (!(await copier(url))) return
    notify({ type: 'success', message: 'Lien copié dans le presse-papiers' })
    annoncer()
    track('share_click', { target: 'vue_especes' satisfies ShareClickTarget })
  }, [lireLien, copier, notify, annoncer])

  const commun =
    'shrink-0 rounded focus-visible:outline-2 focus-visible:outline-offset-1 inline-flex items-center justify-center'
  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="Partager cette vue"
        title="Partager cette vue"
        data-testid={`partager-vue-${variant}`}
        className={
          variant === 'large'
            ? `${commun} gap-1.5 text-sm font-medium px-1 ${CIBLE_TACTILE_ETENDUE}`
            : `${commun} w-9 h-9 rounded-full hover:bg-black/5 ${CIBLE_TACTILE_ETENDUE}`
        }
      >
        <Share2 size={variant === 'large' ? 16 : 18} strokeWidth={2.5} color="var(--color-accent-ink-site)" aria-hidden="true" />
        {variant === 'large' && <span className="text-gradient whitespace-nowrap">Partager</span>}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {annonce}
      </span>
    </>
  )
}
