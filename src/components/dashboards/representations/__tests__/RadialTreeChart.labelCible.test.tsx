// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11quater (revue navigateur) — **dans la Couronne, le LABEL est une cible, au même titre
 * que son point.**
 *
 * ⭐ **Pourquoi ici et NULLE PART ailleurs.** Les 4 représentations à pavage gardent
 * `pointerEvents="none"` sur leurs labels, et elles ont raison : leur label est posé SUR sa case,
 * qui est déjà une cible large. Neutraliser le texte y évite qu'il vole les événements du `<rect>`
 * qu'il recouvre. La Couronne a la géométrie inverse — *« des nœuds discrets dans du vide »* : le
 * point mesure `NODE_RADIUS_BY_LEVEL` = 1,5 à 3,5 px, et le nom est posé À CÔTÉ, dans le vide.
 * Viser une famille y demandait une précision au pixel. Ce n'est donc pas une divergence de
 * confort : c'est la même règle (« la cible est ce que l'œil désigne ») appliquée à une géométrie
 * qui n'est pas celle d'un pavage.
 *
 * ⚠️ **Le label ne porte PAS `data-node-key`, et c'est structurel.** Cette clé est le point d'appui
 * du test paramétrique de contrat (`representationContract.test.tsx`, qui fait un `querySelector`
 * sur elle) et du garde-fou de parité (`pariteSeptRepresentations.test.tsx`, qui itère sur
 * `g[data-node-key]` et COMPTE). La poser une seconde fois pour le même nœud dédoublerait
 * silencieusement les deux. L'interactivité n'a pas besoin d'identité DOM — seulement de handlers.
 */
import React from 'react'
import { describe, it, expect, vi, afterEach, type Mock } from 'vitest'
import { render, cleanup, fireEvent } from '@testing-library/react'
import RadialTreeChart, { type RadialTreeChartProps } from '../RadialTreeChart'
import { radialTreeLayout } from '@/lib/especes/radialTreeLayout'
import type { RadialDatum } from '@/lib/especes/radialTreeAdapter'
import type { SupraCoord } from '../types'
import { textesLibelles } from './fixtures/mesureLabels'
import { cibleLabelStrokeWidth } from '@/lib/especes/segmentPaint'

const RAMP = ['#2d5016', '#4a7c23', '#6b9c3a', '#8fbc5a', '#b8d47e', '#cd853f', '#daa520']
const MARGIN = { top: 10, right: 10, bottom: 10, left: 10 }

function datum(o: Partial<RadialDatum> & { id: string; name: string; level: number }): RadialDatum {
  return {
    value: 10,
    coord: { kind: 'supra', rang: 'famille', lbNom: o.name },
    isUnknown: false,
    classeIndex: 0,
    siblingIndex: 0,
    subtreeSize: 0,
    hasHiddenChildren: false,
    ...o,
  } as RadialDatum
}

