// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.3 — le panneau de filtres plein écran, côté FICHE.
 *
 * ⛔ **Ce fichier existe parce que la surface FICHE n'avait AUCUN test automatisé**, et c'est
 * elle qui portait les DEUX corrections structurelles de la story : F19 (la valeur du pied ne
 * peut pas être descendue en prop depuis les explorables) et F20 (`createPortal` est nécessaire,
 * contre la décision D5, parce que le `backdrop-filter` de la `.modern-card` fait d'elle le
 * containing block des descendants `position: fixed`). Toute la preuve tenait sur le gate visuel
 * `[MANUEL]` d'AC17 — c'est-à-dire sur l'œil d'une personne, une fois.
 *
 * ⚠️ `window.matchMedia` est `undefined` en jsdom : sans mock de `useGabarit`, la branche feuille
 * n'est JAMAIS atteinte. C'est ce qui rend `FicheFiltres.test.tsx` et
 * `FicheFiltres.adminConfig.test.tsx` verts sans modification — et pourquoi ce fichier-ci doit
 * mocker le hook. Ne pas lire leur vert comme une couverture de cette branche.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { auditA11y } from '@/test/axe'
import type { Gabarit } from '@/hooks/useGabarit'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'

let gabaritCourant: Gabarit | null = null
vi.mock('@/hooks/useGabarit', () => ({ useGabarit: () => gabaritCourant }))

import FicheFiltres from '../FicheFiltres'

const TERRITOIRES: AvailableTerritoire[] = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain' },
]

function renderFiltres(props: Partial<React.ComponentProps<typeof FicheFiltres>> = {}) {
  return render(
    <FicheStoreProvider>
      <FicheFiltres
        availableTerritoires={props.availableTerritoires ?? TERRITOIRES}
        availableMonths={props.availableMonths ?? [3, 6, 9]}
        availableYears={props.availableYears ?? [2010, 2025]}
        {...props}
      />
    </FicheStoreProvider>,
  )
}

/** Driver : pose un filtre `taxo` comme le ferait un DRILL de graphique, sans contrôle monté. */
function TaxoDriver({ value, domain }: { value: string; domain: string[] }) {
  const { applyFilterEvent } = useFicheFilters()
  return (
    <button type="button" onClick={() => applyFilterEvent({ axis: 'taxo', value, domain, source: 'test.driver' })}>
      seed-taxo
    </button>
  )
}

const declencheur = () => screen.queryByTestId('filter-sheet-trigger')
const ouvrir = () => fireEvent.click(screen.getByTestId('filter-sheet-trigger'))

beforeEach(() => {
  gabaritCourant = null
})

/* ─────────────────────────────── AC3 ─────────────────────────────── */

describe('28-3.3 / AC3 (fiche) — le prédicat de gabarit est POSITIF', () => {
  it('gabarit `null` (SSR + premier rendu client) ⇒ AUCUN dialog, AUCUN déclencheur', () => {
    renderFiltres()
    expect(declencheur()).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    // TÉMOIN (rétro Epic 25, B2) — la barre HISTORIQUE est bien rendue : sans lui, ces deux
    // absences resteraient vertes le jour où le composant ne rendrait plus rien du tout.
    expect(screen.getByRole('combobox', { name: /territoire/i })).toBeInTheDocument()
  })

  it('gabarit `large` ⇒ AUCUN dialog, AUCUN déclencheur — TÉMOIN : la barre historique est là', () => {
    gabaritCourant = 'large'
    renderFiltres()
    expect(declencheur()).toBeNull()
    expect(screen.getByRole('combobox', { name: /territoire/i })).toBeInTheDocument()
  })

  it.each(['petit', 'moyen'] as const)('gabarit `%s` ⇒ déclencheur, et les contrôles sortent du flux', (g) => {
    gabaritCourant = g
    renderFiltres()
    expect(declencheur()).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: /territoire/i })).toBeNull()
  })
})

/* ─────────────────────────────── AC5 / AC11 ─────────────────────────────── */

