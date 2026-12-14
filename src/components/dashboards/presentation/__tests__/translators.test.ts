// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  chartSelectionToFilterEvent,
  chartSelectionToInteraction,
  chartSelectionToFicheFilterEvent,
  taxoNodeSelectionToFicheFilterEvent,
} from '../translators'
import type { ChartSelection } from '../types'
import type { TaxoNodeSelection } from '../TreemapTaxonomiquePresentation'

describe('translators territoire — chartSelectionToFilterEvent (chemin direct)', () => {
  it('mappe chaque dimension filtrable vers le filterKey territoire + préserve source', () => {
    const cases: Array<[ChartSelection, string]> = [
      [{ dim: 'mois', value: 3 }, 'selectedMois'],
      [{ dim: 'annee', value: 2020 }, 'selectedAnnee'],
      [{ dim: 'redListCategory', value: 'VU' }, 'selectedRedListCategory'],
      [{ dim: 'statutReglementaire', value: 'PN' }, 'selectedStatutReglementaire'],
      [{ dim: 'ordre', value: 'Passeriformes' }, 'selectedOrdre'],
      [{ dim: 'famille', value: 'Paridae' }, 'selectedFamille'],
      [{ dim: 'groupe', value: 'Oiseaux' }, 'selectedGroupe'],
      [{ dim: 'group2', value: 'Passereaux' }, 'selectedGroup2'],
    ]
    for (const [sel, filterKey] of cases) {
      const ev = chartSelectionToFilterEvent(sel, 'WaffleStatutsConservation')
      expect(ev).toEqual({ filterKey, value: sel.value, source: 'WaffleStatutsConservation' })
    }
  })

  it('retourne null pour une dimension sans filtre territoire (freshnessPeriod, inerte)', () => {
    expect(chartSelectionToFilterEvent({ dim: 'freshnessPeriod', value: 'x' }, 'src')).toBeNull()
  })
})

describe('translators territoire — chartSelectionToInteraction (chemin indirect)', () => {
  it('reproduit le {chartType, dataKey} historique des charts à indirection', () => {
    expect(chartSelectionToInteraction({ dim: 'mois', value: 5 })).toEqual({
      chartType: 'line', dataKey: 'month', value: 5, action: 'click',
    })
    expect(chartSelectionToInteraction({ dim: 'redListCategory', value: 'EN' })).toEqual({
      chartType: 'bar', dataKey: 'status', value: 'EN', action: 'click',
    })
    expect(chartSelectionToInteraction({ dim: 'statutReglementaire', value: 'PN' })).toEqual({
      chartType: 'treemap', dataKey: 'status', value: 'PN', action: 'click',
    })
  })

  it('retourne null pour une dimension hors indirection', () => {
    expect(chartSelectionToInteraction({ dim: 'annee', value: 2020 })).toBeNull()
  })
})

