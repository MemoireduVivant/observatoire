// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-05-bas-choropleth-style-cle`, AC2 et AC3 : le schéma d'écriture de
 * `choropleth_style`, et le fait que le schéma preview soit le MÊME objet (AC-BAS-6).
 */
import { describe, it, expect } from 'vitest'
import { ADMIN_SCHEMAS, previewAdminConfigSchema } from '../adminSchemas'

const schema = ADMIN_SCHEMAS.choropleth_style
const ok = (v: unknown) => schema.safeParse(v).success

const ANALYSE = { fill_opacity: 0.8, outline_color_light: null, outline_color_dark: '#ffffff' }

describe('choropleth_style : ce que le schéma accepte', () => {
  it('l’objet vide (aucune analyse réglée)', () => expect(ok({})).toBe(true))
  it('une analyse par identifiant de bibliothèque', () => expect(ok({ obs: { ramp_id: 'viridis', ...ANALYSE } })).toBe(true))
  it('une analyse par couleurs', () => expect(ok({ species: { ramp: ['#000000', '#ffffff'], ...ANALYSE } })).toBe(true))
  it('les bornes d’opacité 0 et 1, et des contours nuls', () => {
    expect(ok({ obs: { ramp_id: 'blues', fill_opacity: 0, outline_color_light: null, outline_color_dark: null } })).toBe(true)
    expect(ok({ obs: { ramp_id: 'blues', fill_opacity: 1, outline_color_light: null, outline_color_dark: null } })).toBe(true)
  })
})

describe('choropleth_style : ce que le schéma refuse, bruyamment', () => {
  it.each([
    ['identifiant inconnu du catalogue', { obs: { ramp_id: 'disparue', ...ANALYSE } }],
    ['identifiant ET couleurs à la fois', { obs: { ramp_id: 'viridis', ramp: ['#000000', '#ffffff'], ...ANALYSE } }],
    ['ni identifiant ni couleurs', { obs: { ...ANALYSE } }],
    ['opacité au-dessus de 1', { obs: { ramp_id: 'viridis', ...ANALYSE, fill_opacity: 1.2 } }],
    ['opacité négative', { obs: { ramp_id: 'viridis', ...ANALYSE, fill_opacity: -0.1 } }],
    ['hex de rampe invalide', { obs: { ramp: ['#000000', 'bleu'], ...ANALYSE } }],
    ['hex de contour invalide', { obs: { ramp_id: 'viridis', ...ANALYSE, outline_color_light: '#fff' } }],
    ['rampe d’une seule couleur', { obs: { ramp: ['#000000'], ...ANALYSE } }],
    ['rampe de plus de 9 couleurs', { obs: { ramp: Array(10).fill('#000000'), ...ANALYSE } }],
    ['analyse inconnue du code', { fantome: { ramp_id: 'viridis', ...ANALYSE } }],
    ['champ inconnu dans une analyse', { obs: { ramp_id: 'viridis', ...ANALYSE, color_start: '#000000' } }],
    ['contour absent (au lieu de null)', { obs: { ramp_id: 'viridis', fill_opacity: 1, outline_color_light: null } }],
  ])('%s', (_cas, valeur) => {
    expect(ok(valeur)).toBe(false)
  })
})

describe('AC-BAS-6 : prévisualisable dès sa création', () => {
  it('le schéma preview porte la clé, par le MÊME objet de schéma que l’écriture', () => {
    expect(previewAdminConfigSchema.shape.choropleth_style.unwrap()).toBe(schema)
  })

  it('une charge qui la porte n’est pas rejetée en bloc par `.strict()`', () => {
    const charge = {
      choropleth_style: { obs: { ramp_id: 'magma', ...ANALYSE } },
      layers_config: { ramps: { allowed: ['magma'] } },
    }
    expect(previewAdminConfigSchema.safeParse(charge).success).toBe(true)
  })
})

describe('choropleth_style.outline_width_factor (backlog-admin-26, AC1)', () => {
  it.each([0, 0.5, 1, 1.5])('accepte le cran %s, seul ou à côté des analyses', (f) => {
    expect(ok({ outline_width_factor: f })).toBe(true)
    expect(ok({ obs: { ramp_id: 'viridis', ...ANALYSE }, outline_width_factor: f })).toBe(true)
  })

  it.each([0.75, 2, -0.5, '1', null, Number.NaN])('refuse %j, sans le ramener dans les bornes', (f) => {
    const r = schema.safeParse({ outline_width_factor: f })
    expect(r.success).toBe(false)
  })

  it('le schéma reste `.strict()` : un autre champ racine inconnu est toujours refusé', () => {
    expect(ok({ outline_width_factor: 1, outline_width: 1 })).toBe(false)
  })

  it('prévisualisable sans autre changement : la charge preview qui le porte passe', () => {
    expect(previewAdminConfigSchema.safeParse({ choropleth_style: { outline_width_factor: 0.5 } }).success).toBe(true)
  })
})
