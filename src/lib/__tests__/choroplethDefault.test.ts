// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/lib/choroplethDefault.ts (story backlog-choropleth-d, D1/D6).
 *
 * Le résolveur est le patron `shareConfig.ts` : fonction PURE (aucun `pool`), deep-merge
 * sur des défauts EN DUR, jamais de throw. Distinction clé (auto-activation accueil, D2/D4) :
 *  - raw ABSENT (vierge : Couesnon/AuRA) ⇒ `null` = « aucun défaut configuré » = comportement
 *    actuel (choroplèthe OFF). AC7.
 *  - raw PRÉSENT ⇒ `ChoroplethDefaultResolved` (deep-mergé, filtre validé). Auto-activation.
 *
 * D6 : le filtre stocké est un IDENTIFIANT taxo (rang whitelisté + valeur), jamais un libellé.
 * Un filtre illisible (rang hors whitelist, id espèce non entier) est DROPPÉ vers `null` sans
 * throw — la métrique, elle, survit.
 */
import { describe, it, expect } from 'vitest'
import {
  resolveChoroplethDefault,
  CHOROPLETH_DEFAULT_HARD,
} from '../choroplethDefault'
import { CHOROPLETH_RAMPS } from '../choroplethColors'

// ─── raw absent ⇒ null (vierge, AC7) ──────────────────────────────────────────

describe('resolveChoroplethDefault — raw absent ⇒ null (comportement actuel)', () => {
  it('undefined ⇒ null', () => {
    expect(resolveChoroplethDefault(undefined)).toBeNull()
  })
  it('null ⇒ null', () => {
    expect(resolveChoroplethDefault(null)).toBeNull()
  })
  it('non-objet (garbage SQL) ⇒ null sans throw', () => {
    expect(resolveChoroplethDefault('obs' as unknown as null)).toBeNull()
    expect(resolveChoroplethDefault(42 as unknown as null)).toBeNull()
  })
})

// ─── deep-merge sur les défauts en dur (D1) ───────────────────────────────────

describe('resolveChoroplethDefault — deep-merge sur défauts en dur (D1)', () => {
  it('objet vide ⇒ défaut dur obs/sans filtre (configuré mais rien dit)', () => {
    expect(resolveChoroplethDefault({})).toEqual({ metric: 'obs', filtre: null })
  })

  it('metric seule ⇒ filtre complété à null', () => {
    expect(resolveChoroplethDefault({ metric: 'species' })).toEqual({ metric: 'species', filtre: null })
  })

  it('metric illisible ⇒ repli sur obs (deep-merge, jamais de throw)', () => {
    expect(resolveChoroplethDefault({ metric: 'garbage' as never })).toEqual({ metric: 'obs', filtre: null })
  })

  it('TOUTE analyse déclarée est PRÉSERVÉE — la whitelist est dérivée, pas recopiée', () => {
    // ⚠️ Revue adverse de `backlog-choroplethe-analyses-generiques` : ce résolveur portait
    // `raw.metric === 'species' ? 'species' : 'obs'`, deux littéraux codés en dur. Une
    // troisième analyse posée en défaut par un tenant était donc RÉÉCRITE en `'obs'`, en
    // silence : la home s'ouvrait sur les observations et `/admin/carte` pré-cochait
    // « Observations ». L'admin relisait un repli en croyant relire son réglage — pas
    // « inaccessible », FAUX.
    //
    // ⚠️ Ce test itère `CHOROPLETH_RAMPS` (la whitelist serveur-safe, que le compilateur
    // force à couvrir toute analyse du registre) : c'est ce qui le fait MORDRE le jour où
    // une 3ᵉ analyse arrive — un ternaire binaire réintroduit ici rougirait aussitôt.
    for (const id of Object.keys(CHOROPLETH_RAMPS)) {
      expect(resolveChoroplethDefault({ metric: id as never })).toEqual({ metric: id, filtre: null })
    }
  })

  it('filtre seul ⇒ metric complétée à obs', () => {
    const r = resolveChoroplethDefault({ filtre: { rang: 'groupe', valeur: 'Oiseaux', label: 'Oiseaux' } })
    expect(r).toEqual({ metric: 'obs', filtre: { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' } })
  })
})

// ─── validation du filtre stocké (D6) ─────────────────────────────────────────

describe('resolveChoroplethDefault — filtre validé via makeChoroplethFiltre (D6)', () => {
  it('supra : {rang, valeur} ⇒ ChoroplethFiltre kind supra', () => {
    const r = resolveChoroplethDefault({ metric: 'species', filtre: { rang: 'famille', valeur: 'Canidae', label: 'Canidés' } })
    expect(r).toEqual({ metric: 'species', filtre: { kind: 'supra', rang: 'famille', id: 'Canidae', label: 'Canidés' } })
  })

  it('espèce : valeur = cd_ref_sp entier ⇒ ChoroplethFiltre kind espece (id number)', () => {
    const r = resolveChoroplethDefault({ metric: 'obs', filtre: { rang: 'espece', valeur: '60585', label: 'Vulpes vulpes' } })
    expect(r).toEqual({ metric: 'obs', filtre: { kind: 'espece', rang: 'espece', id: 60585, label: 'Vulpes vulpes' } })
  })

  it('label absent ⇒ replié sur la valeur (jamais undefined)', () => {
    const r = resolveChoroplethDefault({ filtre: { rang: 'groupe', valeur: 'Oiseaux' } })
    expect(r?.filtre?.label).toBe('Oiseaux')
  })

  it('rang hors whitelist ⇒ filtre DROPPÉ à null, metric survit (sans throw)', () => {
    const r = resolveChoroplethDefault({ metric: 'species', filtre: { rang: 'genre' as never, valeur: 'Vulpes' } })
    expect(r).toEqual({ metric: 'species', filtre: null })
  })

  it('id espèce non entier ⇒ filtre DROPPÉ à null (D6)', () => {
    const r = resolveChoroplethDefault({ filtre: { rang: 'espece', valeur: 'Renard roux' } })
    expect(r).toEqual({ metric: 'obs', filtre: null })
  })

  it('supra à valeur blanche (écriture DB hors-UI) ⇒ filtre DROPPÉ à null, pas de filtre fantôme', () => {
    const r = resolveChoroplethDefault({ metric: 'species', filtre: { rang: 'groupe', valeur: '   ' } })
    expect(r).toEqual({ metric: 'species', filtre: null })
  })

  it('filtre = null explicite ⇒ null', () => {
    expect(resolveChoroplethDefault({ metric: 'species', filtre: null })).toEqual({ metric: 'species', filtre: null })
  })
})

// ─── constante dure gelée ─────────────────────────────────────────────────────

describe('CHOROPLETH_DEFAULT_HARD', () => {
  it('est obs / sans filtre — le statu quo', () => {
    expect(CHOROPLETH_DEFAULT_HARD).toEqual({ metric: 'obs', filtre: null })
  })
  it('est gelée (muter lève)', () => {
    expect(() => {
      ;(CHOROPLETH_DEFAULT_HARD as { metric: string }).metric = 'species'
    }).toThrow(TypeError)
  })
})
