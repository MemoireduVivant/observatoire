// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests d'intégration — `EspecesPageClient` : isolation d'axe (Story 10-8, AC5/D1).
 *
 * Vérifie que `clearFilters()` est appelé AU MONTAGE **et** AU DÉMONTAGE de
 * `/especes` (bascule d'axe pure, aucun report territoire↔espèce) et que le
 * catalogue (hors store, AD4) n'est PAS vidé par ce reset.
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, act, fireEvent, within } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { AdminConfig } from '@/lib/adminConfig'
import { useAppStore } from '@/store/useAppStore'
import { expectNoA11yViolations } from '@/test/axe'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: null,
  regne: 'Animalia', phylum: null, classe: null, ordre: null, famille: 'Falconidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1 }, { ...base, cd_ref: 2 }, { ...base, cd_ref: 3 },
]

vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
// Story prep-postepic10-13 — la card « Filtres » a été remplacée par l'overlay-dialog
// (desktop, trigger entonnoir) + `FiltresPanel` (contenu partagé, drawer mobile). On
// stub les deux pour isoler le câblage page (leur comportement est testé séparément).
// Le stub FORWARDE `onClearAll` (bouton poubelle) : le câblage page de ce handler
// est un contrat testé ici (le rendu du bouton lui-même est couvert par
// `FiltresOverlay.test.tsx`). Un stub qui l'avale laisserait passer une régression muette.
vi.mock('@/components/especes/FiltresOverlay', () => ({
  default: ({ count, onClearAll }: { count: number; onClearAll?: () => void }) => (
    <div data-testid="filtres-overlay" data-count={count}>
      <button type="button" onClick={onClearAll}>
        Vider tous les filtres
      </button>
    </div>
  ),
}))
vi.mock('@/components/especes/FiltresPanel', () => ({ default: () => <div data-testid="filtres-panel" /> }))
vi.mock('@/components/especes/Zone5Especes', () => ({
  default: ({
    masquerTitre,
    refTitreExterne,
  }: {
    masquerTitre?: boolean
    refTitreExterne?: React.RefObject<HTMLHeadingElement | null>
  }) => (
    <div
      data-testid="zone5"
      data-masquer-titre={String(Boolean(masquerTitre))}
      data-ref-titre-externe={String(Boolean(refTitreExterne))}
    />
  ),
}))
// Story prep-postepic10-12 — stub du panneau Description (comme Zone5/Zone6/arbre) :
// ce test porte sur le câblage page (fil d'Ariane, KPI), pas sur le panneau, et son
// mock évite un fetch `/description` réel (rejet async polluant la suite).
vi.mock('@/components/especes/PanneauDescription', () => ({
  default: ({ masquerTitre }: { masquerTitre?: boolean }) => (
    <div data-testid="panneau-description" data-masquer-titre={String(Boolean(masquerTitre))} />
  ),
}))
vi.mock('@/components/dashboards/TreeTaxonomique', () => ({
  default: ({ treeSource }: { treeSource: { observedCdRefs: ReadonlySet<string> } }) => (
    <div data-testid="tree" data-tree-size={treeSource.observedCdRefs.size} />
  ),
}))
// `facet` réel (importActual) → la dérivation KPI réagit vraiment aux filtres taxo.
vi.mock('@/hooks/useCatalogueEspeces', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useCatalogueEspeces')>(
    '@/hooks/useCatalogueEspeces'
  )
  return {
    ...actual,
    useCatalogueEspeces: () => ({
      catalogue: FIXTURE,
      loading: false,
      error: null,
      facet: (f: Parameters<typeof actual.facetCatalogue>[1]) => actual.facetCatalogue(FIXTURE, f),
    }),
  }
})

import EspecesPageClient, { deriveCatalogueKpi, countActiveTaxoFilters } from '../EspecesPageClient'

const SEO = { title: 'Observatoire', subtitle: 'Espèces' }

beforeEach(() => {
  act(() => useAppStore.getState().clearFilters())
  vi.restoreAllMocks()
  // Story `backlog-filtres-especes-1-etat-url` : les filtres vivent dans l'adresse, et jsdom la garde
  // d'un test à l'autre. Sans remise à zéro, un test hériterait des filtres du précédent.
  window.history.replaceState(null, '', '/especes')
})

describe('EspecesPageClient — isolation d’axe D1 (AC5)', () => {
  it('appelle clearFilters au montage ET au démontage', () => {
    const clearSpy = vi.spyOn(useAppStore.getState(), 'clearFilters')
    const { unmount } = render(<EspecesPageClient seoConfigEspece={SEO} />)
    expect(clearSpy).toHaveBeenCalledTimes(1)
    unmount()
    expect(clearSpy).toHaveBeenCalledTimes(2)
  })

  it('le montage réinitialise un filtre résiduel (aucun report territoire→espèce)', () => {
    act(() => useAppStore.getState().setFilter('selectedFamille', 'Falconidae'))
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    expect(useAppStore.getState().filters.selectedFamille).toBeNull()
  })

  it('le catalogue (hors store) n’est PAS vidé par clearFilters', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    // treeSource bâti sur le catalogue COMPLET (3 espèces) malgré le reset filtres.
    expect(screen.getAllByTestId('tree')[0].getAttribute('data-tree-size')).toBe('3')
  })
})

