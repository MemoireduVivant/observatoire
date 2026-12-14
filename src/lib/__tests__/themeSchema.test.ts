// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-07-theme-anatomie` : le schéma Zod de la clé `theme`, à l'écriture et au
 * preview.
 *
 * ⚠️ `themeSchema` n'est pas `.strict()` : un champ que le type stocké déclare et que le schéma
 * ignore est RETIRÉ EN SILENCE, à l'écriture comme au preview. Le POST réussit, le toast est
 * vert, la couleur n'arrive jamais. D'où la garde de parité (AC10), qui couvre d'avance les
 * champs des stories 17 à 20.
 */
import { describe, it, expect } from 'vitest'
import { ADMIN_SCHEMAS, previewAdminConfigSchema, themeSchema } from '../adminSchemas'
import { CHAMPS_THEME, DEFAULT_THEME } from '../themeResolve'

const SEPT = ['#000001', '#000002', '#000003', '#000004', '#000005', '#000006', '#000007']

describe('AC8 — chart_ramp : exactement 7 couleurs', () => {
  it.each([
    ['6 couleurs', SEPT.slice(0, 6), false],
    ['7 couleurs', SEPT, true],
    ['8 couleurs', [...SEPT, '#000008'], false],
  ])('%s', (_cas, chart_ramp, accepte) => {
    const valeur = { primary_ramp: ['#111111'], chart_ramp }
    expect(ADMIN_SCHEMAS.theme.safeParse(valeur).success).toBe(accepte)
    expect(previewAdminConfigSchema.safeParse({ theme: valeur }).success).toBe(accepte)
  })

  it('chart_ramp reste optionnel (absent ⇒ le noyau rend la rampe par défaut)', () => {
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'] }).success).toBe(true)
  })

  it('le défaut de la clé passe le schéma d’écriture', () => {
    expect(ADMIN_SCHEMAS.theme.safeParse(DEFAULT_THEME).success).toBe(true)
  })
})

describe('AC10 — parité type stocké ↔ schéma', () => {
  it('chaque champ du type stocké figure dans themeSchema, et réciproquement', () => {
    expect(Object.keys(themeSchema.shape).sort()).toEqual(Object.keys(CHAMPS_THEME).sort())
  })

  it('le schéma d’écriture de `theme` EST themeSchema (pas une copie qui divergerait)', () => {
    expect(ADMIN_SCHEMAS.theme).toBe(themeSchema)
  })

  it('aucun champ du défaut n’est retiré en silence par le schéma', () => {
    const parse = themeSchema.parse(DEFAULT_THEME)
    expect(parse).toEqual(DEFAULT_THEME)
  })
})

describe('Story backlog-admin-20 — stat_inactive_color', () => {
  it('écriture : optionnel, hex à 6 chiffres', () => {
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], stat_inactive_color: '#374151' }).success).toBe(true)
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], stat_inactive_color: 'gris' }).success).toBe(false)
  })

  it('le champ survit au schéma (jamais retiré en silence)', () => {
    expect(themeSchema.parse({ primary_ramp: ['#111111'], stat_inactive_color: '#374151' })).toMatchObject({
      stat_inactive_color: '#374151',
    })
  })
})

describe('Story backlog-admin-18 : spinner_color', () => {
  it('écriture : optionnel, hex à 6 chiffres (jamais `oklch` ni `var()`)', () => {
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], spinner_color: '#1d4ed8' }).success).toBe(true)
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], spinner_color: 'var(--color-amber-600)' }).success).toBe(false)
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'] }).success).toBe(true)
  })

  it('le champ survit au schéma (jamais retiré en silence)', () => {
    expect(themeSchema.parse({ primary_ramp: ['#111111'], spinner_color: '#1d4ed8' })).toMatchObject({
      spinner_color: '#1d4ed8',
    })
  })
})

describe('Story backlog-admin-19 : field_border_color', () => {
  it('écriture : optionnel, hex à 6 chiffres, sans alpha (l’alpha reste dans la classe)', () => {
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], field_border_color: '#1d4ed8' }).success).toBe(true)
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], field_border_color: 'var(--color-amber-200)' }).success).toBe(false)
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], field_border_color: '#fee68580' }).success).toBe(false)
  })

  it('le champ survit au schéma (jamais retiré en silence)', () => {
    expect(themeSchema.parse({ primary_ramp: ['#111111'], field_border_color: '#1d4ed8' })).toMatchObject({
      field_border_color: '#1d4ed8',
    })
  })
})

describe('Story backlog-admin-34 : muted_text_color', () => {
  it('écriture : optionnel, hex à 6 chiffres', () => {
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], muted_text_color: '#4a5565' }).success).toBe(true)
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'] }).success).toBe(true)
    for (const refuse of ['gris', '#abcd', 42]) {
      expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], muted_text_color: refuse }).success, String(refuse)).toBe(false)
    }
  })

  it('le champ survit au schéma (jamais retiré en silence)', () => {
    expect(themeSchema.parse({ primary_ramp: ['#111111'], muted_text_color: '#4a5565' })).toMatchObject({
      muted_text_color: '#4a5565',
    })
  })
})

