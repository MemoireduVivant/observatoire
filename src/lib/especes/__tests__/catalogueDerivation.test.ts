// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story B3 — la dérivation partagée du catalogue (AC06, AC07, AC08, AC09, AC17).
 *
 * ⚠️ Ce fichier compte des APPELS à `facetCatalogue`. Il ne mesure aucune milliseconde :
 * le verdict de la story est un INP relevé au navigateur sous bridage
 * (`mesures/2026-09-20-b3/releve.md`), jamais un compte de balayages — c'est l'encadré G3
 * de la story, et le risque R7 qu'il nomme.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { CatalogueTaxoFilters } from '@/hooks/useCatalogueEspeces'

/** Compteur d'appels au facettage réel — l'unité de « balayage » de cette story. */
const compteur = { n: 0 }
vi.mock('@/hooks/useCatalogueEspeces', async (orig) => {
  const reel = (await orig()) as Record<string, unknown>
  const vrai = reel.facetCatalogue as (c: EspeceCatalogue[], f: CatalogueTaxoFilters) => EspeceCatalogue[]
  return {
    ...reel,
    facetCatalogue: (c: EspeceCatalogue[], f: CatalogueTaxoFilters) => {
      compteur.n++
      return vrai(c, f)
    },
  }
})

import {
  cleFiltresTaxo,
  facetHorsLigneePartage,
  facetPartage,
  optionsMenusPartage,
  _viderCachesDerivation,
  type MenuADeriver,
} from '../catalogueDerivation'
import { facetCatalogue } from '@/hooks/useCatalogueEspeces'
import { translateTaxonLabel } from '@/utils/formatters'

const CATALOGUE: EspeceCatalogue[] = Array.from({ length: 60 }, (_, i) => ({
  cd_ref: i,
  cd_ref_sp: i,
  nom_valide: `Nom ${i}`,
  nom_vern: null,
  nb_obs: i,
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: `Classe${i % 4}`,
  ordre: `Ordre${i % 6}`,
  famille: `Famille${i % 9}`,
  group2_inpn: `Groupe${i % 3}`,
})) as unknown as EspeceCatalogue[]

/** Les cinq menus de `FiltresTaxoDropdowns`, dans l'ordre de sa constante `DROPDOWNS`. */
const CINQ_MENUS: MenuADeriver[] = [
  { key: 'selectedRegne', col: 'regne' },
  { key: 'selectedGroup2', col: 'group2_inpn' },
  { key: 'selectedClasse', col: 'classe' },
  { key: 'selectedOrdre', col: 'ordre' },
  { key: 'selectedFamille', col: 'famille' },
]

/** Deux objets de filtres STRUCTURELLEMENT ÉGAUX mais d'identités différentes — c'est
 *  exactement ce que produisent les trois `useMemo` de la page, et la raison pour laquelle
 *  un `useMemo` partagé était impossible. */
const filtresDe = (classe: string | null): CatalogueTaxoFilters => ({
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: classe,
  selectedOrdre: null,
  selectedFamille: null,
  selectedGroup2: null,
})

beforeEach(() => {
  _viderCachesDerivation()
  compteur.n = 0
})

