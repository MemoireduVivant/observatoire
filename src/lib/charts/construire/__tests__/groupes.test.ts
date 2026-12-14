// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `construireGroupes` (story `backlog-vue-tableau-4`, D4-1, AC1 et AC2) : les bulles de « Groupes
 * taxonomiques » au niveau AFFICHÉ, partagées par le graphique et par sa Vue tableau.
 */
import { describe, it, expect } from 'vitest'
import { construireGroupes, proprietesTableGroupes } from '../groupes'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'
import { CATALOGUE_CAPTURE, COMMUNE_CAPTURE, FILTRES_CAPTURE, OBSERVATIONS_CAPTURE } from './fixtureCapture'
import { filtres } from './fixturesTerritoire'

const OBS = LIBELLE_MESURE.nb_obs
const ESP = LIBELLE_MESURE.nb_especes
const extracteur = STATS_REGISTRY.find((s) => s.key === 'groupes')!.dataExtractor!

describe('construireGroupes : la capture « Chordés » (AC1)', () => {
  const { niveau, bulles } = construireGroupes(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)

  it('dessine les sous-groupes de Chordés, jamais « Chordés »', () => {
    expect(niveau.champ).toBe('group2')
    expect(bulles.map((b) => b.id)).toEqual(['Oiseaux', 'Poissons', 'Mammifères', 'Amphibiens'])
    expect(bulles.map((b) => b.id)).not.toContain('Chordés')
  })

  it('mesure dessinée : la somme des observations, taxon absent écarté (D-VT12)', () => {
    expect(bulles.map((b) => b.value)).toEqual([74, 16, 2, 1])
  })

  it('Nb d’espèces : la sous-espèce repliée sur son espèce, le genre exclu (INV-004)', () => {
    expect(bulles.map((b) => b.nbEspeces)).toEqual([2, 2, 1, 1])
  })

  it('chaque bulle porte ses ancêtres, du plus général au plus fin', () => {
    for (const b of bulles) expect(b.ancetres).toEqual([{ libelle: 'Groupe', valeur: 'Chordés' }])
  })

  it('sans filtre : le niveau groupe, sans ancêtre', () => {
    const r = construireGroupes(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, filtres())
    expect(r.niveau.champ).toBe('groupe')
    expect(r.bulles.map((b) => [b.id, b.value])).toEqual([['Chordés', 183], ['Arthropodes', 8]])
    expect(r.bulles.every((b) => (b.ancetres ?? []).length === 0)).toBe(true)
  })

  it('auto-descente : les ancêtres sont lus dans les données, même sans filtre posé à leur niveau', () => {
    const r = construireGroupes(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, filtres({ selectedGroup2: 'Poissons' }))
    expect(r.niveau.champ).toBe('ordre')
    expect(r.bulles.map((b) => b.id)).toEqual(['Anguilliformes', 'Clupeiformes'])
    for (const b of r.bulles) {
      expect(b.ancetres).toEqual([{ libelle: 'Groupe', valeur: 'Chordés' }, { libelle: 'Sous-groupe', valeur: 'Poissons' }])
    }
  })
})

describe('Vue tableau de « groupes » = graphique (AC2)', () => {
  it('drill « Chordés » : en-têtes et première colonne', () => {
    const t = extracteur(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(t.headers).toEqual(['Groupe', 'Sous-groupe', OBS, ESP])
    expect(t.rows.every((r) => r[0] === 'Chordés')).toBe(true)
    expect(t.rows.map((r) => r[1])).toEqual(['Oiseaux', 'Poissons', 'Mammifères', 'Amphibiens'])
  })

  it('conservation : une ligne par bulle, même somme que les props', () => {
    for (const f of [filtres(), FILTRES_CAPTURE, filtres({ selectedGroup2: 'Poissons' })]) {
      const { bulles } = construireGroupes(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, f)
      const t = extracteur(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, f)
      const iObs = t.headers.indexOf(OBS)
      expect(t.rows.length).toBe(bulles.length)
      expect(t.rows.reduce((s, r) => s + Number(r[iObs]), 0)).toBe(bulles.reduce((s, b) => s + b.value, 0))
    }
  })

  it('les props de table sont celles du graphique, le niveau nomme la colonne', () => {
    const p = proprietesTableGroupes(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(p.props).toEqual({ bubbles: construireGroupes(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE).bulles })
    expect(p.contexte).toEqual({ dimension: 'Sous-groupe' })
  })

  it('sans filtres (PDF, CSV hors carte) : le niveau groupe', () => {
    const t = extracteur(COMMUNE_CAPTURE, CATALOGUE_CAPTURE)
    expect(t.headers).toEqual(['Groupe', OBS, ESP])
  })
})