describe('deriveCatalogueKpi (fonction pure)', () => {
  it('somme nb_obs et compte les lignes du périmètre', () => {
    // FIXTURE : 3 espèces × nb_obs 10 ⇒ 30 observations, 3 espèces.
    expect(deriveCatalogueKpi(FIXTURE)).toEqual({ nbObs: 30, nbEspeces: 3 })
  })

  it('catalogue vide → 0 / 0', () => {
    expect(deriveCatalogueKpi([])).toEqual({ nbObs: 0, nbEspeces: 0 })
  })
})

describe('EspecesPageClient — KPI header dynamiques (zones 2/3)', () => {
  it('affiche Observations (somme nb_obs) et Espèces (compte) du catalogue', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    // Sans filtre : 30 observations / 3 espèces (rendus desktop + mobile).
    expect(screen.getAllByText('30').length).toBeGreaterThan(0)
    expect(screen.getAllByText('3').length).toBeGreaterThan(0)
  })

  it('les KPI se restreignent au filtre taxo actif (chips zone 6)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    expect(screen.getAllByText('30').length).toBeGreaterThan(0)
    // FIXTURE.classe = null → un filtre Classe « Aves » ne matche aucune espèce.
    act(() => useAppStore.getState().setFilter('selectedClasse', 'Aves'))
    expect(screen.queryByText('30')).toBeNull()
    expect(screen.getAllByText('0').length).toBeGreaterThan(0)
  })
})

// ─── Story prep-postepic10-4 — drawer mobile (zones 5/6) ────────────────────────

describe('countActiveTaxoFilters (fonction pure)', () => {
  it('0 facette active (null / undefined / array vide) → 0', () => {
    expect(countActiveTaxoFilters({})).toBe(0)
    expect(countActiveTaxoFilters({ selectedRegne: null, selectedClasse: [] })).toBe(0)
    expect(countActiveTaxoFilters({ selectedOrdre: undefined })).toBe(0)
  })

  it('compte les facettes string et array non vide', () => {
    expect(
      countActiveTaxoFilters({
        selectedRegne: 'Animalia',
        selectedClasse: ['Aves'],
        selectedOrdre: [],
        selectedFamille: null,
      })
    ).toBe(2)
  })
})

describe('EspecesPageClient — drawer mobile (montage conditionnel D5/AC5)', () => {
  // Story backlog-bandeau-7 (D7-2) : le bouton du menu de la page, nommé « Menu de la page ».
  const ouvrir = () => screen.getByRole('button', { name: /^Menu de la page/ })

  it('drawer fermé : desktop monte Zone5 + overlay Filtres (0 FiltresPanel au repos)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    // Sidebar desktop : 1 Zone5 + 1 overlay Filtres (header arbre). Le drawer fermé
    // n'instancie PAS FiltresPanel (convergence mobile, monté conditionnellement).
    expect(screen.getAllByTestId('zone5')).toHaveLength(1)
    expect(screen.getAllByTestId('filtres-overlay')).toHaveLength(1)
    expect(screen.queryAllByTestId('filtres-panel')).toHaveLength(0)
  })

  it('ouverture : Zone5 du menu montée en plus, FiltresPanel monté seulement dans l’écran « Filtres »', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => { fireEvent.click(ouvrir()) })
    expect(screen.getAllByTestId('zone5')).toHaveLength(2)
    expect(screen.queryAllByTestId('filtres-panel')).toHaveLength(0)
    const menu = screen.getByRole('dialog', { name: 'Espèces' })
    expect(menu).toHaveAttribute('id', 'especes-mobile-drawer')
    expect(within(menu).getByRole('button', { name: 'Fermer le menu' })).toBeInTheDocument()
  })

  it('badge : absent à 0 filtre, le nombre de facettes actives dans le nom, sans tiret cadratif', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    expect(ouvrir()).toHaveAccessibleName('Menu de la page')
    expect(screen.queryByTestId('menu-page-trigger-count')).toBeNull()
    act(() => useAppStore.getState().setFilter('selectedClasse', 'Aves'))
    expect(ouvrir()).toHaveAccessibleName('Menu de la page, 1 filtre actif')
    expect(screen.getByTestId('menu-page-trigger-count')).toHaveTextContent('1')
    expect(ouvrir().getAttribute('aria-label')).not.toContain('—')
  })
})

// ─── Story backlog-bandeau-7 : le menu de l'accueil Espèces (résumé, écran « Filtres », pied) ───
// Il remplace l'accordéon « Filtres » du tiroir (backlog-mobile-2), retiré avec `listeRepliee`.

