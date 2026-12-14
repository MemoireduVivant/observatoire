// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fiche-espece-perimetre-sous-especes` (AC14 à AC17, AC23) : l'axe « Espèce seule /
 * avec ses sous-espèces » traverse le réducteur, les gardes « vide », les deux sérialiseurs d'URL et
 * la restauration au montage.
 *
 * ⚠️ Aucune de ces places n'est gardée par le compilateur (Fait 7 : pas de `satisfies`, pas de
 * `never`, le réducteur finit en `return state`). Un oubli ne casse rien : le choix se perd au
 * partage, ou « Tout effacer » ne le retire pas. D'où un test par emplacement, aller-retour compris.
 */
import { describe, it, expect } from 'vitest'
import {
  EMPTY_FICHE_FILTERS,
  reduceFicheFilterEvent,
  resetFicheFilters,
  isFicheFilterEmpty,
  isFicheFilterUserEmpty,
  resolveInitialFicheFilters,
  vueSousEnsemble,
} from '../filterEngine'
import {
  groupeSousEspecesActif,
  libellePerimetreEspece,
  PARAM_SOUS_ESPECES,
} from '../perimetreEspece'
import {
  serializeGeoFilters,
  serializeStatsFilters,
  parseGeoFilterSearchParams,
  isGeoFilterEmpty,
} from '../geoFilterParams'
import { serializeFicheShareState, parseFicheShareState, buildFicheRestoreOptions } from '../ficheShareState'
import type { FicheFilterState } from '../types'
import type { FicheFilterEvent } from '@/types/fiche'

const evPerimetre = (value: 'seule' | 'avec_sous_especes'): FicheFilterEvent => ({
  axis: 'perimetreEspece',
  value,
  source: 'test',
})

const AVEC: FicheFilterState = { ...EMPTY_FICHE_FILTERS, perimetreEspece: 'avec_sous_especes' }

describe('perimetreEspece : réducteur (bascule, retrait, reset)', () => {
  it('défaut : « Espèce seule », sans aucun axe contraint', () => {
    expect(EMPTY_FICHE_FILTERS.perimetreEspece).toBe('seule')
    expect(resetFicheFilters().perimetreEspece).toBe('seule')
    expect(groupeSousEspecesActif(EMPTY_FICHE_FILTERS)).toBe(false)
  })

  it('bascule sur « avec ses sous-espèces », puis revient', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evPerimetre('avec_sous_especes'))
    expect(s1.perimetreEspece).toBe('avec_sous_especes')
    expect(groupeSousEspecesActif(s1)).toBe(true)
    const s2 = reduceFicheFilterEvent(s1, evPerimetre('seule'))
    expect(s2.perimetreEspece).toBe('seule')
    expect(groupeSousEspecesActif(s2)).toBe(false)
  })

  it('ne touche aucun autre axe', () => {
    const base: FicheFilterState = { ...EMPTY_FICHE_FILTERS, temporal: 5, annee: { min: 2000, max: null } }
    const s = reduceFicheFilterEvent(base, evPerimetre('avec_sous_especes'))
    expect(s).toEqual({ ...base, perimetreEspece: 'avec_sous_especes' })
  })

  it('valeur absente (état antérieur à la story) = « Espèce seule »', () => {
    const { perimetreEspece: _omis, ...sans } = EMPTY_FICHE_FILTERS
    expect(groupeSousEspecesActif(sans as FicheFilterState)).toBe(false)
  })

  it('« Tout effacer » (reset) revient à « Espèce seule »', () => {
    expect(resetFicheFilters()).toEqual({ ...resetFicheFilters(), perimetreEspece: 'seule' })
    expect(groupeSousEspecesActif(resetFicheFilters())).toBe(false)
  })
})

describe('perimetreEspece : gardes « vide » (D2)', () => {
  it('compte comme un filtre utilisateur', () => {
    expect(isFicheFilterEmpty(AVEC)).toBe(false)
    expect(isFicheFilterUserEmpty(AVEC, null)).toBe(false)
    // Même avec le seul défaut année admin par ailleurs.
    expect(isFicheFilterUserEmpty({ ...AVEC, annee: { min: 2000, max: null } }, 2000)).toBe(false)
  })

  it('« Espèce seule » ne compte pas', () => {
    expect(isFicheFilterEmpty(EMPTY_FICHE_FILTERS)).toBe(true)
    expect(isFicheFilterUserEmpty(EMPTY_FICHE_FILTERS, null)).toBe(true)
  })
})

