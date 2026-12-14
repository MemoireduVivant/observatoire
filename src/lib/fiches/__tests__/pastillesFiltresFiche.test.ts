// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-export-png-1-filtres-et-periode` (AC1, D1/D2) : une seule source pour les
 * pastilles de la fiche ET la ligne « Filtres actifs » de son PNG.
 *
 * Capture du 2026-10-12 : fiche classe Mammifères filtrée 2000 à 2020, Préoccupation
 * mineure, ZNIEFF déterminante ; le PNG ne portait AUCUNE ligne de filtres.
 */
import { describe, it, expect } from 'vitest'
import { pastillesFiltresFiche, resumeFiltresFiche, jetonsFiltresFiche } from '../pastillesFiltresFiche'
import type { FicheFilterState } from '../types'
import { CLE_SANS_STATUT_LR } from '@/lib/statutsNomenclature'

const vide: FicheFilterState = { temporal: null, geographic: null }
const contexte = {
  nomTerritoire: (code: string) => ({ '80001': 'Abbeville', '80021': 'Amiens' } as Record<string, string>)[code] ?? code,
  nbSousEspeces: 0,
}

describe('pastillesFiltresFiche (D1)', () => {
  it('état vide → []', () => {
    expect(pastillesFiltresFiche(vide, contexte)).toEqual([])
  })

  it('cadrage admin seul (année en cours exclue) → [] : ce n’est pas un filtre utilisateur', () => {
    expect(pastillesFiltresFiche({ ...vide, excludeIncompleteYear: true, annee: { min: null, max: null } }, contexte)).toEqual([])
  })

  it('les deux bornes d’année, libellés de l’écran', () => {
    expect(pastillesFiltresFiche({ ...vide, annee: { min: 2000, max: 2020 } }, contexte)).toEqual([
      { cle: 'anneeMin', axe: 'anneeMin', libelle: "Depuis l'année", valeur: '2000', brut: 2000, jeton: '2000-2020' },
      { cle: 'anneeMax', axe: 'anneeMax', libelle: "Jusque l'année", valeur: '2020', brut: 2020, jeton: null },
    ])
  })

  it('Liste rouge avec portée : la pastille dit sa portée', () => {
    const [p] = pastillesFiltresFiche({ ...vide, listeRouge: ['LRN|TERFXFR|LC'] }, contexte)
    expect(p).toEqual({ cle: 'lr:LRN|TERFXFR|LC', axe: 'listeRouge', libelle: 'Liste rouge', valeur: 'Préoccupation mineure · Nationale', brut: 'LRN|TERFXFR|LC', jeton: 'LC' })
  })

  it('plusieurs lieux : une pastille par code, nommée par le contexte (repli sur le code)', () => {
    expect(
      pastillesFiltresFiche({ ...vide, geographic: ['80001', '80021', '99999'] }, contexte).map((p) => [p.cle, p.valeur]),
    ).toEqual([
      ['territoire:80001', 'Abbeville'],
      ['territoire:80021', 'Amiens'],
      ['territoire:99999', '99999'],
    ])
  })

  it('taxo posé → présent dans la liste (le PNG le garde, même quand sa pastille vit ailleurs)', () => {
    expect(pastillesFiltresFiche({ ...vide, taxo: ['Chiroptera'] }, contexte)).toEqual([
      // Série `backlog-noms-fr` : la VALEUR affichée est française ; `brut` et `jeton` (nom de
      // fichier) restent latins (D-N2).
      { cle: 'taxo:Chiroptera', axe: 'taxo', libelle: 'Taxon', valeur: 'Chiroptères', brut: 'Chiroptera', jeton: 'Chiroptera' },
    ])
  })

  it('ordre figé de l’écran : Périmètre, Mois, Territoire, Année min, Année max, Set, LR, Réglementaire, Taxon, Groupe', () => {
    const tout: FicheFilterState = {
      groupe: ['Chauves-souris'],
      taxo: ['Chiroptera'],
      statutReglementaire: ['znieff'],
      listeRouge: 'LC',
      selectedAnnees: [2015, 2012],
      annee: { min: 2000, max: 2020 },
      geographic: '80001',
      temporal: [5, 3],
      perimetreEspece: 'avec_sous_especes',
    }
    const pastilles = pastillesFiltresFiche(tout, { ...contexte, nbSousEspeces: 2 })
    expect(pastilles.map((p) => p.cle)).toEqual([
      'perimetreEspece',
      'mois',
      'territoire:80001',
      'anneeMin',
      'anneeMax',
      'anneeSet:2012',
      'anneeSet:2015',
      'lr:LC',
      'regl:znieff',
      'taxo:Chiroptera',
      'groupe:Chauves-souris',
    ])
    expect(pastilles[0]).toMatchObject({ libelle: '', valeur: 'Avec ses sous-espèces' })
    expect(pastilles[1]).toMatchObject({ libelle: 'Mois', valeur: 'Mars, Mai' })
    expect(pastilles.find((p) => p.cle === 'regl:znieff')).toMatchObject({ libelle: 'Réglementaire', valeur: 'ZNIEFF dét.' })
  })
})