describe('EspecesPageClient : le menu de la page (backlog-bandeau-7, D7-7, D7-9)', () => {
  const ouvrir = () => fireEvent.click(screen.getByRole('button', { name: /^Menu de la page/ }))
  const tiroir = () => document.getElementById('especes-mobile-drawer') as HTMLElement
  const modifier = () => within(tiroir()).getByTestId('menu-filtres-modifier')
  const ecran = () => screen.queryByTestId('menu-filtres-ecran')

  it('premier niveau : le résumé d’une ligne au-dessus de la liste, l’ancre de visite sur « Modifier »', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => ouvrir())
    const resume = within(tiroir()).getByTestId('menu-filtres-resume')
    const zone5 = within(tiroir()).getByTestId('zone5')
    expect(resume.compareDocumentPosition(zone5) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(resume).getAllByRole('button')).toEqual([modifier()])
    expect(modifier()).toHaveAttribute('data-tour', 'especes.tiroir-filtres')
    expect(modifier()).toHaveAccessibleName('Modifier les filtres')
  })

  it('le compte du résumé suit le store, le même nombre que le bouton du menu', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => useAppStore.getState().setFilter('selectedRegne', 'Animalia'))
    act(() => ouvrir())
    expect(modifier()).toHaveAccessibleName('Modifier les filtres, 1 filtre actif')
    act(() => useAppStore.getState().setFilter('selectedClasse', 'Aves'))
    expect(modifier()).toHaveAccessibleName('Modifier les filtres, 2 filtres actifs')
    expect(screen.getByRole('button', { name: /^Menu de la page/ })).toHaveAccessibleName('Menu de la page, 2 filtres actifs')
  })

  it('« Modifier les filtres » ouvre l’écran « Filtres » dans le menu, avec le panneau ; Retour y revient', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => ouvrir())
    act(() => { modifier().focus(); fireEvent.click(modifier()) })
    expect(ecran()).not.toBeNull()
    expect(tiroir().contains(ecran())).toBe(true)
    expect(within(ecran()!).getByTestId('filtres-panel')).toBeTruthy()
    expect(within(ecran()!).getByRole('button', { name: /^Retour · 3 espèces$/ })).toBeTruthy()
    act(() => fireEvent.click(within(ecran()!).getByRole('button', { name: /^Retour · / })))
    expect(ecran()).toBeNull()
    expect(document.activeElement).toBe(modifier())
  })

  it('Escape dépile : l’écran « Filtres » d’abord, le menu ensuite', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => ouvrir())
    act(() => fireEvent.click(modifier()))
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }) })
    expect(ecran()).toBeNull()
    expect(tiroir()).not.toBeNull()
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }) })
    expect(document.getElementById('especes-mobile-drawer')).toBeNull()
  })

  it('pied : « Voir 3 espèces » ferme ; un filtre qui ne garde aucune espèce donne « Effacer les filtres »', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => ouvrir())
    act(() => fireEvent.click(within(tiroir()).getByRole('button', { name: 'Voir 3 espèces' })))
    expect(document.getElementById('especes-mobile-drawer')).toBeNull()
    act(() => useAppStore.getState().setFilter('selectedFamille', 'Accipitridae'))
    act(() => ouvrir())
    act(() => fireEvent.click(within(tiroir()).getByRole('button', { name: 'Effacer les filtres' })))
    expect(useAppStore.getState().filters.selectedFamille).toBeNull()
    expect(tiroir()).not.toBeNull()
  })

  it('ouvrir et fermer l’écran « Filtres » n’écrit rien dans le store des filtres', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => useAppStore.getState().setFilter('selectedRegne', 'Animalia'))
    const avant = JSON.stringify(useAppStore.getState().filters)
    act(() => ouvrir())
    act(() => fireEvent.click(modifier()))
    act(() => fireEvent.click(within(ecran()!).getByRole('button', { name: /^Retour · / })))
    expect(JSON.stringify(useAppStore.getState().filters)).toBe(avant)
  })

  it('backlog-mobile-10 · ni (i) ni sous-titre dans le menu, le X est le premier bouton', () => {
    render(<EspecesPageClient seoConfigEspece={{ title: 'Observatoire', subtitle: 'Données du tenant' }} />)
    act(() => ouvrir())
    expect(within(tiroir()).queryByRole('button', { name: 'À propos des données' })).toBeNull()
    expect(within(tiroir()).queryByText('Données du tenant')).toBeNull()
    const ordre = within(tiroir()).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim())
    expect(ordre[0]).toBe('Fermer le menu')
    expect(within(tiroir()).getByRole('button', { name: 'Fermer le menu' }).className).toMatch(/\bh-11\b/)
  })

  it('backlog-smartphone-2 (AC3) · en-tête de feuille « Espèces », aucun « Fermer » nu ni en dégradé', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => ouvrir())
    expect(within(tiroir()).getByRole('heading', { level: 2, name: 'Espèces' })).toBeInTheDocument()
    expect(within(tiroir()).queryByRole('button', { name: 'Fermer' })).toBeNull()
    expect(tiroir().querySelector('button.bg-gradient-primary')).toBeNull()
    // D4 : le titre sort de la carte du tiroir, et la sienne seule ; la colonne large le garde.
    const [colonne, duTiroir] = screen.getAllByTestId('zone5')
    expect(tiroir().contains(duTiroir)).toBe(true)
    expect(duTiroir.dataset.masquerTitre).toBe('true')
    expect(duTiroir.dataset.refTitreExterne).toBe('true')
    expect(colonne.dataset.masquerTitre).toBe('false')
    // D3 : la réserve haute vit dans l'en-tête, plus sur la racine (pas de double réserve).
    expect(tiroir().className).not.toContain('safe-area-inset-top')
    // D7-1 : la surface du tenant, plus le dégradé codé en dur.
    expect(tiroir().className).toContain('sidebar-overlay-solid')
    expect(tiroir().getAttribute('style')).toBeNull()
  })

  it('axe-core sans violation sur le menu, puis sur l’écran « Filtres »', async () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => ouvrir())
    await expectNoA11yViolations(tiroir())
    act(() => fireEvent.click(modifier()))
    await expectNoA11yViolations(tiroir())
  })
})

