// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { ReactNode } from 'react'
import { cheminDePage, iconeDePage, type HrefAdmin } from '../adminNav'
import { STYLE_ICONE, TEINTE_SECONDAIRE } from './teintes'

export interface EnTeteAdminProps {
  titre: string
  /** Chemin de la page au registre de navigation : icône du h1 et fil d'Ariane en dérivent. */
  href: HrefAdmin
  /** Ce qui suit le h1 dans l'en-tête : phrase de description, date de modification. */
  children?: ReactNode
}

/**
 * En-tête d'une page de l'admin : le fil d'Ariane « Groupe › Page », puis le h1 avec l'icône de
 * son entrée de menu (story backlog-admin-14a, AC1 et AC2).
 *
 * `AdminPage` le rend pour les pages migrées au kit ; les pages qui ne le sont pas encore (13a,
 * 13b, 13c) le rendent seul, à la place de leur h1, pour que le menu, le fil d'Ariane et le h1
 * lisent la même source dès aujourd'hui.
 *
 * Le fil n'apparaît que pour une page rangée dans un groupe : l'Accueil, et le groupe Sécurité qui
 * ne porte qu'une page du même nom, n'ont rien à y écrire que le h1 ne dise déjà.
 */
export function EnTeteAdmin({ titre, href, children }: EnTeteAdminProps) {
  const Icone = iconeDePage(href)
  const chemin = cheminDePage(href) ?? []
  return (
    <div>
      {chemin.length > 1 && (
        <nav aria-label="Fil d’Ariane" className="mb-1">
          <ol className={`flex flex-wrap items-center gap-1 text-xs ${TEINTE_SECONDAIRE}`}>
            {chemin.map((etape, i) => (
              <li key={etape} className="flex items-center gap-1" aria-current={i === chemin.length - 1 ? 'page' : undefined}>
                {i > 0 && <span aria-hidden="true">›</span>}
                {etape}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <h1 className="text-2xl text-gradient flex items-center gap-2">
        <Icone size={26} className="shrink-0" style={STYLE_ICONE} />
        {titre}
      </h1>
      {children}
    </div>
  )
}