describe('cleFiltresTaxo — la clé est STRUCTURELLE, pas référentielle', () => {
  it('deux objets égaux d’identités différentes rendent la même clé', () => {
    expect(cleFiltresTaxo(filtresDe('Classe1'))).toBe(cleFiltresTaxo(filtresDe('Classe1')))
  })

  it('null, undefined et [] sont tous « passe-tout », donc la MÊME clé', () => {
    const a = cleFiltresTaxo({ selectedClasse: null })
    const b = cleFiltresTaxo({ selectedClasse: undefined })
    const c = cleFiltresTaxo({ selectedClasse: [] })
    const d = cleFiltresTaxo({})
    expect(new Set([a, b, c, d]).size).toBe(1)
  })

  it('deux états qui filtrent différemment ne partagent PAS de clé', () => {
    expect(cleFiltresTaxo(filtresDe('Classe1'))).not.toBe(cleFiltresTaxo(filtresDe('Classe2')))
  })

  /** ⛔ Une clé bâtie par `JSON.stringify` de l'objet reçu changerait sur une clé étrangère,
   *  et le cache manquerait sans que rien ne le dise. On énumère les six facettes. */
  it('une clé étrangère n’influence PAS la clé (on énumère les facettes, pas l’objet)', () => {
    const avec = { ...filtresDe('Classe1'), bidule: 'x' } as CatalogueTaxoFilters
    expect(cleFiltresTaxo(avec)).toBe(cleFiltresTaxo(filtresDe('Classe1')))
  })

  /** ⛔ `matchFilter` teste l'appartenance, pas l'ordre : deux tableaux aux mêmes valeurs
   *  dans un ordre différent filtrent IDENTIQUEMENT et doivent donc partager leur clé,
   *  sans quoi un simple retoggle manquerait le cache sans qu'aucun test ne le voie. */
  it('une facette multi-valeurs réordonnée rend la MÊME clé (tri avant hachage)', () => {
    const a = cleFiltresTaxo({ selectedFamille: ['Fam1', 'Fam2', 'Fam3'] })
    const b = cleFiltresTaxo({ selectedFamille: ['Fam3', 'Fam1', 'Fam2'] })
    expect(a).toBe(b)
  })
})

describe('AC08 — `facet` a lieu UNE fois pour les trois consommateurs', () => {
  it('KPI + deux Zone5Especes = 1 balayage, pas 3', () => {
    facetPartage(CATALOGUE, filtresDe('Classe1')) // KPI
    facetPartage(CATALOGUE, filtresDe('Classe1')) // Zone5 bureau
    facetPartage(CATALOGUE, filtresDe('Classe1')) // Zone5 branche étroite
    expect(compteur.n).toBe(1)
  })

  it('…et les trois reçoivent le MÊME tableau, au résultat près identique au facettage nu', () => {
    const a = facetPartage(CATALOGUE, filtresDe('Classe1'))
    const b = facetPartage(CATALOGUE, filtresDe('Classe1'))
    expect(a).toBe(b)
    compteur.n = 0
    expect(a).toEqual(facetCatalogue(CATALOGUE, filtresDe('Classe1')))
  })

  /** ⛔ Le chemin rapide de `facetCatalogue` rend la RÉFÉRENCE d'entrée quand aucune facette
   *  n'est active. Le perdre changerait l'identité de `faceted` vue par les consommateurs,
   *  donc invaliderait des mémos en aval sans qu'aucun résultat ne change. */
  it('aucune facette active ⇒ la référence du catalogue est PRÉSERVÉE', () => {
    expect(facetPartage(CATALOGUE, filtresDe(null))).toBe(CATALOGUE)
  })

  it('un changement de filtres recalcule (le cache ne sert pas un résultat périmé)', () => {
    facetPartage(CATALOGUE, filtresDe('Classe1'))
    facetPartage(CATALOGUE, filtresDe('Classe2'))
    expect(compteur.n).toBe(2)
    expect(facetPartage(CATALOGUE, filtresDe('Classe2'))).toEqual(
      facetCatalogue(CATALOGUE, filtresDe('Classe2'))
    )
  })

  it('un NOUVEAU catalogue recalcule, même à filtres identiques', () => {
    const autre = CATALOGUE.slice(0, 10)
    facetPartage(CATALOGUE, filtresDe('Classe1'))
    compteur.n = 0
    const r = facetPartage(autre, filtresDe('Classe1'))
    expect(compteur.n).toBe(1)
    expect(r.length).toBeLessThan(CATALOGUE.length)
  })
})