describe('28-3.3 / AC5 (fiche) — contrat de modale, et le PORTAIL de F20', () => {
  beforeEach(() => { gabaritCourant = 'petit' })

  /**
   * ⛔ F20 — le panneau est portalisé sur `document.body`. Le vérifier N'EST PAS de la
   * paranoïa de test : le rendre en flux le replaçait sous le `backdrop-filter` de la
   * `.modern-card` du cadre `FicheZoneFiltres`, qui devient alors le containing block des
   * descendants `position: fixed` ⇒ panneau 342 × 844 au lieu de 390 × 844 et plafonné sous
   * son `z-index: 1`. jsdom ne sait pas voir cette géométrie ; il sait voir le PARENT.
   */
  it('le dialog est PORTALISÉ sur `document.body`, hors du sous-arbre du composant', () => {
    const { container } = renderFiltres()
    ouvrir()
    const dialog = screen.getByRole('dialog')
    expect(container.contains(dialog)).toBe(false)
    expect(document.body.contains(dialog)).toBe(true)
  })

  it('role/aria-modal/aria-label, et le nom accessible ÉGALE le titre visible', () => {
    renderFiltres()
    ouvrir()
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAttribute('aria-label', "Filtres d'exploration")
    // ⚠️ Sans `title`, le `h2` affichait « Filtres » pendant que le nom accessible valait
    // « Filtres d'exploration » : deux noms concurrents pour la même boîte, et une cible que
    // la commande vocale ne peut pas désigner.
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toContain("Filtres d'exploration")
  })

  it('Escape ferme le panneau', () => {
    renderFiltres()
    ouvrir()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('aucune violation axe-core critical/serious, panneau ouvert (AC5)', async () => {
    renderFiltres({ availableListeRouge: ['CR', 'EN'] })
    ouvrir()
    const dialog = screen.getByRole('dialog')
    expect(
      await auditA11y(dialog, { disableRules: ['region', 'landmark-one-main', 'page-has-heading-one'] }),
    ).toEqual([])
    // TÉMOIN — l'audit a porté sur un panneau peuplé, pas sur une boîte vide.
    expect(within(dialog).getAllByTestId('filter-group').length).toBeGreaterThan(0)
  })

  it('AC11 — `filterable={false}` : aucun déclencheur, aucun dialog, la barre historique reste', () => {
    renderFiltres({ filterable: false })
    expect(declencheur()).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('combobox', { name: /territoire/i })).toBeInTheDocument()
  })
})

/* ─────────────────────────────── AC6 ─────────────────────────────── */

describe('28-3.3 / AC6 (fiche) — les groupes, et l’absence de groupe vide', () => {
  beforeEach(() => { gabaritCourant = 'petit' })

  it('le groupe « Quelles espèces » est ABSENT côté fiche — TÉMOIN : « Où » et « Quand » sont là', () => {
    renderFiltres()
    ouvrir()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByRole('button', { name: /Quelles espèces/ })).toBeNull()
    expect(within(dialog).getByRole('button', { name: /Où/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /Quand/ })).toBeInTheDocument()
  })

  it('les groupes sortent dans l’ordre canonique STATUT → OÙ → QUAND', () => {
    renderFiltres({ availableListeRouge: ['CR', 'EN'], context: 'taxon' })
    ouvrir()
    const titres = within(screen.getByRole('dialog'))
      .getAllByTestId('filter-group')
      .map((g) => g.querySelector('button')!.textContent!.replace(/\d+.*$/, '').trim())
    expect(titres).toEqual(['Statuts', 'Où', 'Quand'])
  })

  /**
   * ⛔ AC6b côté fiche — l'état est ATTEIGNABLE : la garde de sortie de `FicheFiltres` est plus
   * permissive que `axesRendus` (elle laisse la barre montée pour un chip grain-ligne seul,
   * story 18-18). Sans la condition `groupes.length > 0`, le visiteur ouvrait un panneau plein
   * écran intitulé « Filtres » ne contenant PAS UN SEUL filtre — la card à titre et à vide que
   * la doctrine `isCouchesPanelVisible` refuse.
   */
  it('AUCUN axe rendable, barre maintenue par un chip grain-ligne SEUL ⇒ ni déclencheur, ni panneau (AC6b)', () => {
    // L'état exact qui rend cet AC nécessaire : aucun des cinq `show*` de CONTRÔLE n'est vrai
    // (aucune matière), mais la garde de sortie ne se déclenche pas parce qu'un chip `taxo`
    // posé par un DRILL de graphique doit rester affiché (story 18-18).
    render(
      <FicheStoreProvider>
        <TaxoDriver value="Passereaux" domain={['Passereaux', 'Rapaces']} />
        <FicheFiltres availableTerritoires={[]} availableMonths={[]} availableYears={[]} context="taxon" />
      </FicheStoreProvider>,
    )
    fireEvent.click(screen.getByText('seed-taxo'))
    // TÉMOIN — la barre EST montée (le chip est là), ce n'est donc pas un `return null` global
    // qui explique l'absence de déclencheur.
    expect(screen.getByRole('button', { name: /^Retirer le filtre / })).toBeInTheDocument()
    expect(declencheur()).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('TÉMOIN de l’AC ci-dessus — un seul axe rendable suffit à monter le déclencheur', () => {
    renderFiltres({ availableTerritoires: [], availableYears: [], availableMonths: [3] })
    expect(declencheur()).toBeInTheDocument()
  })
})

/* ─────────────────────────────── AC9 (pied) ─────────────────────────────── */

describe('28-3.3 / AC9 (fiche) — le pied, y compris sans render prop', () => {
  beforeEach(() => { gabaritCourant = 'petit' })

  /**
   * ⛔ RÉGRESSION FERMÉE EN REVUE — `footer={piedFeuille ? … : undefined}` ne rendait RIEN quand
   * la render prop est absente, alors que sa docstring promettait « un pied minimal (fermeture
   * + Tout effacer) ». Le panneau n'avait alors plus qu'une sortie, la croix en haut à droite,
   * hors de portée du pouce sur 844 px de haut.
   */
  it('`piedFeuille` ABSENTE ⇒ pied minimal rendu, avec « Fermer » NU (jamais « 0 observation »)', () => {
    renderFiltres()
    ouvrir()
    const pied = screen.getByTestId('filter-sheet-close-footer')
    expect(pied.textContent).toBe('Fermer')
    expect(pied.textContent).not.toMatch(/observation/)
    fireEvent.click(pied)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('`piedFeuille` FOURNIE ⇒ c’est elle qui rend, et elle reçoit les deux callbacks', () => {
    const piedFeuille = vi.fn(({ onClose }: { onClose: () => void; onClearAll?: () => void }) => (
      <button type="button" data-testid="pied-explorable" onClick={onClose}>Fermer · 926 observations</button>
    ))
    renderFiltres({ piedFeuille })
    ouvrir()
    expect(screen.getByTestId('pied-explorable')).toBeInTheDocument()
    // ⚠️ La render prop n'est appelée QUE panneau ouvert (F19) : c'est ce qui évite d'abonner
    // l'explorable aux slices du store et de payer un scan O(n) sur tout le parc.
    expect(piedFeuille).toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('pied-explorable'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('« Tout effacer » est ABSENT quand aucun filtre n’est posé (parité barre large)', () => {
    renderFiltres()
    ouvrir()
    expect(
      within(screen.getByTestId('filter-sheet-footer')).queryByRole('button', { name: /tout effacer/i }),
    ).toBeNull()
  })
})

/* ───────────────── Sortie du gabarit ───────────────── */

describe('28-3.3 (fiche) — la feuille ne survit pas à la sortie de son gabarit', () => {
  it('ouvert en `moyen` puis passage en `large` : le panneau ne se rouvre PAS au retour', () => {
    gabaritCourant = 'moyen'
    const { rerender } = renderFiltres()
    ouvrir()
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    gabaritCourant = 'large'
    act(() => {
      rerender(
        <FicheStoreProvider>
          <FicheFiltres availableTerritoires={TERRITOIRES} availableMonths={[3, 6, 9]} availableYears={[2010, 2025]} />
        </FicheStoreProvider>,
      )
    })
    expect(screen.queryByRole('dialog')).toBeNull()

    gabaritCourant = 'moyen'
    act(() => {
      rerender(
        <FicheStoreProvider>
          <FicheFiltres availableTerritoires={TERRITOIRES} availableMonths={[3, 6, 9]} availableYears={[2010, 2025]} />
        </FicheStoreProvider>,
      )
    })
    expect(declencheur()).toBeInTheDocument()
    expect(declencheur()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