describe('vueSousEnsemble : le bandeau « Vue filtrée » ne ment pas (D2, AC15)', () => {
  it('le choix SEUL n’est pas une vue d’un sous-ensemble (on explore un ensemble plus grand)', () => {
    expect(vueSousEnsemble(AVEC, null)).toBe(false)
    expect(vueSousEnsemble({ ...AVEC, annee: { min: 2000, max: null } }, 2000)).toBe(false)
  })

  it('le choix + un autre axe ⇒ vue d’un sous-ensemble', () => {
    expect(vueSousEnsemble({ ...AVEC, temporal: 5 }, null)).toBe(true)
    expect(vueSousEnsemble({ ...AVEC, annee: { min: 2010, max: null } }, 2000)).toBe(true)
  })

  it('sans le choix, identique à !isFicheFilterUserEmpty', () => {
    for (const s of [
      EMPTY_FICHE_FILTERS,
      { ...EMPTY_FICHE_FILTERS, temporal: 5 },
      { ...EMPTY_FICHE_FILTERS, annee: { min: 2000, max: null } },
      { ...EMPTY_FICHE_FILTERS, geographic: '80021' },
    ] as FicheFilterState[]) {
      expect(vueSousEnsemble(s, 2000)).toBe(!isFicheFilterUserEmpty(s, 2000))
    }
  })
})

describe('libellePerimetreEspece : singulier / pluriel, sans nombre (D6)', () => {
  it('une sous-espèce', () => {
    expect(libellePerimetreEspece(1)).toBe('Avec sa sous-espèce')
  })
  it('plusieurs', () => {
    expect(libellePerimetreEspece(2)).toBe('Avec ses sous-espèces')
    expect(libellePerimetreEspece(5)).toBe('Avec ses sous-espèces')
  })
})

describe('sérialiseurs : aller-retour URL (AC16, AC17, AC23)', () => {
  it('le paramètre est `sse`', () => {
    expect(PARAM_SOUS_ESPECES).toBe('sse')
  })

  it('défaut : aucun paramètre (URLs nues)', () => {
    expect(serializeGeoFilters(EMPTY_FICHE_FILTERS).toString()).toBe('')
    expect(serializeStatsFilters(EMPTY_FICHE_FILTERS, null, undefined).toString()).toBe('')
    expect(serializeFicheShareState(EMPTY_FICHE_FILTERS).toString()).toBe('')
  })

  it('carte / stats : `sse=1`, relu par le parseur serveur', () => {
    const geo = serializeGeoFilters(AVEC)
    expect(geo.get('sse')).toBe('1')
    expect(parseGeoFilterSearchParams(geo).sousEspeces).toBe(true)
    expect(serializeStatsFilters(AVEC, null, undefined).get('sse')).toBe('1')
  })

  it('le parseur serveur est strict : seul `1` compte', () => {
    for (const v of ['0', 'true', 'oui', '', '2']) {
      expect(parseGeoFilterSearchParams(new URLSearchParams(`sse=${v}`)).sousEspeces).toBe(false)
    }
    expect(parseGeoFilterSearchParams(new URLSearchParams('')).sousEspeces).toBe(false)
  })

  it('`sse` ne rend pas un filtre non vide côté serveur (périmètre, pas filtre)', () => {
    expect(isGeoFilterEmpty(parseGeoFilterSearchParams(new URLSearchParams('sse=1')))).toBe(true)
  })

  it('lien de partage : `sse=1` sérialisé puis restauré', () => {
    const state: FicheFilterState = { ...AVEC, annee: { min: 2000, max: null } }
    const qs = serializeFicheShareState(state)
    expect(qs.get('sse')).toBe('1')
    const parsed = parseFicheShareState(qs)
    expect(parsed.filters.perimetreEspece).toBe('avec_sous_especes')
    expect(parsed.filters.annee).toEqual({ min: 2000, max: null })
  })

  it('lien sans `sse` : l’axe n’est pas posé (omis du Partial)', () => {
    const parsed = parseFicheShareState('annee_min=2000')
    expect('perimetreEspece' in parsed.filters).toBe(false)
  })
})

describe('restauration au montage : le choix n’existe que là où il est disponible (AC4, AC16)', () => {
  it('fiche espèce avec sous-espèces : `sse=1` ouvre en mode groupe', () => {
    const out = buildFicheRestoreOptions('sse=1&annee_min=2000', 'espece', { perimetreEspeceDisponible: true })
    expect(out.filters?.perimetreEspece).toBe('avec_sous_especes')
  })

  it('fiche sans sous-espèce (ou de sous-espèce) : `sse=1` ignoré', () => {
    const out = buildFicheRestoreOptions('sse=1&annee_min=2000', 'espece', { perimetreEspeceDisponible: false })
    expect(out.filters?.perimetreEspece).toBe('seule')
    expect(out.filters?.annee).toEqual({ min: 2000, max: null })
  })

  it('`sse=1` seul sur une fiche où il est indisponible : aucun état explicite (le défaut admin s’applique)', () => {
    expect(buildFicheRestoreOptions('sse=1', 'espece', { perimetreEspeceDisponible: false })).toEqual({})
  })

  it('fiche taxon : `sse=1` ignoré', () => {
    expect(buildFicheRestoreOptions('sse=1', 'taxon')).toEqual({})
  })

  it('état initial explicite restauré : `resolveInitialFicheFilters` le garde', () => {
    const out = buildFicheRestoreOptions('sse=1', 'espece', { perimetreEspeceDisponible: true })
    const init = resolveInitialFicheFilters({ filters: out.filters, defautAnneeDebut: 2000 })
    expect(init.perimetreEspece).toBe('avec_sous_especes')
  })
})