describe('AC06 — seuls les menus RENDUS sont dérivés', () => {
  it('cinq menus rendus ⇒ cinq balayages', () => {
    optionsMenusPartage(CATALOGUE, filtresDe(null), CINQ_MENUS)
    expect(compteur.n).toBe(5)
  })

  it('deux menus rendus ⇒ DEUX balayages, pas cinq', () => {
    optionsMenusPartage(CATALOGUE, filtresDe(null), CINQ_MENUS.slice(0, 2))
    expect(compteur.n).toBe(2)
  })

  /**
   * ⛔ **Le cas qui décide de la justesse d'AC06.** Chaque menu s'exclut LUI-MÊME du
   * facettage ; une facette **active mais non rendue** (posée depuis l'arbre du vivant, ou
   * masquée par `filters_config_arbre`) doit continuer de filtrer les autres menus.
   * Restreindre le calcul de `others` aux menus rendus élargirait silencieusement toutes
   * les listes d'options.
   */
  it('une facette ACTIVE mais NON RENDUE filtre quand même les deux menus rendus', () => {
    const filtres: CatalogueTaxoFilters = {
      selectedRegne: null,
      selectedPhylum: null,
      selectedClasse: 'Classe1', // active, mais son menu n'est PAS rendu ci-dessous
      selectedOrdre: null,
      selectedFamille: null,
      selectedGroup2: null,
    }
    const rendus: MenuADeriver[] = [
      { key: 'selectedOrdre', col: 'ordre' },
      { key: 'selectedFamille', col: 'famille' },
    ]
    const options = optionsMenusPartage(CATALOGUE, filtres, rendus)

    // Référence : ce que le facettage nu donne pour ces deux menus, avec la classe active.
    const attenduOrdre = new Set(
      facetCatalogue(CATALOGUE, { ...filtres, selectedOrdre: null }).map((e) => e.ordre)
    )
    expect(options.selectedOrdre.map((o) => o.value).sort()).toEqual([...attenduOrdre].sort())
    // …et c'est bien un SOUS-ENSEMBLE strict de ce que le catalogue entier offrirait.
    const toutOrdre = new Set(CATALOGUE.map((e) => e.ordre))
    expect(attenduOrdre.size).toBeLessThan(toutOrdre.size)
  })
})

describe('AC07 — la dérivation des menus a lieu UNE fois pour les deux montages', () => {
  it('deux montages, mêmes menus ⇒ cinq balayages au total, pas dix', () => {
    optionsMenusPartage(CATALOGUE, filtresDe('Classe1'), CINQ_MENUS)
    optionsMenusPartage(CATALOGUE, filtresDe('Classe1'), [...CINQ_MENUS]) // autre identité
    expect(compteur.n).toBe(5)
  })

  /** ⛔ Deux montages qui n'affichent PAS les mêmes menus n'ont pas la même dérivation :
   *  se servir l'un l'autre rendrait des listes d'options absentes. */
  it('deux montages aux menus DIFFÉRENTS ne se servent pas l’un l’autre', () => {
    const a = optionsMenusPartage(CATALOGUE, filtresDe(null), CINQ_MENUS)
    const b = optionsMenusPartage(CATALOGUE, filtresDe(null), CINQ_MENUS.slice(0, 2))
    expect(Object.keys(a)).toHaveLength(5)
    expect(Object.keys(b)).toHaveLength(2)
    expect(b.selectedRegne).toBeDefined()
  })
})

