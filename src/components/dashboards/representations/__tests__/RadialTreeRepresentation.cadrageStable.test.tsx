// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11quinquies (revue navigateur) — **filtrer ne recadre PAS la Couronne.**
 *
 * ⭐ **Le défaut, tel qu'il se voit** : un clic sur un nœud (ou son nom) applique le cross-filter…
 * et le dessin DÉZOOME d'un coup jusqu'au cadrage plein. L'utilisateur qui s'était approché d'une
 * branche perd sa position à chaque filtre. *« C'est à l'utilisateur de se balader s'il le
 * souhaite »* — le viewport n'a pas à décider pour lui.
 *
 * ⭐⭐ **La cause n'est ni le zoom ni le pan : c'est la `resetKey`.** Elle incluait `vue.baseLevel`,
 * et `baseLevel` n'est PAS un réglage constant — c'est le rang souhaité par le tenant **clampé par
 * la taille des données** (`resolveRadialDepth`, budget `MAX_MOUNTED_NODES = 2500`). Or filtrer
 * réduit l'arbre : un rang plus profond redevient admissible, `baseLevel` change, la `resetKey`
 * change, et `usePanZoom` re-fit. Le zoom de l'utilisateur était donc écrasé par un effet de bord
 * du CLAMP — un chemin que ni le nom de la variable ni sa lecture locale ne laissent deviner.
 *
 * ⚠️ **Retirer `baseLevel` ne coûte AUCUN cas légitime.** Le rang souhaité vient d'un Context
 * alimenté côté serveur (`RadialDepthProvider`) : il ne bouge pas en cours de session — un
 * changement de réglage admin implique un rechargement, donc un remontage, donc un fit initial. En
 * session, le SEUL moteur de variation de `baseLevel` est le clamp par les données, c'est-à-dire
 * exactement ce qu'on veut neutraliser.
 *
 * ⚠️ **Et géométriquement, il n'apportait rien** : le rayon de la Couronne vaut
 * `min(innerW, innerH) / 2` — il dérive de la BOÎTE, jamais des données. L'étendue du dessin est
 * donc la même à tous les `baseLevel`, et le cadrage optimal aussi. C'est ce qui distingue la
 * Couronne de l'Arbre, dont le `contentWidth` est dérivé des données et pour qui un re-fit sur
 * changement de contenu aurait un sens. (Depuis `backlog-couronne-labels-4`, le rayon de base dépend
 * des noms de frange, mais le CONTENU du viewport reste la boîte : le cadrage, lui, n'en dépend pas.)
 *
 * ⚠️ **MISE À JOUR 2026-08-04 — le dépliage (`vue.open`) a quitté la clé lui aussi.** Cette story
 * l'y avait laissé (« geste de navigation explicite, on ne touche pas »), et le porteur a rapporté
 * le même symptôme un cran plus loin : zoomé à ×7,24, ouvrir `regne:Plantae` renvoyait le dessin au
 * fit. La raison invoquée pour le garder (« recentrer le sous-arbre ») était fausse ici pour le
 * motif géométrique énoncé juste au-dessus — le rayon dérive de la BOÎTE. Le cas est couvert par
 * `cadrageImmobileDrill.test.tsx`, qui traite les quatre représentations à viewport ensemble ; ce
 * fichier-ci reste le verrou du CROSS-FILTER (clic simple), qu'il est le seul à couvrir.
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import RadialTreeRepresentation from '../RadialTreeRepresentation'
import type { HierarchySource, TaxoSpecies } from '../types'
import { buildTaxoTree } from '@/lib/especes/buildTaxoTree'
import {
  measureSkeletons,
  resolveRadialDepth,
  RADIAL_DEPTH_LEVEL,
  DEFAULT_RADIAL_DEPTH,
} from '@/lib/especes/radialTreeDepth'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => false }))

/** Capture les `resetKey` successivement reçues par le viewport — le signal EXACT du re-cadrage. */
const capture = vi.hoisted(() => ({ cles: [] as string[] }))

