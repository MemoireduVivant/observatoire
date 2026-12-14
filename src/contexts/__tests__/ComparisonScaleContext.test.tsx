// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-comparaison-echelle-registre-filtres` (lot A) — l'échelle partagée de la
 * comparaison cesse de mémoriser les filtres précédents.
 *
 * Le contexte n'avait AUCUN test (pas de `src/contexts/__tests__/`) — c'est ce qui a laissé
 * le cliquet monotone (`if ((prev.get(key) ?? 0) >= value) return prev`) vivre depuis
 * `399083cc`. Ce fichier couvre le contrat du registre indexé par instance (D1) :
 * une instance qui réenregistre une valeur plus basse écrase SA propre entrée, et le max
 * partagé est le `Math.max` des valeurs PRÉSENTES — sans mémoire d'un état antérieur.
 *
 * ⚠️ AC6 est le piège central (D3) : une contribution qui retombe à 0 doit être RETIRÉE
 * du registre, pas seulement « non publiée » — sinon le max fantôme ramène le bug par la
 * porte de derrière.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import {
  ComparisonScaleProvider,
  useComparisonScale,
  registryDelete,
  registryMax,
  registrySet,
} from '../ComparisonScaleContext'

/** Sonde : publie `localMax` sous `scaleKey` et affiche le max partagé résolu. */
function Probe({
  id,
  scaleKey = 'k',
  localMax,
  renderCounts,
}: {
  id: string
  scaleKey?: string
  localMax: number
  renderCounts?: Record<string, number>
}) {
  const shared = useComparisonScale(scaleKey, localMax)
  if (renderCounts) {
    // Compte CHAQUE passe de rendu de cette sonde (y compris celles déclenchées par un
    // changement d'état du provider) — c'est l'assertion d'idempotence de l'AC7.
    renderCounts[id] = (renderCounts[id] ?? 0) + 1
  }
  return <span data-testid={`probe-${id}`}>{String(shared)}</span>
}

const read = (id: string) => screen.getByTestId(`probe-${id}`).textContent

