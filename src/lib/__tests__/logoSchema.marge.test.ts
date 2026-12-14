// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-32 (AC2, AC8) : `logoSchema` accepte les deux marges minimales, bornes
 * importées de `logoSizing.ts`, et garde `scale_header` (hérité, plus lu) pour qu'une ligne
 * déjà enregistrée se relise sans erreur.
 */
import { describe, it, expect } from 'vitest'
import { ADMIN_SCHEMAS } from '../adminSchemas'
import { LOGO_MARGE_BORNES } from '../logoSizing'

const schema = ADMIN_SCHEMAS.logo
const BASE = { data: 'data:image/png;base64,AAAA', alt: 'Logo', href: '' }

function messages(v: unknown): string[] {
  const r = schema.safeParse(v)
  return r.success ? [] : r.error.issues.map((i) => i.message)
}

describe('logoSchema · marges minimales (AC2)', () => {
  it('une ligne sans les champs reste valide (instances existantes)', () => {
    expect(schema.safeParse(BASE).success).toBe(true)
  })

  it('accepte les bornes de D4, incluses', () => {
    expect(schema.safeParse({ ...BASE, marge_min_desktop: 4, marge_min_mobile: 4 }).success).toBe(true)
    expect(schema.safeParse({ ...BASE, marge_min_desktop: 36, marge_min_mobile: 12 }).success).toBe(true)
    expect(schema.safeParse({ ...BASE, marge_min_desktop: 12, marge_min_mobile: 8 }).success).toBe(true)
  })

  it('refuse 3 et 37 en bureau, 13 en mobile, avec un message en français', () => {
    expect(messages({ ...BASE, marge_min_desktop: 3 })).toEqual([
      `Marge minimale : ${LOGO_MARGE_BORNES.desktop.min} px au moins`,
    ])
    expect(messages({ ...BASE, marge_min_desktop: 37 })).toEqual([
      `Marge minimale : ${LOGO_MARGE_BORNES.desktop.max} px au plus`,
    ])
    expect(messages({ ...BASE, marge_min_mobile: 13 })).toEqual([
      `Marge minimale : ${LOGO_MARGE_BORNES.mobile.max} px au plus`,
    ])
    expect(schema.safeParse({ ...BASE, marge_min_mobile: 3 }).success).toBe(false)
  })

  it('refuse une valeur non numérique', () => {
    expect(schema.safeParse({ ...BASE, marge_min_desktop: '12' }).success).toBe(false)
  })
})

describe('logoSchema · `scale_header` hérité (AC8)', () => {
  it('une ligne qui porte `scale_header: 2` passe toujours', () => {
    expect(schema.safeParse({ ...BASE, scale_header: 2 }).success).toBe(true)
  })
})
