// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-statuts-s6` (T2) — l'inventaire des MEMBRES, agrégé par une fonction pure.
 *
 * ⚠️ **L'agrégation vit en TypeScript et pas en SQL, exprès** : « cette famille appartient-elle
 * au bloc de conservation ? » est déjà répondu par `estFamilleConservation` (S1, test de
 * préfixe, insensible aux accents). Le réécrire en SQL en ferait un second exemplaire — la
 * figure que C2 a mesurée à 111 espèces. Le serveur remonte des lignes brutes ; le sens est
 * donné ici, une seule fois.
 */
import { describe, it, expect } from 'vitest'
import { agregerInventaireStatuts } from '@/lib/statutsConfig'

const META = [
  { cle: 'LRN|TERFXFR', libelle: 'Liste rouge nationale', niveauAdmin: 'Territoire' },
  { cle: 'LRR|INSEER32', libelle: 'Liste rouge régionale', niveauAdmin: 'Région' },
  { cle: 'LRR|INSEER22', libelle: 'Liste rouge régionale', niveauAdmin: 'Ancienne région' },
]

describe('agregerInventaireStatuts', () => {
  const lignes = [
    // 1 — LRN seule, et rien d'autre : masquer LRN lui retire tout son encart.
    { familles: ['Liste rouge'], listes: ['LRN|TERFXFR'] },
    // 2 — LRN + LRR32, plus une Protection : aucune des deux listes ne la vide.
    { familles: ['Liste rouge', 'Protection'], listes: ['LRN|TERFXFR', 'LRR|INSEER32'] },
    // 3 — LRR32 seule.
    { familles: ['Liste rouge'], listes: ['LRR|INSEER32'] },
    // 4 — aucune Liste rouge, une seule famille.
    { familles: ['ZNIEFF'], listes: [] },
    // 5 — SENSIBILITE seule : S1 l'exclut du bloc de conservation ⇒ pas d'encart du tout.
    { familles: ['SENSIBILITE'], listes: [] },
  ]

  const inv = agregerInventaireStatuts(lignes, META)

  it('ne compte QUE les espèces qui ont un bloc — `SENSIBILITE` n’en est pas un (S1)', () => {
    expect(inv.nbTaxonsAvecBloc).toBe(4)
  })

  it('chaque famille porte son volume ET ce que la masquer retirerait', () => {
    const parCle = Object.fromEntries(inv.familles.map((f) => [f.cle, f]))
    expect(parCle['Liste rouge'].nbTaxons).toBe(3)
    // Espèces 1 et 3 n'ont que la Liste rouge ; la 2 garde sa Protection.
    expect(parCle['Liste rouge'].nbExclusifs).toBe(2)
    expect(parCle['ZNIEFF']).toEqual({
      cle: 'ZNIEFF',
      libelle: 'ZNIEFF',
      niveauAdmin: null,
      nbTaxons: 1,
      nbExclusifs: 1,
    })
    expect(parCle['SENSIBILITE']).toBeUndefined()
  })

  it('les familles sont ordonnées par volume décroissant — la plus lourde en premier', () => {
    expect(inv.familles.map((f) => f.cle)).toEqual(['Liste rouge', 'Protection', 'ZNIEFF'])
  })

  it('chaque liste porte son volume et son exclusivité, y compris quand elle vide la famille', () => {
    const parCle = Object.fromEntries(inv.listes.map((l) => [l.cle, l]))
    expect(parCle['LRN|TERFXFR'].nbTaxons).toBe(2)
    // Seule l'espèce 1 n'a que LRN (l'espèce 2 garde LRR32 et une Protection).
    expect(parCle['LRN|TERFXFR'].nbExclusifs).toBe(1)
    expect(parCle['LRR|INSEER32'].nbTaxons).toBe(2)
    expect(parCle['LRR|INSEER32'].nbExclusifs).toBe(1)
  })

  it('une liste déclarée en base mais portée par aucune espèce reste PROPOSÉE, à zéro', () => {
    // ⚠️ La retirer ferait disparaître de l'écran une liste que l'admin voit dans ses données
    // dès le prochain import — et son masque deviendrait orphelin sans qu'il l'ait voulu.
    const parCle = Object.fromEntries(inv.listes.map((l) => [l.cle, l]))
    expect(parCle['LRR|INSEER22']).toEqual({
      cle: 'LRR|INSEER22',
      libelle: 'Liste rouge régionale',
      niveauAdmin: 'Ancienne région',
      nbTaxons: 0,
      nbExclusifs: 0,
    })
  })

  it('base vide ⇒ inventaire vide, jamais un throw', () => {
    expect(agregerInventaireStatuts([], [])).toEqual({
      listes: [],
      familles: [],
      nbTaxonsAvecBloc: 0,
    })
  })
})