/** Noms LATINS volontairement : `translateTaxonLabel` les laisse tels quels, donc on peut cibler par texte. */
const ARBRE: RadialDatum = datum({
  id: '',
  name: 'Vivant',
  level: 0,
  coord: null,
  children: [
    datum({
      id: 'Animalia',
      name: 'Animalia',
      level: 1,
      coord: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' },
      subtreeSize: 4,
      children: [
        // ⚠️ Le nœud FORABLE est un ORDRE, pas le règne : `translateTaxonLabel` rend « Animaux »
        // pour `Animalia`, donc on ne peut pas cibler le règne par son nom latin. Nom latin fictif
        // (non traduit) pour pouvoir cibler son label.
        // ⚠️ Retourné par `backlog-especes-vue-derivee-du-filtre-2` : c'était une FAMILLE à
        // descendance, forable sous l'option B. D2 l'interdit désormais (une famille ne devient
        // jamais racine de vue, `estForableCouronne`), voir le cas « famille » plus bas.
        datum({
          id: 'Animalia/Carabiformes',
          name: 'Carabiformes',
          level: 4,
          coord: { kind: 'supra', rang: 'ordre', lbNom: 'Carabiformes' },
          siblingIndex: 0,
          value: 90,
          subtreeSize: 3,
        }),
        datum({ id: 'Animalia/Carabidae', name: 'Carabidae', level: 5, siblingIndex: 4, value: 40, subtreeSize: 3 }),
        datum({ id: 'Animalia/Syrphidae', name: 'Syrphidae', level: 5, siblingIndex: 1, value: 70 }),
        datum({ id: 'Animalia/Tipulidae', name: 'Tipulidae', level: 5, siblingIndex: 2, value: 50 }),
        // ⚠️ `coord` NON nul, comme en production : `nodeCoordOf` renvoie une coordonnée pour
        // tout niveau 1..5, y compris le bucket — c'est `isUnknown` seul qui le rend non
        // cliquable (`!d.isUnknown && d.coord !== null`). Une fixture à `coord: null` testait
        // la bonne conclusion par le mauvais chemin : elle serait restée verte même si le
        // drapeau cessait d'être consulté. Elle porte en outre le rang, donc le libellé rendu
        // est le libellé RÉEL (« Famille non renseignée »), pas le repli générique.
        datum({
          id: 'Animalia/Inconnu',
          name: 'Inconnu',
          level: 5,
          siblingIndex: 3,
          value: 30,
          isUnknown: true,
        }),
      ],
    }),
  ],
})

// Espions typés sur les VRAIS rappels : depuis vitest 4, un `vi.fn()` nu vaut
// `Mock<Procedure | Constructable>`, que TypeScript n'accepte plus comme rappel typé de
// `RadialTreeChart` ; typés ainsi, les `toHaveBeenCalledWith` restent vérifiés par le typage.
type Rappel<K extends 'onFilterNode' | 'onHoverNode' | 'onDrillNode'> = NonNullable<RadialTreeChartProps[K]>
type Espions = {
  onFilterNode: Mock<Rappel<'onFilterNode'>>
  onHoverNode: Mock<Rappel<'onHoverNode'>>
  onDrillNode: Mock<Rappel<'onDrillNode'>>
}

function monter(activeSelection: SupraCoord | null = null) {
  const espions: Espions = {
    onFilterNode: vi.fn<Rappel<'onFilterNode'>>(),
    onHoverNode: vi.fn<Rappel<'onHoverNode'>>(),
    onDrillNode: vi.fn<Rappel<'onDrillNode'>>(),
  }
  const { container } = render(
    <RadialTreeChart
      layout={radialTreeLayout<RadialDatum>(ARBRE, 190)}
      width={800}
      height={400}
      margin={MARGIN}
      activeSelection={activeSelection}
      onFilterNode={espions.onFilterNode}
      onHoverNode={espions.onHoverNode}
      onDrillNode={espions.onDrillNode}
      reducedMotion
      ramp={RAMP}
    />
  )
  // La passe de TEXTES porte la cible ; la passe de halos (D4 de `backlog-halo-labels-zoom-trois-
  // moteurs`) est hors de toute cible (`pointerEvents="none"`).
  const label = (texte: string) =>
    textesLibelles(container).find((t) => t.textContent === texte) as SVGTextElement

  /** Cible par PRÉFIXE — `fitRadialLabel` élide les noms longs (« Famille non r… »).
   *  Les libellés honnêtes de `backlog-arbre-inconnu-libelle-honnete` sont plus longs que le
   *  « Inconnu » qu'ils remplacent, donc ils élident là où l'ancien tenait : un `===` sur le
   *  texte complet ne trouverait rien, et le test se lirait comme « le nœud a disparu ».
   *  Story `backlog-couronne-labels-2` : la frange s'écrit à 11 px imposés au lieu de 7 px
   *  rétrécis, donc l'élision tombe plus tôt ; le préfixe ciblé est raccourci d'autant. */
  const labelPrefixe = (prefixe: string) =>
    textesLibelles(container).find((t) =>
      (t.textContent ?? '').startsWith(prefixe)
    ) as SVGTextElement

  return { container, espions, label, labelPrefixe }
}