// ─── Story prep-postepic10-10 — fil d'Ariane taxonomique (zone 1) ───────────────

describe('EspecesPageClient — fil d’Ariane taxonomique (zone 1, AC1/AC2)', () => {
  // FIXTURE : regne Animalia, famille Falconidae (phylum/classe/ordre null).
  const especeNode = {
    rang: 'espece' as const,
    cdRef: 1,
    nom: 'Faucon pèlerin',
    espece: { ...base, cd_ref: 1 },
  }

  it('activeNode null → placeholder « Sélectionnez un taxon » (D3)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    // Rendu desktop + mobile → ≥1 placeholder.
    expect(screen.getAllByText(/Sélectionnez un taxon/).length).toBeGreaterThan(0)
    // Le fil d'Ariane est exposé en <nav> labellisé (a11y AC4).
    expect(screen.getAllByRole('navigation', { name: "Fil d'Ariane taxonomique" }).length).toBeGreaterThan(0)
  })

  it('reflète le nœud actif : Vivant › Animaux › Falconidae › espèce (courante)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => useAppStore.getState().setActiveNode(especeNode))
    // Ancêtres cliquables (tous rangs traduits, latin conservé inline — Story 18-43)
    // + espèce courante inerte. Nom accessible = « Animaux · Animalia », « Falconidés · Falconidae ».
    expect(screen.getAllByRole('button', { name: /Animaux/ }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: /Falconidae/ }).length).toBeGreaterThan(0)
    const current = screen.getAllByText('Faucon pèlerin')[0]
    expect(current).toHaveAttribute('aria-current', 'page')
  })

  // Story `backlog-especes-vue-derivee-du-filtre-1` (M2) : le RE-ROOT de la vue sur l'ancêtre,
  // quand une racine de zoom existe, est prouvé par `vueDeriveeDuFiltre.page.test.tsx` (AC6) : il
  // exige une représentation qui lit le canal de vue, que ce fichier ne monte pas.
  it('clic d’un segment-ancêtre → ce taxon devient actif + pose le focus lignée (D1=A)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => useAppStore.getState().setActiveNode(especeNode))

    act(() => { fireEvent.click(screen.getAllByRole('button', { name: /Falconidae/ })[0]) })

    // Nœud actif = la famille cliquée (source unique 10-9).
    const node = useAppStore.getState().activeNode
    expect(node).toMatchObject({ rang: 'famille', nom: 'Falconidae' })
    // Focus lignée posé (setLineageFocus, valeur unique) → dérive la focusKey de l'arbre.
    expect(useAppStore.getState().filters.selectedFamille).toBe('Falconidae')
  })

  it('clic « Vivant » → efface le focus (clearFilters + activeNode null)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => {
      useAppStore.getState().setActiveNode(especeNode)
      useAppStore.getState().setFilter('selectedFamille', 'Falconidae')
    })
    act(() => { fireEvent.click(screen.getAllByRole('button', { name: 'Vivant' })[0]) })
    expect(useAppStore.getState().activeNode).toBeNull()
    expect(useAppStore.getState().filters.selectedFamille).toBeNull()
  })
})

// ─── Story prep-postepic10-13 — overlay « Filtres » (entonnoir + pastille) zone 1 ───

describe('EspecesPageClient — overlay « Filtres » monté dans le header arbre (AC2)', () => {
  it('monte un seul FiltresOverlay (header arbre) alimenté par activeTaxoCount', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    const overlays = screen.getAllByTestId('filtres-overlay')
    expect(overlays).toHaveLength(1)
    // 0 filtre → count 0 (pas de pastille).
    expect(overlays[0]).toHaveAttribute('data-count', '0')
  })

  it('la pastille (count) reflète le nombre de filtres taxo actifs', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => useAppStore.getState().setFilter('selectedClasse', 'Aves'))
    expect(screen.getByTestId('filtres-overlay')).toHaveAttribute('data-count', '1')
  })

  // La poubelle est le geste « remets tout à zéro » : elle DOIT être le miroir exact du
  // segment racine « Vivant » (clearFilters + setActiveNode(null)). Câblée sur le seul
  // `clearFilters`, elle vidait l'arbre en laissant la card espèce sélectionnée — l'effet
  // de cohérence (§6.4) est gardé au rang supra et ne la rattrape pas.
  it('poubelle → efface AUSSI l’espèce sélectionnée (miroir du segment racine)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => {
      useAppStore.getState().setActiveNode({
        rang: 'espece', cdRef: 1, nom: 'Faucon pèlerin', espece: { ...base, cd_ref: 1 },
      })
      useAppStore.getState().setFilter('selectedFamille', 'Falconidae')
    })
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Vider tous les filtres' })) })
    expect(useAppStore.getState().activeNode).toBeNull()
    expect(useAppStore.getState().filters.selectedFamille).toBeNull()
  })

  it('poubelle → efface aussi un nœud actif SUPRA (non-régression du chemin déjà couvert)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => {
      useAppStore.getState().setActiveNode({ rang: 'famille', cdRef: 42, nom: 'Falconidae', nbObs: 30, nbEspeces: 3 })
      useAppStore.getState().setFilter('selectedFamille', 'Falconidae')
    })
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Vider tous les filtres' })) })
    expect(useAppStore.getState().activeNode).toBeNull()
    expect(useAppStore.getState().filters.selectedFamille).toBeNull()
  })
})

