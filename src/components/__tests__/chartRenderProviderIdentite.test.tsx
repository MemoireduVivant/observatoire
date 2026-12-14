// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-2.3 (AC3) — SONDE D'IDENTITÉ du `ChartRenderProvider`, sur les deux sites qui
 * construisaient leur `value` en littéral inline : la fiche (`FicheCrossFilterBindingBase`)
 * et le plein écran (`ChartFullscreenDialog`).
 *
 * ⚠️ **Ce que la garde statique ne peut PAS prouver, et qui vit ici.**
 * `chartRenderProviderCablage.test.ts` prouve qu'aucun objet littéral n'est écrit dans le JSX.
 * Il ne prouve rien de la DÉPENDANCE : `useMemo(() => ({ mode: renderMode }), [])` passe le
 * rideau, **fige le mode à `'dashboard'`**, et casse la capture PNG live de la fiche (19-10)
 * sans qu'un pixel ne bouge en test. D'où les **deux sens** (D5) :
 *   - identité **stable** quand le mode ne change pas (`toBe`) ;
 *   - identité **nouvelle** quand il change (`not.toBe`), avec le nouveau mode.
 *
 * ⚠️ **Rétro Epic 25, B2 — toute assertion d'absence exige un témoin.** Un `toBe` sur un
 * tableau d'UNE valeur compare une chose à elle-même : chaque cas compte donc d'abord les
 * rendus observés (`≥ 2`), sinon il passerait à vide.
 *
 * Harnais repris de `FicheCrossFilterBindingBase.interaction.test.tsx` (mocks `next/navigation`,
 * présentations Nivo, `EspeceMapClientLoader`, `FicheStoreProvider`) ; sonde reprise de
 * `ChartRenderStoreBridge.test.tsx:17-20` (`ModeProbe`), qui AFFICHE le mode là où celle-ci
 * **pousse la valeur lue** dans un tableau de module.
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ChartRenderContextValue } from '@/contexts/ChartRenderContext'
import type { ChartSelection } from '@/components/dashboards/presentation/types'

/** Journal des valeurs de contexte LUES, dans l'ordre de rendu. `vi.hoisted` : les fabriques
 *  de `vi.mock` sont hissées au-dessus du corps du module. */
const journal = vi.hoisted(() => ({ valeurs: [] as unknown[] }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))

// rep A : la phéno émet un geste de filtre — re-rendu du binding SANS toucher `renderMode`.
vi.mock('@/components/dashboards/presentation/PhenoLinePresentation', () => ({
  default: ({ onSelect }: { onSelect?: (sel: ChartSelection) => void }) => (
    <button data-testid="pheno" onClick={() => onSelect?.({ dim: 'mois', value: 5 })} />
  ),
}))

// rep B : LA SONDE. Pousse l'objet de contexte lu, et expose le bouton qui bascule le mode
// par le VRAI chemin (host d'actions → `setRenderMode` de Contexte, ADR-19-02).
vi.mock('@/components/dashboards/presentation/RadialBarPhenologiePresentation', async () => {
  const { useChartRenderMode } = await import('@/contexts/ChartRenderContext')
  const { useChartActionsHost } = await import('@/lib/chart-actions/ChartActionsHostContext')
  // ⚠️ Composant NOMMÉ (majuscule) et non une flèche anonyme : `react-hooks/rules-of-hooks`
  // refuse un appel de hook dans une fonction que sa casse ne désigne pas comme un composant.
  function SondeIdentite() {
    const ctx = useChartRenderMode()
    const host = useChartActionsHost()
    journal.valeurs.push(ctx)
    return (
      <>
        <button data-testid="sonde" data-mode={ctx.mode} onClick={() => host.setRenderMode('export-capture')} />
        <button data-testid="retour" onClick={() => host.setRenderMode('dashboard')} />
      </>
    )
  }
  return { default: SondeIdentite }
})

vi.mock('@/components/fiche-taxon/sections/EspeceMapClientLoader', () => ({ default: () => null }))