describe('AC17 — non-régression : les options sont IDENTIQUES à l’implémentation d’avant', () => {
  /** Reproduit À L'IDENTIQUE le mémo qui vivait dans `FiltresTaxoDropdowns` avant B3 (sans
   *  aucun libellé). ⛔ Oracle indépendant : il n'appelle PAS le registre. S'il recopiait
   *  `libelleValeurFiltre` et le re-tri, il comparerait l'implémentation à sa propre copie
   *  (relevé en revue adverse de `backlog-libelles-fr-filtres-taxo`). */
  const avantB3 = (catalogue: EspeceCatalogue[], taxo: CatalogueTaxoFilters, menus: MenuADeriver[]) => {
    const out: Record<string, { value: string; label: string }[]> = {}
    menus.forEach(({ key, col }) => {
      const others = { ...taxo, [key]: null }
      const subset = facetCatalogue(catalogue, others)
      const set = new Set<string>()
      subset.forEach((e) => {
        const v = e[col]
        if (typeof v === 'string' && v) set.add(v)
      })
      out[key] = Array.from(set)
        .sort((a, b) => a.localeCompare(b, 'fr'))
        .map((v) => ({ value: v, label: v }))
    })
    return out
  }
  /** Écrit en dur, exprès : l'oracle ne lit pas `valeursLatines`. */
  const AXES_LATINS = new Set(['selectedRegne', 'selectedPhylum', 'selectedClasse', 'selectedOrdre', 'selectedFamille'])

  it.each([null, 'Classe1', 'Classe3'])(
    'mêmes valeurs ; libellé = traducteur sur les seuls axes latins, triés sur ce libellé (classe active = %s)',
    (classe) => {
      const filtres = filtresDe(classe)
      const apres = optionsMenusPartage(CATALOGUE, filtres, CINQ_MENUS)
      const avant = avantB3(CATALOGUE, filtres, CINQ_MENUS)
      expect(Object.keys(apres).sort()).toEqual(Object.keys(avant).sort())
      for (const key of Object.keys(avant)) {
        if (!AXES_LATINS.has(key)) {
          // `nbEspeces` (backlog-filtres-especes-4) a son propre test : la parité porte sur le reste.
          expect(apres[key].map(({ value, label }) => ({ value, label }))).toEqual(avant[key])
          continue
        }
        expect(apres[key].map((o) => o.value).sort()).toEqual(avant[key].map((o) => o.value).sort())
        for (const o of apres[key]) expect(o.label).toBe(translateTaxonLabel(o.value))
        const libelles = apres[key].map((o) => o.label)
        expect(libelles).toEqual([...libelles].sort((a, b) => a.localeCompare(b, 'fr')))
      }
    }
  )

  it('le libellé vient du registre, et lui seul change (la VALEUR reste brute)', () => {
    const menus: MenuADeriver[] = [
      { key: 'selectedRegne', col: 'regne' },
      { key: 'selectedGroup2', col: 'group2_inpn' },
    ]
    const o = optionsMenusPartage(CATALOGUE, filtresDe(null), menus)
    // `detail` (série `backlog-noms-fr`, D-N11) : le latin en sous-ligne, affichage seul ; la valeur
    // reste `Animalia`.
    expect(o.selectedRegne).toEqual([{ value: 'Animalia', label: 'Animaux', nbEspeces: 60, detail: 'Animalia' }])
    // `group2_inpn` n'est pas un axe latin : libellé = valeur.
    for (const opt of o.selectedGroup2) expect(opt.label).toBe(opt.value)
  })
})

describe('backlog-filtres-especes-4 (AC3) : le nombre d’espèces de chaque option', () => {
  it('compté sur le catalogue filtré par les AUTRES filtres, jamais par le sien', () => {
    // Classe1 posée : le menu des classes s'exclut lui-même et garde ses quatre classes, chacune
    // avec ses 15 espèces ; le menu des ordres, lui, ne compte que les espèces de Classe1.
    const o = optionsMenusPartage(CATALOGUE, filtresDe('Classe1'), CINQ_MENUS)
    expect(o.selectedClasse.map((x) => x.nbEspeces)).toEqual([15, 15, 15, 15])
    const totalOrdres = o.selectedOrdre.reduce((n, x) => n + x.nbEspeces, 0)
    expect(totalOrdres).toBe(15)
  })

  it('INV-004 : un taxon sans rang espèce ne compte pas, une sous-espèce compte pour son espèce', () => {
    const lignes = [
      { ...CATALOGUE[0], cd_ref: 1001, cd_ref_sp: 7, famille: 'Fx' },
      { ...CATALOGUE[0], cd_ref: 1002, cd_ref_sp: 7, famille: 'Fx' }, // sous-espèce de la même
      { ...CATALOGUE[0], cd_ref: 1003, cd_ref_sp: null, famille: 'Fx' }, // genre
    ] as EspeceCatalogue[]
    const o = optionsMenusPartage(lignes, filtresDe(null), [{ key: 'selectedFamille', col: 'famille' }])
    expect(o.selectedFamille).toEqual([{ value: 'Fx', label: 'Fx', nbEspeces: 1 }])
  })
})