// ─── Story backlog-apropos-especes-optionnel — panneau « À propos » optionnel ───
//
// ⚠️ Ce bloc est le SEUL garde-fou du piège central de la story : il y a DEUX sites de
// rendu du panneau (desktop `lg:flex`, mobile `lg:hidden`), tous deux
// montés simultanément dans le DOM jsdom (l'affichage réel est piloté par des media
// queries CSS que jsdom n'applique pas). Les assertions portent donc sur un COMPTE
// (`toHaveLength`), jamais sur une présence : un seul site gaté fait passer le compte de
// 2 à 1 — un `queryBy*` lèverait « multiple elements » au lieu d'un échec lisible.
//
// ⚠️ **Ré-accordé par la story 28-4.3a, et l'intention est PRÉSERVÉE, pas relâchée.**
// Le second site de rendu n'est plus un slot du FLUX en gabarit étroit : le « À propos » y
// occupait 205 px mesurés à 390 × 844, la plus grosse des cinq reprises du budget de hauteur
// (item `28-1.2-B`), et il est devenu une FEUILLE ouverte par un bouton « i » (basse en
// 28-4.3a, plein écran et opaque depuis backlog-mobile-7). Le
// compte reste donc à DEUX — mais il additionne désormais deux affordances de forme
// différente : le slot du flux (large) et le bouton d'ouverture (étroit). Les deux sont
// gouvernés par le MÊME `showApropos`, ce que ce bloc existe pour prouver (ADR-02 : le gate
// porte sur les sites de rendu, jamais sur `PanneauDescription`).
// ⛔ Ne pas « simplifier » en ne comptant plus que le slot : le gate du gabarit étroit ne
// serait plus prouvé du tout, et son échec est MUET — un tenant qui décoche l'option verrait
// le bouton rester.
//
// Elles portent aussi sur le WRAPPER EXTERNE (`panneau-apropos-slot`), pas sur le texte
// du panneau : gater le mauvais nœud laisse une carte fantôme (`modern-card` vide,
// glassmorphism + `shadow-xl`, hauteur non nulle) que `queryByText(/à propos/i) === null`
// déclarerait absente. Le test « carte fantôme » ci-dessous verrouille ce cas.

/** Base `features` complète — les surcharges du test ne portent QUE le champ testé. */
const FEATURES_BASE: AdminConfig['features'] = {
  share: false,
  download: false,
  comparison: false,
  quick_copy: false,
  chart_info: true,
  chart_fullscreen: false,
  chart_table: false,
  chart_data_export: false,
  chart_png_export: false,
  chart_embed: false,
  show_incomplete_year: false,
  default_year_start: null,
  show_header_kpis: true,
}

/**
 * Les DEUX affordances « À propos », de forme différente depuis 28-4.3a : le slot du FLUX
 * (gabarit large) et le BOUTON d'ouverture de la feuille (gabarits étroits). Toutes deux
 * gatées par `showApropos` — c'est ce que le compte prouve.
 */
const sitesApropos = () => [
  ...screen.queryAllByTestId('panneau-apropos-slot'),
  ...screen.queryAllByRole('button', { name: 'À propos du taxon' }),
]

