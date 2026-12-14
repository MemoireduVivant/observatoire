// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-31-graphiques-masques-par-les-donnees` (AC1) : la table des conditions
 * de données, unique source des gates de dégénérescence de la fiche taxon et de leur phrase admin.
 */
import { describe, it, expect } from 'vitest'
import {
  CONDITIONS_DONNEES,
  clesRetireesParLesDonnees,
  clesRetireesSurCubesConnus,
} from '../conditionsDonnees'
import {
  ficheComposeStatsOrder,
  ficheRenderableDefaultOrder,
  type FicheGateCube,
} from '@/lib/visu/ficheVisibility'
import { FICHE_PROMOTED_KEYS, FICHE_VISU_REGISTRY } from '@/lib/fiches/registry'
import * as seuils from '@/lib/ficheThresholds'
import type { AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import type {
  TaxonStatutCubeEspece,
  TaxonStructureEspece,
  TaxonSaisonGroupePoint,
} from '@/types/fiche-taxon'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const statutEspece = (i: number, over: Partial<TaxonStatutCubeEspece> = {}): TaxonStatutCubeEspece => ({
  cd_ref: String(1000 + i),
  group2_inpn: 'Oiseaux',
  lrCode: null,
  protege: false,
  znieff: false,
  annees: [{ an_obs: 2020, nb_obs: 3 }],
  ...over,
})

const structEspece = (i: number, over: Partial<TaxonStructureEspece> = {}): TaxonStructureEspece => ({
  cd_ref: String(2000 + i),
  nom_valide: `Espèce ${i}`,
  nom_vern: null,
  group2_inpn: 'Oiseaux',
  famille: `Famille${i % 12}`,
  ordre: `Ordre${i % 6}`,
  classe: 'Aves',
  phylum: 'Chordata',
  regne: 'Animalia',
  annees: [{ an_obs: 2020, nb_obs: 5 }],
  ...over,
})

const GROUPES = ['Oiseaux', 'Mammifères', 'Reptiles', 'Amphibiens', 'Poissons', 'Insectes']

const CUBE_VIDE: FicheGateCube = { statutsEspeces: [], structureEspeces: [], structureSaison: [] }

/** 6 groupes, 30 espèces dont 10 à statut, arbre profond, rang `classe`. */
const CUBE_RICHE: FicheGateCube = {
  statutsEspeces: Array.from({ length: 30 }, (_, i) =>
    statutEspece(i, { group2_inpn: GROUPES[i % 6], protege: i < 10 }),
  ),
  structureEspeces: Array.from({ length: 30 }, (_, i) => structEspece(i, { group2_inpn: GROUPES[i % 6] })),
  structureSaison: GROUPES.map((g, i) => ({ mois_obs: i + 1, group2_inpn: g, nb_obs: 4 })),
  rang: 'classe',
}

/** Bovidae reconstitué (constat biodiv-pne du 2026-10-11) : famille, 3 espèces, 1 groupe. */
const CUBE_BOVIDAE: FicheGateCube = {
  statutsEspeces: [
    statutEspece(0, { group2_inpn: 'Mammifères', protege: true }),
    statutEspece(1, { group2_inpn: 'Mammifères', lrCode: 'VU' }),
    statutEspece(2, { group2_inpn: 'Mammifères' }),
  ],
  structureEspeces: [0, 1, 2].map((i) =>
    structEspece(i, {
      group2_inpn: 'Mammifères',
      classe: 'Mammalia',
      ordre: 'Cetartiodactyla',
      famille: 'Bovidae',
    }),
  ),
  structureSaison: [
    { mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 12 },
    { mois_obs: 6, group2_inpn: 'Mammifères', nb_obs: 3 },
  ] satisfies TaxonSaisonGroupePoint[],
  rang: 'famille',
}

/** Les six graphiques du constat, décochés sur la fiche Bovidae. */
const SIX_DU_CONSTAT = [
  'heatmapGroupe',
  'sunburstTaxo',
  'treemapTaxo',
  'waffleStatuts',
  'sankeyGroupesStatuts',
  'bumpStatutsLR',
]

/* ------------------------------------------------------------------ */
/* AC1 (a) à (c)                                                       */
/* ------------------------------------------------------------------ */

describe('CONDITIONS_DONNEES : la table', () => {
  it('porte exactement les 16 clés gatées par les données', () => {
    expect(Object.keys(CONDITIONS_DONNEES).sort()).toEqual(
      [
        'listesRouges',
        'statutsReglementaires',
        'fiche.repartitionLr',
        'waffleStatuts',
        'sankeyGroupesStatuts',
        'bumpStatutsLR',
        'sunburstTaxo',
        'treemapTaxo',
        'heatmapGroupe',
        'groupes',
        'pieGroupes',
        'swarmplotEspeces',
        'evolutionGroupes',
        'chordStatuts',
        'scatterRichesse',
        'topEspeces',
      ].sort(),
    )
  })

  it('(a) un cube vide retire exactement les 16 clés', () => {
    expect([...clesRetireesParLesDonnees(CUBE_VIDE)].sort()).toEqual(Object.keys(CONDITIONS_DONNEES).sort())
  })

  it("(b) un cube riche n'en retire aucune", () => {
    expect([...clesRetireesParLesDonnees(CUBE_RICHE)]).toEqual([])
  })

  it('(c) Bovidae retire les six clés du constat, et topEspeces reste', () => {
    const retirees = clesRetireesParLesDonnees(CUBE_BOVIDAE)
    for (const k of SIX_DU_CONSTAT) expect(retirees.has(k), k).toBe(true)
    expect(retirees.has('topEspeces')).toBe(false)
    // Le cube statuts est servi : les statuts simples restent.
    expect(retirees.has('listesRouges')).toBe(false)
  })

  it('chaque phrase est une phrase française, sans tiret séparateur', () => {
    for (const [cle, { libelle }] of Object.entries(CONDITIONS_DONNEES)) {
      expect(libelle, cle).toMatch(/^Retiré .+\.$/)
      expect(libelle, cle).not.toMatch(/[—–]/)
    }
  })

  it('(d) aucun chiffre de phrase qui ne vienne pas d’une constante de seuil', () => {
    const valeurs = new Set(
      [
        seuils.STATUS_MASS_GATE_MIN_SPECIES,
        seuils.HIERARCHY_GATE_MIN_DIRECT_CHILDREN,
        seuils.HIERARCHY_GATE_MIN_POPULATED_LEVELS,
        seuils.GROUP_CARDINALITY_GATE_MIN_GROUPS,
        seuils.FAMILLE_CARDINALITY_GATE_MIN_FAMILIES,
        seuils.ESPECE_CARDINALITY_GATE_MIN_ESPECES,
      ].map(String),
    )
    for (const [cle, { libelle }] of Object.entries(CONDITIONS_DONNEES)) {
      for (const n of libelle.match(/\d+/g) ?? []) expect(valeurs.has(n), `${cle} : ${n}`).toBe(true)
    }
  })
})

/* ------------------------------------------------------------------ */
/* Cubes non chargés : la politique du chipset                         */
/* ------------------------------------------------------------------ */

describe('clesRetireesSurCubesConnus : un cube non chargé ne retire rien', () => {
  it('aucun cube connu ⇒ aucune clé retirée', () => {
    expect([...clesRetireesSurCubesConnus({})]).toEqual([])
  })

  it('structure connue seule ⇒ seules les clés qui ne lisent que la structure sont jugées', () => {
    const retirees = clesRetireesSurCubesConnus({
      structureEspeces: CUBE_BOVIDAE.structureEspeces,
      structureSaison: CUBE_BOVIDAE.structureSaison,
      rang: 'famille',
    })
    expect(retirees.has('sunburstTaxo')).toBe(true)
    expect(retirees.has('heatmapGroupe')).toBe(true)
    // Statuts inconnus : ni les clés de statuts, ni le chord (qui lit les deux cubes).
    expect(retirees.has('waffleStatuts')).toBe(false)
    expect(retirees.has('listesRouges')).toBe(false)
    expect(retirees.has('chordStatuts')).toBe(false)
  })

  it('les deux cubes connus ⇒ même verdict que clesRetireesParLesDonnees', () => {
    expect([...clesRetireesSurCubesConnus(CUBE_BOVIDAE)].sort()).toEqual(
      [...clesRetireesParLesDonnees(CUBE_BOVIDAE)].sort(),
    )
  })
})

/* ------------------------------------------------------------------ */
/* Garde anti-dérive                                                   */
/* ------------------------------------------------------------------ */

describe('garde anti-dérive : tout gate de données a sa phrase', () => {
  const cles = [
    ...FICHE_PROMOTED_KEYS,
    ...FICHE_VISU_REGISTRY.map((e) => e.key).filter((k) => k.startsWith('fiche.')),
  ]
  const configToutVisible: AdminVisuConfig = {
    visible_by_default: Object.fromEntries(cles.map((k) => [k, 'both' as const])),
  }

  it('une clé que le compose retire sur un cube vide a une entrée dans CONDITIONS_DONNEES, et réciproquement', () => {
    const base = ficheRenderableDefaultOrder('taxon', configToutVisible, ordreHistoriqueFiche(configToutVisible))
    const compose = new Set(ficheComposeStatsOrder('taxon', configToutVisible, ordreHistoriqueFiche(configToutVisible), CUBE_VIDE))
    const retireesParLeCompose = base.filter((k) => !compose.has(k)).sort()
    const declarees = Object.keys(CONDITIONS_DONNEES).filter((k) => base.includes(k)).sort()
    expect(retireesParLeCompose).toEqual(declarees)
    // La base contient bien les 16 : sinon la garde ne garderait rien.
    expect(declarees).toHaveLength(Object.keys(CONDITIONS_DONNEES).length)
  })
})
