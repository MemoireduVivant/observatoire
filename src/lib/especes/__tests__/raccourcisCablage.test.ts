// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-12-raccourcis-admin` : le raccourci posé atteint le facettage
 * (liste, KPI, comptes des champs), l'adresse (AC5), et l'arrivée par l'adresse ; il ne passe
 * jamais à la fiche, le mois d'« En ce moment » si (AC5).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { facetCatalogue, filtresCatalogueDepuisStore } from '@/hooks/useCatalogueEspeces'
import { _viderCachesDerivation, cleFiltresTaxo, facetPartage } from '../catalogueDerivation'
import { analyser, etatDepuisFiltres, hrefAccueilEspeces } from '../filtresAccueilUrl'
import { heritageDepuisAccueil } from '../accueilVersFiche'
import { lireLienVueEspeces, resoudreLienVueEspeces } from '../lienVueEspeces'
import { seuilsRaccourcis, type FiltreRaccourcis } from '../raccourcisAccueil'
import { PARAMETRES_RACCOURCIS_DEFAUT } from '../raccourcisParametres'

const ligne = (p: Partial<EspeceCatalogue>): EspeceCatalogue =>
  ({
    cd_ref: 1, cd_ref_sp: 1, nom_valide: 'x', nom_vern: null, group1_inpn: null, nb_obs: 10, nb_communes: 1,
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae', group2_inpn: 'Oiseaux',
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    lr_categorie: null, lr_portees: null, statuts_regl: [], premiere_annee: 1990, derniere_annee: 2020,
    ...p,
  }) as EspeceCatalogue

const MAINTENANT = { annee: 2026, mois: 10 }
const SEUILS = seuilsRaccourcis(MAINTENANT, PARAMETRES_RACCOURCIS_DEFAUT)
const CATALOGUE = [
  ligne({ cd_ref: 1, cd_ref_sp: 1, lr_categorie: 'VU', derniere_annee: 2010 }),
  ligne({ cd_ref: 2, cd_ref_sp: 2, classe: 'Mammalia', statuts_regl: [{ cd_type_statut: 'PN', label: 'Protection' }] }),
  ligne({ cd_ref: 3, cd_ref_sp: 3, lr_categorie: 'LC' }),
]
const PATRI: FiltreRaccourcis = { ids: ['patrimoniales'], ...SEUILS }

beforeEach(() => _viderCachesDerivation())

describe('facettage (liste, KPI, comptes)', () => {
  it('le raccourci filtre, en ET avec les autres axes', () => {
    expect(facetCatalogue(CATALOGUE, { selectedRaccourcisEspeces: PATRI }).map((e) => e.cd_ref)).toEqual([1, 2])
    expect(facetCatalogue(CATALOGUE, { selectedRaccourcisEspeces: PATRI, selectedClasse: 'Aves' }).map((e) => e.cd_ref)).toEqual([1])
  })

  it('aucun raccourci : la référence du catalogue est rendue (chemin rapide préservé)', () => {
    expect(facetCatalogue(CATALOGUE, { selectedRaccourcisEspeces: null })).toBe(CATALOGUE)
    expect(facetCatalogue(CATALOGUE, { selectedRaccourcisEspeces: { ids: [], ...SEUILS } })).toBe(CATALOGUE)
  })

  it('la projection du store le transporte (site unique de la liste, des KPI et des champs)', () => {
    expect(filtresCatalogueDepuisStore({ selectedRaccourcisEspeces: PATRI } as never).selectedRaccourcisEspeces).toBe(PATRI)
  })

  it('la clé de cache distingue raccourcis et seuils, et ignore l’ordre de pose', () => {
    const cle = (v: FiltreRaccourcis | null) => cleFiltresTaxo({ selectedRaccourcisEspeces: v })
    expect(cle(PATRI)).not.toBe(cle(null))
    expect(cle({ ids: ['non_revues'], ...SEUILS })).not.toBe(cle({ ids: ['non_revues'], derniereAvant: 2001, premiereDepuis: 2024 }))
    expect(cle({ ids: ['eee', 'nouvelles'], ...SEUILS })).toBe(cle({ ids: ['nouvelles', 'eee'], ...SEUILS }))
    expect(cle({ ids: [], ...SEUILS })).toBe(cle(null))
  })

  it('le cache partagé ne sert pas le facettage d’avant le clic', () => {
    expect(facetPartage(CATALOGUE, {})).toBe(CATALOGUE)
    expect(facetPartage(CATALOGUE, { selectedRaccourcisEspeces: PATRI })).toHaveLength(2)
  })
})