describe('EspecesPageClient — panneau « À propos » gaté par features.show_apropos_especes', () => {
  const slots = sitesApropos
  /** ⚠️ UN seul `PanneauDescription` monté au repos depuis 28-4.3a : celui du flux large. La
   *  feuille étroite est fermée, donc son contenu n'est pas dans le DOM — c'est le but (le
   *  drawer voisin est monté conditionnellement pour la même raison, D5 de prep-postepic10-4). */
  const panneaux = () => screen.queryAllByTestId('panneau-description')
  /** La card du panneau (`max-h-72`, site du flux) — détecteur de carte fantôme. */
  const cartes = (container: HTMLElement) => container.querySelectorAll('.modern-card.max-h-72')

  it('AC-1 — clé jamais écrite (prop absente) : les DEUX sites rendent le panneau', () => {
    const { container } = render(<EspecesPageClient seoConfigEspece={SEO} />)
    expect(slots()).toHaveLength(2)
    expect(panneaux()).toHaveLength(1)
    // Témoin anti-tautologie : le sélecteur de carte matche VRAIMENT quelque chose ici,
    // sinon le test « zéro carte fantôme » plus bas serait vert sans rien prouver.
    expect(cartes(container)).toHaveLength(1)
  })

  it('AC-1 — flag explicitement à true : les DEUX sites rendent le panneau', () => {
    render(
      <EspecesPageClient
        seoConfigEspece={SEO}
        featuresConfig={{ ...FEATURES_BASE, show_apropos_especes: true }}
      />
    )
    expect(slots()).toHaveLength(2)
    expect(panneaux()).toHaveLength(1)
  })

  it('AC-2 — flag false : ZÉRO panneau, aux DEUX sites (comptage, pas présence)', () => {
    render(
      <EspecesPageClient
        seoConfigEspece={SEO}
        featuresConfig={{ ...FEATURES_BASE, show_apropos_especes: false }}
      />
    )
    expect(slots()).toHaveLength(0)
    expect(panneaux()).toHaveLength(0)
  })

  it('AC-2 — flag false : aucune carte fantôme (le wrapper externe part avec son contenu)', () => {
    const { container } = render(
      <EspecesPageClient
        seoConfigEspece={SEO}
        featuresConfig={{ ...FEATURES_BASE, show_apropos_especes: false }}
      />
    )
    expect(cartes(container)).toHaveLength(0)
  })

  it('AC-4 — flag false ET aucun taxon sélectionné : rien d’anormal (0 carte, page intacte)', () => {
    const { container } = render(
      <EspecesPageClient
        seoConfigEspece={SEO}
        featuresConfig={{ ...FEATURES_BASE, show_apropos_especes: false }}
      />
    )
    // `activeNode` est null (clearFilters au montage) — état limite systématiquement oublié.
    expect(useAppStore.getState().activeNode).toBeNull()
    expect(slots()).toHaveLength(0)
    expect(cartes(container)).toHaveLength(0)
    // Le reste de la page est intact : arbre + Zone5 + fil d'Ariane toujours montés.
    expect(screen.getAllByTestId('zone5').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Sélectionnez un taxon/).length).toBeGreaterThan(0)
  })

  // AC-6 / ADR-04 — fail-open = statu quo VISIBLE, via l'idiome `!== false`. Sens INVERSE
  // de `resolveBetaFeatures` (repli OFF, INV-001) : un `=== true` ferait disparaître, sur un
  // hoquet DB, un bloc que tous les tenants voient aujourd'hui. Trois branches réelles.
  const casVisibles: [string, AdminConfig['features'] | undefined][] = [
    ['`features` absent (aucune prop)', undefined],
    ['`features` présent SANS le champ', FEATURES_BASE],
    [
      'valeur non booléenne (clé illisible en base)',
      { ...FEATURES_BASE, show_apropos_especes: 'oui' } as unknown as AdminConfig['features'],
    ],
  ]
  it.each(casVisibles)('AC-6 — fail-open statu quo : %s ⇒ panneau visible', (_label, featuresConfig) => {
    render(<EspecesPageClient seoConfigEspece={SEO} featuresConfig={featuresConfig} />)
    expect(slots()).toHaveLength(2)
    expect(panneaux()).toHaveLength(1)
  })
})

// ─── Story 26-12 — le « cadre 2 » (fiche taxon inline, mode Tableau) ──────────────────
//
// ⚠️ Même doctrine de COMPTAGE que le bloc `show_apropos_especes` ci-dessus, et pour la même
// raison : jsdom monte les DEUX blocs de layout (desktop `hidden lg:flex` et mobile
// `flex lg:hidden`) puisqu'il n'applique pas les media queries. Un `queryBy*`
// lèverait « multiple elements » au lieu d'un échec lisible.
//
// Ce que ce bloc garde, et que rien d'autre ne garde :
//  - le cadre 2 n'existe qu'en mode Tableau (AC-12a) — sinon 2 fetch partent à CHAQUE clic de
//    nœud dans les 6 autres représentations, pour un cadre qui n'y est pas (D2) ;
//  - le doublon « À propos » est retiré (AC-12j) — sinon deux sections homonymes VISIBLES ;
//  - le site MOBILE reste intact dans les deux cas.

/** Pose un nœud supra actif SURVIVABLE : sans le chip de lignée correspondant, l'effet de
 *  cohérence §6.4 le remettrait immédiatement à `null` (et le test serait vert pour rien). */
function poserNoeudSupra() {
  act(() => {
    useAppStore.getState().setLineageFocus('selectedFamille', 'Falconidae')
    useAppStore.getState().setActiveNode({ rang: 'famille', cdRef: 500, nom: 'Falconidae', nbObs: 10, nbEspeces: 3 })
  })
}

/** URLs de routes taxon appelées (le `/description` du panneau est mocké, il n'apparaît pas). */
function urlsTaxon(mock: ReturnType<typeof vi.fn>): string[] {
  return mock.mock.calls
    .map((c: unknown[]) => (typeof c[0] === 'string' ? c[0] : String(c[0])))
    .filter((u: string) => u.startsWith('/api/taxons/'))
}

