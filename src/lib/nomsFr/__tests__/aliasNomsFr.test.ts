// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les alias des noms français (story `backlog-noms-fr-1`, suivi de revue du 2026-10-22) : le nom
 * savant que le nom d'usage remplace (« Passériformes » pour Passeriformes, affiché « Passereaux »)
 * reste CHERCHABLE, jamais affiché en principal. Quand c'est lui que la saisie a trouvé, la ligne de
 * suggestion le dit en troisième étage, « aussi : Lépidoptères » (mécanisme de D-N6) ; un alias qui ne
 * diffère du latin que par les accents (« Passériformes ») ne s'y montre pas, le latin le trouve déjà.
 *
 * Module généré simulé : les cas restent fixes quand la relecture change le fichier des noms.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/nomsFr/nomsFr.genere', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/nomsFr/nomsFr.genere')>()
  return {
    ...reel,
    NOMS_FR_SUPRA: {
      ...reel.NOMS_FR_SUPRA,
      ordre: { ...reel.NOMS_FR_SUPRA.ordre, Passeriformes: 'Passereaux', Lepidoptera: 'Papillons' },
    },
    ALIAS_FR_SUPRA: {
      regne: {}, phylum: {}, classe: {}, famille: {},
      ordre: { Passeriformes: ['Passériformes'], Lepidoptera: ['Lépidoptères'] },
    },
  }
})

import {
  aliasCorrespondant,
  aliasSupra,
  infobulleTaxon,
  latinsDontLeNomFrContient,
  nomAffichableTaxon,
  nomAffichableValeur,
} from '../nomAffichableTaxon'
import { TAXON_LABELS_FR } from '@/lib/taxonLabelsFr'
import { filtrerSuggestionsRang } from '@/lib/especes/suggestionsRang'
import { optionsMenusPartage, type OptionMenu } from '@/lib/especes/catalogueDerivation'
import { construireIndexTaxoUnifie, rechercherTaxoUnifie } from '@/lib/filters/rechercheTaxonUnifiee'
import { ligneSuggestionChoroplethe } from '@/lib/choroplethNoms'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { CatalogueTaxoFilters } from '@/hooks/useCatalogueEspeces'

const SANS_FILTRE: CatalogueTaxoFilters = {
  selectedRegne: null, selectedPhylum: null, selectedClasse: null, selectedOrdre: null, selectedFamille: null, selectedGroup2: null,
}

describe('aliasSupra, aliasCorrespondant', () => {
  it('les alias d’un taxon, vides pour un taxon qui n’en a pas', () => {
    expect(aliasSupra('ordre', 'Passeriformes')).toEqual(['Passériformes'])
    expect(aliasSupra('ordre', 'Odonata')).toEqual([])
    expect(aliasSupra('famille', '__proto__')).toEqual([])
  })

  it('« lépidoptères » : l’alias trouvé, accents et casse indifférents', () => {
    expect(aliasCorrespondant('ordre', 'Lepidoptera', 'lépidoptères')).toBe('Lépidoptères')
    expect(aliasCorrespondant('ordre', 'Lepidoptera', 'LEPIDOPTERES')).toBe('Lépidoptères')
  })

  it('une saisie qui touche déjà le nom affiché ou le latin : pas de troisième étage', () => {
    // « papil » est dans « Papillons », « lepidopt » dans le latin : la ligne dit déjà pourquoi elle est là.
    expect(aliasCorrespondant('ordre', 'Lepidoptera', 'papil')).toBe(null)
    expect(aliasCorrespondant('ordre', 'Lepidoptera', 'lepidopt')).toBe(null)
    // « passériformes » sans accent EST le latin, que la sous-ligne montre déjà.
    expect(aliasCorrespondant('ordre', 'Passeriformes', 'passériformes')).toBe(null)
    expect(aliasCorrespondant('ordre', 'Lepidoptera', '')).toBe(null)
  })
})