describe('AC09 — le compte de balayages du geste complet', () => {
  /**
   * Le geste mesuré par la story : un clic de filtre invalide `filters`, donc **tous** les
   * mémos qui en dépendent. On rejoue ici les consommateurs de la page.
   *
   * ⚠️ **Livrable SECONDAIRE** (encadré G3) : un gain de balayages qui ne déplace pas l'INP
   * est un gain qui n'existe pas pour le visiteur. Le verdict est au relevé.
   */
  it('overlay OUVERT (deux FiltresTaxoDropdowns montés) : 13 balayages AVANT → 6 APRÈS', () => {
    const f = filtresDe('Classe1')
    facetPartage(CATALOGUE, f) // KPI
    facetPartage(CATALOGUE, f) // Zone5 bureau
    facetPartage(CATALOGUE, f) // Zone5 branche étroite
    optionsMenusPartage(CATALOGUE, f, CINQ_MENUS) // menus de l'overlay (branche bureau)
    optionsMenusPartage(CATALOGUE, f, [...CINQ_MENUS]) // menus du panneau (branche étroite)
    // AVANT : 1 + 2 + 5×2 = 13 (mesuré sur le code baseline le 2026-09-20).
    expect(compteur.n).toBe(6)
  })

  it('overlay FERMÉ (un seul montage) : 8 balayages AVANT → 6 APRÈS', () => {
    const f = filtresDe('Classe1')
    facetPartage(CATALOGUE, f)
    facetPartage(CATALOGUE, f)
    facetPartage(CATALOGUE, f)
    optionsMenusPartage(CATALOGUE, f, CINQ_MENUS)
    // AVANT : 1 + 2 + 5×1 = 8 (mesuré sur le code baseline le 2026-09-20).
    expect(compteur.n).toBe(6)
  })

  /**
   * AC06 sur le geste complet : un tenant à deux menus ne paie plus les cinq.
   * ⚠️ **Son AVANT est 13, pas 8**, et c'est le point : le mémo d'avant B3 itérait la
   * constante `DROPDOWNS` **entière**, donc ce tenant payait exactement le prix d'un tenant
   * au défaut — cinq balayages et cinq tris `localeCompare` par montage, dont trois pour
   * des menus qu'il n'affiche pas.
   */
  it('tenant à DEUX menus configurés : 13 balayages AVANT → 3 APRÈS', () => {
    const f = filtresDe('Classe1')
    facetPartage(CATALOGUE, f)
    facetPartage(CATALOGUE, f)
    facetPartage(CATALOGUE, f)
    optionsMenusPartage(CATALOGUE, f, CINQ_MENUS.slice(0, 2))
    optionsMenusPartage(CATALOGUE, f, CINQ_MENUS.slice(0, 2))
    expect(compteur.n).toBe(3)
  })
})