describe('translators fiche — chartSelectionToFicheFilterEvent (axe-taggé)', () => {
  it('mois → axe temporal scalaire', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'mois', value: 7 }, 'fiche.pheno')).toEqual({
      axis: 'temporal', value: 7, source: 'fiche.pheno',
    })
  })

  it('annee → axe anneeSelect, ANNÉE scalaire (toggle du set, prep-postepic16-10 — plus de borne {min,max})', () => {
    expect(
      chartSelectionToFicheFilterEvent({ dim: 'annee', value: 2018 }, 'fiche.observationsAnnuelles'),
    ).toEqual({ axis: 'anneeSelect', value: 2018, source: 'fiche.observationsAnnuelles' })
  })

  it('annee null → null (garde contre Number(null)=0 filtrant toutes les obs)', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'annee', value: null }, 's')).toBeNull()
  })

  // ─── Story 18-11 — câblage des cubes statuts (redListCategory / statutReglementaire) ──────
  it('redListCategory (LIBELLÉ cube) → axe listeRouge avec CODE converti (iucnLabelToCode)', () => {
    // RedListBar/Waffle émettent le LIBELLÉ affiché ; l'axe filtre le CODE.
    expect(chartSelectionToFicheFilterEvent({ dim: 'redListCategory', value: 'Vulnérable' }, 'fiche.listesRouges')).toEqual({
      axis: 'listeRouge', value: 'VU', source: 'fiche.listesRouges',
    })
    expect(chartSelectionToFicheFilterEvent({ dim: 'redListCategory', value: 'Préoccupation mineure' }, 's')).toEqual({
      axis: 'listeRouge', value: 'LC', source: 's',
    })
  })

  it('redListCategory déjà-CODE (Sankey/Bump émettent le code) → relayé tel quel (idempotent)', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'redListCategory', value: 'VU' }, 's')).toEqual({
      axis: 'listeRouge', value: 'VU', source: 's',
    })
    // Le code 'NE' direct (Sankey/Bump) reste relayé tel quel.
    expect(chartSelectionToFicheFilterEvent({ dim: 'redListCategory', value: 'NE' }, 's')).toEqual({
      axis: 'listeRouge', value: 'NE', source: 's',
    })
  })

  it('redListCategory value null → null', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'redListCategory', value: null }, 's')).toBeNull()
  })

  it("redListCategory 'Non évalué' → null (clic inerte : lrCode=null dans makeStatutAccessors)", () => {
    // 'Non évalué' recouvre lrCode=null ET lrCode='NE' ; filtrer sur 'NE' exclurait les null
    // → décompte partiel trompeur. Clic no-op honnête (parité 'Non réglementé' côté statuts).
    expect(chartSelectionToFicheFilterEvent({ dim: 'redListCategory', value: 'Non évalué' }, 's')).toBeNull()
  })

  it('statutReglementaire (LIBELLÉ treemap) → axe statutReglementaire avec TAG converti', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'statutReglementaire', value: 'Protégé' }, 'fiche.statutsReglementaires')).toEqual({
      axis: 'statutReglementaire', value: 'protege', source: 'fiche.statutsReglementaires',
    })
    expect(chartSelectionToFicheFilterEvent({ dim: 'statutReglementaire', value: 'Déterminant ZNIEFF' }, 's')).toEqual({
      axis: 'statutReglementaire', value: 'znieff', source: 's',
    })
  })

  it('statutReglementaire « Non réglementé » ou inconnu → null (absence de tag, clic inerte)', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'statutReglementaire', value: 'Non réglementé' }, 's')).toBeNull()
    expect(chartSelectionToFicheFilterEvent({ dim: 'statutReglementaire', value: 'PN' }, 's')).toBeNull()
    expect(chartSelectionToFicheFilterEvent({ dim: 'statutReglementaire', value: null }, 's')).toBeNull()
  })

  // ─── Story 18-9 — axes groupe + taxo drill-down (mapping PUR, inerte sans câblage) ──────
  it('group2 → axe groupe (multi, group2_inpn), valeur string + source préservée', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'group2', value: 'Passereaux' }, 'fiche.heatmapGroupe')).toEqual({
      axis: 'groupe', value: 'Passereaux', source: 'fiche.heatmapGroupe',
    })
  })

  it('ordre → axe taxo drill-down avec col:ordre (Option B)', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'ordre', value: 'Passeriformes' }, 'fiche.sunburst')).toEqual({
      axis: 'taxo', value: 'Passeriformes', col: 'ordre', source: 'fiche.sunburst',
    })
  })

  it('famille → axe taxo drill-down avec col:famille (Option B)', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'famille', value: 'Laniidae' }, 'fiche.sunburst')).toEqual({
      axis: 'taxo', value: 'Laniidae', col: 'famille', source: 'fiche.sunburst',
    })
  })

  it('group2 null → null (garde geste sans valeur)', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'group2', value: null }, 's')).toBeNull()
  })

  // story S7 (ADR-18Cx-01 D2) — le sankey émet `{dim:'groupe'}` CODÉ EN DUR ; côté FICHE l'axe `groupe`
  // est MONO-NIVEAU group2_inpn ⇒ on route `groupe` sur le MÊME axe que `group2` (parité chord). REMPLACE
  // l'ancien comportement INERTE (D-sankey 18-11, group1_inpn ≠ axe groupe — voidé pour la fiche par S7).
  it('groupe → axe groupe (S7 — sankey, mono-niveau group2_inpn fiche), valeur string + source préservée', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'groupe', value: 'Oiseaux' }, 'fiche.sankeyGroupesStatuts')).toEqual({
      axis: 'groupe', value: 'Oiseaux', source: 'fiche.sankeyGroupesStatuts',
    })
  })

  it('groupe null → null (garde geste sans valeur)', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'groupe', value: null }, 's')).toBeNull()
  })

  it('date / freshnessPeriod → null (dimensions sans axe fiche)', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'date', value: '2020-06-01' }, 's')).toBeNull()
    expect(chartSelectionToFicheFilterEvent({ dim: 'freshnessPeriod', value: 'x' }, 's')).toBeNull()
  })
})

