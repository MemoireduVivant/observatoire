// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-6` (AC1, AC2, AC7) : le champ `theme.arbre_epingles`, au schéma
 * d'écriture (422, `champ` nommé, jamais ramené dans les bornes) et au résolveur (entrée par entrée :
 * une entrée illisible tombe seule, les autres restent ; champ illisible ⇒ `[]`).
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn(), connect: vi.fn() } }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn(), unstable_cache: (f: unknown) => f }))

import { ADMIN_SCHEMAS, previewAdminConfigSchema, themeSchema } from '../adminSchemas'
import { preparerEcritureApi } from '../adminConfigEcriture'
import { resolveTheme } from '../themeResolve'
import { EPINGLES_ARBRE_MAX, REGLAGES_ARBRE_DEFAUT, resolveReglagesArbre } from '../especes/reglagesArbre'

const BASE = { primary_ramp: ['#111111'] }
const epingle = (cd_ref: number, couleur = '#3a8f5c') => ({ cd_ref, couleur })
const douze = Array.from({ length: EPINGLES_ARBRE_MAX }, (_, i) => epingle(1000 + i))

describe('AC1 : schéma de `arbre_epingles` (D6-1)', () => {
  it('le plafond est 12', () => {
    expect(EPINGLES_ARBRE_MAX).toBe(12)
  })

  it.each([
    ['aucune entrée', []],
    ['une entrée', [epingle(185961)]],
    ['douze entrées', douze],
  ])('%s : accepté, et survit au parse (jamais retiré en silence)', (_cas, valeur) => {
    const data = { ...BASE, arbre_epingles: valeur }
    expect(ADMIN_SCHEMAS.theme.safeParse(data).success).toBe(true)
    expect(themeSchema.parse(data).arbre_epingles).toEqual(valeur)
    expect(previewAdminConfigSchema.safeParse({ theme: data }).success).toBe(true)
  })

  it('reste optionnel', () => {
    expect(themeSchema.parse(BASE)).not.toHaveProperty('arbre_epingles')
  })

  it.each([
    ['13 entrées', [...douze, epingle(2000)]],
    ['un cd_ref en double', [epingle(5), epingle(5, '#112233')]],
    ['cd_ref non entier', [epingle(1.5)]],
    ['cd_ref nul', [epingle(0)]],
    ['cd_ref négatif', [epingle(-4)]],
    ['cd_ref en chaîne', [{ cd_ref: '12', couleur: '#3a8f5c' }]],
    ['couleur courte #abc', [epingle(5, '#abc')]],
    ['couleur en majuscules', [epingle(5, '#AABBCC')]],
    ['couleur rgb()', [epingle(5, 'rgb(10, 20, 30)')]],
    ['clé en trop', [{ cd_ref: 5, couleur: '#3a8f5c', nom: 'Amphibia' }]],
    ['couleur absente', [{ cd_ref: 5 }]],
    ['pas un tableau', { 5: '#3a8f5c' }],
  ])('%s : refusé en 422, le champ est nommé', (_cas, valeur) => {
    const prep = preparerEcritureApi('theme', { ...BASE, arbre_epingles: valeur })
    expect(prep.ok).toBe(false)
    if (prep.ok) return
    expect(prep.statut).toBe(422)
    expect(JSON.stringify(prep.corps)).toContain('arbre_epingles')
  })

  it('le chemin de l’entrée fautive est nommé (`arbre_epingles.1.couleur`)', () => {
    const prep = preparerEcritureApi('theme', { ...BASE, arbre_epingles: [epingle(5), epingle(6, '#ABCDEF')] })
    expect(prep.ok).toBe(false)
    if (prep.ok) return
    expect(JSON.stringify(prep.corps)).toContain('arbre_epingles.1.couleur')
  })
})

describe('AC2 : résolution entrée par entrée', () => {
  it('absent : aucune épingle', () => {
    const t = resolveTheme(BASE)
    expect(t.arbre_epingles).toEqual([])
    expect(resolveReglagesArbre(t).epingles.size).toBe(0)
    expect(resolveReglagesArbre(t)).toEqual(REGLAGES_ARBRE_DEFAUT)
  })

  it('`resolveReglagesArbre` expose une `Map` cd_ref → couleur, dans l’ordre stocké', () => {
    const r = resolveReglagesArbre(resolveTheme({ ...BASE, arbre_epingles: [epingle(7, '#aa0000'), epingle(3, '#00bb00')] }))
    expect(r.epingles).toBeInstanceOf(Map)
    expect([...r.epingles]).toEqual([
      [7, '#aa0000'],
      [3, '#00bb00'],
    ])
  })

  it('une entrée illisible tombe seule, les autres restent', () => {
    const stocke = [
      epingle(1, '#110000'),
      { cd_ref: 'x', couleur: '#220000' },
      epingle(2, 'vert'),
      null,
      epingle(-3, '#330000'),
      epingle(4, '#440000'),
      epingle(1, '#550000'), // doublon : la première gagne
    ]
    expect(resolveTheme({ ...BASE, arbre_epingles: stocke }).arbre_epingles).toEqual([
      epingle(1, '#110000'),
      epingle(4, '#440000'),
    ])
  })

  it('une couleur en majuscules écrite en SQL est lue, en minuscules', () => {
    expect(resolveTheme({ ...BASE, arbre_epingles: [epingle(9, '#AbCdEf')] }).arbre_epingles).toEqual([epingle(9, '#abcdef')])
  })

  it.each([['chaîne', 'x'], ['objet', { 1: '#110000' }], ['nombre', 3], ['null', null]])(
    'champ illisible (%s) : `[]`, sans lever, les autres champs intacts',
    (_cas, valeur) => {
      const t = resolveTheme({ ...BASE, arbre_mode: 'lignee', arbre_epingles: valeur })
      expect(t.arbre_epingles).toEqual([])
      expect(t.arbre_mode).toBe('lignee')
    },
  )
})

describe('AC7 : une épingle orpheline reste dans la valeur stockée', () => {
  it('le résolveur ne connaît pas l’arbre : toute entrée lisible est servie, orpheline ou non', () => {
    // 999999 n'est l'ancre d'aucun arbre : rien ne la retire ici (D6-2, ni rejet ni purge).
    const stocke = [epingle(185961), epingle(999999)]
    expect(resolveTheme({ ...BASE, arbre_epingles: stocke }).arbre_epingles).toEqual(stocke)
    expect(themeSchema.parse({ ...BASE, arbre_epingles: stocke }).arbre_epingles).toEqual(stocke)
  })
})