describe('EspecesPageClient — cadre 2 : périmètre de rendu (26-12, AC-12a/AC-12j)', () => {
  // ⚠️ Même helper que le bloc précédent (28-4.3a) : « les 2 sites » = le slot du flux large
  // + le bouton d'ouverture de la feuille étroite. Le retrait du doublon desktop se lit donc
  // exactement comme avant — 2 → 1 —, et c'est bien le site ÉTROIT qui reste.
  const slots = sitesApropos
  const cadres = () => screen.queryAllByTestId('cadre-taxon-inline')

  it('AC-12a — repr par défaut (`tree`) : ZÉRO cadre 2, et les 2 sites sidebar intacts', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    expect(cadres()).toHaveLength(0)
    expect(slots()).toHaveLength(2)
  })

  it.each(['sunburst', 'icicle', 'treemap', 'galaxie', 'radial'] as const)(
    'AC-12a — repr=%s : ZÉRO cadre 2 (le vide n’existe qu’en mode Tableau)',
    (repr) => {
      render(<EspecesPageClient seoConfigEspece={SEO} reprInitial={repr} />)
      expect(cadres()).toHaveLength(0)
      expect(slots()).toHaveLength(2)
    }
  )

  it('AC-12a — repr=table : EXACTEMENT un cadre 2 (le site desktop ; le host mobile ne le reçoit pas)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} reprInitial="table" />)
    expect(cadres()).toHaveLength(1)
  })

  it('AC-12j — repr=table + nœud SUPRA : le compte de `panneau-apropos-slot` passe de 2 à 1 (le mobile)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} reprInitial="table" />)
    poserNoeudSupra()
    // Le doublon desktop part ; le site MOBILE reste, il n'a pas de cadre 2 pour le remplacer.
    expect(slots()).toHaveLength(1)
  })

  // ⭐ Correctif de revue — le retrait D7 retire un DOUBLON, et le doublon n'existe QUE quand le
  // cadre 2 rend effectivement le panneau. Les deux tests ci-dessous sont les seuls à séparer
  // « mode Tableau » de « le cadre rend la description » : gaté sur le seul `isTableRepr(repr)`,
  // le retrait supprimait la sidebar dans des états où le cadre n'affiche QUE son invite ⇒ plus
  // aucun accès à la description, et une invite demandant de sélectionner ce qui l'était déjà.
  it('AC-12j — repr=table SANS nœud actif : les 2 sites sidebar RESTENT (le cadre 2 n’a rien à rendre)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} reprInitial="table" />)
    expect(cadres()).toHaveLength(1)
    expect(slots()).toHaveLength(2)
  })

  it('AC-B7 — repr=table + ESPÈCE sélectionnée : le doublon desktop part AUSSI (1 slot, le mobile)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} reprInitial="table" />)
    act(() => {
      useAppStore.getState().setActiveNode({
        rang: 'espece',
        cdRef: 60585,
        nom: 'Vulpes vulpes',
        espece: FIXTURE[0],
      })
    })
    // ⚠️ Ce test attendait `2` en 26-12, et pour une raison qui a CESSÉ d'être vraie : le cadre 2
    // n'y rendait qu'une invite sur une espèce, donc retirer la sidebar aurait privé le visiteur
    // de toute description. Depuis le mode espèce (story `backlog-cadre-2`), le cadre rend la
    // fiche de l'espèce — le doublon existe donc, et c'est le laisser en place qui afficherait
    // DEUX `<section aria-label="À propos du taxon">` VISIBLES (le locator strict de
    // `e2e/fiches-especes/panneau-description.spec.ts` casserait). Le site MOBILE reste : il n'a
    // pas de cadre 2 pour le remplacer.
    expect(slots()).toHaveLength(1)
  })

  it('AC-12j — `show_apropos_especes: false` + repr=table : 0 slot, et le cadre 2 reste ENTIER', () => {
    render(
      <EspecesPageClient
        seoConfigEspece={SEO}
        reprInitial="table"
        featuresConfig={{ ...FEATURES_BASE, show_apropos_especes: false }}
      />
    )
    poserNoeudSupra()
    // Le flag gate l'INSTANCE sidebar (les 2 sites), JAMAIS le composant : la liste fermée du
    // cadre 2 reste à 6 blocs (ADR-02). Un flag lu dans `PanneauDescription` la ferait tomber
    // à 5 en silence — c'est le piège le plus discret de la story.
    expect(slots()).toHaveLength(0)
    expect(cadres()).toHaveLength(1)
    // ⚠️ `cadre-taxon-inline` est posé par le HOST (le div scroller) : le compter ne prouve
    // RIEN sur son contenu, et un `return null` glissé dans `PanneauDescription` ferait tomber
    // le cadre de 6 blocs à 3 en laissant ce test vert. On assert donc le bloc que le flag
    // pourrait emporter — c'est lui, et lui seul, que l'AC protège.
    expect(screen.getAllByTestId('panneau-description')).toHaveLength(1)
  })
})