describe('story `backlog-filtres-especes-10` : le facettage de l’arbre a son PROPRE cache', () => {
  beforeEach(() => {
    _viderCachesDerivation()
    compteur.n = 0
  })

  it('⭐ alterner liste (avec lignée) et arbre (sans lignée) ne refait aucun balayage', () => {
    const f = { ...filtresDe('Classe1'), selectedGroup2: 'Groupe1' }
    facetPartage(CATALOGUE, f)
    facetHorsLigneePartage(CATALOGUE, f)
    expect(compteur.n).toBe(2)
    for (let i = 0; i < 3; i++) {
      facetPartage(CATALOGUE, { ...f })
      facetHorsLigneePartage(CATALOGUE, { ...f })
    }
    expect(compteur.n).toBe(2)
  })

  it('la lignée est ignorée : changer de classe ne refacette pas l’arbre', () => {
    facetHorsLigneePartage(CATALOGUE, { ...filtresDe('Classe1'), selectedGroup2: 'Groupe1' })
    const r = facetHorsLigneePartage(CATALOGUE, { ...filtresDe('Classe2'), selectedGroup2: 'Groupe1' })
    expect(compteur.n).toBe(1)
    expect(r.every((e) => e.group2_inpn === 'Groupe1')).toBe(true)
    expect(new Set(r.map((e) => e.classe)).size).toBeGreaterThan(1)
  })

  it('sans facette hors lignée, la référence d’entrée est rendue (« aucun filtre »)', () => {
    expect(facetHorsLigneePartage(CATALOGUE, filtresDe('Classe1'))).toBe(CATALOGUE)
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1, D-N11) : `detail` porte le latin d'une option dont le
 * libellé est français, pour la sous-ligne des champs à suggestions. Jamais deux fois le même nom,
 * jamais sur un axe qui n'est pas latin ; la valeur ne change pas (D-N2).
 */
describe('backlog-noms-fr : le latin en sous-ligne (`detail`)', () => {
  const esp = (i: number, classe: string, famille: string, group2: string) =>
    ({ cd_ref: i, cd_ref_sp: i, nom_valide: `Nom ${i}`, nom_vern: null, nb_obs: 1, regne: 'Animalia', phylum: 'Chordata', classe, ordre: 'Ordre', famille, group2_inpn: group2 }) as unknown as EspeceCatalogue
  const CAT = [
    esp(1, 'Aves', 'Succineidae', 'Oiseaux'),
    esp(2, 'Actinopterygii', 'Turdidae', 'Poissons'),
    esp(3, 'Actinopteri', 'Turdidae', 'Poissons'),
  ]
  const MENUS: MenuADeriver[] = [
    { key: 'selectedClasse', col: 'classe' },
    { key: 'selectedFamille', col: 'famille' },
    { key: 'selectedGroup2', col: 'group2_inpn' },
  ]

  it('Aves : libellé « Oiseaux », `detail` « Aves », valeur « Aves »', () => {
    const o = optionsMenusPartage(CAT, filtresDe(null), MENUS)
    expect(o.selectedClasse.find((x) => x.value === 'Aves')).toMatchObject({ value: 'Aves', label: 'Oiseaux', detail: 'Aves' })
  })

  it('famille absente du fichier : le libellé est le latin, pas de `detail`', () => {
    const o = optionsMenusPartage(CAT, filtresDe(null), MENUS)
    const succ = o.selectedFamille.find((x) => x.value === 'Succineidae')!
    expect(succ.label).toBe('Succineidae')
    expect(succ.detail).toBeUndefined()
  })

  it('homonymes : le latin est déjà dans le libellé, pas de `detail`', () => {
    const o = optionsMenusPartage(CAT, filtresDe(null), MENUS)
    for (const v of ['Actinopterygii', 'Actinopteri']) {
      const opt = o.selectedClasse.find((x) => x.value === v)!
      expect(opt.label).toMatch(new RegExp(`\\(${v}\\)$`))
      expect(opt.detail).toBeUndefined()
    }
  })

  it('axe non latin (groupe INPN) : pas de `detail`', () => {
    const o = optionsMenusPartage(CAT, filtresDe(null), MENUS)
    for (const opt of o.selectedGroup2) expect(opt.detail).toBeUndefined()
  })
})
