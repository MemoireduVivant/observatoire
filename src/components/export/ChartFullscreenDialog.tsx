// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import FocusLock from 'react-focus-lock'
import { X } from 'lucide-react'
import { closeWatcherDisponible, useFermetureFeuille } from '@/hooks/useFermetureFeuille'
import type { StatDefinition } from '@/lib/statsRegistry'
import { ChartRenderProvider, type ChartRenderContextValue } from '@/contexts/ChartRenderContext'

/**
 * Story 28-2.3 (AC2/D1) — valeur de contexte CONSTANTE, déclarée hors du composant.
 *
 * Elle s'écrivait `value={{ mode: 'export-fullscreen' }}` en littéral dans le JSX : un objet
 * neuf à chaque rendu du dialogue, pour une valeur qui ne dépend de RIEN.
 *
 * ⚠️ **Ce que ce correctif fait gagner AUJOURD'HUI : rien, et il faut le lire.** Une première
 * rédaction affirmait ici que « l'enfant a une identité stable, `element` étant une PROP » —
 * c'est **faux aux trois sites d'appel réels**, relevé en revue adverse le 2026-09-05 :
 * `FicheCrossFilterBindingBase.tsx:489` reçoit un JSX reconstruit à chaque rendu par
 * `renderStat`, et `ZoneDashboards.tsx:356` un élément issu d'un `componentMap` littéral non
 * mémoïsé. Le sous-arbre se re-rend donc de toute façon, et le compte de rendus est le même
 * avant et après ce patch. ⛔ Ne pas réintroduire l'argument de performance : ce qui est livré
 * est un **contrat** pour le jour où un graphique sera mémoïsé (28-5.1), pas une optimisation.
 *
 * ⛔ Ce n'est PAS un `useMemo(() => ({ mode: 'export-fullscreen' }), [])`, malgré la symétrie
 * tentante avec la fiche : ce serait une constante déguisée en hook — elle paierait un hook,
 * ne survivrait pas au démontage/remontage du portail, et surtout elle INVITE le prochain à y
 * ajouter une dépendance. Une valeur qui ne dépend de rien se déclare hors du composant.
 */
// `freeze` parce que la valeur a changé de nature : elle était jetable (une par rendu), elle est
// désormais PARTAGÉE par toutes les instances du dialogue et pour la vie de la page. Un
// consommateur qui écrirait `ctx.mode = …` ne corrompait qu'un rendu ; il les corromprait toutes.
const CTX_FULLSCREEN: ChartRenderContextValue = Object.freeze({ mode: 'export-fullscreen' })

interface ChartFullscreenDialogProps {
  stat: StatDefinition
  element: React.ReactElement
  nomZone: string
  open: boolean
  onClose: () => void
}

export default function ChartFullscreenDialog({
  stat,
  element,
  nomZone,
  open,
  onClose,
}: ChartFullscreenDialogProps) {
  // backlog-smartphone-15 (D2) : là où `CloseWatcher` existe, le watcher ferme la visionneuse sur
  // Escape ET sur le retour d'Android ; l'écouteur ne reste qu'en repli (Safari).
  useFermetureFeuille(open, onClose)
  useEffect(() => {
    if (!open || closeWatcherDisponible()) return
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleEsc)
    return () => document.removeEventListener('keydown', handleEsc)
  }, [open, onClose])

  if (!open) return null

  // entete-feuille-exempt: visionneuse (un graphique agrandi, comme PhotoLightbox), pas une feuille ; si P5-1 la vise, c'est une story à part (backlog-smartphone-2, F7, confirmé le 2026-10-07)
  // R7 AC5 : FocusLock pour piéger le focus dans la modale (Tab cyclique).
  // returnFocus rend le focus à l'élément déclencheur après fermeture.
  return createPortal(
    <FocusLock returnFocus>
    <div
      className="fixed inset-0 z-9999 flex flex-col pt-[env(safe-area-inset-top)]"
      role="dialog"
      aria-modal="true"
      aria-label={`${stat.title} — ${nomZone}`}
    >
      {/* Backdrop */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- fond de modale : au clavier, Échap (écouteur keydown ci-dessus) et le bouton « Fermer » ferment */}
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />

      {/* Contenu */}
      <div
        className="relative w-full h-full flex flex-col"
        style={{ background: 'var(--color-bg, #f3f4f6)' }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-6 py-4 border-b border-white/10 shrink-0"
          style={{ background: 'linear-gradient(135deg, var(--color-accent), var(--color-primary))' }}
        >
          <h2 className="text-lg font-bold text-white truncate">
            {stat.title} — {nomZone}
          </h2>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/20 transition-colors text-white/80 hover:text-white"
            title="Fermer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Zone graphique */}
        <div className="flex-1 p-6 overflow-auto">
          <ChartRenderProvider value={CTX_FULLSCREEN}>
            <div className="w-full h-full">
              {element}
            </div>
          </ChartRenderProvider>
        </div>
      </div>
    </div>
    </FocusLock>,
    document.body
  )
}
