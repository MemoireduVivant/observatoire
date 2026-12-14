// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les layouts du gate et de la preuve de position de la story `backlog-sommaire-12` (AC18, AC20) :
 * des sections avec description, les pilules permises, la position du bouton réglable. Bâtis sur les
 * sections de la fixture commune de la 11a (`layoutSections.ts`), jamais à côté d'elle.
 */
import { CLEAN_PREVIEW_PAYLOAD } from '../../helpers/mock-api'
import { SECTION_TEMPS, SECTION_VIVANT } from './layoutSections'

export type PositionBouton = 'gauche' | 'centre' | 'droite'

export const DESCRIPTION_VIVANT = 'Les groupes observés, les espèces les plus vues et leur statut sur les listes rouges.'

function presentation(position: PositionBouton) {
  return { sommaire: { description: true, pilules: true, position_bouton: position } }
}

/** Deux sections sur chaque monde, la première décrite, pilules permises. */
export function layoutSommaireSeul(position: PositionBouton = 'centre') {
  return {
    version: 1,
    mondes: {
      territoire: {
        blocs: [
          { type: 'stat', cle: 'kpiCards' },
          {
            ...SECTION_VIVANT,
            description: DESCRIPTION_VIVANT,
            type: 'section',
            blocs: [{ type: 'stat', cle: 'groupes' }, { type: 'stat', cle: 'topEspeces' }, { type: 'stat', cle: 'listesRouges' }],
          },
          { ...SECTION_TEMPS, type: 'section', blocs: [{ type: 'stat', cle: 'phenologie' }, { type: 'stat', cle: 'observationsAnnuelles' }] },
        ],
        presentation: presentation(position),
      },
      espece: {
        blocs: [
          { type: 'stat', cle: 'fiche.kpi' },
          {
            type: 'section',
            id: 'sec-fiche0vie',
            titre: 'Pour faire connaissance',
            description: 'Ce que disent les encyclopédies, et quelques images.',
            blocs: [{ type: 'stat', cle: 'fiche.apropos' }, { type: 'stat', cle: 'fiche.galeriePhotos' }],
          },
          {
            type: 'section',
            id: 'sec-fiche0ann',
            titre: 'Le cycle de l’année',
            description: 'Quand on l’observe, mois par mois et année après année.',
            blocs: [{ type: 'stat', cle: 'phenologie' }, { type: 'stat', cle: 'observationsAnnuelles' }],
          },
          {
            type: 'section',
            id: 'sec-fiche0esp',
            titre: 'Ce qui compose ce groupe',
            blocs: [{ type: 'stat', cle: 'fiche.especes' }, { type: 'stat', cle: 'groupes' }, { type: 'stat', cle: 'listesRouges' }],
          },
        ],
        presentation: presentation(position),
      },
    },
  } as const
}

/** Une seule section par monde : le sommaire à une entrée, le chipset à plat (AC3). */
export function layoutUneSection() {
  return {
    version: 1,
    mondes: {
      territoire: {
        blocs: [
          { type: 'stat', cle: 'kpiCards' },
          { ...SECTION_VIVANT, description: DESCRIPTION_VIVANT, type: 'section', blocs: [{ type: 'stat', cle: 'groupes' }, { type: 'stat', cle: 'topEspeces' }] },
        ],
        presentation: presentation('centre'),
      },
    },
  } as const
}

/** `?preview=` = la configuration propre des specs preview, plus ce layout. */
export function avecLayout(path: string, layout: unknown): string {
  const charge = { ...CLEAN_PREVIEW_PAYLOAD, layout_config: layout }
  const preview = Buffer.from(encodeURIComponent(JSON.stringify(charge)), 'binary').toString('base64')
  const sep = path.includes('?') ? '&' : '?'
  return `${path}${sep}preview=${encodeURIComponent(preview)}`
}
