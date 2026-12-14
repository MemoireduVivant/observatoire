// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * backlog-filtre-taxo-unifie-territoire : noyau pur du champ « Groupe taxonomique ».
 */
import { describe, expect, it } from 'vitest'
import {
  CLES_TAXO_UNIFIE,
  construireIndexTaxoUnifie,
  decouverteTaxoUnifie,
  normaliserRecherche,
  rechercherTaxoUnifie,
  stateKeyTaxoUnifie,
  type EspeceIndexable,
} from '../rechercheTaxonUnifiee'

const obs = (n: number) => [{ 'Insee (Synthese!Insee)': '80001', 'An Obs': 2020, 'Cd Ref': '1', 'Nb Obs': n }]

const esp = (
  classe: string, ordre: string, famille: string, group2: string, n: number,
  regne = 'Animalia', phylum = 'Chordata',
): EspeceIndexable => ({ regne, phylum, classe, ordre, famille, group2, observations: obs(n) })

const ESPECES: EspeceIndexable[] = [
  esp('Aves', 'Passeriformes', 'Corvidae', 'Oiseaux', 500),
  esp('Aves', 'Passeriformes', 'Paridae', 'Oiseaux', 300),
  esp('Aves', 'Accipitriformes', 'Accipitridae', 'Oiseaux', 40),
  esp('Insecta', 'Lepidoptera', 'Nymphalidae', 'Insectes', 120, 'Animalia', 'Arthropoda'),
  esp('Amphibia', 'Anura', 'Ranidae', 'Amphibiens', 30),
]

const DISPONIBLES = {
  group2_inpn: ['Amphibiens', 'Insectes', 'Oiseaux'],
  regne: ['Animalia'],
  phylum: ['Arthropoda', 'Chordata'],
  classe: ['Amphibia', 'Aves', 'Insecta'],
  ordre: ['Accipitriformes', 'Anura', 'Lepidoptera', 'Passeriformes'],
  famille: ['Accipitridae', 'Corvidae', 'Nymphalidae', 'Paridae', 'Ranidae'],
}

const INDEX = construireIndexTaxoUnifie(ESPECES, DISPONIBLES)
const cles = (sections: ReturnType<typeof rechercherTaxoUnifie>) =>
  sections.map((s) => [s.cle, s.entrees.map((e) => e.valeur)])

describe('liste nommée une seule fois (G6)', () => {
  it('six clés, groupes INPN en tête puis règne → famille', () => {
    expect([...CLES_TAXO_UNIFIE]).toEqual(['group2_inpn', 'regne', 'phylum', 'classe', 'ordre', 'famille'])
  })

  it('le stateKey vient du REGISTRE, jamais d’une seconde table', () => {
    expect(CLES_TAXO_UNIFIE.map(stateKeyTaxoUnifie)).toEqual([
      'selectedGroup2', 'selectedRegne', 'selectedPhylum', 'selectedClasse', 'selectedOrdre', 'selectedFamille',
    ])
  })
})

describe('normaliserRecherche', () => {
  it('minuscules, diacritiques retirés, espaces bordants retirés', () => {
    expect(normaliserRecherche('  Passériformes ')).toBe('passeriformes')
    expect(normaliserRecherche('CORVIDÉS')).toBe('corvides')
  })
})

describe('index : borné aux valeurs disponibles du territoire', () => {
  it('une valeur absente des options ne peut pas être suggérée (aucune page vide)', () => {
    const index = construireIndexTaxoUnifie(ESPECES, { ...DISPONIBLES, famille: ['Corvidae'] })
    expect(index.filter((e) => e.cle === 'famille').map((e) => e.valeur)).toEqual(['Corvidae'])
  })

  it('nb_obs agrégé par valeur, et parent unique porté', () => {
    const passeri = INDEX.find((e) => e.cle === 'ordre' && e.valeur === 'Passeriformes')!
    expect(passeri.nbObs).toBe(800)
    expect(passeri.parent).toEqual({ cle: 'classe', valeur: 'Aves', libelle: 'Oiseaux' })
    expect(INDEX.find((e) => e.cle === 'group2_inpn' && e.valeur === 'Oiseaux')!.parent).toBeUndefined()
    expect(INDEX.find((e) => e.cle === 'regne')!.parent).toBeUndefined()
  })

  it('parent ambigu (deux parents dans les données) ⇒ aucun parent affiché, jamais un au hasard', () => {
    const index = construireIndexTaxoUnifie(
      [esp('Aves', 'X', 'F', 'Oiseaux', 1), esp('Mammalia', 'X', 'G', 'Mammifères', 1)],
      { ...DISPONIBLES, ordre: ['X'] },
    )
    expect(index.find((e) => e.cle === 'ordre' && e.valeur === 'X')!.parent).toBeUndefined()
  })
})

