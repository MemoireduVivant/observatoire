// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fixture de la capture du 2026-10-12 (story `backlog-vue-tableau-4`, AC1) : l'état 2 du
 * relevé (Liste rouge CR + groupe « Chordés »), réduit à quelques taxons. Sous « Chordés », quatre
 * sous-groupes (Oiseaux, Mammifères, Poissons, Amphibiens) ; hors « Chordés », un insecte ; une
 * sous-espèce repliée sur son espèce (INV-004), un genre (pas une espèce), une espèce non menacée
 * et une observation d'un taxon absent du catalogue (écartée comme dans le graphique, D-VT12).
 */
import type { SpeciesData } from '@/utils/dataJoiner'
import type { SyntheseInsee } from '@/types'
import { commune, filtres, obs } from './fixturesTerritoire'

interface Taxon {
  nomValide: string
  nomVern: string
  groupe: string
  group2: string
  classe: string
  ordre: string
  famille: string
  lr: string
}

function taxon(cdRef: string, t: Taxon): [string, SpeciesData] {
  return [
    cdRef,
    {
      cdRef,
      nomValide: t.nomValide,
      nomComplet: t.nomValide,
      nomVern: t.nomVern,
      groupe: t.groupe,
      group2: t.group2,
      regne: 'Animalia',
      phylum: t.groupe === 'Chordés' ? 'Chordata' : 'Arthropoda',
      classe: t.classe,
      ordre: t.ordre,
      famille: t.famille,
      listeRouge: { 'Code Statut': t.lr, 'Label Statut': t.lr } as SpeciesData['listeRouge'],
      lrParListe: {},
      statuts: [],
      patrimoniale: false,
      observations: [],
    },
  ]
}

const OISEAU = { groupe: 'Chordés', group2: 'Oiseaux', classe: 'Aves' }

export const CATALOGUE_CAPTURE = new Map<string, SpeciesData>([
  taxon('3311', { ...OISEAU, nomValide: 'Numenius arquata', nomVern: 'Courlis cendré', ordre: 'Charadriiformes', famille: 'Scolopacidae', lr: 'CR' }),
  taxon('3312', { ...OISEAU, nomValide: 'Numenius arquata arquata', nomVern: 'Courlis cendré', ordre: 'Charadriiformes', famille: 'Scolopacidae', lr: 'CR' }),
  taxon('3300', { ...OISEAU, nomValide: 'Numenius', nomVern: '', ordre: 'Charadriiformes', famille: 'Scolopacidae', lr: 'CR' }),
  taxon('3120', { ...OISEAU, nomValide: 'Vanellus vanellus', nomVern: 'Vanneau huppé', ordre: 'Charadriiformes', famille: 'Charadriidae', lr: 'CR' }),
  taxon('4659', { ...OISEAU, nomValide: 'Emberiza schoeniclus', nomVern: 'Bruant des roseaux', ordre: 'Passeriformes', famille: 'Emberizidae', lr: 'LC' }),
  taxon('60636', { groupe: 'Chordés', group2: 'Mammifères', classe: 'Mammalia', nomValide: 'Mustela lutreola', nomVern: "Vison d'Europe", ordre: 'Carnivora', famille: 'Mustelidae', lr: 'CR' }),
  taxon('69772', { groupe: 'Chordés', group2: 'Poissons', classe: 'Actinopterygii', nomValide: 'Anguilla anguilla', nomVern: 'Anguille européenne', ordre: 'Anguilliformes', famille: 'Anguillidae', lr: 'CR' }),
  taxon('67361', { groupe: 'Chordés', group2: 'Poissons', classe: 'Actinopterygii', nomValide: 'Alosa alosa', nomVern: 'Grande alose', ordre: 'Clupeiformes', famille: 'Alosidae', lr: 'CR' }),
  taxon('212', { groupe: 'Chordés', group2: 'Amphibiens', classe: 'Amphibia', nomValide: 'Pelobates fuscus', nomVern: 'Pélobate brun', ordre: 'Anura', famille: 'Pelobatidae', lr: 'CR' }),
  taxon('65080', { groupe: 'Arthropodes', group2: 'Insectes', classe: 'Insecta', nomValide: 'Coenagrion mercuriale', nomVern: 'Agrion de Mercure', ordre: 'Odonata', famille: 'Coenagrionidae', lr: 'CR' }),
])

export const OBSERVATIONS_CAPTURE: SyntheseInsee[] = [
  obs('3311', 40, '3311'),
  obs('3312', 6, '3311'),
  obs('3300', 3, null),
  obs('3120', 25, '3120'),
  obs('4659', 90, '4659'),
  obs('60636', 2, '60636'),
  obs('69772', 12, '69772'),
  obs('67361', 4, '67361'),
  obs('212', 1, '212'),
  obs('65080', 8, '65080'),
  obs('99999', 500, '99999'),
]

export const COMMUNE_CAPTURE = commune(OBSERVATIONS_CAPTURE)

/** État 2 du relevé : Liste rouge CR et groupe « Chordés ». */
export const FILTRES_CAPTURE = filtres({ selectedRedListCategory: 'CR', selectedGroupe: 'Chordés' })
