// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC6 — whitelist serveur des rangs taxonomiques supra routables.
 *
 * Story 9-3 (architecture §1.4). Le squelette `taxonRang.ts` a été créé au
 * spike Story 9-1 ; cette story le verrouille par tests. `RANG_ID` reflète les
 * codes `id_rang` confirmés sur une base réelle (`KD/PH/CL/OR/FM`, spike 9-1) —
 * aucun ajustement requis.
 */
import { describe, it, expect } from 'vitest'
import {
  TAXON_RANGS_SUPRA,
  TAXON_RANGS_DESCRIPTIBLES,
  RANG_COL,
  RANG_ID,
  RANG_ORDER,
  isTaxonRangSupra,
  isTaxonRangDescriptible,
  passesRangWindow,
  rangBoundsFromSeuilSens,
  type TaxonRangSupra,
} from '../taxonRang'

describe('taxonRang — whitelist rangs supra (Story 9-3 AC6)', () => {
  describe('isTaxonRangSupra', () => {
    it('accepte les 5 rangs supra routables', () => {
      for (const rang of ['regne', 'phylum', 'classe', 'ordre', 'famille']) {
        expect(isTaxonRangSupra(rang)).toBe(true)
      }
    })

    it('refuse genre (exclu décision archi D1)', () => {
      expect(isTaxonRangSupra('genre')).toBe(false)
    })

    it('refuse espece (rang non supra, route dédiée /espece)', () => {
      expect(isTaxonRangSupra('espece')).toBe(false)
    })

    it('refuse la chaîne vide', () => {
      expect(isTaxonRangSupra('')).toBe(false)
    })

    it('refuse un rang inconnu', () => {
      expect(isTaxonRangSupra('sous-famille')).toBe(false)
      expect(isTaxonRangSupra('REGNE')).toBe(false)
    })
  })

  describe('isTaxonRangDescriptible (prep-postepic10-11 — route description)', () => {
    it('accepte les 5 rangs supra', () => {
      for (const rang of ['regne', 'phylum', 'classe', 'ordre', 'famille']) {
        expect(isTaxonRangDescriptible(rang)).toBe(true)
      }
    })

    it('accepte espece (la table porte des lignes espèce, contrairement aux routes stats/mailles)', () => {
      expect(isTaxonRangDescriptible('espece')).toBe(true)
    })

    it('refuse genre (non routable, archi D1)', () => {
      expect(isTaxonRangDescriptible('genre')).toBe(false)
    })

    it('refuse la chaîne vide et un rang inconnu', () => {
      expect(isTaxonRangDescriptible('')).toBe(false)
      expect(isTaxonRangDescriptible('sous-famille')).toBe(false)
    })

    it('= les 5 supra + espece (6 valeurs)', () => {
      expect([...TAXON_RANGS_DESCRIPTIBLES].sort()).toEqual(
        ['classe', 'espece', 'famille', 'ordre', 'phylum', 'regne'].sort()
      )
    })
  })

  describe('RANG_COL', () => {
    it('a exactement les 5 clés supra', () => {
      expect(Object.keys(RANG_COL).sort()).toEqual(
        ['classe', 'famille', 'ordre', 'phylum', 'regne'].sort()
      )
    })

    it('mappe chaque rang sur sa colonne dénormalisée homonyme', () => {
      expect(RANG_COL).toEqual({
        regne: 'regne',
        phylum: 'phylum',
        classe: 'classe',
        ordre: 'ordre',
        famille: 'famille',
      })
    })
  })

  describe('RANG_ID', () => {
    it('a exactement les 5 clés supra', () => {
      expect(Object.keys(RANG_ID).sort()).toEqual(
        ['classe', 'famille', 'ordre', 'phylum', 'regne'].sort()
      )
    })

    it('reflète les codes id_rang confirmés sur une base réelle (spike 9-1)', () => {
      expect(RANG_ID).toEqual({
        regne: 'KD',
        phylum: 'PH',
        classe: 'CL',
        ordre: 'OR',
        famille: 'FM',
      })
    })
  })

  describe('RANG_ORDER', () => {
    it('est ordonné règne → famille (haut → bas, ordre du fil)', () => {
      expect([...RANG_ORDER]).toEqual(['regne', 'phylum', 'classe', 'ordre', 'famille'])
    })

    it('couvre exactement les rangs de TAXON_RANGS_SUPRA', () => {
      expect([...RANG_ORDER]).toEqual([...TAXON_RANGS_SUPRA])
    })
  })
})