import FicheCrossFilterBinding from '@/components/fiche-taxon/FicheCrossFilterBinding'
import ChartFullscreenDialog from '@/components/export/ChartFullscreenDialog'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { StatDefinition } from '@/lib/statsRegistry'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2023, mois_obs: 5, nb_obs: 200 },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Saint-Valery', an_obs: 2023, mois_obs: 6, nb_obs: 300 },
]
const ORDER = ['phenologie', 'radialBarPheno']
const VISIBLE = Object.fromEntries(ORDER.map((k) => [k, true]))
const ESPECE_STATS: EspeceStatsPayload = {
  kpi: { nb_obs: 500, nb_communes: 2, an_min: 2010, an_max: 2025 },
  pheno: [{ mois_obs: 5, nb_obs: 200 }, { mois_obs: 6, nb_obs: 300 }],
  annuel: [],
  anMois: [],
  donneesVolumineuses: false,
}

function renderFiche() {
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" rows={ROWS} statsOrder={ORDER} visibleStats={VISIBLE}>
      <FicheCrossFilterBinding affichage={affichageFicheDeTest('espece')} stats={ESPECE_STATS} filterable cdRefNum={1} nomVern={null} lbNom="X" statuts={[]} />
    </FicheStoreProvider>,
  )
}

beforeEach(() => {
  journal.valeurs.length = 0
})

describe('28-2.3 / AC3 — FICHE : identité du `value` de `ChartRenderProvider`', () => {
  it('identité STABLE : un re-rendu qui ne change pas le mode rend le MÊME objet', () => {
    renderFiche()
    const avant = journal.valeurs.length
    // Geste de filtre : le binding se re-rend (store fiche), `renderMode` ne bouge pas.
    fireEvent.click(screen.getByTestId('pheno'))

    // Témoin B2 : sans ce compte, `toBe` comparerait la première valeur à elle-même.
    expect(journal.valeurs.length, 'la sonde doit avoir été rendue au moins deux fois').toBeGreaterThanOrEqual(2)
    expect(journal.valeurs.length, 'le clic doit avoir provoqué un rendu de plus').toBeGreaterThan(avant)
    const uniques = new Set(journal.valeurs)
    expect(uniques.size, `objets de contexte distincts observés : ${uniques.size}`).toBe(1)
    expect(journal.valeurs[0]).toBe(journal.valeurs[journal.valeurs.length - 1])
    expect((journal.valeurs[0] as ChartRenderContextValue).mode).toBe('dashboard')
  })

  it("identité NOUVELLE : un changement de mode rend un objet DIFFÉRENT, portant le nouveau mode", () => {
    // ⛔ Sans ce sens, `useMemo(..., [])` serait vert et figerait le mode à `'dashboard'` :
    // la capture PNG live de la fiche (19-10) peindrait ses graphiques aux marges `dashboard`.
    renderFiche()
    const premier = journal.valeurs[0] as ChartRenderContextValue
    expect(premier.mode).toBe('dashboard')

    fireEvent.click(screen.getByTestId('sonde'))

    // Témoin AVANT l'assertion protégée (la docstring l'annonce, autant l'appliquer partout :
    // c'est cet ordre-ci que la prochaine personne recopiera pour un troisième cas, où
    // l'assertion protégée pourra être un `toEqual([])` parfaitement satisfait à vide).
    expect(journal.valeurs.length, 'la sonde doit avoir été rendue au moins deux fois').toBeGreaterThanOrEqual(2)
    const dernier = journal.valeurs[journal.valeurs.length - 1] as ChartRenderContextValue
    expect(dernier).not.toBe(premier)
    expect(dernier.mode).toBe('export-capture')
    expect(screen.getByTestId('sonde')).toHaveAttribute('data-mode', 'export-capture')
  })

  it('le RETOUR `export-capture` → `dashboard` rend un troisième objet, portant le mode initial', () => {
    // ⚠️ Ajouté en revue adverse (2026-09-05). Le flux réel de la capture PNG est un aller **et**
    // un retour : le `finally` de la capture rétablit `'dashboard'`. Une régression du chemin de
    // retour — mode figé sur `export-capture` après une capture, donc marges d'export sur la page
    // vivante — laissait les quatre sondes précédentes vertes.
    renderFiche()
    const initial = journal.valeurs[0] as ChartRenderContextValue
    fireEvent.click(screen.getByTestId('sonde'))
    expect((journal.valeurs[journal.valeurs.length - 1] as ChartRenderContextValue).mode).toBe('export-capture')

    fireEvent.click(screen.getByTestId('retour'))

    expect(journal.valeurs.length, 'trois rendus au moins doivent avoir été observés').toBeGreaterThanOrEqual(3)
    const apres = journal.valeurs[journal.valeurs.length - 1] as ChartRenderContextValue
    expect(apres.mode).toBe('dashboard')
    // ⛔ Et l'objet est NEUF, pas celui du premier passage : `useMemo` ne mémoïse qu'un cran, il
    // ne revient jamais à une identité qu'il a déjà rendue. L'affirmer prouve qu'on a compris ce
    // que la mémoïsation garantit — et ce qu'elle ne garantit pas.
    expect(apres).not.toBe(initial)
    expect(screen.getByTestId('sonde')).toHaveAttribute('data-mode', 'dashboard')
  })

  it("régler le MÊME mode ne change pas l'identité (React court-circuite l'état identique)", () => {
    // Sans cette assertion, une re-capture (`setRenderMode('export-capture')` alors qu'on y est
    // déjà) pourrait réveiller toute la grille sans que rien ne le dise.
    renderFiche()
    fireEvent.click(screen.getByTestId('sonde'))
    const apresPremier = journal.valeurs[journal.valeurs.length - 1]
    const compte = journal.valeurs.length
    expect(compte, 'témoin : le premier clic a bien produit des rendus').toBeGreaterThanOrEqual(2)
    fireEvent.click(screen.getByTestId('sonde'))
    expect(journal.valeurs[journal.valeurs.length - 1]).toBe(apresPremier)
  })
})

