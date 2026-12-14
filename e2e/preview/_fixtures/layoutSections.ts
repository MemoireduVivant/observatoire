// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La FIXTURE COMMUNE d'un layout à sections (story `backlog-sommaire-11a`, AC11, R11-12), réutilisée
 * par les stories 11b, 12, 13a et 13b.
 *
 * Le serveur de la suite principale tourne sans base, donc sans layout : il ne montre jamais de
 * sommaire. Ici, sur le serveur en bac à sable de `e2e/preview/`, `?preview=` pose un
 * `layout_config` à deux sections sur le monde `territoire`. Les clés sont des stats visibles par
 * défaut, pour que chaque section ait au moins une ancre sans geste du visiteur.
 *
 * ⚠️ Les `id` ont la forme réelle (`sec-…`, `FORME_ID_SECTION`) : c'est elle que les ancres
 * `data-section` portent. Les stats absentes du layout sont rangées à la racine, en fin, par la
 * réconciliation du résolveur.
 */
import { CLEAN_PREVIEW_PAYLOAD } from '../../helpers/mock-api'

export const SECTION_VIVANT = { id: 'sec-vivant01', titre: 'Ce qui vit ici' } as const
export const SECTION_TEMPS = { id: 'sec-temps001', titre: 'Au fil de l’année' } as const

export const LAYOUT_SECTIONS_E2E = {
  version: 1,
  mondes: {
    territoire: {
      blocs: [
        { type: 'stat', cle: 'kpiCards' },
        { ...SECTION_VIVANT, type: 'section', blocs: [{ type: 'stat', cle: 'groupes' }, { type: 'stat', cle: 'topEspeces' }, { type: 'stat', cle: 'listesRouges' }] },
        { ...SECTION_TEMPS, type: 'section', blocs: [{ type: 'stat', cle: 'phenologie' }, { type: 'stat', cle: 'observationsAnnuelles' }] },
      ],
    },
  },
} as const

/**
 * Story `backlog-sommaire-13a` : la même fixture, titres dans la page (`presentation.titres: 'page'`).
 * `titreLong` remplace le titre de la première section par un titre de 120 caractères (borne de la
 * story 4), pour la scène du passage à la ligne à 390 px.
 */
export const TITRE_LONG_120 = 'Les espèces observées sur ce territoire, des plus communes aux plus rares, et ce que leur présence dit des prairies'.padEnd(120, '.')

export function layoutSectionsEnPage(opts: { titreLong?: boolean } = {}) {
  const [kpi, vivant, temps] = LAYOUT_SECTIONS_E2E.mondes.territoire.blocs
  return {
    version: 1,
    mondes: {
      territoire: {
        blocs: [kpi, opts.titreLong ? { ...vivant, titre: TITRE_LONG_120 } : vivant, temps],
        presentation: { titres: 'page' },
      },
    },
  } as const
}

/** `?preview=` = la configuration propre des specs preview, plus ce layout. Format historique (base64 de l'URI). */
export function avecLayoutSections(path: string, layout: unknown = LAYOUT_SECTIONS_E2E): string {
  const charge = { ...CLEAN_PREVIEW_PAYLOAD, layout_config: layout }
  const preview = Buffer.from(encodeURIComponent(JSON.stringify(charge)), 'binary').toString('base64')
  const sep = path.includes('?') ? '&' : '?'
  return `${path}${sep}preview=${encodeURIComponent(preview)}`
}

/**
 * Story `backlog-sommaire-13b` : la fixture des cas limites, titres dans la page. Une troisième
 * section, « Où observer », ne contient que la carte des observations, éteinte par défaut au
 * registre : à la première visite, elle est le cas 3 (titre, pilule, « Aucune statistique
 * affichée »). La liste des espèces rejoint « Au fil de l'année », pour la voir dans son groupe.
 */
export const SECTION_CARTE = { id: 'sec-carte001', titre: 'Où observer' } as const

export function layoutSectionsCasLimites() {
  const [kpi, vivant, temps] = LAYOUT_SECTIONS_E2E.mondes.territoire.blocs
  return {
    version: 1,
    mondes: {
      territoire: {
        blocs: [
          kpi,
          vivant,
          { ...temps, blocs: [...temps.blocs, { type: 'stat', cle: 'listeEspeces' }] },
          { ...SECTION_CARTE, type: 'section', blocs: [{ type: 'stat', cle: 'cartePointages' }] },
        ],
        presentation: { titres: 'page' },
      },
    },
  } as const
}
