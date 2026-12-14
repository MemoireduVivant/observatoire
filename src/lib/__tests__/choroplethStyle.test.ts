// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-05-bas-choropleth-style-cle`, noyau pur de la clé `choropleth_style`
 * (AC2, AC3, AC4 : résolution, compaction, traduction des lignes legacy).
 */
import { describe, it, expect } from 'vitest'
import {
  ANALYSES_STYLABLES,
  N_CLASSES_STYLE,
  N_COULEURS_MAX_STOCKEES,
  compacterStyle,
  idDeRampe,
  rampeDeBibliotheque,
  resolveChoroplethStyle,
  resolveOutlineWidthFactor,
  styleStockeDepuisLignes,
} from '../choroplethStyle'
import { CHOROPLETH_RAMPS, DEFAULT_CHOROPLETH_CONFIG, resampleRamp, styleFromRow } from '../choroplethColors'
import { RAMP_LIBRARY, getRamp } from '../choropleth/rampLibrary'

/** Le défaut d'aujourd'hui, ÉCRIT EN DUR : ces tests doivent rougir si le statu quo change. */
const DEFAUT_OBS = {
  color_start: '#edf8e9',
  color_end: '#006d2c',
  ramp: ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c'],
  fill_opacity: 1,
  outline_color_light: null,
  outline_color_dark: null,
}

const PERSO = ['#111111', '#222222', '#333333']

describe('les analyses stylables', () => {
  it('sont celles du registre de rampes par défaut (obs, species)', () => {
    expect([...ANALYSES_STYLABLES].sort()).toEqual(Object.keys(CHOROPLETH_RAMPS).sort())
  })
})

describe('resolveChoroplethStyle : repli : statu quo, le défaut de chaque analyse', () => {
  // `(cas %#)` : vitest passe bien `[]` au test, mais l'étale pour le titre, qui s'affiche alors
  // « undefined » comme le premier cas. Le numéro garde les titres distincts (vitest 5, 2026-11-26).
  it.each([undefined, null, 'x', 42, [], {}])('valeur %j ⇒ les défauts d’aujourd’hui (cas %#)', (raw) => {
    const r = resolveChoroplethStyle(raw)
    expect(r.obs).toEqual(DEFAUT_OBS)
    expect(r.species).toEqual(styleFromRow(DEFAULT_CHOROPLETH_CONFIG.find((c) => c.metric === 'species')!))
  })

  it('une analyse absente garde son défaut, l’autre suit la clé', () => {
    const r = resolveChoroplethStyle({
      species: { ramp: PERSO, fill_opacity: 0.7, outline_color_light: '#abcdef', outline_color_dark: null },
    })
    expect(r.obs).toEqual(DEFAUT_OBS)
    expect(r.species).toEqual({
      color_start: '#111111',
      color_end: '#333333',
      ramp: PERSO,
      fill_opacity: 0.7,
      outline_color_light: '#abcdef',
      outline_color_dark: null,
    })
  })

  it('forme COMPACTE : l’identifiant se déplie en la rampe de bibliothèque à 5 classes', () => {
    const r = resolveChoroplethStyle({
      obs: { ramp_id: 'viridis', fill_opacity: 0.9, outline_color_light: null, outline_color_dark: '#ffffff' },
    })
    expect(r.obs.ramp).toEqual(resampleRamp([...getRamp('viridis')!.stops], N_CLASSES_STYLE))
    expect(r.obs.ramp).toHaveLength(5)
    expect(r.obs.color_start).toBe(r.obs.ramp[0])
    expect(r.obs.color_end).toBe(r.obs.ramp[4])
    expect(r.obs.outline_color_dark).toBe('#ffffff')
  })

  it('fail-open : identifiant inconnu (écrit en SQL) ⇒ les couleurs, sinon le défaut de l’analyse', () => {
    expect(
      resolveChoroplethStyle({ obs: { ramp_id: 'disparue', ramp: PERSO, fill_opacity: 1, outline_color_light: null, outline_color_dark: null } }).obs.ramp,
    ).toEqual(PERSO)
    expect(
      resolveChoroplethStyle({ obs: { ramp_id: 'disparue', fill_opacity: 1, outline_color_light: null, outline_color_dark: null } }).obs.ramp,
    ).toEqual(DEFAUT_OBS.ramp)
  })

  it('fail-open : valeurs illégales en base ⇒ chaque champ retombe, jamais un throw ni un NaN', () => {
    const r = resolveChoroplethStyle({
      obs: { ramp: ['#zzz', 'bleu'], fill_opacity: 7, outline_color_light: 'rouge', outline_color_dark: 12 },
    })
    expect(r.obs).toEqual(DEFAUT_OBS)
  })

  it('une analyse inconnue du code (orpheline) est ignorée', () => {
    const r = resolveChoroplethStyle({ fantome: { ramp: PERSO } }) as Record<string, unknown>
    expect(r.fantome).toBeUndefined()
  })

  it('le résultat ne partage aucune référence avec les défauts figés', () => {
    const r = resolveChoroplethStyle(undefined)
    r.obs.ramp.push('#000000')
    expect(resolveChoroplethStyle(undefined).obs.ramp).toHaveLength(5)
  })
})