describe('resumeFiltresFiche (D2)', () => {
  it('aucun filtre → undefined (pas de ligne sur la carte)', () => {
    expect(resumeFiltresFiche([])).toBeUndefined()
  })

  it('`Libellé : valeur`, espace avant les deux-points, morceaux séparés par ` | `', () => {
    const pastilles = pastillesFiltresFiche(
      { ...vide, annee: { min: 2000, max: 2020 }, listeRouge: ['LC'], statutReglementaire: ['znieff'] },
      contexte,
    )
    expect(resumeFiltresFiche(pastilles)).toBe(
      "Depuis l'année : 2000 | Jusque l'année : 2020 | Liste rouge : Préoccupation mineure · toutes portées | Réglementaire : ZNIEFF dét.",
    )
  })

  it('pastille sans libellé (périmètre) : la valeur se lit seule', () => {
    const pastilles = pastillesFiltresFiche({ ...vide, perimetreEspece: 'avec_sous_especes' }, { ...contexte, nbSousEspeces: 1 })
    expect(resumeFiltresFiche(pastilles)).toBe('Avec sa sous-espèce')
  })
})

/**
 * Story `backlog-export-png-3-nom-de-fichier` (AC2, D2/D4) : les jetons du nom de fichier viennent
 * des pastilles elles-mêmes, jamais d'une seconde lecture des filtres.
 */
describe('jetonsFiltresFiche (D2)', () => {
  const jetons = (f: Partial<FicheFilterState>, nbSousEspeces = 0) =>
    jetonsFiltresFiche(pastillesFiltresFiche({ ...vide, ...f }, { ...contexte, nbSousEspeces }))

  it('aucun filtre → []', () => {
    expect(jetons({})).toEqual([])
  })

  it('deux bornes : fusionnées en un jeton `2000-2020`', () => {
    expect(jetons({ annee: { min: 2000, max: 2020 } })).toEqual(['2000-2020'])
  })

  it('borne min seule : `depuis-2000` ; borne max seule : `jusqu-2020`', () => {
    expect(jetons({ annee: { min: 2000, max: null } })).toEqual(['depuis-2000'])
    expect(jetons({ annee: { min: null, max: 2020 } })).toEqual(['jusqu-2020'])
  })

  it('set d’années : un jeton `2012-et-2015`, jamais `2012-2015` qui se lirait comme une plage', () => {
    expect(jetons({ selectedAnnees: [2015, 2012] })).toEqual(['2012-et-2015'])
    expect(jetons({ selectedAnnees: [2012] })).toEqual(['2012'])
  })

  it('Liste rouge : le code de catégorie, sans la portée', () => {
    expect(jetons({ listeRouge: ['LRN|TERFXFR|LC', 'VU'] })).toEqual(['LC', 'VU'])
  })

  it('Liste rouge sans statut : la valeur affichée (pas de code à donner)', () => {
    const [p] = pastillesFiltresFiche({ ...vide, listeRouge: [CLE_SANS_STATUT_LR] }, contexte)
    expect(jetonsFiltresFiche([p])).toEqual([p.valeur])
  })

  it('réglementaire, mois, lieu, taxon, groupe : la valeur affichée par la pastille', () => {
    expect(jetons({ statutReglementaire: ['znieff'] })).toEqual(['ZNIEFF dét.'])
    expect(jetons({ temporal: [5, 3] })).toEqual(['Mars, Mai'])
    expect(jetons({ geographic: ['80001'] })).toEqual(['Abbeville'])
    // Série `backlog-noms-fr` (AC5) : le jeton du nom de fichier reste LATIN, la pastille affiche
    // « Chiroptères ». Ce cas ne doit pas changer.
    expect(jetons({ taxo: ['Chiroptera'] })).toEqual(['Chiroptera'])
    expect(jetons({ groupe: ['Chauves-souris'] })).toEqual(['Chauves-souris'])
  })

  it('capture fiche (AC3) : bornes, LR, ZNIEFF, dans l’ordre des pastilles', () => {
    expect(
      jetons({ annee: { min: 2000, max: 2020 }, listeRouge: ['LC'], statutReglementaire: ['znieff'] }),
    ).toEqual(['2000-2020', 'LC', 'ZNIEFF dét.'])
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1, D-N2) : la pastille « Taxon » affiche le nom français du
 * sous-groupe ; le retrait (`brut`) et le nom de fichier (`jeton`) gardent la valeur latine.
 */
describe('pastille « Taxon » : nom français affiché, valeur latine gardée (backlog-noms-fr)', () => {
  it('Accipitridae : « Taxon : Accipitridés », brut et jeton latins', () => {
    const [p] = pastillesFiltresFiche({ ...vide, taxo: ['Accipitridae'] }, contexte)
    expect(p).toMatchObject({ valeur: 'Accipitridés', brut: 'Accipitridae', jeton: 'Accipitridae' })
    expect(resumeFiltresFiche([p])).toBe('Taxon : Accipitridés')
  })

  it('famille absente du fichier : le latin seul', () => {
    const [p] = pastillesFiltresFiche({ ...vide, taxo: ['Succineidae'] }, contexte)
    expect(p).toMatchObject({ valeur: 'Succineidae', brut: 'Succineidae', jeton: 'Succineidae' })
  })

  it('binôme d’espèce (fiche famille) : le latin seul, valeur inchangée', () => {
    const [p] = pastillesFiltresFiche({ ...vide, taxo: ['Gonepteryx rhamni'] }, contexte)
    expect(p).toMatchObject({ valeur: 'Gonepteryx rhamni', brut: 'Gonepteryx rhamni', jeton: 'Gonepteryx rhamni' })
  })
})