vi.mock('@/components/dashboards/PanZoomViewport', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/components/dashboards/PanZoomViewport')>()
  return {
    ...actual,
    default: ({ resetKey, children }: { resetKey?: string | number; children: React.ReactNode }) => {
      capture.cles.push(String(resetKey))
      return <div data-testid="viewport">{children}</div>
    },
  }
})

/**
 * Une source à `nbFamilles` familles sous un même ordre. Le squelette « famille » mesuré vaut
 * `4 + nbFamilles` (règne · phylum · classe · ordre, puis une famille par entrée).
 */
function source(nbFamilles: number): HierarchySource {
  const speciesData = new Map<string, TaxoSpecies>()
  const observedCdRefs = new Set<string>()
  for (let i = 0; i < nbFamilles; i++) {
    const cd = String(100_000 + i)
    speciesData.set(cd, {
      regne: 'Animalia',
      phylum: 'Arthropoda',
      classe: 'Insecta',
      ordre: 'Coleoptera',
      famille: `Fam${i}`,
      cdRefSp: 100_000 + i,
    })
    observedCdRefs.add(cd)
  }
  return { speciesData, observedCdRefs, cdRefByNode: new Map() }
}

/** Le `baseLevel` que le composant calculera pour cette source — reproduit sa chaîne exacte. */
function baseLevelDe(src: HierarchySource): number {
  const root = buildTaxoTree(src.speciesData, src.observedCdRefs, src.cdRefByNode)
  return RADIAL_DEPTH_LEVEL[resolveRadialDepth(DEFAULT_RADIAL_DEPTH, measureSkeletons(root))]
}

/** Au-dessus du budget (2 500) ⇒ le clamp descend d'un rang. */
const GROSSE = source(2600)
/** En dessous ⇒ le rang souhaité passe. C'est ce que produit un cross-filter. */
const FILTREE = source(1000)

afterEach(() => {
  capture.cles.length = 0
  cleanup()
})

describe('Couronne — filtrer ne déplace pas le cadrage (26-11quinquies)', () => {
  it("les deux sources changent RÉELLEMENT de `baseLevel` — sans quoi le test ne prouverait rien", () => {
    // Non-vacuité : c'est CETTE assertion qui garantit que le cas suivant mordrait sur le code
    // d'avant. Deux sources au même `baseLevel` le rendraient vert sans rien vérifier.
    expect(baseLevelDe(GROSSE)).not.toBe(baseLevelDe(FILTREE))
  })

  it('un changement de source (= application du cross-filter) laisse la `resetKey` INCHANGÉE', () => {
    const props = {
      activeSelection: null,
      onFilterNode: () => {},
      onNavigateSpecies: () => {},
      onHover: () => {},
    }
    const { rerender } = render(<RadialTreeRepresentation source={GROSSE} {...props} />)
    const avant = capture.cles[capture.cles.length - 1]

    // Le host recalcule `source` filtrée et repasse `activeSelection` — exactement ce que fait un
    // clic sur un nœud ou sur son nom.
    rerender(
      <RadialTreeRepresentation
        source={FILTREE}
        {...props}
        activeSelection={{ kind: 'supra', rang: 'famille', lbNom: 'Fam0' }}
      />
    )
    const apres = capture.cles[capture.cles.length - 1]

    expect(apres).toBe(avant)
  })

  it('la `resetKey` ne mentionne aucun rang taxonomique : la boîte et la racine de vue, rien d’autre', () => {
    render(
      <RadialTreeRepresentation
        source={GROSSE}
        activeSelection={null}
        onFilterNode={() => {}}
        onNavigateSpecies={() => {}}
      />
    )
    const cle = capture.cles[capture.cles.length - 1]
    // `0x0` (jsdom ne mesure rien) et la racine de VUE (`racine` en vue globale), RIEN d'autre :
    // ni `baseLevel`, ni sélection. La clé valait `0x0::` jusqu'au 2026-08-04, puis `0x0` ; la
    // racine y est revenue le 2026-09-29 (`backlog-especes-vue-derivee-du-filtre-2`, M6), elle ne
    // change qu'aux gestes de navigation, jamais au cross-filter (cas précédent, inchangé).
    expect(cle).toBe('0x0:racine')
  })
})
