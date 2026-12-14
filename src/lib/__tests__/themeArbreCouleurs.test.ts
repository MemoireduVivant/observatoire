// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-3` (AC1, AC2) : les trois champs `arbre_*` de `theme`, au schéma
 * d'écriture (refusés en 422, `champ` nommé, jamais ramenés dans les bornes) et au résolveur (champ
 * par champ, sans lever, valeur illisible ⇒ défaut).
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn(), connect: vi.fn() } }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn(), unstable_cache: (f: unknown) => f }))

import { ADMIN_SCHEMAS, previewAdminConfigSchema, themeSchema } from '../adminSchemas'
import { preparerEcritureApi } from '../adminConfigEcriture'
import { resolveTheme } from '../themeResolve'
import { REGLAGES_ARBRE_DEFAUT, resolveReglagesArbre } from '../especes/reglagesArbre'

const BASE = { primary_ramp: ['#111111'] }

describe('AC1 : schéma des trois champs', () => {
  it.each([
    ['arbre_mode', 'classe'],
    ['arbre_mode', 'lignee'],
    ['arbre_tirage', 0],
    ['arbre_tirage', 99],
    ['arbre_largeur', 'etroite'],
    ['arbre_largeur', 'moyenne'],
    ['arbre_largeur', 'large'],
  ])('%s = %s accepté, et survit au parse (jamais retiré en silence)', (champ, valeur) => {
    const data = { ...BASE, [champ]: valeur }
    expect(ADMIN_SCHEMAS.theme.safeParse(data).success).toBe(true)
    expect(themeSchema.parse(data)).toMatchObject({ [champ]: valeur })
    expect(previewAdminConfigSchema.safeParse({ theme: data }).success).toBe(true)
  })

  it('les trois restent optionnels', () => {
    expect(themeSchema.safeParse(BASE).success).toBe(true)
  })

  it.each([
    ['arbre_mode', 'x'],
    ['arbre_tirage', 100],
    ['arbre_tirage', -1],
    ['arbre_tirage', 1.5],
    ['arbre_tirage', '3'],
    ['arbre_largeur', 'enorme'],
  ])('%s = %s refusé en 422, le champ est nommé', (champ, valeur) => {
    const prep = preparerEcritureApi('theme', { ...BASE, [champ]: valeur })
    expect(prep.ok).toBe(false)
    if (prep.ok) return
    expect(prep.statut).toBe(422)
    expect(JSON.stringify(prep.corps)).toContain(champ)
  })
})

describe('AC2 : résolution champ par champ', () => {
  it('absents : une couleur par grand groupe, répartition d’origine, écart moyen', () => {
    const t = resolveTheme(BASE)
    expect([t.arbre_mode, t.arbre_tirage, t.arbre_largeur]).toEqual(['classe', 0, 'moyenne'])
    expect(resolveReglagesArbre(t)).toEqual(REGLAGES_ARBRE_DEFAUT)
  })

  it('valeurs lisibles : servies telles quelles', () => {
    const t = resolveTheme({ ...BASE, arbre_mode: 'lignee', arbre_tirage: 42, arbre_largeur: 'large' })
    expect(resolveReglagesArbre(t)).toEqual({ mode: 'lignee', tirage: 42, largeur: 'large', epingles: new Map() })
  })

  it.each([
    ['mode hors liste', { arbre_mode: 'arc-en-ciel' }, { mode: 'classe' }],
    ['tirage hors bornes', { arbre_tirage: 100 }, { tirage: 0 }],
    ['tirage négatif', { arbre_tirage: -3 }, { tirage: 0 }],
    ['tirage non entier', { arbre_tirage: 2.5 }, { tirage: 0 }],
    ['tirage en chaîne', { arbre_tirage: '7' }, { tirage: 0 }],
    ['largeur hors liste', { arbre_largeur: 'enorme' }, { largeur: 'moyenne' }],
  ])('%s ⇒ défaut de CE champ, sans lever, les autres intacts', (_cas, stocke, attendu) => {
    const autres = { arbre_mode: 'lignee', arbre_tirage: 5, arbre_largeur: 'etroite' }
    const reglages = resolveReglagesArbre(resolveTheme({ ...BASE, ...autres, ...stocke }))
    expect(reglages).toEqual({ mode: 'lignee', tirage: 5, largeur: 'etroite', epingles: new Map(), ...attendu })
  })

  it('section illisible : le défaut, jamais une exception', () => {
    for (const stocke of [null, 'theme', 42, []]) {
      expect(resolveReglagesArbre(resolveTheme(stocke))).toEqual(REGLAGES_ARBRE_DEFAUT)
    }
  })
})
