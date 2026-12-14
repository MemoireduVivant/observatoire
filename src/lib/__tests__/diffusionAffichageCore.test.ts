// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import {
  DEFAULT_DIFFUSION_AFFICHAGE,
  DEFAULT_DIFFUSION_AFFICHAGE_CONFIG,
  SIGNAUX_DIFFUSION,
  compteursCarteDiffusionVisible,
  encartDiffusionVisible,
  hachuresDiffusionVisible,
  pilulesDiffusionVisible,
  resolveDiffusionAffichage,
  sanitizeStoredDiffusionAffichage,
} from '../diffusionAffichageCore'

const TOUT_VRAI = { encart: true, hachures: true, pilules: true, compteursCarte: true }
const TOUT_FAUX = { encart: false, hachures: false, pilules: false, compteursCarte: false }

describe('diffusion_affichage : résolveur (AC1, AC2)', () => {
  it('quatre signaux, tous vrais sans ligne en base', () => {
    expect(SIGNAUX_DIFFUSION).toEqual(['encart', 'hachures', 'pilules', 'compteursCarte'])
    expect(resolveDiffusionAffichage(undefined)).toEqual(TOUT_VRAI)
    expect(resolveDiffusionAffichage({})).toEqual(TOUT_VRAI)
    expect(resolveDiffusionAffichage(DEFAULT_DIFFUSION_AFFICHAGE_CONFIG)).toEqual(TOUT_VRAI)
    expect(DEFAULT_DIFFUSION_AFFICHAGE).toEqual(TOUT_VRAI)
  })

  it('les quatre à false explicites : rendus tels quels, jamais remplacés par le défaut', () => {
    expect(resolveDiffusionAffichage(TOUT_FAUX)).toEqual(TOUT_FAUX)
  })

  it.each(SIGNAUX_DIFFUSION)('un false explicite sur %s ne coupe que ce signal', (signal) => {
    expect(resolveDiffusionAffichage({ [signal]: false })).toEqual({ ...TOUT_VRAI, [signal]: false })
  })

  it.each([null, 'non', 0, [], { a: 1 }])('repli champ par champ : un champ %j non booléen vaut true', (v) => {
    expect(resolveDiffusionAffichage({ encart: v, hachures: false })).toEqual({ ...TOUT_VRAI, hachures: false })
  })

  it.each([null, 3, 'encart', [false], true])('ligne illisible %j : tout vrai', (stored) => {
    expect(resolveDiffusionAffichage(stored)).toEqual(TOUT_VRAI)
  })

  it('ancienne forme `mode` (abandonnée avant tout usage, T0) : aucun champ connu, tout vrai', () => {
    for (const mode of ['etiquette', 'compteur', 'les_deux']) expect(resolveDiffusionAffichage({ mode })).toEqual(TOUT_VRAI)
  })

  it('les prédicats lisent chacun leur signal, et rien d’autre', () => {
    expect(encartDiffusionVisible({ ...TOUT_FAUX, encart: true })).toBe(true)
    expect(hachuresDiffusionVisible({ ...TOUT_FAUX, hachures: true })).toBe(true)
    expect(pilulesDiffusionVisible({ ...TOUT_FAUX, pilules: true })).toBe(true)
    expect(compteursCarteDiffusionVisible({ ...TOUT_FAUX, compteursCarte: true })).toBe(true)
    for (const p of [encartDiffusionVisible, hachuresDiffusionVisible, pilulesDiffusionVisible, compteursCarteDiffusionVisible]) {
      expect(p(TOUT_FAUX)).toBe(false)
      expect(p(TOUT_VRAI)).toBe(true)
    }
  })

  it('les défauts sont gelés : une mutation en place ne peut pas les empoisonner', () => {
    expect(Object.isFrozen(DEFAULT_DIFFUSION_AFFICHAGE_CONFIG)).toBe(true)
    expect(Object.isFrozen(DEFAULT_DIFFUSION_AFFICHAGE)).toBe(true)
    expect(Object.isFrozen(resolveDiffusionAffichage({}))).toBe(true)
  })
})

describe('sanitizeStoredDiffusionAffichage (re-post de l’écran admin)', () => {
  it('préserve l’absence, garde les booléens connus, écarte le reste', () => {
    expect(sanitizeStoredDiffusionAffichage(undefined)).toEqual({})
    expect(sanitizeStoredDiffusionAffichage({})).toEqual({})
    expect(sanitizeStoredDiffusionAffichage({ encart: false, autre: 1 })).toEqual({ encart: false })
    expect(sanitizeStoredDiffusionAffichage({ hachures: 'non', pilules: true })).toEqual({ pilules: true })
    expect(sanitizeStoredDiffusionAffichage({ mode: 'compteur' })).toEqual({})
    expect(sanitizeStoredDiffusionAffichage('les_deux')).toEqual({})
    expect(sanitizeStoredDiffusionAffichage([false])).toEqual({})
  })
})

describe('diffusion_affichage : schéma d’écriture strict (AC4)', () => {
  it('accepte les quatre booléens, et l’objet vide', async () => {
    const { ADMIN_SCHEMAS } = await import('../adminSchemas')
    const schema = ADMIN_SCHEMAS.diffusion_affichage
    expect(schema.safeParse({}).success).toBe(true)
    expect(schema.safeParse(TOUT_FAUX).success).toBe(true)
    expect(schema.safeParse({ encart: false }).success).toBe(true)
  })

  it.each([{ mode: 'les_deux' }, { encart: false, autre: true }, { pilules: 'non' }, { hachures: null }])(
    'refuse %j (le pendant tolérant est le résolveur)',
    async (charge) => {
      const { ADMIN_SCHEMAS } = await import('../adminSchemas')
      expect(ADMIN_SCHEMAS.diffusion_affichage.safeParse(charge).success).toBe(false)
    },
  )
})