describe('EspecesPageClient — cadre 2 : zéro fetch hors mode Tableau (26-12, AC-12d)', () => {
  it('repr=sunburst + nœud supra actif ⇒ AUCUN appel aux routes taxon', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<EspecesPageClient seoConfigEspece={SEO} reprInitial="sunburst" />)
    poserNoeudSupra()
    await act(async () => { await Promise.resolve() })
    // Le clic de nœud est le geste le plus fréquent de l'écran : 2 fetch par clic × 6 reprs
    // sans cadre 2, c'est exactement le coût que D2 évite en montant le hook DANS l'enfant.
    expect(urlsTaxon(fetchMock)).toHaveLength(0)
    vi.unstubAllGlobals()
  })

  it('repr=table + nœud supra actif ⇒ stats/ + especes/ + enfants-media partent (et rien d’autre)', async () => {
    // ⚠️ Le carrousel d'un taxon supra tire `/enfants-media` (galerie d'espèces filles), plus
    // `/media` (photos de l'unique espèce représentative) : voir
    // `spec-parite-carrousels-photos-cadre-fiche`. Le payload stub porte les deux formes —
    // `{especes}` sert aussi bien la liste que la galerie ici, aucun rendu n'étant asserté.
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ kpi: null, especes: [], nbEspecesTotal: 0, photos: [] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<EspecesPageClient seoConfigEspece={SEO} reprInitial="table" />)
    poserNoeudSupra()
    await act(async () => { await Promise.resolve() })

    const urls = urlsTaxon(fetchMock)
    expect(urls).toContain('/api/taxons/famille/500/stats/')
    expect(urls).toContain('/api/taxons/famille/500/especes/')
    expect(urls).toContain('/api/taxons/famille/500/enfants-media/')
    // AC-12f — routes ABSOLUES : aucun filtre de l'écran ne part avec elles, y compris le
    // `selectedFamille` que `poserNoeudSupra` vient justement de poser.
    for (const u of urls) expect(u).not.toContain('?')
    vi.unstubAllGlobals()
  })
})

// ─── Story backlog-mobile-7 — la feuille « À propos » est plein écran et OPAQUE ─────────
//
// 28-4.3a l'avait livrée en feuille BASSE : carte `.modern-card` (fond blanc de 20 % à 5 %
// d'opacité sous `backdrop-filter`) plafonnée à `max-h-[85dvh]`, sur un voile inline
// `rgba(15, 23, 42, 0.45)`. Capture 5 : l'arbre et l'en-tête transparaissaient derrière le
// texte. Revirement M6 : surface `sidebar-overlay-solid` sur la racine, `inset-0`.
// jsdom n'applique aucune feuille de style : ce bloc garde le MARKUP, la spec E2E
// `a-propos-plein-ecran-backlog-mobile-7.spec.ts` garde le rendu.

/** Ce qui rend une feuille translucide ou partielle. Vide = conforme. */
function defautsFeuilleOpaque(dialog: HTMLElement): string[] {
  const defauts: string[] = []
  if (!dialog.classList.contains('sidebar-overlay-solid')) defauts.push('racine sans `sidebar-overlay-solid`')
  if (!dialog.classList.contains('inset-0')) defauts.push('racine sans `inset-0`')
  if (dialog.hasAttribute('style')) defauts.push(`style inline sur la racine (${dialog.getAttribute('style')})`)
  if (dialog.querySelector('.modern-card')) defauts.push('une `.modern-card` dans la feuille')
  if (dialog.outerHTML.includes('max-h-[85dvh]')) defauts.push('plafond `max-h-[85dvh]`')
  return defauts
}

describe('EspecesPageClient — feuille « À propos » plein écran et opaque (backlog-mobile-7)', () => {
  it('ouverte par le bouton « i » : surface opaque, plein écran, aucune carte translucide', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    fireEvent.click(screen.getByRole('button', { name: 'À propos du taxon' }))
    const dialog = screen.getByRole('dialog', { name: 'À propos du taxon' })
    expect(defautsFeuilleOpaque(dialog)).toEqual([])
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    // Même contenu qu'avant (D8) : `PanneauDescription` est monté DANS la feuille.
    expect(within(dialog).getByTestId('panneau-description')).toBeInTheDocument()
    // backlog-smartphone-2 (AC5) : le X de l'en-tête de feuille, cible de 44 px, ferme.
    const fermer = within(dialog).getByRole('button', { name: 'Fermer À propos du taxon' })
    expect(fermer.className).toContain('h-11')
    expect(within(dialog).getByRole('heading', { level: 2, name: 'À propos' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Fermer' })).toBeNull()
    expect(dialog.querySelector('button.bg-gradient-primary')).toBeNull()
    // D5 : le panneau ne rend ni son titre ni son chevron dans la feuille.
    expect(within(dialog).getByTestId('panneau-description').dataset.masquerTitre).toBe('true')
    // D3 : la réserve haute vit dans l'en-tête, plus sur la racine.
    expect(dialog.className).not.toContain('safe-area-inset-top')
    fireEvent.click(fermer)
    expect(screen.queryByRole('dialog', { name: 'À propos du taxon' })).toBeNull()
  })

  it('témoin anti-tautologie : le détecteur rougit sur le markup de 28-4.3a', () => {
    const temoin = document.createElement('div')
    temoin.innerHTML =
      '<div role="dialog" class="fixed inset-0 z-50 flex flex-col justify-end" style="background: rgba(15, 23, 42, 0.45)">' +
      '<div class="modern-card shadow-xl flex flex-col max-h-[85dvh] m-2"></div></div>'
    const defauts = defautsFeuilleOpaque(temoin.firstElementChild as HTMLElement)
    expect(defauts).toContain('une `.modern-card` dans la feuille')
    expect(defauts).toContain('plafond `max-h-[85dvh]`')
    expect(defauts).toContain('racine sans `sidebar-overlay-solid`')
    expect(defauts.some((d) => d.startsWith('style inline'))).toBe(true)
  })
})