describe('recherche : sur le libellé français ET sur le latin (contrat value = latin)', () => {
  it('« oiseaux » trouve le groupe INPN ET la classe Aves, groupes en premier', () => {
    expect(cles(rechercherTaxoUnifie(INDEX, 'oiseaux'))).toEqual([
      ['group2_inpn', ['Oiseaux']],
      ['classe', ['Aves']],
    ])
  })

  it('« Aves » (le naturaliste) trouve la même classe', () => {
    expect(cles(rechercherTaxoUnifie(INDEX, 'Aves'))).toEqual([['classe', ['Aves']]])
  })

  it('insensible aux accents et à la casse : « passeri » et « PASSÉRI » trouvent Passeriformes', () => {
    expect(cles(rechercherTaxoUnifie(INDEX, 'passeri'))).toEqual([['ordre', ['Passeriformes']]])
    expect(cles(rechercherTaxoUnifie(INDEX, 'PASSÉRI'))).toEqual([['ordre', ['Passeriformes']]])
  })

  it('sous le seuil de 2 caractères : aucune suggestion', () => {
    expect(rechercherTaxoUnifie(INDEX, 'a')).toEqual([])
    expect(rechercherTaxoUnifie(INDEX, '  ')).toEqual([])
  })

  it('ordre des sections FIXE, quel que soit le volume', () => {
    // La famille « Zanidae » pèse 10 000 obs, le groupe « Zanimaux » 1 : le groupe reste en tête.
    const index = construireIndexTaxoUnifie(
      [esp('C', 'O', 'Zanidae', 'Autres', 10_000), esp('C2', 'O2', 'F2', 'Zanimaux', 1)],
      { group2_inpn: ['Autres', 'Zanimaux'], famille: ['F2', 'Zanidae'] },
    )
    expect(rechercherTaxoUnifie(index, 'zan').map((s) => s.cle)).toEqual(['group2_inpn', 'famille'])
  })

  it('dans une section : les débuts de mot d’abord, puis le volume observé', () => {
    const familles = rechercherTaxoUnifie(INDEX, 'dae').find((s) => s.cle === 'famille')!
    // Aucune ne COMMENCE par « dae » ⇒ tri par volume : Corvidae 500, Paridae 300, Nymphalidae 120…
    expect(familles.entrees.map((e) => e.valeur)).toEqual(['Corvidae', 'Paridae', 'Nymphalidae', 'Accipitridae', 'Ranidae'])
  })

  it('borne par section, le nombre total reste connu', () => {
    const sections = rechercherTaxoUnifie(INDEX, 'dae', 2)
    const familles = sections.find((s) => s.cle === 'famille')!
    expect(familles.entrees).toHaveLength(2)
    expect(familles.total).toBe(5)
  })
})

describe('découverte (champ vide) : tirée des données du tenant, rangs mélangés', () => {
  it('top volume, au plus 2 par rang, sans les rangs à valeur unique (qui ne filtrent rien)', () => {
    const top = decouverteTaxoUnifie(INDEX, DISPONIBLES, 8)
    const parRang = new Map<string, number>()
    for (const e of top) parRang.set(e.cle, (parRang.get(e.cle) ?? 0) + 1)
    expect(top.length).toBeLessThanOrEqual(8)
    expect(top.length).toBeGreaterThanOrEqual(5)
    expect([...parRang.values()].every((n) => n <= 2)).toBe(true)
    // `regne` n'a qu'une valeur sur ce territoire : la suggérer ne filtrerait rien.
    expect(top.some((e) => e.cle === 'regne')).toBe(false)
    // Volume décroissant.
    expect(top.map((e) => e.nbObs)).toEqual([...top.map((e) => e.nbObs)].sort((a, b) => b - a))
  })

  it('un libellé déjà proposé n’est pas répété : « Oiseaux » groupe, pas « Oiseaux » classe en plus', () => {
    // Le groupe INPN « Oiseaux » et la classe Aves (libellé « Oiseaux ») pèsent le même volume :
    // la liste plate de découverte ne montrerait que deux lignes identiques.
    const top = decouverteTaxoUnifie(INDEX, DISPONIBLES, 8)
    const oiseaux = top.filter((e) => e.libelle === 'Oiseaux')
    expect(oiseaux.map((e) => e.cle)).toEqual(['group2_inpn'])
    const libelles = top.map((e) => e.libelle)
    expect(new Set(libelles).size).toBe(libelles.length)
  })

  it('aucune donnée ⇒ aucune entrée (jamais d’exemple codé en dur)', () => {
    expect(decouverteTaxoUnifie(construireIndexTaxoUnifie([], {}), {}, 8)).toEqual([])
  })
})