describe('adresse (AC5)', () => {
  it('le store écrit `raccourci=` ; « En ce moment » ne s’y écrit jamais (il a posé `mois=`)', () => {
    const etat = etatDepuisFiltres({
      selectedRaccourcisEspeces: { ids: ['patrimoniales', 'non_revues', 'en_ce_moment' as never] },
      selectedObservationEspeces: { anneeMin: null, anneeMax: null, mois: [10], lieu: null },
    })
    expect(etat.raccourcis).toEqual(['patrimoniales', 'non_revues'])
    expect(hrefAccueilEspeces(etat)).toBe('/especes?mois=10&raccourci=patrimoniales%2Cnon_revues')
    expect(analyser('raccourci=patrimoniales,non_revues&mois=10').raccourcis).toEqual(['patrimoniales', 'non_revues'])
  })

  it('l’héritage transmet le mois posé par « En ce moment », jamais le raccourci', () => {
    const from = '/especes?mois=10&raccourci=patrimoniales'
    expect(Object.fromEntries(heritageDepuisAccueil(from, { rang: 'espece' }))).toEqual({ mois: '10' })
  })
})

describe('arrivée par l’adresse (AC5)', () => {
  const CLES: ArbreFilterKey[] = ['raccourci_patrimoniales', 'raccourci_eee', 'raccourci_en_ce_moment']
  const resoudre = (search: string, cles: ArbreFilterKey[] = CLES, avecContexte = true) =>
    resoudreLienVueEspeces(lireLienVueEspeces(search)!, {
      catalogue: CATALOGUE,
      arbreTaxo: null,
      arbreFilterKeys: cles,
      ...(avecContexte ? { raccourcis: { params: PARAMETRES_RACCOURCIS_DEFAUT, maintenant: MAINTENANT } } : {}),
    })

  it('un lien qui ne porte qu’un raccourci est lu', () => {
    expect(lireLienVueEspeces('?raccourci=patrimoniales')?.raccourcis).toEqual(['patrimoniales'])
  })

  it('pose les raccourcis proposés, seuils du jour ; écarte un raccourci sans donnée (aucune EEE ici)', () => {
    const vue = resoudre('?raccourci=patrimoniales,eee')
    expect(vue.raccourcis).toEqual(PATRI)
  })

  it('un raccourci que l’admin n’active pas est écarté en silence', () => {
    expect(resoudre('?raccourci=patrimoniales', ['classe']).raccourcis).toBeNull()
  })

  it('`raccourci=en_ce_moment` pose le mois courant', () => {
    expect(resoudre('?raccourci=en_ce_moment').observation).toEqual({ anneeMin: null, anneeMax: null, mois: [10], lieu: null })
  })

  it('entrée `mois` éteinte : seul le mois courant survit au rechargement, et seulement avec le raccourci activé', () => {
    expect(resoudre('?mois=4,10').observation?.mois).toEqual([10])
    expect(resoudre('?mois=4,10', ['classe']).observation).toBeNull()
    expect(resoudre('?mois=4,10', [...CLES, 'mois']).observation?.mois).toEqual([4, 10])
  })

  it('sans contexte (instant inconnu) : comportement d’avant la story', () => {
    expect(resoudre('?mois=10&raccourci=patrimoniales', CLES, false)).toMatchObject({ observation: null, raccourcis: null })
  })
})
