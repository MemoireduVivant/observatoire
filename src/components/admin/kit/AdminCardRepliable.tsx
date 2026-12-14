// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { STYLE_ICONE } from './teintes'

/** La marque d'une carte repliée qui porte une modification non enregistrée. */
export const MARQUE_CARTE_MODIFIEE = 'Modifiée, non enregistrée'

interface AdminCardRepliableProps {
  titre: string
  /** L'icône DÉJÀ rendue : un composant (fonction) ne franchit pas la frontière serveur-client. */
  icone: ReactNode
  /** « Modifié le » et l'aide, rendus par `AdminCard`. */
  entete: ReactNode
  modifiee: boolean
  children: ReactNode
}

/**
 * Story backlog-admin-14b (AC14) : la variante repliable d'`AdminCard`, seule partie cliente de la
 * carte. ⚠️ `AdminCard` reste sans `'use client'` : une page serveur (Sécurité, l'accueil de
 * l'admin) lui passe `icone={Shield}`, une fonction, qu'un composant client refuserait en prop.
 *
 * Le titre est un bouton (`aria-expanded`, `aria-controls`) dans le `h2`, patron « disclosure » de
 * l'APG. Le contenu replié reste monté (`hidden`) : un réglage en cours de saisie n'est pas perdu.
 */
export function AdminCardRepliable({ titre, icone, entete, modifiee, children }: AdminCardRepliableProps) {
  const [ouverte, setOuverte] = useState(true)
  const idContenu = useId()
  return (
    <div className="modern-card p-6 space-y-4">
      <div>
        <h2 className="text-base text-gradient">
          <button
            type="button"
            aria-expanded={ouverte}
            aria-controls={idContenu}
            onClick={() => setOuverte((o) => !o)}
            className="flex w-full items-center gap-1.5 text-left rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--admin-text)"
          >
            {icone}
            {titre}
            {!ouverte && modifiee && (
              <>
                {/* L'espace sépare le titre de la marque dans le nom lu du bouton ; la marque
                    sort du dégradé du titre et garde sa propre encre. */}{' '}
                <span className="ml-2 text-xs font-medium text-(--admin-warning) [-webkit-text-fill-color:currentColor]">
                  {MARQUE_CARTE_MODIFIEE}
                </span>
              </>
            )}
            <ChevronDown
              size={18}
              aria-hidden="true"
              className={`ml-auto shrink-0 transition-transform ${ouverte ? 'rotate-180' : ''}`}
              style={STYLE_ICONE}
            />
          </button>
        </h2>
        {entete}
      </div>
      <div id={idContenu} hidden={!ouverte} className="space-y-4">
        {children}
      </div>
    </div>
  )
}