describe('translators fiche — taxoNodeSelectionToFicheFilterEvent (geste STRUCTUREL treemap, 18-11)', () => {
  it('mappe chaque niveau (≠ root) → axe taxo avec col=level + nom de tête de l’id composé', () => {
    const cases: Array<[TaxoNodeSelection, { value: string; col: string }]> = [
      [{ level: 'regne', id: 'Animalia' }, { value: 'Animalia', col: 'regne' }],
      [{ level: 'classe', id: 'Aves|Animalia' }, { value: 'Aves', col: 'classe' }],
      [{ level: 'ordre', id: 'Passeriformes|Aves|Animalia' }, { value: 'Passeriformes', col: 'ordre' }],
      [{ level: 'famille', id: 'Turdidae|Passeriformes|Aves' }, { value: 'Turdidae', col: 'famille' }],
    ]
    for (const [sel, expected] of cases) {
      expect(taxoNodeSelectionToFicheFilterEvent(sel, 'fiche.treemapTaxo')).toEqual({
        axis: 'taxo', value: expected.value, col: expected.col, source: 'fiche.treemapTaxo',
      })
    }
  })

  // Story 18-60 — clic ESPÈCE (feuille du treemap) : `_level:'nom_valide'` (fin du repli espece→famille)
  // → filtre `{col:'nom_valide', value:<nom de tête>}` VALIDE (≠ ancien `{col:'famille', value:<nom d'espèce>}`
  // cassé). Le suffixe `|#<cd_ref>` n'est JAMAIS en tête → `split('|')[0]` reste le `nom_valide` propre.
  it('feuille espèce (18-60) → axe taxo col=nom_valide, suffixe #cd_ref ignoré', () => {
    expect(
      taxoNodeSelectionToFicheFilterEvent(
        { level: 'nom_valide', id: 'Cepaea nemoralis|Helicidae|Stylommatophora|Gastropoda|Mollusca|Animalia|#1234' },
        'fiche.treemapTaxo',
      ),
    ).toEqual({ axis: 'taxo', value: 'Cepaea nemoralis', col: 'nom_valide', source: 'fiche.treemapTaxo' })
  })

  it('anti-régression 18-60 : un clic espèce ne pose JAMAIS plus col=famille', () => {
    const ev = taxoNodeSelectionToFicheFilterEvent(
      { level: 'nom_valide', id: 'Cepaea nemoralis|Helicidae|#1234' },
      'fiche.treemapTaxo',
    )
    // L'événement complet prouve col='nom_valide' (≠ ancien 'famille' cassé) et value=nom propre.
    expect(ev).toEqual({ axis: 'taxo', value: 'Cepaea nemoralis', col: 'nom_valide', source: 'fiche.treemapTaxo' })
  })

  it('nœud root → null (le centre, aucun filtre)', () => {
    expect(taxoNodeSelectionToFicheFilterEvent({ level: 'root', id: 'Toutes les observations' }, 's')).toBeNull()
  })

  it('id vide → null (garde défensive)', () => {
    expect(taxoNodeSelectionToFicheFilterEvent({ level: 'ordre', id: '' }, 's')).toBeNull()
  })
})