// ─── Seuil de rang par visu (story backlog-fiche-admin-seuil-rang-visu, T1/AC3/AC4) ───

const RANGS: TaxonRangSupra[] = ['regne', 'phylum', 'classe', 'ordre', 'famille']

describe('passesRangWindow — l’UNIQUE inégalité (T1)', () => {
  it('fenêtre complète [regne..famille] : tous les rangs passent', () => {
    for (const r of RANGS) expect(passesRangWindow(r, 'regne', 'famille')).toBe(true)
  })

  it('borne MIN incluse + borne MAX incluse (fenêtre fermée)', () => {
    // [classe..ordre] : classe (min) et ordre (max) DOIVENT passer ; phylum/famille non.
    expect(passesRangWindow('classe', 'classe', 'ordre')).toBe(true)
    expect(passesRangWindow('ordre', 'classe', 'ordre')).toBe(true)
    expect(passesRangWindow('phylum', 'classe', 'ordre')).toBe(false)
    expect(passesRangWindow('famille', 'classe', 'ordre')).toBe(false)
  })

  it('fenêtre singleton [ordre..ordre] : seul ordre passe', () => {
    expect(passesRangWindow('ordre', 'ordre', 'ordre')).toBe(true)
    expect(passesRangWindow('classe', 'ordre', 'ordre')).toBe(false)
    expect(passesRangWindow('famille', 'ordre', 'ordre')).toBe(false)
  })

  it('rang hors whitelist (indexOf -1) sort de la fenêtre par construction', () => {
    expect(passesRangWindow('genre' as TaxonRangSupra, 'regne', 'famille')).toBe(false)
  })
})

describe('rangBoundsFromSeuilSens — adaptateur seuil+sens → bornes (T1)', () => {
  it('sens "haut" ⇒ [regne, seuil] (du haut JUSQU’AU seuil inclus)', () => {
    expect(rangBoundsFromSeuilSens('ordre', 'haut')).toEqual({ min: 'regne', max: 'ordre' })
    expect(rangBoundsFromSeuilSens('regne', 'haut')).toEqual({ min: 'regne', max: 'regne' })
    expect(rangBoundsFromSeuilSens('famille', 'haut')).toEqual({ min: 'regne', max: 'famille' })
  })

  it('sens "bas" ⇒ [seuil, famille] (du seuil inclus jusqu’au plancher)', () => {
    expect(rangBoundsFromSeuilSens('ordre', 'bas')).toEqual({ min: 'ordre', max: 'famille' })
    expect(rangBoundsFromSeuilSens('regne', 'bas')).toEqual({ min: 'regne', max: 'famille' })
    expect(rangBoundsFromSeuilSens('famille', 'bas')).toEqual({ min: 'famille', max: 'famille' })
  })

  it('TABLE DE VÉRITÉ 5 rangs × 2 sens (seuil = ordre) — borne incluse', () => {
    // sens 'haut', seuil 'ordre' ⇒ visible règne/phylum/classe/ORDRE, masqué famille.
    const visibleHaut = RANGS.filter((r) => {
      const { min, max } = rangBoundsFromSeuilSens('ordre', 'haut')
      return passesRangWindow(r, min, max)
    })
    expect(visibleHaut).toEqual(['regne', 'phylum', 'classe', 'ordre'])
    // sens 'bas', seuil 'ordre' ⇒ masqué règne/phylum/classe, visible ORDRE/famille.
    const visibleBas = RANGS.filter((r) => {
      const { min, max } = rangBoundsFromSeuilSens('ordre', 'bas')
      return passesRangWindow(r, min, max)
    })
    expect(visibleBas).toEqual(['ordre', 'famille'])
  })
})
