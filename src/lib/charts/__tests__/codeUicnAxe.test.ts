// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Étiquettes de l'axe des Listes rouges (story `backlog-mobile-6-axes-lisibles`, D7, AC4).
 */
import { describe, it, expect } from 'vitest'
import { IUCN_CATEGORY_LABELS } from '@/lib/especeStatuts'
import { codeUicnDuLibelle, etiquettesAxeLR, LARGEUR_CARACTERE_PX, ORDRE_AXE_LR, trierSelonOrdreUicn } from '../codeUicnAxe'

describe('codeUicnDuLibelle', () => {
  it.each(Object.entries(IUCN_CATEGORY_LABELS))('%s ← « %s » (inverse de IUCN_CATEGORY_LABELS)', (code, libelle) => {
    expect(codeUicnDuLibelle(libelle)).toBe(code)
  })

  it.each([
    ['Disparue au niveau régional', 'RE'],
    ['Disparu au niveau régional', 'RE'],
    ['Quasi menacé', 'NT'],
    ['QUASI MENACEE', 'NT'],
    ['Non évaluée', 'NE'],
    ['Éteint à l’état sauvage', 'EW'],
    ["En danger critique d'extinction", 'CR'],
    ["On ne sait pas si l'espèce n'est pas éteinte ou disparue", 'CR*'],
    ['  Vulnérable  ', 'VU'],
  ])('variante « %s » → %s', (libelle, code) => {
    expect(codeUicnDuLibelle(libelle)).toBe(code)
  })

  it.each(['CR*', 'lc', 'RE'])('un code déjà court se rend lui-même (« %s », fiche : getIucnCategoryLabel)', (code) => {
    expect(codeUicnDuLibelle(code)).toBe(code.toUpperCase())
  })

  it('libellé inconnu → null', () => {
    expect(codeUicnDuLibelle('Catégorie régionale maison')).toBeNull()
  })
})

describe('etiquettesAxeLR', () => {
  // Les 10 catégories mesurées au territoire (Amiens, 2026-09-30).
  const territoire = [
    'Non évalué', 'Préoccupation mineure', 'Non applicable', 'Quasi menacée', 'Vulnérable',
    'Données insuffisantes', 'En danger critique', 'En danger', 'Disparue au niveau régional',
    "On ne sait pas si l'espèce n'est pas éteinte ou disparue",
  ]

  it('à 370 px intérieurs (450 − 80), 10 catégories → codes, toutes, RE et CR* compris', () => {
    const { mode, etiquette, sansCode } = etiquettesAxeLR(territoire, 370, 0.3)
    expect(mode).toBe('codes')
    expect(territoire.map(etiquette)).toEqual(['NE', 'LC', 'NA', 'NT', 'VU', 'DD', 'CR', 'EN', 'RE', 'CR*'])
    expect(sansCode).toEqual([])
  })

  it('assez de place pour tous les libellés → libellés complets, tels quels', () => {
    const cats = ['Vulnérable', 'En danger']
    const { mode, etiquette } = etiquettesAxeLR(cats, 1000, 0.3)
    expect(mode).toBe('libelles')
    expect(cats.map(etiquette)).toEqual(cats)
  })

  it('jamais de mélange : un seul libellé trop long fait passer TOUT l\'axe en codes', () => {
    const cats = ['VU', 'Disparue au niveau régional']
    const pas = ('Disparue au niveau régional'.length * LARGEUR_CARACTERE_PX) - 1
    const { mode, etiquette } = etiquettesAxeLR(cats, pas * (cats.length + 0.3), 0.3)
    expect(mode).toBe('codes')
    expect(cats.map(etiquette)).toEqual(['VU', 'RE'])
  })

  it('un libellé sans code garde son texte en mode codes, et est signalé', () => {
    const cats = [...territoire, 'Catégorie régionale maison']
    const { etiquette, sansCode } = etiquettesAxeLR(cats, 370, 0.3)
    expect(etiquette('Catégorie régionale maison')).toBe('Catégorie régionale maison')
    expect(sansCode).toEqual(['Catégorie régionale maison'])
  })

  it('aucune catégorie → libellés (rien à abréger)', () => {
    expect(etiquettesAxeLR([], 370, 0.3).mode).toBe('libelles')
  })
})

describe('trierSelonOrdreUicn (ordre de l\'axe, de NE à EX)', () => {
  it('ordre de la figure UICN régionale : non évaluée, puis de la moindre menace à l\'extinction', () => {
    expect(ORDRE_AXE_LR).toEqual(['NE', 'NA', 'DD', 'LC', 'NT', 'VU', 'EN', 'CR', 'CR*', 'RE', 'EW', 'EX'])
  })

  it('trie des libellés affichés, quel que soit leur effectif', () => {
    const barres = [
      { category: 'Préoccupation mineure', value: 33 },
      { category: 'Vulnérable', value: 23 },
      { category: 'Non applicable', value: 20 },
      { category: 'Non évalué', value: 16 },
      { category: 'Quasi menacée', value: 12 },
    ]
    expect(trierSelonOrdreUicn(barres, (b) => b.category).map((b) => b.category)).toEqual([
      'Non évalué', 'Non applicable', 'Préoccupation mineure', 'Quasi menacée', 'Vulnérable',
    ])
  })

  it('toutes les catégories de IUCN_CATEGORY_LABELS suivent ORDRE_AXE_LR', () => {
    const libelles = Object.values(IUCN_CATEGORY_LABELS).reverse()
    const tries = trierSelonOrdreUicn(libelles, (l) => l).map((l) => codeUicnDuLibelle(l))
    expect(tries).toEqual(ORDRE_AXE_LR.filter((c) => c !== 'CR*'))
  })

  it('CR* (phrase source) se range entre CR et RE', () => {
    const cats = ['Disparue au niveau régional', "On ne sait pas si l'espèce n'est pas éteinte ou disparue", 'En danger critique']
    expect(trierSelonOrdreUicn(cats, (c) => c)).toEqual([
      'En danger critique', "On ne sait pas si l'espèce n'est pas éteinte ou disparue", 'Disparue au niveau régional',
    ])
  })

  it('une catégorie sans code connu passe en fin, dans son ordre d\'arrivée, sans muter l\'entrée', () => {
    const cats = ['Inconnue B', 'Vulnérable', 'Inconnue A', 'Non évalué']
    expect(trierSelonOrdreUicn(cats, (c) => c)).toEqual(['Non évalué', 'Vulnérable', 'Inconnue B', 'Inconnue A'])
    expect(cats).toEqual(['Inconnue B', 'Vulnérable', 'Inconnue A', 'Non évalué'])
  })
})
