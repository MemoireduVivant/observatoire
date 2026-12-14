// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { ReactNode } from 'react'
import type { HrefAdmin } from '../adminNav'
import { EnTeteAdmin } from './EnTeteAdmin'
import { TEINTE_SECONDAIRE } from './teintes'

export interface AdminPageProps {
  titre: string
  /** Phrase qui ouvre la page. Pour une page qui touche le site public : « Ce que vos visiteurs voient : … ». */
  description: ReactNode
  /** Chemin de la page au registre de navigation : l'icône du h1 est celle du menu. */
  href: HrefAdmin
  children: ReactNode
}

/**
 * Page de l'admin : le fil d'Ariane, un seul h1 avec l'icône de son entrée de menu (`EnTeteAdmin`),
 * puis la phrase de description, puis les cartes. Une seule largeur, `max-w-5xl`, et aucune prop de largeur ni de grille.
 *
 * Règle de grille (S3-D4, détail et exemples dans docs/admin/kit-ui.md) :
 *
 * 1. Un seul conteneur `max-w-5xl`, une colonne de cartes pleine largeur, aucune grille entre
 *    cartes. Exemple : Identité empile Logo, Favicon et SEO l'une sous l'autre, au lieu de deux
 *    colonnes de cartes.
 * 2. Deux colonnes seulement DANS une carte, par `ToggleList`, à partir de `lg`, quand elle
 *    compte au moins 6 interrupteurs à libellé court (`SEUIL_LIBELLE_COURT`). Exemple : 8
 *    interrupteurs d'un ou deux mots passent sur deux colonnes en écran large ; un seul libellé
 *    de plus de 40 caractères les garde sur une colonne.
 * 3. Une liste triable reste toujours sur une colonne. Exemple : les types de territoire, qu'on
 *    réordonne par glisser-déposer.
 * 4. Une carte à un seul interrupteur est fusionnée dans sa voisine du même sujet. Exemple :
 *    l'interrupteur qui borne la navigation vit dans la carte « Contraintes de navigation » de
 *    la page Carte, pas dans une carte à lui.
 * 5. Test : aucune grille au niveau de la page. Le cliquet `adminUiCliquet.test.ts` compte les
 *    `xl:grid-cols-2` restants et ne les laisse que baisser.
 */
export function AdminPage({ titre, description, href, children }: AdminPageProps) {
  return (
    <div className="max-w-5xl space-y-6">
      <EnTeteAdmin titre={titre} href={href}>
        <p className={`text-xs ${TEINTE_SECONDAIRE} mt-1`}>{description}</p>
      </EnTeteAdmin>
      {children}
    </div>
  )
}
