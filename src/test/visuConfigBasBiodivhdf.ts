// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La `visu_config` réelle de l'instance de démonstration `bas-biodivhdf`, base de la démo du
 * sommaire (story `backlog-sommaire-10-bascule-lecteurs-fiches`, AC3).
 *
 * Relevée le **2026-10-18** par `GET https://bas-biodivhdf.memoireduvivant.com/api/admin/config/`
 * (route ouverte sans authentification en bac à sable, BAS-3), en lecture seule. L'instance n'avait
 * alors aucune ligne `layout_config` : c'est la dérivation historique qui sert ses fiches.
 *
 * Seule `visu_config` est recopiée, et rien d'autre (même règle que `configMesureeBas9.ts`) : ni
 * image, ni contenu éditorial du tenant. Les clés sont celles de la base, à l'octet près.
 */
import type { AdminVisuConfigHistorique } from '@/test/ordreHistorique'

export const VISU_CONFIG_BAS_BIODIVHDF_2026_10_18: AdminVisuConfigHistorique = Object.freeze<AdminVisuConfigHistorique>({
  order: {
    fiche: [
      'fiche.positionTaxo',
      'fiche.apropos',
      'fiche.galeriePhotos',
      'fiche.repartitionMonde',
      'fiche.kpi',
      'fiche.statutsDetail',
      'fiche.repartitionLr',
      'fiche.capsule',
      'fiche.especes',
      'phenologie',
      'radialBarPheno',
      'fiche.accumulationObs',
      'observationsAnnuelles',
      'richesseAnnuelle',
      'calendarObs',
      'heatmapGroupe',
      'fiche.map',
      'sunburstTaxo',
      'treemapTaxo',
      'listesRouges',
      'statutsReglementaires',
      'waffleStatuts',
      'sankeyGroupesStatuts',
      'bumpStatutsLR',
      'bumpFamilles',
      'areaBumpFamilles',
      'groupes',
      'effortRichesse',
      'decouvertesAnnuelles',
      'funnelFraicheur',
      'topEspeces',
      'evolutionGroupes',
      'scatterRichesse',
      'radarComparaison',
      'pieGroupes',
      'swarmplotEspeces',
      'chordStatuts',
    ],
  },
  hidden: {
    'fiche.capsule': true,
    radarComparaison: true,
  },
  min_rang: {
    groupes: 'classe',
    pieGroupes: 'classe',
    chordStatuts: 'classe',
    evolutionGroupes: 'classe',
    swarmplotEspeces: 'classe',
  },
  visible_by_default: {
    groupes: 'taxon',
    pieGroupes: 'taxon',
    topEspeces: 'taxon',
    calendarObs: 'both',
    bumpFamilles: 'taxon',
    chordStatuts: 'taxon',
    'fiche.apropos': 'espece',
    effortRichesse: 'taxon',
    radialBarPheno: 'both',
    funnelFraicheur: 'taxon',
    scatterRichesse: 'taxon',
    areaBumpFamilles: 'taxon',
    evolutionGroupes: 'taxon',
    swarmplotEspeces: 'taxon',
    'fiche.positionTaxo': 'espece',
    'fiche.galeriePhotos': 'espece',
    decouvertesAnnuelles: 'taxon',
    'fiche.accumulationObs': 'both',
    observationsAnnuelles: 'both',
    'fiche.repartitionMonde': 'espece',
  },
})
