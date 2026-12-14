// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-13` (partie A, AC1-AC4) : glisser une ligne des « Filtres arbre
 * du vivant » est retenu. `arrayMove` (le vrai, jamais le mock identité des tests d'écran, qui
 * masquait le bug) rend le groupe permuté avec ses ANCIENS `order` : la recomposition doit faire
 * foi de la position, pas de l'ancien `order`.
 */
import { describe, it, expect } from 'vitest'
import { arrayMove } from '@dnd-kit/sortable'
import { ARBRE_FILTER_REGISTRY, grouperEntreesArbre } from '@/lib/filterConfig'
import type { AdminConfig } from '@/lib/adminConfig'
import { recomposerArbre } from '../PageEspecesPanel'

type Items = AdminConfig['filters_config']

const COURANTS: Items = ARBRE_FILTER_REGISTRY.map((f, order) => ({ key: f.key, label: f.label, enabled: false, order }))
const cles = (items: Items) => items.map((i) => i.key)
const groupeDe = (items: Items, id: string) => grouperEntreesArbre(items).find((g) => g.id === id)!.items

/** Le geste tel que `SortableToggleList` le rend : `arrayMove` sur la liste du groupe, `order` intact. */
function glisser(groupes: ReturnType<typeof grouperEntreesArbre<Items[number]>>, id: string, de: string, vers: string) {
  const items = groupes.find((g) => g.id === id)!.items
  return arrayMove(items, items.findIndex((i) => i.key === de), items.findIndex((i) => i.key === vers))
}

describe('recomposerArbre : la position fait foi (AC1, AC4)', () => {
  it('un groupe permuté qui garde ses anciens `order` sort dans le nouvel ordre, `order` réindexé de 0 à n-1', () => {
    const groupes = grouperEntreesArbre(COURANTS)
    const items = glisser(groupes, 'raccourcis', 'raccourci_en_ce_moment', 'raccourci_patrimoniales')
    // Le piège : le groupe est permuté, ses `order` ne le sont pas.
    expect(items[0].key).toBe('raccourci_en_ce_moment')
    expect(items[0].order).toBeGreaterThan(items[1].order)

    const resultat = recomposerArbre(COURANTS, groupes, 'raccourcis', items, false)

    expect(cles(groupeDe(resultat, 'raccourcis'))).toEqual([
      'raccourci_en_ce_moment',
      'raccourci_patrimoniales',
      'raccourci_eee',
      'raccourci_non_revues',
      'raccourci_nouvelles',
    ])
    expect(resultat.map((i) => i.order)).toEqual(resultat.map((_, i) => i))
    // Les autres groupes ne bougent pas.
    expect(cles(resultat).slice(0, COURANTS.length - 5)).toEqual(cles(COURANTS).slice(0, COURANTS.length - 5))
  })

  it('un aller-retour rend exactement l’état de départ (AC3)', () => {
    const groupes = grouperEntreesArbre(COURANTS)
    const aller = recomposerArbre(COURANTS, groupes, 'quoi', glisser(groupes, 'quoi', cles(groupes[0].items)[0], cles(groupes[0].items)[2]), false)
    const groupesAller = grouperEntreesArbre(aller)
    const items = groupesAller[0].items
    const retour = recomposerArbre(aller, groupesAller, 'quoi', arrayMove(items, 2, 0), false)
    expect(retour).toEqual(COURANTS)
  })
})

describe('recomposerArbre : l’entrée EEE masquée garde sa place (AC2)', () => {
  const visibles = COURANTS.filter((i) => i.key !== 'raccourci_eee')

  it('un glisser dans les raccourcis laisse `raccourci_eee` à l’index 1 des raccourcis', () => {
    const groupes = grouperEntreesArbre(visibles)
    const items = glisser(groupes, 'raccourcis', 'raccourci_en_ce_moment', 'raccourci_non_revues')
    const resultat = recomposerArbre(COURANTS, groupes, 'raccourcis', items, true)

    const raccourcis = cles(groupeDe(resultat, 'raccourcis'))
    expect(raccourcis.indexOf('raccourci_eee')).toBe(1)
    expect(raccourcis).toEqual([
      'raccourci_patrimoniales',
      'raccourci_eee',
      'raccourci_en_ce_moment',
      'raccourci_non_revues',
      'raccourci_nouvelles',
    ])
    expect(resultat).toHaveLength(COURANTS.length)
    expect(resultat.map((i) => i.order)).toEqual(resultat.map((_, i) => i))
  })

  it('un glisser dans un autre groupe ne change pas sa position plate', () => {
    const groupes = grouperEntreesArbre(visibles)
    const [a, b] = cles(groupes[0].items)
    const resultat = recomposerArbre(COURANTS, groupes, 'quoi', glisser(groupes, 'quoi', b, a), true)
    expect(cles(resultat).indexOf('raccourci_eee')).toBe(cles(COURANTS).indexOf('raccourci_eee'))
    expect(cles(groupeDe(resultat, 'quoi')).slice(0, 2)).toEqual([b, a])
  })
})
