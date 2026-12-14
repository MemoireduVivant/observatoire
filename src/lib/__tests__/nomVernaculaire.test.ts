// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests de `nomVernaculairePrincipal()` / `nomsVernaculairesSecondaires()`
 * (story `backlog-titre-fiche-nom-vernaculaire`, AC1 + AC2).
 *
 * Le corpus des cas vient des deux spikes sur une base réelle du 2026-08-04
 * (`spike_nom_vern_titre_fiche.ts`, `spike_titre_fiche_ordre_et_latins.ts`) :
 * chaque forme testée ici a été OBSERVÉE en base, ce ne sont pas des cas d'école.
 */
import { describe, it, expect } from 'vitest'
import {
  nomVernaculairePrincipal,
  nomsVernaculairesSecondaires,
} from '../nomVernaculaire'

describe('nomVernaculairePrincipal — AC1', () => {
  it('rend le premier segment du cas déclencheur (Citron, cd_ref 54417)', () => {
    expect(
      nomVernaculairePrincipal('Citron (Le), Limon (Le), Piéride du Nerprun (La)'),
    ).toBe('Citron')
  })

  it('rend un mono-segment sans article à l’identique', () => {
    expect(nomVernaculairePrincipal('Renard roux')).toBe('Renard roux')
  })

  it('rend null sur null, undefined, chaîne vide et chaîne blanche', () => {
    expect(nomVernaculairePrincipal(null)).toBeNull()
    expect(nomVernaculairePrincipal(undefined)).toBeNull()
    expect(nomVernaculairePrincipal('')).toBeNull()
    expect(nomVernaculairePrincipal('   ')).toBeNull()
  })

  it('retire l’article avec apostrophe DROITE et apostrophe TYPOGRAPHIQUE', () => {
    expect(nomVernaculairePrincipal("Amaryllis (L')")).toBe('Amaryllis')
    expect(nomVernaculairePrincipal('Amaryllis (L’)')).toBe('Amaryllis')
  })

  it('retire les articles en minuscule (7 occurrences `(la)` mesurées sur une base réelle)', () => {
    expect(nomVernaculairePrincipal('Grande Aigrette (la)')).toBe('Grande Aigrette')
    expect(nomVernaculairePrincipal('Bouvreuil (le)')).toBe('Bouvreuil')
    expect(nomVernaculairePrincipal("Amaryllis (l')")).toBe('Amaryllis')
  })

  it('retire `(Les)` sans le confondre avec `(Le)`', () => {
    expect(nomVernaculairePrincipal('Libellules (Les)')).toBe('Libellules')
  })

  it('rend null quand il ne reste rien après nettoyage (l’appelant retombe sur le latin)', () => {
    // 0 cas mesuré sur une base réelle — la branche existe pour ne jamais rendre un H1 vide.
    expect(nomVernaculairePrincipal('(Le)')).toBeNull()
    expect(nomVernaculairePrincipal(' , , ')).toBeNull()
  })

  it('saute un segment vide et prend le premier segment NON vide', () => {
    expect(nomVernaculairePrincipal(', Limon (Le), Citron')).toBe('Limon')
  })
})

describe('nomVernaculairePrincipal — AC2 : les parenthèses discriminantes survivent', () => {
  // Les 11 parenthèses non-articles mesurées. `Phalacrocorax carbo carbo` et
  // `carbo sinensis` porteraient le MÊME titre si on retirait toute parenthèse.
  it.each([
    'Grand Cormoran (Atlantique)',
    'Grand Cormoran (continental)',
    'Libellules (sens large)',
    'Biche (femelle)',
    'Cerf-volant (mâle)',
    'Lucane (larve)',
    'Piéride (chenille)',
    'Bécasseau (Amérique)',
    'Labbes (Stercoraires)',
    'Trèfle (des prés)',
  ])('préserve %s', (nom) => {
    expect(nomVernaculairePrincipal(nom)).toBe(nom)
  })

  it('préserve le mojibake `(mÃ¢le)` — bug de données, hors périmètre d’affichage', () => {
    expect(nomVernaculairePrincipal('Cerf-volant (mÃ¢le)')).toBe(
      'Cerf-volant (mÃ¢le)',
    )
  })
})

describe('nomsVernaculairesSecondaires — AC3', () => {
  it('rend les segments 2..N nettoyés de leur article', () => {
    expect(
      nomsVernaculairesSecondaires(
        'Citron (Le), Limon (Le), Piéride du Nerprun (La)',
      ),
    ).toEqual(['Limon', 'Piéride du Nerprun'])
  })

  it('rend un tableau vide sur mono-segment, null, undefined et vide', () => {
    expect(nomsVernaculairesSecondaires('Renard roux')).toEqual([])
    expect(nomsVernaculairesSecondaires(null)).toEqual([])
    expect(nomsVernaculairesSecondaires(undefined)).toEqual([])
    expect(nomsVernaculairesSecondaires('')).toEqual([])
  })

  it('ne perd AUCUN nom : principal + secondaires = tous les segments non vides', () => {
    // Contrat non négociable AC3 — le patrimoine vernaculaire local reste sur la page.
    const brut = 'Cerf-volant (mâle), Biche (femelle), Lucane, Lucane cerf-volant'
    expect(nomVernaculairePrincipal(brut)).toBe('Cerf-volant (mâle)')
    expect(nomsVernaculairesSecondaires(brut)).toEqual([
      'Biche (femelle)',
      'Lucane',
      'Lucane cerf-volant',
    ])
  })

  it('ne remonte jamais un segment vide dans la liste', () => {
    expect(nomsVernaculairesSecondaires('Citron (Le), , Limon (Le)')).toEqual([
      'Limon',
    ])
  })

  it('ne répète pas dans « Aussi appelé » un nom que le NETTOYAGE a rendu identique au titre', () => {
    // Le doublon n'existe pas dans le brut : c'est le retrait de l'article qui le
    // crée. Sans dédup, le H1 dirait « Citron » et la ligne dessous « Aussi appelé :
    // Citron ». Deux formes de la même faute :
    expect(nomVernaculairePrincipal('Citron (Le), Citron')).toBe('Citron')
    expect(nomsVernaculairesSecondaires('Citron (Le), Citron')).toEqual([])
    expect(nomsVernaculairesSecondaires('Citron (Le), Citron (La), Limon')).toEqual([
      'Limon',
    ])
  })

  it('ne déduplique PAS deux graphies distinctes — aucun nom du patrimoine local ne se perd', () => {
    // Comparaison exacte : la casse et les accents distinguent, l'AC3 prime.
    expect(nomsVernaculairesSecondaires('Grelet, grelet, Guersillon')).toEqual([
      'grelet',
      'Guersillon',
    ])
  })
})