describe('28-2.3 / AC3 — PLEIN ÉCRAN : identité du `value` de `ChartRenderProvider`', () => {
  const STAT = { key: 'x', title: 'Un graphique' } as unknown as StatDefinition
  const lues: unknown[] = []
  function SondePleinEcran() {
    const ctx = useChartRenderMode()
    lues.push(ctx)
    return <div data-testid="plein" data-mode={ctx.mode} />
  }

  beforeEach(() => {
    lues.length = 0
  })

  it('deux rendus successifs du dialogue rendent le MÊME objet', () => {
    // ⚠️ L'élément est reconstruit à chaque rendu — c'est la seule façon d'OBSERVER deux
    // rendus de la sonde. Passer deux fois le MÊME élément fait bailout React sur le
    // sous-arbre : la sonde ne se re-rendrait pas et le `toBe` serait vide (cas suivant).
    const { rerender } = render(
      <ChartFullscreenDialog stat={STAT} element={<SondePleinEcran />} nomZone="Zone" open onClose={() => {}} />,
    )
    rerender(
      <ChartFullscreenDialog stat={STAT} element={<SondePleinEcran />} nomZone="Zone" open onClose={() => {}} />,
    )
    expect(lues.length, 'la sonde doit avoir été rendue au moins deux fois').toBeGreaterThanOrEqual(2)
    expect(new Set(lues).size).toBe(1)
    expect((lues[0] as ChartRenderContextValue).mode).toBe('export-fullscreen')
  })

  it("élément INCHANGÉ : le sous-arbre n'est pas réveillé par un changement d'identité du contexte", () => {
    // Assertion la plus mordante des deux : avec un `value={{ … }}` littéral, l'identité neuve
    // PROPAGE le contexte et force le rendu de la sonde malgré le bailout de l'élément
    // identique. Avec la constante de module, la sonde reste rendue UNE fois.
    //
    // ⚠️ **Cette configuration n'est celle d'AUCUN site d'appel de production** (relevé en revue
    // adverse le 2026-09-05) : les trois appelants reconstruisent `element` à chaque rendu
    // (`FicheCrossFilterBindingBase.tsx:489` via `renderStat`, `ZoneDashboards.tsx:356` via un
    // `componentMap` littéral). Elle isole donc la PROPRIÉTÉ du Provider — « une valeur d'identité
    // stable ne propage pas » — et non un gain observable aujourd'hui. C'est délibéré : c'est
    // précisément la propriété dont 28-5.1 aura besoin. ⛔ Ne pas la lire comme une mesure.
    const element = <SondePleinEcran />
    const { rerender } = render(
      <ChartFullscreenDialog stat={STAT} element={element} nomZone="Zone" open onClose={() => {}} />,
    )
    expect(lues.length, 'témoin : la sonde a bien été montée').toBe(1)
    rerender(<ChartFullscreenDialog stat={STAT} element={element} nomZone="Zone" open onClose={() => {}} />)
    expect(lues.length, 'un value littéral réveillerait la sonde par propagation de contexte').toBe(1)
  })
})