describe('compaction (AC3) : une rampe de bibliothèque voyage par son identifiant', () => {
  it('chaque rampe du catalogue, telle que l’émet le sélecteur, se retrouve par son identifiant', () => {
    for (const r of RAMP_LIBRARY) {
      const emise = resampleRamp([...r.stops], N_CLASSES_STYLE)
      // Deux rampes du catalogue pourraient partager leurs 5 classes : on exige seulement que
      // l'identifiant retrouvé redonne EXACTEMENT les mêmes couleurs.
      expect(rampeDeBibliotheque(idDeRampe(emise)!)).toEqual(emise)
    }
  })

  it('insensible à la casse des hex', () => {
    const emise = rampeDeBibliotheque('blues')!.map((c) => c.toUpperCase())
    expect(idDeRampe(emise)).toBe('blues')
  })

  it('une rampe RETOUCHÉE (une couleur change) garde ses couleurs', () => {
    const retouchee = [...rampeDeBibliotheque('blues')!]
    retouchee[2] = '#000001'
    expect(idDeRampe(retouchee)).toBeNull()
    expect(compacterStyle({ obs: { ramp: retouchee, fill_opacity: 1, outline_color_light: null, outline_color_dark: null } })).toEqual({
      obs: { ramp: retouchee, fill_opacity: 1, outline_color_light: null, outline_color_dark: null },
    })
  })

  it('compacterStyle : identifiant OU couleurs, jamais les deux ; les orphelines sont écartées', () => {
    const style = {
      obs: { ramp: rampeDeBibliotheque('viridis')!, fill_opacity: 0.8, outline_color_light: null, outline_color_dark: null },
      species: { ramp: PERSO, fill_opacity: 1, outline_color_light: '#123456', outline_color_dark: null },
      fantome: { ramp: PERSO, fill_opacity: 1, outline_color_light: null, outline_color_dark: null },
    }
    expect(compacterStyle(style)).toEqual({
      obs: { ramp_id: 'viridis', fill_opacity: 0.8, outline_color_light: null, outline_color_dark: null },
      species: { ramp: PERSO, fill_opacity: 1, outline_color_light: '#123456', outline_color_dark: null },
    })
  })

  it('aller-retour : compacter puis résoudre rend les mêmes couleurs', () => {
    const style = resolveChoroplethStyle({
      obs: { ramp_id: 'magma', fill_opacity: 0.75, outline_color_light: null, outline_color_dark: null },
      species: { ramp: PERSO, fill_opacity: 0.5, outline_color_light: null, outline_color_dark: '#eeeeee' },
    })
    expect(resolveChoroplethStyle(compacterStyle(style))).toEqual(style)
  })
})

