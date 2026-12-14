// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * backlog-filtres-especes-4 (AC4, décision F11) : un filtre dont le domaine a au plus une
 * valeur sur le catalogue ENTIER n'est pas rendu. La valeur unique n'est plus dite en contexte
 * (story `backlog-filtres-especes-13`, garde du retrait : `Zone5Especes.test.tsx`).
 *
 * ⚠️ Le piège : calculer la cardinalité sur le catalogue
 * FILTRÉ. Poser « Classe = Oiseaux » ramènerait alors le domaine des classes à une valeur, et le
 * champ disparaîtrait sous les doigts du visiteur, avec sa pilule de retrait. Le verdict ne prend
 * donc aucun filtre en entrée : le test « poser un autre filtre ne masque rien » le verrouille.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import {
  domainesTaxoCatalogue,
  verdictValeurUnique,
} from '../filtresValeurUnique'
import { facetPartage, verdictTaxoPartage, _viderCachesDerivation } from '../catalogueDerivation'

const ligne = (p: Partial<EspeceCatalogue>): EspeceCatalogue =>
  ({
    cd_ref: 1, cd_ref_sp: 1, nom_valide: 'x', nom_vern: null, group1_inpn: null, nb_obs: 1, nb_communes: 1,
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae',
    group2_inpn: 'Oiseaux',
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    ...p,
  }) as EspeceCatalogue

/** Un tenant « faune » (biodivhdf) : un seul règne, plusieurs classes. */
const FAUNE: EspeceCatalogue[] = [
  ligne({ cd_ref: 1, classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae', group2_inpn: 'Oiseaux' }),
  ligne({ cd_ref: 2, classe: 'Aves', ordre: 'Falconiformes', famille: 'Falconidae', group2_inpn: 'Oiseaux' }),
  ligne({ cd_ref: 3, classe: 'Insecta', phylum: 'Arthropoda', ordre: 'Odonata', famille: 'Libellulidae', group2_inpn: 'Insectes' }),
]

beforeEach(() => _viderCachesDerivation())

describe('verdictValeurUnique : la règle générale', () => {
  it('masque un domaine à une valeur ET un domaine vide, garde un domaine à deux valeurs', () => {
    const v = verdictValeurUnique({ a: ['x'], b: [], c: ['x', 'y'] }, ['a', 'b', 'c'])
    expect([...v.masquees].sort()).toEqual(['a', 'b'])
  })

  it('un domaine INCONNU (absent) ne vaut pas verdict : rien n’est masqué', () => {
    const v = verdictValeurUnique<string>({}, ['a'])
    expect(v.masquees.size).toBe(0)
  })

  it('aucune clé n’est traitée à part : le règne suit la règle commune', () => {
    const v = verdictValeurUnique({ regne: ['Animalia', 'Plantae'], famille: ['Paridae'] }, ['regne', 'famille'])
    expect(v.masquees.has('regne')).toBe(false)
    expect(v.masquees.has('famille')).toBe(true)
  })
})

describe('domainesTaxoCatalogue', () => {
  it('énumère les valeurs non vides de chaque rang', () => {
    const d = domainesTaxoCatalogue([...FAUNE, ligne({ cd_ref: 9, famille: null, ordre: '' })])
    expect(d.regne).toEqual(['Animalia'])
    expect([...(d.classe ?? [])].sort()).toEqual(['Aves', 'Insecta'])
    expect(d.famille).not.toContain('')
  })

  it('colonne absente de toutes les lignes (VM d\'ancien schéma) : domaine inconnu, rang non masqué', () => {
    const d = domainesTaxoCatalogue(FAUNE.map((e) => ligne({ ...e, phylum: null })))
    expect(d.phylum).toBeUndefined()
    expect(verdictValeurUnique(d, ['phylum', 'classe']).masquees.has('phylum')).toBe(false)
  })

  it('catalogue vide (chargement en cours) : aucun domaine, donc aucun verdict', () => {
    expect(domainesTaxoCatalogue([])).toEqual({})
  })
})

describe('verdictTaxoPartage : calculé UNE fois, sur le catalogue ENTIER', () => {
  it('biodivhdf : le règne (une valeur) est masqué, les classes ne le sont pas', () => {
    const v = verdictTaxoPartage(FAUNE)
    expect(v.masquees.has('regne')).toBe(true)
    expect(v.masquees.has('classe')).toBe(false)
  })

  it('⛔ poser un autre filtre ne masque rien : le verdict ignore le catalogue filtré', () => {
    const avant = verdictTaxoPartage(FAUNE)
    // Le visiteur pose « Classe = Aves » : le catalogue filtré n'a plus qu'une classe.
    const filtre = facetPartage(FAUNE, { selectedClasse: ['Aves'] })
    expect(new Set(filtre.map((e) => e.classe)).size).toBe(1)
    // Le verdict de la page est toujours lu sur le catalogue entier, et il n'a pas bougé.
    const apres = verdictTaxoPartage(FAUNE)
    expect(apres).toBe(avant)
    expect(apres.masquees.has('classe')).toBe(false)
    expect(apres.masquees.has('ordre')).toBe(false)
  })

  it('le résultat est partagé par référence de catalogue (même objet servi deux fois)', () => {
    expect(verdictTaxoPartage(FAUNE)).toBe(verdictTaxoPartage(FAUNE))
    expect(verdictTaxoPartage([...FAUNE])).not.toBe(verdictTaxoPartage(FAUNE))
  })
})
