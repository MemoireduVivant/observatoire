// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-12` (AC6) : les N des raccourcis vivent dans
 * `filters_config_arbre`, champ `n` de l'entrée du raccourci, sans nouvelle clé.
 */
import { describe, it, expect } from 'vitest'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'
import { getDefaultArbreFilterItems, mergeFilterItemsWithRegistry, ARBRE_FILTER_REGISTRY } from '@/lib/filterConfig'
import { nAdmis, resolveParametresRaccourcis, PARAMETRES_RACCOURCIS_DEFAUT, sansNIllisible } from '../raccourcisParametres'

const item = (key: string, n?: number) => ({ key, label: key, enabled: true, order: 0, ...(n === undefined ? {} : { n }) })

describe('resolveParametresRaccourcis', () => {
  it('clé absente, vide ou sans `n` : les défauts 10 et 2', () => {
    expect(resolveParametresRaccourcis(undefined)).toEqual({ nNonRevues: 10, nNouvelles: 2 })
    expect(resolveParametresRaccourcis([])).toEqual({ nNonRevues: 10, nNouvelles: 2 })
    expect(resolveParametresRaccourcis(getDefaultArbreFilterItems())).toEqual({ nNonRevues: 10, nNouvelles: 2 })
  })

  it('lit le `n` de chaque entrée, même éteinte', () => {
    const config = [item('raccourci_non_revues', 25), { ...item('raccourci_nouvelles', 5), enabled: false }]
    expect(resolveParametresRaccourcis(config)).toEqual({ nNonRevues: 25, nNouvelles: 5 })
  })

  it('un `n` hors bornes ou non entier est ignoré (défaut), jamais ramené à la borne', () => {
    const config = [item('raccourci_non_revues', 0), item('raccourci_nouvelles', 2.5)]
    expect(resolveParametresRaccourcis(config)).toEqual({ nNonRevues: 10, nNouvelles: 2 })
    expect(nAdmis(101)).toBeNull()
    expect(nAdmis(100)).toBe(100)
    expect(nAdmis(1)).toBe(1)
    expect(nAdmis('5')).toBeNull()
  })

  it('un `n` stocké illisible est retiré des entrées, sinon le schéma refuserait tout l’enregistrement (400)', () => {
    const items = [item('raccourci_non_revues', 0), item('raccourci_nouvelles', 5), item('famille')]
    const propres = sansNIllisible(items)
    expect(propres[0]).not.toHaveProperty('n')
    expect(propres[1].n).toBe(5)
    expect(propres[2]).toEqual(items[2])
    expect(ADMIN_SCHEMAS.filters_config_arbre.safeParse(propres).success).toBe(true)
  })

  it('la fusion avec le registre garde le `n` stocké', () => {
    const fusion = mergeFilterItemsWithRegistry([item('raccourci_non_revues', 15)], ARBRE_FILTER_REGISTRY)
    expect(resolveParametresRaccourcis(fusion).nNonRevues).toBe(15)
  })
})

describe('schéma Zod partagé : `n` accepté dans les bornes, refusé hors bornes (400)', () => {
  const schema = ADMIN_SCHEMAS.filters_config_arbre

  it('accepte un `n` entier de 1 à 100, et son absence', () => {
    expect(schema.safeParse([item('raccourci_non_revues', 1)]).success).toBe(true)
    expect(schema.safeParse([item('raccourci_non_revues', 100)]).success).toBe(true)
    expect(schema.safeParse([item('raccourci_non_revues')]).success).toBe(true)
  })

  it('le garde : un champ non déclaré serait retiré en silence par Zod', () => {
    const r = schema.safeParse([item('raccourci_non_revues', 12)])
    expect(r.success && (r.data as Array<{ n?: number }>)[0]).toMatchObject({ n: 12 })
  })

  it.each([0, 101, 2.5, -3])('refuse n = %s', (n) => {
    expect(schema.safeParse([item('raccourci_non_revues', n)]).success).toBe(false)
  })
})
