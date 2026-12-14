// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les libellés des groupes affichés en mode page (story `backlog-sommaire-13a-titres-dans-la-page-rendu`,
 * AC10, AC12, R13-9) : titre visible ou masqué, nom de la rangée de pilules, nom du bouton « Tout
 * effacer ». Calculés sur les groupes AFFICHÉS, après le filtre de disponibilité (étape 4 du noyau) :
 * un groupe sans titre est nommé par la section qui le suit À L'ÉCRAN, jamais par une section retirée.
 *
 * Module pur : ni React, ni store. Vocabulaire visiteur « statistique », jamais « graphique ».
 *
 * ⛔ **Noms distincts sur toute la page.** Une section a un titre unique dans son monde (story 4) ;
 * deux groupes sans titre peuvent tomber sur le même nom (une suite de racine en fin de layout, puis
 * `racine:fin`) : le second reçoit un rang (« 2 »), sinon un lecteur d'écran entendrait deux fois le
 * même bouton.
 */
import type { BlocSection } from '@/lib/layoutConfig'

export interface LibellesGroupe {
  /** Le titre visible (`h2`) d'une section ; `null` pour un groupe sans titre. */
  readonly titre: string | null
  /** Le `h2` masqué d'un groupe sans titre qui suit une section ; `null` sinon. */
  readonly titreMasque: string | null
  /** Le nom de la rangée de pilules (`role="group"`), avant le compte des statistiques affichées. */
  readonly nomRangee: string
  /** Le nom accessible du bouton « Tout effacer » : il commence par son texte visible (WCAG 2.5.3). */
  readonly nomToutEffacer: string
}

export const TITRE_AUTRES_STATISTIQUES = 'Autres statistiques'

/**
 * Le nom accessible de « Tout effacer » d'une section titrée : celui de la page, et celui du nœud de
 * l'arbre du bandeau latéral (correctif D-S37 de `backlog-bandeau-5`), jamais deux écritures.
 */
export function nomToutEffacerSection(titre: string): string {
  return `Tout effacer les statistiques de la section ${titre}`
}

interface GroupeNomme {
  readonly id: string
  readonly section: Pick<BlocSection, 'titre'> | null
}

/** Les libellés de chaque groupe, dans l'ordre reçu. */
export function libellesDesGroupes(groupes: readonly GroupeNomme[]): LibellesGroupe[] {
  const libelles = groupes.map((g, i): LibellesGroupe => {
    if (g.section !== null) {
      const t = g.section.titre
      return {
        titre: t,
        titreMasque: null,
        nomRangee: `Statistiques de la section ${t}`,
        nomToutEffacer: nomToutEffacerSection(t),
      }
    }
    const suivante = groupes.slice(i + 1).find((s) => s.section !== null)?.section?.titre
    const position = suivante === undefined ? 'en fin de page' : `avant la section ${suivante}`
    const apresUneSection = groupes.slice(0, i).some((s) => s.section !== null)
    return {
      titre: null,
      titreMasque: apresUneSection ? TITRE_AUTRES_STATISTIQUES : null,
      nomRangee: `${TITRE_AUTRES_STATISTIQUES}, ${position}`,
      nomToutEffacer: `Tout effacer les autres statistiques, ${position}`,
    }
  })

  // Collision de deux groupes sans titre : le second et les suivants prennent un rang.
  const vus = new Map<string, number>()
  return libelles.map((l) => {
    const n = (vus.get(l.nomRangee) ?? 0) + 1
    vus.set(l.nomRangee, n)
    return n === 1 ? l : { ...l, nomRangee: `${l.nomRangee}, ${n}`, nomToutEffacer: `${l.nomToutEffacer}, ${n}` }
  })
}