describe('la recherche consulte les alias', () => {
  it('carte (latinsDontLeNomFrContient) : « passériformes » trouve les Passereaux', () => {
    expect(latinsDontLeNomFrContient('ordre', 'passériformes')).toEqual(['Passeriformes'])
    expect(latinsDontLeNomFrContient('ordre', 'passereaux')).toEqual(['Passeriformes'])
    expect(latinsDontLeNomFrContient('ordre', 'lépidoptères')).toEqual(['Lepidoptera'])
  })

  it('carte : la ligne de suggestion porte « aussi : Lépidoptères »', () => {
    const ligne = ligneSuggestionChoroplethe('ordre', { id: 'Lepidoptera', label: 'Lepidoptera', parent: 'Insecta' }, 'lépidoptères')
    expect(ligne.titre).toBe('Papillons')
    expect(ligne.aussi).toBe('Lépidoptères')
    expect(ligneSuggestionChoroplethe('ordre', { id: 'Lepidoptera', label: 'Lepidoptera' }, 'papillons').aussi).toBe(null)
  })

  it('champ de rang de l’accueil Espèce (filtrerSuggestionsRang)', () => {
    const options: OptionMenu[] = [
      { value: 'Passeriformes', label: 'Passereaux', nbEspeces: 3, detail: 'Passeriformes', alias: ['Passériformes'] },
      { value: 'Lepidoptera', label: 'Papillons', nbEspeces: 4, detail: 'Lepidoptera', alias: ['Lépidoptères'] },
      { value: 'Odonata', label: 'Odonates', nbEspeces: 2, detail: 'Odonata' },
    ]
    expect(filtrerSuggestionsRang(options, 'passériformes').visibles.map((o) => o.value)).toEqual(['Passeriformes'])
    expect(filtrerSuggestionsRang(options, 'lépidoptères').visibles.map((o) => o.value)).toEqual(['Lepidoptera'])
  })

  it('les options d’un rang portent les alias du fichier (optionsMenusPartage)', () => {
    const catalogue = [
      { cd_ref: 1, cd_ref_sp: 1, ordre: 'Passeriformes', nb_obs: 1 },
      { cd_ref: 2, cd_ref_sp: 2, ordre: 'Odonata', nb_obs: 1 },
    ] as unknown as EspeceCatalogue[]
    const options = optionsMenusPartage(catalogue, SANS_FILTRE, [{ key: 'selectedOrdre', col: 'ordre' }]).selectedOrdre
    expect(options.find((o) => o.value === 'Passeriformes')?.alias).toEqual(['Passériformes'])
    expect(options.find((o) => o.value === 'Odonata')).not.toHaveProperty('alias')
  })

  it('champ unifié (index et recherche) : l’entrée porte ses alias et la saisie les trouve', () => {
    const index = construireIndexTaxoUnifie(
      [{ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Lepidoptera', famille: 'Nymphalidae', group2: 'Insectes', nbObs: 5 }],
      { ordre: ['Lepidoptera'] },
    )
    expect(index[0].alias).toEqual(['Lépidoptères'])
    const sections = rechercherTaxoUnifie(index, 'lépidoptères')
    expect(sections.map((s) => s.entrees.map((e) => e.valeur))).toEqual([['Lepidoptera']])
  })
})

describe('l’alias n’est jamais affiché ailleurs', () => {
  it('ni en principal, ni en second, ni en infobulle, ni dans l’aplati des graphiques', () => {
    const nom = nomAffichableTaxon({ rang: 'ordre', latin: 'Passeriformes' })
    expect(nom).toEqual({ principal: 'Passereaux', secondaire: 'Passeriformes', nature: 'fr', italique: false })
    expect(nomAffichableValeur('Passeriformes')).toEqual(nom)
    expect(JSON.stringify(infobulleTaxon(nom, 'ordre'))).not.toContain('Passériformes')
    expect(TAXON_LABELS_FR.Passeriformes).toBe('Passereaux')
    expect(JSON.stringify(nomAffichableTaxon({ rang: 'ordre', latin: 'Lepidoptera' }))).not.toContain('Lépidoptères')
  })
})
