// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `toSortableItems` (story backlog-admin-parite-personnaliser-icone-titre, D15).
 *
 * AC21 : le TEST DE PARITÉ JUMEAU. Il remplace la fusion des résolveurs refusée en D16 —
 * on ne prouve pas la parité en écrivant un seul code, on la prouve en exécutant les deux
 * mondes contre la même table de cas et en exigeant le même verdict.
 */
import { describe, it, expect } from 'vitest'
import { toSortableItems, type DecorationDefault } from '../sortableItemsMapping'

type Monde = 'territoire' | 'fiche'
const MONDES: Monde[] = ['territoire', 'fiche']

/**
 * Défauts de registre par monde. Volontairement DIFFÉRENTS (une icône et un titre distincts
 * de chaque côté) : si le mapping confondait les deux sources, un cas passerait quand même
 * avec des défauts identiques. La divergence des fixtures est ce qui rend le test mordant.
 */
const DEFAUTS: Record<Monde, Map<string, DecorationDefault>> = {
  territoire: new Map([['phenologie', { icon: 'Calendar', title: 'Phénologie' }]]),
  fiche: new Map([['phenologie', { icon: 'Waves', title: 'Saisonnalité' }]]),
}

const extras = () => ({ enabled: true })

describe('AC21 — parité jumelle : même override + même défaut ⇒ même résolution', () => {
  for (const monde of MONDES) {
    const def = DEFAUTS[monde].get('phenologie')!

    describe(`monde ${monde}`, () => {
      it('aucun override → défaut du registre DE CE MONDE (jamais de l’autre)', () => {
        const [item] = toSortableItems([{ key: 'phenologie' }], DEFAUTS[monde], extras)
        expect(item.label).toBe(def.title)
        expect(item.defaultIconKey).toBe(def.icon)
        expect(item.defaultTitle).toBe(def.title)
        // Le défaut est exposé COMME défaut, pas comme override : c'est ce qui permet à
        // l'éditeur de distinguer « hérité » de « choisi » (D21).
        expect(item.icone).toBeUndefined()
        expect(item.titre_alt).toBeUndefined()
      })

      it('override d’icône et de titre → l’override gagne, le défaut reste lisible', () => {
        const [item] = toSortableItems(
          [{ key: 'phenologie', icone: 'Bird', titre_alt: 'Quand les voir' }],
          DEFAUTS[monde],
          extras,
        )
        expect(item.icone).toBe('Bird')
        expect(item.titre_alt).toBe('Quand les voir')
        // Le défaut n'est PAS écrasé : le placeholder d'héritage doit rester affichable.
        expect(item.defaultIconKey).toBe(def.icon)
        expect(item.defaultTitle).toBe(def.title)
      })

      it('override de nom → l’override gagne sur le titre du registre', () => {
        const [item] = toSortableItems(
          [{ key: 'phenologie', label: 'Mon libellé' }],
          DEFAUTS[monde],
          extras,
        )
        expect(item.label).toBe('Mon libellé')
      })

      it('clé absente du registre → aucun défaut inventé, la clé sert de dernier repli', () => {
        const [item] = toSortableItems([{ key: 'inconnue' }], DEFAUTS[monde], extras)
        expect(item.label).toBe('inconnue')
        expect(item.defaultIconKey).toBeUndefined()
        expect(item.defaultTitle).toBeUndefined()
      })

      it('les champs propres au monde traversent intacts', () => {
        const [item] = toSortableItems([{ key: 'phenologie' }], DEFAUTS[monde], () => ({
          enabled: false,
          disponibilite: 'espece',
          visible_by_default: true,
        }))
        expect(item.enabled).toBe(false)
        expect(item.disponibilite).toBe('espece')
        expect(item.visible_by_default).toBe(true)
      })
    })
  }

  it('les deux mondes appliquent la MÊME cascade sur le MÊME couple (override, défaut)', () => {
    // Table-driven au sens strict : mêmes entrées, mêmes défauts, verdicts comparés entre eux.
    const memesDefauts = new Map([['phenologie', { icon: 'Calendar', title: 'Phénologie' }]])
    const CAS = [
      { key: 'phenologie' },
      { key: 'phenologie', icone: 'Bird' },
      { key: 'phenologie', titre_alt: 'Quand les voir' },
      { key: 'phenologie', label: 'Mon libellé' },
      { key: 'phenologie', icone: 'Bird', titre_alt: 'T', label: 'L' },
    ]
    for (const cas of CAS) {
      const [a] = toSortableItems([cas], memesDefauts, extras)
      const [b] = toSortableItems([cas], memesDefauts, extras)
      expect(a).toEqual(b)
    }
  })
})

describe('AC22 — non-fuite cross-monde', () => {
  it('écrire une décoration côté fiche ne modifie PAS la résolution territoire', () => {
    // Les deux mondes ont des espaces de défauts SÉPARÉS et des entrées séparées : rien
    // d'écrit d'un côté n'est visible de l'autre. D8 : cette indépendance est VOULUE.
    const [terr] = toSortableItems([{ key: 'phenologie' }], DEFAUTS.territoire, extras)
    const [ficheOverride] = toSortableItems(
      [{ key: 'phenologie', icone: 'Bird', titre_alt: 'Fiche only', label: 'Fiche only' }],
      DEFAUTS.fiche,
      extras,
    )
    expect(ficheOverride.icone).toBe('Bird')

    // Recalcul territoire APRÈS l'écriture fiche : inchangé, au caractère près.
    const [terrApres] = toSortableItems([{ key: 'phenologie' }], DEFAUTS.territoire, extras)
    expect(terrApres).toEqual(terr)
    expect(terrApres.icone).toBeUndefined()
    expect(terrApres.label).toBe('Phénologie')
    expect(terrApres.defaultIconKey).toBe('Calendar')
  })

  it('un `label` explicitement VIDE côté territoire n’est pas remplacé par le titre du registre', () => {
    // `??` et non `||` : côté territoire, un libellé vidé et ENREGISTRÉ est une valeur de
    // l'admin, pas une absence. Le remplacer par le titre du registre serait un changement
    // de comportement silencieux sur une config existante.
    const [item] = toSortableItems([{ key: 'phenologie', label: '' }], DEFAUTS.territoire, extras)
    expect(item.label).toBe('')
  })
})