afterEach(cleanup)

describe('Couronne — le label est une cible au même titre que son point (26-11quater)', () => {
  it('un clic sur le NOM filtre le taxon, exactement comme un clic sur le point', () => {
    const { espions, label } = monter()
    const cible = label('Syrphes')
    expect(cible).toBeTruthy()

    fireEvent.click(cible)
    expect(espions.onFilterNode).toHaveBeenCalledWith({
      kind: 'supra',
      rang: 'famille',
      lbNom: 'Syrphidae',
    })
  })

  it('un clic sur le nom du taxon DÉJÀ actif le dé-filtre — le toggle est le même que sur le point', () => {
    const { espions, label } = monter({ kind: 'supra', rang: 'famille', lbNom: 'Syrphidae' })
    fireEvent.click(label('Syrphes'))
    expect(espions.onFilterNode).toHaveBeenCalledWith(null)
  })

  it("le nom d'un nœud NON cliquable (rang non renseigné) ne filtre rien", () => {
    const { espions, labelPrefixe } = monter()
    // AC1 (`backlog-arbre-inconnu-libelle-honnete`) — le nœud ne s'appelle plus « Inconnu » à
    // l'écran : on le cible par le libellé honnête, ce qui vérifie du même coup qu'il est bien
    // rendu. Un `label('Inconnu')` ici serait devenu introuvable — c'est ainsi que ce test a
    // signalé la story.
    const bucket = labelPrefixe('Famille non')
    expect(bucket).toBeTruthy()
    fireEvent.click(bucket)
    expect(espions.onFilterNode).not.toHaveBeenCalled()
  })

  it('AC1 — le mot « Inconnu » n\'est rendu NULLE PART dans la couronne', () => {
    const { container } = monter()
    expect(container.textContent).not.toContain('Inconnu')
    expect(container.textContent).toContain('Famille non')
  })

  it('survoler le nom ouvre son infobulle, et la quitter la referme', () => {
    const { espions, label } = monter()
    const cible = label('Tipules')

    fireEvent.mouseEnter(cible, { clientX: 42, clientY: 84 })
    expect(espions.onHoverNode).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Tipulidae' }),
      42,
      84
    )

    espions.onHoverNode.mockClear()
    fireEvent.mouseLeave(cible, { clientX: 42, clientY: 84 })
    expect(espions.onHoverNode).toHaveBeenCalledWith(null, 42, 84)
  })

  it('un double-clic sur le nom explore le groupe, parité stricte avec le double-clic sur le point', () => {
    const { espions, label } = monter()
    fireEvent.doubleClick(label('Carabiformes'))
    expect(espions.onDrillNode).toHaveBeenCalledWith(expect.objectContaining({ name: 'Carabiformes' }))
  })

  it('un nœud SANS descendance n’explore rien depuis son nom', () => {
    const { espions, label } = monter()
    fireEvent.doubleClick(label('Syrphes'))
    expect(espions.onDrillNode).not.toHaveBeenCalled()
  })

  it('D2 : une FAMILLE, même à descendance, n’est jamais forable', () => {
    const { espions, label } = monter()
    fireEvent.doubleClick(label('Carabidés'))
    expect(espions.onDrillNode).not.toHaveBeenCalled()
  })

  it('AC2 : séquence réelle `detail` 1 puis 2 ⇒ UN seul `onFilterNode`, jamais le retrait', () => {
    // Story `backlog-especes-vue-derivee-du-filtre-2` : le second `click` d'un double clic
    // retirait le filtre que le premier venait de poser (garde jumelle de PartitionChart).
    const { espions, label } = monter()
    fireEvent.click(label('Carabiformes'), { detail: 1 })
    fireEvent.click(label('Carabiformes'), { detail: 2 })
    fireEvent.doubleClick(label('Carabiformes'), { detail: 2 })
    expect(espions.onFilterNode.mock.calls).toEqual([[{ kind: 'supra', rang: 'ordre', lbNom: 'Carabiformes' }]])
    expect(espions.onDrillNode).toHaveBeenCalledTimes(1)
  })

  it('le label ne dédouble PAS `data-node-key` — la clé du contrat reste portée par le seul `<g>`', () => {
    const { container, label } = monter()
    expect(label('Syrphes').hasAttribute('data-node-key')).toBe(false)
    // La sonde du test de contrat (`querySelector` sur la clé) doit rester unique par nœud.
    expect(container.querySelectorAll('[data-node-key="famille:Syrphidae"]')).toHaveLength(1)
  })

  it("le label n'est plus neutralisé aux événements — sinon rien de ce qui précède ne peut arriver", () => {
    const { label } = monter()
    // ⚠️ jsdom ne fait AUCUN hit-testing : `fireEvent` déclenche même sur un élément
    // `pointer-events:none`. Les cas ci-dessus resteraient donc verts sur le code non corrigé — c'est
    // CETTE assertion, et elle seule, qui prouve que l'utilisateur peut réellement atteindre le nom.
    expect(label('Syrphes').getAttribute('pointer-events')).not.toBe('none')
    expect(label('Syrphes').style.pointerEvents).not.toBe('none')
  })

  it('le curseur annonce la cible : main sur un nom cliquable, défaut sur le bucket', () => {
    const { label, labelPrefixe } = monter()
    expect(label('Syrphes').style.cursor).toBe('pointer')
    expect(labelPrefixe('Famille non').style.cursor).toBe('default')
  })

  it('deux passes : la cible garde la SURFACE du halo, et le halo ne vole aucun événement', () => {
    // Story `backlog-halo-labels-zoom-trois-moteurs` (D4) : le halo est peint par une passe À PART,
    // sous tous les textes. La cible reste le texte : il porte un contour TRANSPARENT de 4 px
    // d'écran (`cibleLabelStrokeWidth`), que `visiblePainted` compte comme une peinture. Sans lui, la zone pointable
    // retomberait aux seuls glyphes, et un nom de famille en police 7 redeviendrait impointable.
    const { container, label } = monter()
    const texte = label('Syrphes')
    const halo = [...container.querySelectorAll('[data-passe="halo"] text')].find(
      (t) => t.textContent === 'Syrphes'
    )!
    expect(halo.closest('[data-passe="halo"]')!.getAttribute('pointer-events')).toBe('none')
    expect(texte.getAttribute('stroke')).toBe('transparent')
    // La cible garde la surface d'AVANT les deux passes (4 px d'écran), jamais moins que le halo
    // peint : D5 le ramène à 2 px sous 10 px de police, et une cible liée à lui aurait rétréci.
    expect(Number(texte.getAttribute('stroke-width'))).toBe(cibleLabelStrokeWidth(1))
    expect(Number(texte.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(
      Number(halo.getAttribute('stroke-width'))
    )
    expect(texte.getAttribute('transform')).toBe(halo.getAttribute('transform'))
    // L'ordre de peinture est l'ordre du DOM : tous les halos AVANT tous les textes.
    const passes = [...container.querySelectorAll('[data-passe]')].map((g) => g.getAttribute('data-passe'))
    expect(passes).toEqual(['halo', 'texte'])
  })

  it('AC-7a (parité des trois reprs à drill) : un nœud forable a un curseur DIFFÉRENT', () => {
    const { label } = monter()
    expect(label('Carabiformes').style.cursor).not.toBe(label('Syrphes').style.cursor)
  })
})