describe('ComparisonScaleContext — registre indexé par instance', () => {
  it('AC1 — l’échelle redescend : la même instance qui republie plus bas fait baisser le max', () => {
    const { rerender } = render(
      <ComparisonScaleProvider>
        <Probe id="a" localMax={6500} />
      </ComparisonScaleProvider>,
    )
    expect(read('a')).toBe('6500')

    rerender(
      <ComparisonScaleProvider>
        <Probe id="a" localMax={600} />
      </ComparisonScaleProvider>,
    )
    expect(read('a')).toBe('600')
  })

  it('AC2 — le partage entre colonnes survit : deux instances rendent le max commun', () => {
    render(
      <ComparisonScaleProvider>
        <Probe id="a" localMax={600} />
        <Probe id="b" localMax={50} />
      </ComparisonScaleProvider>,
    )
    expect(read('a')).toBe('600')
    expect(read('b')).toBe('600')
  })

  it('AC3 — indépendance à l’ordre des CLICS : les deux chemins d’un même état final donnent le même max', () => {
    // ⚠️ Ce test doit exercer deux SÉQUENCES d'écritures sur le MÊME provider. La version
    // d'origine montait deux arbres neufs avec les sondes dans l'ordre inverse : chaque
    // instance n'écrivait alors qu'UNE fois, le test se réduisait à `Math.max(600, 50)` et
    // restait vert sous le cliquet monotone (il l'était, mesuré sur la baseline) — un
    // doublon d'AC2 portant le nom de l'AC qui devait tuer le high-water mark.
    const tree = (aMax: number, bMax: number) => (
      <ComparisonScaleProvider>
        <Probe id="a" localMax={aMax} />
        <Probe id="b" localMax={bMax} />
      </ComparisonScaleProvider>
    )

    // Chemin 1 — A descend d'abord, puis B.
    const vue1 = render(tree(6500, 900))
    vue1.rerender(tree(600, 900))
    vue1.rerender(tree(600, 50))
    const chemin1 = read('a')
    vue1.unmount()

    // Chemin 2 — B descend d'abord, puis A. Même état final, autre ordre de clics.
    const vue2 = render(tree(6500, 900))
    vue2.rerender(tree(6500, 50))
    vue2.rerender(tree(600, 50))

    expect(read('a')).toBe(chemin1)
    // Sous le cliquet les deux chemins valaient 6500 : ils étaient égaux, donc l'égalité
    // seule ne prouve rien. C'est cette ligne qui mord.
    expect(chemin1).toBe('600')
  })

  it('AC4 — symétrie exacte : filtre appliqué puis retiré rend l’échelle du 1ᵉʳ état', () => {
    const tree = (localMax: number) => (
      <ComparisonScaleProvider>
        <Probe id="a" localMax={localMax} />
        <Probe id="b" localMax={50} />
      </ComparisonScaleProvider>
    )
    const { rerender } = render(tree(600))
    const etat1 = read('a')

    rerender(tree(40))
    expect(read('a')).toBe('50')

    rerender(tree(600))
    expect(read('a')).toBe(etat1)
    expect(etat1).toBe('600')
  })

  it('AC5 — le démontage libère : retirer B fait retomber le max sur celui de A', () => {
    const { rerender } = render(
      <ComparisonScaleProvider>
        <Probe id="a" localMax={40} />
        <Probe id="b" localMax={600} />
      </ComparisonScaleProvider>,
    )
    expect(read('a')).toBe('600')

    rerender(
      <ComparisonScaleProvider>
        <Probe id="a" localMax={40} />
      </ComparisonScaleProvider>,
    )
    expect(read('a')).toBe('40')
  })

  it('AC5 — pas de fuite : la dernière instance retirée fait sortir la clé de la Map externe', () => {
    let reg = registrySet(new Map(), 'k', 'i1', 600)
    reg = registrySet(reg, 'k', 'i2', 40)
    expect(reg.has('k')).toBe(true)

    reg = registryDelete(reg, 'k', 'i1')
    expect(registryMax(reg, 'k')).toBe(40)

    reg = registryDelete(reg, 'k', 'i2')
    expect(reg.has('k')).toBe(false)
    expect(registryMax(reg, 'k')).toBeUndefined()
  })

  it('AC6 — une contribution qui retombe à 0 est RETIRÉE, pas ignorée (D3, max fantôme)', () => {
    const tree = (bMax: number) => (
      <ComparisonScaleProvider>
        <Probe id="a" localMax={40} />
        <Probe id="b" localMax={bMax} />
      </ComparisonScaleProvider>
    )
    const { rerender } = render(tree(600))
    expect(read('a')).toBe('600')

    rerender(tree(0))
    // Si l'entrée 600 de B survit à sa mise à zéro, A reste écrasé contre une échelle
    // qui n'a plus aucune donnée derrière elle : c'est le bug d'origine, en plus discret.
    expect(read('a')).toBe('40')
    expect(read('b')).toBe('40')
  })

  it('AC7 — idempotence STRICTE : republier la même valeur rend la MÊME Map, et une valeur plus basse s’écrit', () => {
    // ⚠️ Ce test tape `registrySet` EN DIRECT, et pas via un `rerender`. Le passage par le
    // rendu était tautologique : un `rerender` du provider ne change aucune dépendance de
    // l'effet du hook (`registerMax`/`unregisterMax` sont stables, `generation`, `key`,
    // `instanceId` et `localMax` sont inchangés), donc l'effet ne re-tourne pas et
    // `registrySet` n'est JAMAIS appelé. La garde pouvait être supprimée, ou remplacée par
    // le cliquet `>=`, sans faire rougir quoi que ce soit — le `+1` observé n'était que le
    // rendu du parent, c'est-à-dire un comportement de React, pas du code de cette story.
    const base = registrySet(new Map(), 'k', 'i1', 600)

    // Idempotence : MÊME référence ⇒ `setRegistry` ne produit pas de nouvel état, donc
    // aucun rendu en cascade chez les consommateurs.
    expect(registrySet(base, 'k', 'i1', 600)).toBe(base)

    // Et surtout : égalité STRICTE, jamais `>=`. Une valeur plus basse DOIT s'écrire —
    // c'est très exactement le cliquet que cette story supprime.
    const baisse = registrySet(base, 'k', 'i1', 300)
    expect(baisse).not.toBe(base)
    expect(registryMax(baisse, 'k')).toBe(300)
  })

  it('AC7 (corollaire de rendu) — un rerender du provider ne rejoue pas l’effet des consommateurs', () => {
    // Ce que ce test prouve, et rien de plus : les callbacks du contexte sont STABLES, donc
    // un rendu du provider ne provoque pas de désabonnement/réabonnement en boucle. Il ne
    // prouve rien sur la garde d'idempotence de `registrySet` (cf. le test ci-dessus).
    const renderCounts: Record<string, number> = {}
    const tree = () => (
      <ComparisonScaleProvider>
        <Probe id="a" localMax={600} renderCounts={renderCounts} />
        <Probe id="b" localMax={50} renderCounts={renderCounts} />
      </ComparisonScaleProvider>
    )
    const { rerender } = render(tree())
    const avant = renderCounts['a']

    rerender(tree())
    expect(renderCounts['a']).toBe(avant + 1)
  })

  it('AC8 — non-régression `resetKey` : la purge de territoire ne dégrade pas l’échelle (D5)', () => {
    const tree = (resetKey: string, avecB: boolean) => (
      <ComparisonScaleProvider resetKey={resetKey}>
        <Probe id="a" localMax={600} />
        {avecB ? <Probe id="b" localMax={900} /> : null}
      </ComparisonScaleProvider>
    )
    const { rerender } = render(tree('80021', true))
    expect(read('a')).toBe('900')

    // Bascule de territoire : la colonne comparée est démontée/remontée, la colonne de
    // gauche garde ses données. Le registre est purgé PUIS reconstitué par les seules
    // instances encore montées — l'entrée du territoire quitté ne survit pas, et celle de
    // la colonne restée en place n'est pas perdue (c'est ce que `generation` garantit).
    rerender(tree('80016', false))
    expect(read('a')).toBe('600')
  })

  it('AC9 — deux clés distinctes ne se partagent jamais (X et Y du Scatter)', () => {
    render(
      <ComparisonScaleProvider>
        <Probe id="x1" scaleKey="Scatter_X" localMax={12} />
        <Probe id="x2" scaleKey="Scatter_X" localMax={5} />
        <Probe id="y1" scaleKey="Scatter_Y" localMax={900} />
        <Probe id="y2" scaleKey="Scatter_Y" localMax={30} />
      </ComparisonScaleProvider>,
    )
    expect(read('x1')).toBe('12')
    expect(read('x2')).toBe('12')
    expect(read('y1')).toBe('900')
    expect(read('y2')).toBe('900')
  })

  it('AC11 — repli sans registre : hors provider, le hook rend `undefined`', () => {
    render(<Probe id="solo" localMax={42} />)
    expect(read('solo')).toBe('undefined')
  })

  it('AC-NEG-1 — une instance montée EN SECOND avec un max plus grand ne peint JAMAIS ses données hors du cadre', () => {
    // Cas réel : la colonne comparée est montée après la gauche (elle est gatée sur
    // `!isLoadingComparison`). Sans plancher de lecture, sa première passe est peinte à
    // l'échelle de sa voisine — la suite vue serait [6500, 9000] et ses barres sortiraient
    // du cadre le temps d'un rendu. Ce test enregistre la suite ENTIÈRE, pas l'état final :
    // une assertion sur le seul état stable serait verte dans les deux cas.
    const vues: (number | undefined)[] = []
    function Sonde({ localMax }: { localMax: number }) {
      vues.push(useComparisonScale('k', localMax))
      return null
    }
    const { rerender } = render(
      <ComparisonScaleProvider><Probe id="g" localMax={6500} /></ComparisonScaleProvider>,
    )
    rerender(
      <ComparisonScaleProvider>
        <Probe id="g" localMax={6500} />
        <Sonde localMax={9000} />
      </ComparisonScaleProvider>,
    )
    expect(vues.every(v => v !== undefined && v >= 9000)).toBe(true)
  })

  it('la purge `resetKey` ne tire PAS au montage — StrictMode compris', () => {
    // ⚠️ Le garde d'origine était un `useRef(false)` « premier passage ». Un ref SURVIT au
    // cycle setup/cleanup/setup que StrictMode impose au montage (défaut Next 15 en dev) :
    // la 2ᵉ passe le trouvait déjà à `true` et purgeait AU MONTAGE. Coût réel : après que
    // l'échelle partagée a été établie, un commit peint avec un registre VIDE, donc les deux
    // colonnes regraduées chacune sur son propre max — le transitoire que D1 reproche à
    // l'alternative écartée, à chaque chargement de la page en dev.
    const suiteVue = (strict: boolean) => {
      const vues: (number | undefined)[] = []
      function Sonde({ localMax }: { localMax: number }) {
        vues.push(useComparisonScale('k', localMax))
        return null
      }
      const arbre = (
        <ComparisonScaleProvider resetKey="80021">
          <Sonde localMax={6500} />
        </ComparisonScaleProvider>
      )
      render(strict ? <React.StrictMode>{arbre}</React.StrictMode> : arbre).unmount()
      return vues
    }

    // ⚠️ Assertion RELATIVE, jamais un nombre de rendus en dur : StrictMode double CHAQUE
    // passe de rendu, ce qui est un détail d'implémentation de React. Ce qui doit être vrai,
    // c'est que le nombre de COMMITS avant l'établissement de l'échelle soit le même dans
    // les deux modes — autrement dit que la purge ne s'invite pas au montage.
    // Mesuré : garde sur la clé → `[⊥, ⊥, 6500, 6500]` en strict contre `[⊥, 6500]` hors
    // strict (2 = 2 × 1). Garde booléenne « premier passage » → `[⊥, ⊥, ⊥, ⊥, 6500, 6500]`
    // (4 ≠ 2 × 1) : deux commits de plus, et l'échelle partagée qui arrive un cran plus tard.
    const vides = (vues: (number | undefined)[]) => vues.filter(v => v === undefined).length
    expect(vides(suiteVue(true))).toBe(2 * vides(suiteVue(false)))
  })

  it('une valeur non finie ne contamine jamais l’autre colonne (`Infinity` à l’écriture, `NaN` au plancher)', () => {
    const tree = (bMax: number) => (
      <ComparisonScaleProvider>
        <Probe id="a" localMax={600} />
        <Probe id="b" localMax={bMax} />
      </ComparisonScaleProvider>
    )
    const { rerender } = render(tree(Infinity))
    // `Infinity` passe `> 0`, et il passe aussi la garde `> 0` des 8 consommateurs en aval :
    // stocké, il atteindrait d3 — et par le partage, sur les DEUX colonnes.
    expect(read('a')).toBe('600')
    expect(read('b')).toBe('600')

    rerender(tree(NaN))
    // `NaN` n'entre pas au registre (il désenregistre), mais `Math.max(partage, NaN)` vaut
    // `NaN` : sans garde il ressortait par le PLANCHER DE LECTURE, chez les deux seuls
    // consommateurs sans garde en aval — dont `BumpStatutsLR`, sur une échelle `log`.
    expect(read('a')).toBe('600')
    expect(read('b')).toBe('600')
  })

  it('registryMax ne rend jamais 0 : ni Map interne vidée, ni contributions toutes nulles', () => {
    expect(registryMax(new Map([['k', new Map<string, number>()]]), 'k')).toBeUndefined()
    // ⚠️ Le cas ci-dessus sort AVANT la ligne `max > 0 ? max : undefined` (`inner.size === 0`).
    // Seule une Map interne NON VIDE ne portant que des valeurs ≤ 0 l'atteint — c'est la
    // garde qui empêche `max: 0 * 1.2` sous `min: 0.8` sur l'échelle log du bump.
    expect(registryMax(new Map([['k', new Map([['i1', 0]])]]), 'k')).toBeUndefined()
  })
})
