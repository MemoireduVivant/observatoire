// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { CircleCheck, TriangleAlert } from 'lucide-react'
import {
  SEUIL_COMPOSANT,
  SEUIL_LISIBILITE,
  SURFACE_PAR_DEFAUT,
  formaterRatio,
  mesurerLisibilite,
} from '@/lib/themeResolve'

/** Ce que la couleur peint : du texte (4,5:1), ou un composant d'interface ou une icône (3:1). */
export type RoleLisibilite = 'texte' | 'composant'

export const SEUIL_PAR_ROLE: Readonly<Record<RoleLisibilite, number>> = {
  texte: SEUIL_LISIBILITE,
  composant: SEUIL_COMPOSANT,
}

/** Sous le seuil, pour l'accent et le primaire : l'admin lit leurs encres (story 08). */
export const MENTION_ENCRE = 'L’administration utilisera une teinte plus foncée.'

export interface BadgeLisibiliteProps {
  /** Cité par le champ de la couleur dans son `aria-describedby`. */
  id: string
  couleur: string
  role: RoleLisibilite
  /** La couleur a une encre dans l'admin (accent, primaire) : la dire sous le seuil. */
  mentionEncre?: boolean
  /**
   * Fond de la mesure (story backlog-admin-34) : celui sur lequel la couleur se lit. Défaut : le
   * fond des cards de l'admin ; `SURFACE_SITE_PUBLIC` pour un texte qui ne vit que sur le site ;
   * `pireSurfaceSommaire(…)` pour les couleurs du sommaire (story backlog-sommaire-3b).
   */
  fond?: string
  /**
   * Libellé sous le seuil, propre au fond (story backlog-admin-29 : « Peu lisible sur la couleur
   * d’accentuation »). Défaut : « Peu lisible sur fond clair ».
   */
  libelleEchec?: string
  /** Phrase qui suit le ratio sous le seuil (story backlog-admin-29) : ce que l'admin peut faire. */
  conseil?: string
}

/**
 * Lisibilité d'une couleur de la page Couleurs (story backlog-admin-21), mesurée en direct sur le
 * fond des cards de l'admin (`SURFACE_PAR_DEFAUT`, #f7f7f6), ou sur le fond que nomme `fond` : le
 * fond du site public (texte secondaire), la pire surface du panneau (couleurs du sommaire, plus
 * sévère que les cards : l'accent par défaut y fait 3:1 contre 4,3:1 depuis le cumul des pilules de la story backlog-sommaire-12).
 *
 * Avertit, ne bloque jamais (décision S4-3) : aucun verdict ne touche à l'enregistrement. Même
 * mesure que le contrôle des statistiques non affichées (story 20) : `mesurerLisibilite`, donc
 * `contrastRatio`, la seule implémentation du ratio.
 *
 * Jamais annoncé (ni `aria-live`, ni `role="status"`) : un sélecteur glissé l'annoncerait à chaque
 * pas. Le champ le cite dans son `aria-describedby`, le lecteur d'écran le lit au focus.
 */
export function BadgeLisibilite({
  id,
  couleur,
  role,
  mentionEncre = false,
  fond = SURFACE_PAR_DEFAUT,
  libelleEchec = 'Peu lisible sur fond clair',
  conseil,
}: BadgeLisibiliteProps) {
  // Valeur stockée hors format (seed SQL : `red`, `#rrggbbaa`) : se taire plutôt que dire « Lisible » d'un noir présumé.
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(couleur)) return null
  const { ratio, lisible } = mesurerLisibilite(couleur, fond, SEUIL_PAR_ROLE[role])
  const Icone = lisible ? CircleCheck : TriangleAlert
  return (
    <p
      id={id}
      data-testid="badge-lisibilite"
      data-lisible={lisible}
      className={`flex items-start gap-1.5 text-xs ${lisible ? 'text-(--admin-success)' : 'text-(--admin-warning)'}`}
    >
      <Icone size={14} className="shrink-0 mt-px" aria-hidden="true" />
      <span>
        {lisible ? 'Lisible' : libelleEchec} · {formaterRatio(ratio)}
        {!lisible && conseil && `. ${conseil}`}
        {!lisible && mentionEncre && ` ${MENTION_ENCRE}`}
      </span>
    </p>
  )
}