describe('Story backlog-sommaire-3b : toc_text_color et toc_accent_color', () => {
  it.each(['toc_text_color', 'toc_accent_color'])('%s : écriture optionnelle, hex à 6 chiffres (jamais `var()`)', (champ) => {
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], [champ]: '#1e3a8a' }).success).toBe(true)
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'] }).success).toBe(true)
    for (const refuse of ['vert', 'var(--color-primary-ink-site)', '#1e3a8a80', 42]) {
      expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], [champ]: refuse }).success, String(refuse)).toBe(false)
    }
  })

  it.each(['toc_text_color', 'toc_accent_color'])('%s survit au schéma (jamais retiré en silence)', (champ) => {
    expect(themeSchema.parse({ primary_ramp: ['#111111'], [champ]: '#1e3a8a' })).toMatchObject({ [champ]: '#1e3a8a' })
  })
})

describe('AC9 — preview PARTIEL côté preview seulement', () => {
  it('`{ theme: { accent_color } }` est accepté par le schéma de preview', () => {
    expect(previewAdminConfigSchema.safeParse({ theme: { accent_color: '#ffe600' } }).success).toBe(true)
  })

  it('l’écriture garde primary_ramp obligatoire', () => {
    expect(ADMIN_SCHEMAS.theme.safeParse({ accent_color: '#ffe600' }).success).toBe(false)
  })

  it('un champ invalide reste refusé au preview (partiel ≠ permissif)', () => {
    expect(previewAdminConfigSchema.safeParse({ theme: { accent_color: 'jaune' } }).success).toBe(false)
    expect(previewAdminConfigSchema.safeParse({ theme: { primary_ramp: [] } }).success).toBe(false)
  })

  it('AC-BAS-6 — chaque champ actuel, seul, est accepté au preview', () => {
    const SEUL: Record<keyof typeof CHAMPS_THEME, unknown> = {
      primary_ramp: ['#111111'],
      background_ramp: ['#222222', '#333333'],
      chart_ramp: SEPT,
      background_auto: false,
      accent_color: '#ffe600',
      polygon_color_light: '#444444',
      polygon_color_dark: '#555555',
      icon_color: '#666666',
      stat_inactive_color: '#374151',
      spinner_color: '#1d4ed8',
      field_border_color: '#1d4ed8',
      muted_text_color: '#374151',
      on_accent_text: 'white',
      // Story backlog-sommaire-3b (AC7, AC8) : les deux couleurs du sommaire, prévisualisables dès leur création.
      toc_text_color: '#1e3a8a',
      toc_accent_color: '#7c2d12',
    }
    for (const [champ, valeur] of Object.entries(SEUL)) {
      expect(previewAdminConfigSchema.safeParse({ theme: { [champ]: valeur } }).success, champ).toBe(true)
    }
  })
})

describe('Story backlog-admin-29 — on_accent_text', () => {
  it.each(['auto', 'white', 'dark'])('écriture : « %s » accepté et gardé', (choix) => {
    expect(themeSchema.parse({ primary_ramp: ['#111111'], on_accent_text: choix })).toMatchObject({ on_accent_text: choix })
  })

  it.each([['blanc'], ['#ffffff'], [42]])('écriture : %s refusé', (valeur) => {
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], on_accent_text: valeur }).success).toBe(false)
  })

  it('optionnel : absent, le noyau rend l’automatique', () => {
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'] }).success).toBe(true)
  })
})

describe('Story backlog-chargement-orbes : spinner_orbe_taille_fiche', () => {
  const avec = (v: unknown) => ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'], spinner_orbe_taille_fiche: v }).success

  it('écriture : entier de 64 à 240 px, optionnel ; hors bornes refusé, jamais ramené dans les bornes', () => {
    expect(avec(64)).toBe(true)
    expect(avec(160)).toBe(true)
    expect(avec(240)).toBe(true)
    expect(avec(63)).toBe(false)
    expect(avec(241)).toBe(false)
    expect(avec(150.5)).toBe(false)
    expect(avec('160')).toBe(false)
    expect(ADMIN_SCHEMAS.theme.safeParse({ primary_ramp: ['#111111'] }).success).toBe(true)
  })

  it('prévisualisable, et le champ survit au schéma', () => {
    expect(previewAdminConfigSchema.safeParse({ theme: { spinner_orbe_taille_fiche: 200 } }).success).toBe(true)
    expect(themeSchema.parse({ primary_ramp: ['#111111'], spinner_orbe_taille_fiche: 200 })).toMatchObject({ spinner_orbe_taille_fiche: 200 })
  })
})