describe('styleStockeDepuisLignes (AC4) : la table legacy traduite dans la forme de la clé', () => {
  it('ligne complète ⇒ style compact (identifiant si la rampe vient du catalogue)', () => {
    const lignes = [
      { metric: 'obs', color_start: 'x', color_end: 'y', ramp: rampeDeBibliotheque('greens')!, fill_opacity: 0.9, outline_color_light: null, outline_color_dark: null },
      { metric: 'species', color_start: '#111111', color_end: '#333333', ramp: PERSO, fill_opacity: 1, outline_color_light: null, outline_color_dark: '#ffffff' },
    ]
    expect(styleStockeDepuisLignes(lignes)).toEqual({
      obs: { ramp_id: 'greens', fill_opacity: 0.9, outline_color_light: null, outline_color_dark: null },
      species: { ramp: PERSO, fill_opacity: 1, outline_color_light: null, outline_color_dark: '#ffffff' },
    })
  })

  it('ligne LEGACY (2 couleurs, rampe vide, sans opacité) ⇒ rampe 2 stops, opacité 1, contours null', () => {
    expect(styleStockeDepuisLignes([{ metric: 'obs', color_start: '#aaaaaa', color_end: '#bbbbbb', ramp: [] }])).toEqual({
      obs: { ramp: ['#aaaaaa', '#bbbbbb'], fill_opacity: 1, outline_color_light: null, outline_color_dark: null },
    })
  })

  it('table vide ⇒ clé vide ⇒ défauts ; ligne orpheline ⇒ ignorée', () => {
    expect(styleStockeDepuisLignes([])).toEqual({})
    expect(styleStockeDepuisLignes([{ metric: 'fantome', color_start: '#aaaaaa', color_end: '#bbbbbb' }])).toEqual({})
  })
})

describe('compacterStyle : rampe legacy trop longue pour le schéma', () => {
  it('la rééchantillonne au plafond au lieu de produire une clé que le schéma refuserait', () => {
    const longue = Array.from({ length: 12 }, (_, i) => `#${(i * 20).toString(16).padStart(2, '0')}0000`)
    const sortie = compacterStyle({ obs: { ramp: longue, fill_opacity: 1, outline_color_light: null, outline_color_dark: null } })
    expect(sortie.obs?.ramp).toHaveLength(N_COULEURS_MAX_STOCKEES)
    expect(sortie.obs?.ramp?.[0]).toBe(longue[0])
  })
})

describe('épaisseur des contours (backlog-admin-26, AC2) : un champ racine, à côté des analyses', () => {
  const STYLE = {
    obs: { ramp: rampeDeBibliotheque('viridis')!, fill_opacity: 0.8, outline_color_light: null, outline_color_dark: null },
  }
  const COMPACT = { obs: { ramp_id: 'viridis', fill_opacity: 0.8, outline_color_light: null, outline_color_dark: null } }

  // `(cas %#)` : même raison que plus haut, la ligne `[]` s'afficherait « undefined ».
  it.each([undefined, null, {}, 'x', 42, [], { outline_width_factor: 0.75 }, { outline_width_factor: 2 }, { outline_width_factor: Number.NaN }, { outline_width_factor: '1' }, { outline_width_factor: -0.5 }])(
    'resolveOutlineWidthFactor(%j) ⇒ 1, le statu quo (cas %#)',
    (raw) => {
      expect(resolveOutlineWidthFactor(raw)).toBe(1)
    },
  )

  it.each([0, 0.5, 1, 1.5])('un cran légal (%s) passe tel quel', (f) => {
    expect(resolveOutlineWidthFactor({ ...COMPACT, outline_width_factor: f })).toBe(f)
  })

  it('compacterStyle(styles, 1) rend exactement l’objet d’avant : le champ est omis', () => {
    expect(compacterStyle(STYLE, 1)).toEqual(COMPACT)
    expect(compacterStyle(STYLE)).toEqual(COMPACT)
    expect(Object.hasOwn(compacterStyle(STYLE, 1), 'outline_width_factor')).toBe(false)
  })

  it('compacterStyle(styles, 0,5) ajoute le champ racine ; 0 aussi (un cran, pas une absence)', () => {
    expect(compacterStyle(STYLE, 0.5)).toEqual({ ...COMPACT, outline_width_factor: 0.5 })
    expect(compacterStyle(STYLE, 0)).toEqual({ ...COMPACT, outline_width_factor: 0 })
    expect(compacterStyle({}, 1.5)).toEqual({ outline_width_factor: 1.5 })
  })

  it('resolveChoroplethStyle ignore le champ racine : même valeur avec ou sans', () => {
    expect(resolveChoroplethStyle({ ...COMPACT, outline_width_factor: 0.5 })).toEqual(resolveChoroplethStyle(COMPACT))
  })
})
