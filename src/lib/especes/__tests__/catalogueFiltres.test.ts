// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-3-catalogue-statuts-annees` : matière des futurs filtres de
 * l'accueil Espèce : statuts réglementaires (AC2), années (AC3), disponibilité (AC6).
 */
import { describe, it, expect } from 'vitest'
import {
  statutsReglementairesDepuisLignes,
  anneesServiesCatalogue,
  filtresCatalogueDisponibles,
} from '../catalogueFiltres'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

describe('AC2 : statuts réglementaires : libellé du filtre territoire ET code du type', () => {
  it('rend les couples (code, libellé), triés, sans doublon', () => {
    expect(
      statutsReglementairesDepuisLignes([
        { cd_type_statut: 'PN', label_statut: 'Protection nationale' },
        { cd_type_statut: 'DH', label_statut: 'Annexe IV' },
        { cd_type_statut: 'PN', label_statut: 'Protection nationale' },
      ])
    ).toEqual([
      { cd_type_statut: 'DH', label: 'Annexe IV' },
      { cd_type_statut: 'PN', label: 'Protection nationale' },
    ])
  })

  it('un même type sous deux libellés reste deux valeurs de filtre (le territoire filtre le libellé)', () => {
    expect(
      statutsReglementairesDepuisLignes([
        { cd_type_statut: 'ZDET', label_statut: 'Déterminante ZNIEFF Aisne' },
        { cd_type_statut: 'ZDET', label_statut: 'Déterminante ZNIEFF Oise' },
      ])
    ).toHaveLength(2)
  })

  it('normalise les espaces des colonnes `bpchar` avant de dédoublonner', () => {
    expect(
      statutsReglementairesDepuisLignes([
        { cd_type_statut: 'PN ', label_statut: 'Protection nationale ' },
        { cd_type_statut: 'PN', label_statut: 'Protection nationale' },
      ])
    ).toEqual([{ cd_type_statut: 'PN', label: 'Protection nationale' }])
  })

  it('une ligne vide des deux côtés n’est pas un statut ; un libellé vide garde son code', () => {
    expect(
      statutsReglementairesDepuisLignes([
        { cd_type_statut: null, label_statut: null },
        { cd_type_statut: 'REGLSO', label_statut: '' },
      ])
    ).toEqual([{ cd_type_statut: 'REGLSO', label: '' }])
  })

  it('`REGLSO` et `SENSNAT` ne sont pas exclus : même domaine de valeurs que le territoire', () => {
    const r = statutsReglementairesDepuisLignes([
      { cd_type_statut: 'REGLSO', label_statut: 'Réglementation' },
      { cd_type_statut: 'SENSNAT', label_statut: 'Sensible' },
    ])
    expect(r.map((s) => s.cd_type_statut)).toEqual(['REGLSO', 'SENSNAT'])
  })

  it('aucune ligne ⇒ `[]` (« Non réglementé »)', () => {
    expect(statutsReglementairesDepuisLignes(null)).toEqual([])
    expect(statutsReglementairesDepuisLignes([])).toEqual([])
  })
})

describe('AC3 : années servies : la règle du repliement de `nb_obs`', () => {
  const ligne = {
    premiere_annee: 2010, derniere_annee: 2012,
    premiere_annee_sp: 1995, derniere_annee_sp: 2024,
  }

  it('catalogue replié : l’empan du GROUPE (une sous-espèce vue en 2024 n’est pas « non revue »)', () => {
    expect(anneesServiesCatalogue(ligne, true)).toEqual({ premiere_annee: 1995, derniere_annee: 2024 })
  })

  it('catalogue non replié : l’empan de la ligne, jamais celui du groupe (chaque ligne est servie)', () => {
    expect(anneesServiesCatalogue(ligne, false)).toEqual({ premiere_annee: 2010, derniere_annee: 2012 })
  })

  it('valeur de groupe NULL (VM en retard) : repli sur la ligne, jamais `null` d’office', () => {
    expect(anneesServiesCatalogue({ ...ligne, premiere_annee_sp: null, derniere_annee_sp: null }, true))
      .toEqual({ premiere_annee: 2010, derniere_annee: 2012 })
  })

  it('les entiers arrivés en chaîne (driver pg) sont convertis', () => {
    expect(anneesServiesCatalogue({ premiere_annee: '2001', derniere_annee: '2003' }, false))
      .toEqual({ premiere_annee: 2001, derniere_annee: 2003 })
  })

  it('colonnes ABSENTES de la lecture ⇒ `undefined`, pas `null` (le filtre sera masqué)', () => {
    expect(anneesServiesCatalogue({}, true)).toBeUndefined()
    expect(anneesServiesCatalogue({}, false)).toBeUndefined()
  })
})

describe('AC6 : disponibilité des filtres : absent ≠ vide', () => {
  const esp = (over: Partial<EspeceCatalogue> = {}): EspeceCatalogue => ({
    cd_ref: 1, nom_valide: 'X', nom_vern: null, group1_inpn: null, group2_inpn: null,
    regne: 'Animalia', phylum: null, classe: null, ordre: null, famille: null,
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    nb_obs: 1, nb_communes: 1, ...over,
  })

  it('colonnes absentes (VM pas encore rebâtie) ⇒ les trois filtres sont masqués', () => {
    expect(filtresCatalogueDisponibles([esp()])).toEqual({ lrParPortee: false, reglementaire: false, annees: false })
  })

  it('colonnes présentes mais vides ⇒ les filtres existent (et écarteront ces espèces)', () => {
    expect(
      filtresCatalogueDisponibles([esp({ lr_portees: null, statuts_regl: [], premiere_annee: null, derniere_annee: null })])
    ).toEqual({ lrParPortee: true, reglementaire: true, annees: true })
  })

  it('chaque filtre suit SA colonne', () => {
    expect(filtresCatalogueDisponibles([esp({ statuts_regl: [] })])).toEqual({
      lrParPortee: false, reglementaire: true, annees: false,
    })
  })

  it('catalogue vide ⇒ rien à filtrer', () => {
    expect(filtresCatalogueDisponibles([])).toEqual({ lrParPortee: false, reglementaire: false, annees: false })
  })
})
