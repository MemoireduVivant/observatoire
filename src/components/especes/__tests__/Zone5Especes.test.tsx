// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — `Zone5Especes` + `filterAndSortCatalogue` (Story 10-6, puis
 * story `backlog-selection-perimetre-supra-especes` — dite « story B »).
 *
 * Couvre : AC3 (recherche locale vern + scientifique, ∩, vidage), AC4 (tri nb_obs
 * desc + usage @tanstack/react-virtual avec useFlushSync:false — grep source),
 * AC5 (titre « Espèces » sans compteur — le compteur vit désormais dans le KPI
 * header zone 3), AC7 (états chargement / vide / sans résultat + Réinitialiser).
 *
 * ⚠️ Story B — la `CardMiseEnAvant` a disparu des DEUX côtés :
 *  - espèce sélectionnée → elle reste À SON INDEX dans la liste, inversée (AC-T1) ;
 *  - taxon supra sélectionné → BLOC DE PÉRIMÈTRE sous la recherche (AC-T2). Il était
 *    non-cliquable (ADR-B-01) ; depuis `spec-perimetre-supra-reclic-desactive` il PORTE
 *    la sélection et se referme au re-clic, comme les trois autres surfaces.
 * Tout assert historique sur la card promue (« Fermer la mise en avant ») est donc
 * mort et a été réécrit ici. La garde anti-doublon (jamais les deux à la fois) est
 * testée explicitement.
 *
 * Le hook `useCatalogueEspeces` et `@tanstack/react-virtual` sont mockés :
 * le virtualizer rend déterministiquement TOUTES les lignes (jsdom n'a pas de
 * dimension de layout), ce qui permet de tester la sélection via clic.
 */
import React from 'react'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { useAppStore } from '@/store/useAppStore'
import { expectNoA11yViolations } from '@/test/axe'
import { PHRASE_PORTEE_SERVIE_DEFAUT } from '@/lib/statutsNomenclature'

// ── Mocks ────────────────────────────────────────────────────────────────────
let mockState: { catalogue: EspeceCatalogue[]; loading: boolean; error: string | null }

// ⚠️ **Module RÉEL préservé depuis la story B3** : `Zone5Especes` ne consomme plus le
// `facet` du hook, il passe par `facetPartage` (`@/lib/especes/catalogueDerivation`), qui
// importe `facetCatalogue` de CE module. Un stub total le rendrait `undefined`, et l'échec
// serait une pile de rendu au lieu d'un message utile. `facet` est conservé pour les
// consommateurs qui l'utilisent encore.
vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return {
    ...actual,
    useCatalogueEspeces: () => ({
      catalogue: mockState.catalogue,
      loading: mockState.loading,
      error: mockState.error,
      facet: () => mockState.catalogue, // zone 6 (faceting taxo) câblée en 10-8
    }),
  }
})

// Recherche par ancien nom (backlog-recherche-anciens-noms) : le hook est mocké, la route
// n'existe pas en test. Par défaut aucun ancien nom : les tests existants gardent leur rendu.
const { anciensNomsMock } = vi.hoisted(() => ({
  anciensNomsMock: vi.fn((_q: string): { cd_ref: number; ancien_nom: string }[] => []),
}))
vi.mock('@/hooks/useAnciensNoms', () => ({ useAnciensNoms: (q: string) => anciensNomsMock(q) }))

// `scrollToIndex` est l'équivalent VIRTUALISÉ de `scrollIntoView({block:'nearest'})` :
// la card visée peut ne pas être montée (seules ~20-30 lignes le sont). Le spy est
// hoisté (vi.mock est remonté au-dessus des `const`).
const { scrollToIndexSpy } = vi.hoisted(() => ({ scrollToIndexSpy: vi.fn() }))

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 68,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({ index, start: index * 68, key: index, size: 68 })),
    measureElement: () => {},
    scrollToIndex: scrollToIndexSpy,
  }),
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

import Zone5Especes, { filterAndSortCatalogue } from '../Zone5Especes'

const base: Omit<EspeceCatalogue, 'cd_ref' | 'nom_vern' | 'nom_valide' | 'nb_obs' | 'nb_communes' | 'group2_inpn'> = {
  group1_inpn: null,
  regne: 'Animalia',
  phylum: null,
  classe: null,
  ordre: null,
  famille: null,
  cd_ref_regne: null,
  cd_ref_phylum: null,
  cd_ref_classe: null,
  cd_ref_ordre: null,
  cd_ref_famille: null,
}

const mesange: EspeceCatalogue = { ...base, cd_ref: 1, nom_vern: 'Mésange bleue', nom_valide: 'Cyanistes caeruleus', group2_inpn: 'Oiseaux', nb_obs: 100, nb_communes: 10 }
const faucon: EspeceCatalogue = { ...base, cd_ref: 2, nom_vern: 'Faucon pèlerin', nom_valide: 'Falco peregrinus', group2_inpn: 'Oiseaux', nb_obs: 5000, nb_communes: 38 }
const aglais: EspeceCatalogue = { ...base, cd_ref: 3, nom_vern: null, nom_valide: 'Aglais io', group2_inpn: 'Papillons', nb_obs: 300, nb_communes: 5 }
// Espèce AVEC famille → exerce le focus lignée arbre (clic) + l'effacement (✕).
// Hors `CATALOGUE` partagé pour ne pas perturber les assertions de tri ci-dessous.
const pinson: EspeceCatalogue = { ...base, cd_ref: 4, nom_vern: 'Pinson des arbres', nom_valide: 'Fringilla coelebs', group2_inpn: 'Oiseaux', famille: 'Fringillidae', nb_obs: 9000, nb_communes: 50 }
// Sœur de famille (Fringillidae) → vérifie que la liste sous la card mise en avant
// n'est pas vide et que seule l'espèce promue est retirée (anti-doublon).
const chardonneret: EspeceCatalogue = { ...base, cd_ref: 5, nom_vern: 'Chardonneret élégant', nom_valide: 'Carduelis carduelis', group2_inpn: 'Oiseaux', famille: 'Fringillidae', nb_obs: 4000, nb_communes: 40 }

const CATALOGUE = [mesange, faucon, aglais]

beforeEach(() => {
  mockState = { catalogue: CATALOGUE, loading: false, error: null }
  scrollToIndexSpy.mockClear()
  // Story prep-postepic10-9 — le nœud actif est désormais dans le store (singleton) :
  // on le réinitialise entre chaque test pour éviter toute fuite d'état.
  act(() => {
    useAppStore.getState().setActiveNode(null)
    useAppStore.getState().clearFilters()
  })
})

// ── Helpers story B ──────────────────────────────────────────────────────────
/** Le bloc de périmètre — libellé propre, HORS du conteneur de liste (AC-T2). */
const perimetre = () => screen.queryByRole('region', { name: /Périmètre courant/i })
/** Conteneur de la liste virtualisée (pour l'assertion « hors de la liste »). */
const liste = (c: HTMLElement) => c.querySelector('[data-liste-especes]')
/** Cards de la liste, dans l'ORDRE DE RENDU — oracle de l'index d'origine (AC-T1). */
const cardsDansLOrdre = (c: HTMLElement) =>
  Array.from(c.querySelectorAll('[data-liste-especes] [aria-pressed]'))
/** Pose un taxon supra actif (ce que fait l'arbre zone 4 via EspecesPageClient). */
const poserTaxonSupra = () =>
  act(() => {
    useAppStore.getState().setActiveNode({
      rang: 'famille', cdRef: 187535, nom: 'Fringillidae', nbObs: 1234, nbEspeces: 12,
    })
  })

// ── Fonction pure ────────────────────────────────────────────────────────────
describe('filterAndSortCatalogue (AC3 + AC4)', () => {
  it('query vide → tri nb_obs décroissant (faucon > aglais > mésange)', () => {
    expect(filterAndSortCatalogue(CATALOGUE, '').map((e) => e.cd_ref)).toEqual([2, 3, 1])
  })

  it('filtre par nom vernaculaire (insensible à la casse)', () => {
    expect(filterAndSortCatalogue(CATALOGUE, 'MÉSANGE').map((e) => e.cd_ref)).toEqual([1])
  })

  it('filtre par nom scientifique', () => {
    expect(filterAndSortCatalogue(CATALOGUE, 'falco').map((e) => e.cd_ref)).toEqual([2])
  })

  it('ne mute pas le tableau d’entrée', () => {
    const input = [...CATALOGUE]
    filterAndSortCatalogue(input, '')
    expect(input.map((e) => e.cd_ref)).toEqual([1, 2, 3])
  })
})

// ── Composant ────────────────────────────────────────────────────────────────
describe('Zone5Especes — titre + recherche (AC3, AC5)', () => {
  it('le titre de liste est « Espèces » SANS compteur (déplacé dans le KPI header)', () => {
    render(<Zone5Especes />)
    const heading = screen.getByRole('heading', { level: 3 })
    expect(heading.textContent?.trim()).toBe('Espèces')
    // Plus aucun « (N) » dans le titre de la liste.
    expect(heading.textContent).not.toMatch(/\(\d/)
  })

  // ⛔ Story `backlog-filtres-especes-13` (AC1) : la valeur unique (« Animaux ») n'est plus dite à
  // côté du titre, ni ailleurs (décision PO du 2026-10-06, amende l'AC5 de backlog-filtres-especes-4).
  it('AC1 (story 13) : un seul règne au catalogue ⇒ rien à côté du titre, qui reste « Espèces »', () => {
    render(<Zone5Especes />)
    expect(screen.queryByTestId('contexte-valeur-unique')).toBeNull()
    expect(screen.queryByText('Animaux')).toBeNull()
    expect(screen.getByRole('heading', { level: 3 }).textContent?.trim()).toBe('Espèces')
  })

  it('le champ recherche est labellisé « Nom de l’espèce »', () => {
    render(<Zone5Especes />)
    expect(screen.getByLabelText("Nom de l'espèce")).toBeInTheDocument()
  })

  it('saisir un nom filtre la liste affichée', () => {
    render(<Zone5Especes />)
    fireEvent.change(screen.getByLabelText("Nom de l'espèce"), { target: { value: 'faucon' } })
    expect(screen.getByText('Faucon pèlerin')).toBeInTheDocument()
    expect(screen.queryByText('Mésange bleue')).toBeNull()
  })

  it('un ancien nom ajoute l’espèce APRÈS les directs, avec la mention « anciennement »', () => {
    anciensNomsMock.mockImplementation((q: string) =>
      q === 'falco' ? [{ cd_ref: 1, ancien_nom: 'Falco caeruleus' }, { cd_ref: 999, ancien_nom: 'Falco horsperimetre' }] : [],
    )
    try {
      const { container } = render(<Zone5Especes />)
      fireEvent.change(screen.getByLabelText("Nom de l'espèce"), { target: { value: 'falco' } })
      expect(anciensNomsMock).toHaveBeenLastCalledWith('falco')
      const cards = Array.from(container.querySelectorAll('[data-liste-especes] [data-index]'))
      expect(cards.map((c) => c.textContent?.includes('Faucon pèlerin') ? 'faucon' : c.textContent?.includes('Mésange bleue') ? 'mesange' : '?'))
        .toEqual(['faucon', 'mesange'])
      const mentions = container.querySelectorAll('[data-ancien-nom]')
      expect(mentions).toHaveLength(1)
      expect(mentions[0].textContent).toBe('anciennement Falco caeruleus')
      // AC4 : 999 n'est pas dans le catalogue, il n'apparaît pas.
      expect(container.textContent).not.toMatch(/horsperimetre/)
    } finally {
      anciensNomsMock.mockImplementation(() => [])
    }
  })
})

describe('Zone5Especes — sélection espèce INLINE (story B, T1 — AC-T1)', () => {
  it('la card sélectionnée reste À SON INDEX D’ORIGINE dans la liste', () => {
    const { container } = render(<Zone5Especes />)
    // Ordre initial = tri nb_obs desc : faucon (5000), aglais (300), mésange (100).
    const avant = cardsDansLOrdre(container).map((el) => el.getAttribute('aria-label'))
    expect(avant).toHaveLength(3)

    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Aglais io/i }))

    const apres = cardsDansLOrdre(container)
    expect(apres).toHaveLength(3) // aucune card retirée de la liste
    // L'aglais est toujours le 2ᵉ élément rendu — c'est le cœur de la story.
    expect(apres[1].getAttribute('aria-pressed')).toBe('true')
    expect(apres[0].getAttribute('aria-pressed')).toBe('false')
    expect(apres[2].getAttribute('aria-pressed')).toBe('false')
  })

  it('aucun élément n’est inséré au-dessus du champ de recherche (fin de la card promue)', () => {
    render(<Zone5Especes />)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Faucon pèlerin/i }))
    // Le ✕ de l'ancienne card promue n'existe plus nulle part.
    expect(screen.queryByRole('button', { name: /Fermer la mise en avant/i })).toBeNull()
    // Et aucun bloc de périmètre : l'espèce EST dans la liste (garde anti-doublon).
    expect(perimetre()).toBeNull()
  })

  it('la card sélectionnée porte un SECOND CANAL non chromatique (contraste forcé)', () => {
    const { container } = render(<Zone5Especes />)
    expect(container.querySelector('[data-selected-marker]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Faucon pèlerin/i }))
    // Exactement un marqueur, porté par la card sélectionnée.
    expect(container.querySelectorAll('[data-selected-marker]')).toHaveLength(1)
  })

  it('l’aria-label de la card sélectionnée conserve le NOM (il écrase le nom accessible)', () => {
    render(<Zone5Especes />)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Faucon pèlerin/i }))
    // Régression a11y produite par un ajout a11y (corrigée en story A) : l'état
    // sélectionné doit rester le seul à dire À LA FOIS quoi, et quoi faire.
    const card = screen.getByRole('button', { name: /Faucon pèlerin — cliquer pour désélectionner/i })
    expect(card.getAttribute('aria-pressed')).toBe('true')
  })

  it('re-clic sur la card sélectionnée la DÉSÉLECTIONNE (toggle, aucune croix)', () => {
    mockState = { catalogue: [pinson], loading: false, error: null }
    render(<Zone5Especes />)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Pinson des arbres/i }))
    expect(useAppStore.getState().activeNode?.cdRef).toBe(pinson.cd_ref)
    // Le nom accessible a changé (« — cliquer pour désélectionner ») : on recible.
    fireEvent.click(screen.getByRole('button', { name: /Pinson des arbres — cliquer pour désélectionner/i }))
    expect(useAppStore.getState().activeNode).toBeNull()
    // Le re-clic retire le focus lignée posé au clic, sinon la liste resterait
    // facettée sans plus rien de sélectionné.
    expect(useAppStore.getState().filters.selectedFamille).toBeNull()
  })

  // Défaut trouvé en revue : le toggle off appelait `clearFilters()` (contrat de
  // l'ancien ✕, un contrôle qu'on visait délibérément). Devenu le geste ORDINAIRE, il
  // détruisait des filtres que la card n'avait jamais posés. Il défait maintenant
  // exactement ce que le clic a fait — la lignée de l'arbre, et rien d'autre.
  it('le toggle off ne détruit PAS les filtres orthogonaux à la lignée', () => {
    mockState = { catalogue: [pinson], loading: false, error: null }
    act(() => {
      useAppStore.getState().setFilter('selectedGroup2', 'Oiseaux')
      useAppStore.getState().setFilter('selectedMois', 5)
    })
    render(<Zone5Especes />)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Pinson des arbres/i }))
    fireEvent.click(screen.getByRole('button', { name: /Pinson des arbres — cliquer pour désélectionner/i }))
    const { filters } = useAppStore.getState()
    expect(filters.selectedFamille).toBeNull()   // posé par le clic → défait
    expect(filters.selectedGroup2).toBe('Oiseaux') // posé ailleurs → intact
    expect(filters.selectedMois).toBe(5)           // posé ailleurs → intact
  })

  // ── Sentinelle du bug « clic espèce → info famille » (AC1, AC2, D4) ───────────
  it('clic espèce → nœud actif rang ESPÈCE + cd_ref de l’ESPÈCE (jamais la famille)', () => {
    mockState = { catalogue: [pinson], loading: false, error: null } // pinson.famille = Fringillidae
    render(<Zone5Especes />)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Pinson des arbres/i }))
    const node = useAppStore.getState().activeNode
    // L'identité portée est l'ESPÈCE (rang 'espece', cd_ref espèce = 4), PAS sa famille.
    expect(node?.rang).toBe('espece')
    expect(node?.cdRef).toBe(pinson.cd_ref)
  })

  it('l’accès fiche ne régresse pas : la card sélectionnée garde son lien /espece/[cd_ref]', () => {
    mockState = { catalogue: [pinson, chardonneret], loading: false, error: null }
    render(<Zone5Especes />)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Pinson des arbres/i }))
    const fiche = screen.getByRole('link', { name: /Ouvrir la fiche de Pinson des arbres/i })
    expect(fiche.getAttribute('href')).toMatch(/\/espece\/4/)
    expect(fiche.getAttribute('href')).not.toMatch(/\/taxon\//)
  })
})

describe('Zone5Especes — bloc de périmètre supra (story B, T2 — AC-T2)', () => {
  it('taxon supra actif → bloc de périmètre rendu, avec le RANG et le nom', () => {
    render(<Zone5Especes />)
    expect(perimetre()).toBeNull()
    poserTaxonSupra()
    const bloc = perimetre()
    expect(bloc).not.toBeNull()
    // Le micro-label de rang fait le travail de distinction — et il est informatif.
    expect(bloc!.textContent).toContain('Famille')
    expect(bloc!.textContent).toContain('Fringillidae')
  })

  it('le bloc est rendu HORS du conteneur de liste (il n’est pas une option)', () => {
    const { container } = render(<Zone5Especes />)
    poserTaxonSupra()
    const bloc = perimetre()!
    expect(liste(container)).not.toBeNull()
    expect(liste(container)!.contains(bloc)).toBe(false)
  })

  // ── ADR-B-01 RENVERSÉE (story `spec-perimetre-supra-reclic-desactive`) ──────
  // Ces deux tests assertaient l'INVERSE (« le bloc n'est pas sélectionnable »,
  // « cliquer le bloc ne change RIEN »). Ils sont RETOURNÉS, pas supprimés : le bloc
  // porte désormais la sélection, au contrat exact des trois autres surfaces qui
  // portent ce même `activeNode` (card espèce, nœud d'arbre, ligne de table).
  it('le bloc EST sélectionnable : un unique bouton, aria-pressed=true (ADR-B-01 renversée)', () => {
    render(<Zone5Especes />)
    poserTaxonSupra()
    const bloc = perimetre()!
    const boutons = within(bloc).getAllByRole('button')
    expect(boutons).toHaveLength(1)
    expect(boutons[0].getAttribute('aria-pressed')).toBe('true')
    // Toujours PAS un item de liste : porter la sélection n'en fait pas une option.
    expect(bloc.querySelector('[aria-selected]')).toBeNull()
    expect(bloc.querySelector('[role="option"]')).toBeNull()
  })

  it('le bloc porte le marqueur non chromatique (il est une sélection portée)', () => {
    const { container } = render(<Zone5Especes />)
    expect(container.querySelector('[data-selected-marker]')).toBeNull()
    poserTaxonSupra()
    expect(container.querySelectorAll('[data-selected-marker]')).toHaveLength(1)
  })

  it('l’aria-label du bouton REPREND le nom affiché (il écrase le nom accessible)', () => {
    render(<Zone5Especes />)
    poserTaxonSupra()
    // `Fringillidae` s'affiche « Fringillidés » (translateTaxonLabel) : c'est ce nom-là
    // que le lecteur d'écran doit entendre, pas un « Désélectionner » anonyme.
    const bouton = within(perimetre()!).getByRole('button', {
      name: /Fringillidés — cliquer pour désélectionner/i,
    })
    // Vrai <button type="button"> ⇒ Enter/Espace natifs, aucun handler clavier à écrire.
    expect(bouton.tagName).toBe('BUTTON')
    expect(bouton.getAttribute('type')).toBe('button')
  })

  it('clic sur le corps du bloc → toggle-off : nœud actif ET les 5 clés de lignée relâchés', () => {
    render(<Zone5Especes />)
    // Les 5 clés, pas seulement `selectedFamille` : la matrice I/O promet la lignée
    // ENTIÈRE. N'en asserter qu'une laisserait passer un `clearTaxoLineage` partiel.
    act(() => {
      useAppStore.getState().setFilter('selectedRegne', 'Animalia')
      useAppStore.getState().setFilter('selectedPhylum', 'Chordata')
      useAppStore.getState().setFilter('selectedClasse', 'Aves')
      useAppStore.getState().setFilter('selectedOrdre', 'Passeriformes')
      useAppStore.getState().setFilter('selectedFamille', 'Fringillidae')
    })
    poserTaxonSupra()
    fireEvent.click(within(perimetre()!).getByRole('button'))
    const { activeNode, filters } = useAppStore.getState()
    expect(activeNode).toBeNull()
    expect([
      filters.selectedRegne, filters.selectedPhylum, filters.selectedClasse,
      filters.selectedOrdre, filters.selectedFamille,
    ]).toEqual([null, null, null, null, null])
    // Le bloc disparaît avec la sélection qu'il affichait.
    expect(perimetre()).toBeNull()
  })

  // Le bloc se démonte en s'activant : sans reprise explicite, le focus retombe sur
  // `<body>` et l'utilisateur clavier repart du haut de la page. C'est la seule vraie
  // asymétrie avec la card espèce, qui reste montée après son toggle.
  it('toggle-off au clavier → le focus est repris par le titre de la liste, pas perdu', () => {
    render(<Zone5Especes />)
    poserTaxonSupra()
    fireEvent.click(within(perimetre()!).getByRole('button'))
    const titre = screen.getByRole('heading', { level: 3 })
    expect(document.activeElement).toBe(titre)
    // Focalisable PAR PROGRAMME mais hors ordre de tabulation : on ne tabule pas vers
    // un titre. Sans `tabIndex="-1"`, le `.focus()` serait un no-op silencieux.
    expect(titre.getAttribute('tabindex')).toBe('-1')
    expect(document.activeElement).not.toBe(document.body)
  })

  // Story backlog-smartphone-2 (D4, AC4) : dans le tiroir étroit, le titre « Espèces » sort de
  // la carte et devient celui de l'en-tête de feuille. La reprise de focus le suit, par la ref
  // que la page passe à `EnteteFeuille` ; jamais le champ de recherche (clavier virtuel).
  describe('masquerTitre (tiroir étroit, backlog-smartphone-2)', () => {
    function TitreExterne({ refTitre }: { refTitre: React.RefObject<HTMLHeadingElement | null> }) {
      return <h2 ref={refTitre} tabIndex={-1}>Espèces</h2>
    }

    it('masquerTitre → aucun titre rendu dans la carte', () => {
      render(<Zone5Especes masquerTitre />)
      expect(screen.queryByRole('heading')).toBeNull()
    })

    it('toggle-off avec titre masqué → le focus va au titre EXTERNE, ni body ni champ', () => {
      const ref = React.createRef<HTMLHeadingElement>()
      render(
        <>
          <TitreExterne refTitre={ref} />
          <Zone5Especes masquerTitre refTitreExterne={ref} />
        </>,
      )
      poserTaxonSupra()
      fireEvent.click(within(perimetre()!).getByRole('button'))
      expect(document.activeElement).toBe(ref.current)
      expect(document.activeElement).not.toBe(document.body)
      expect(document.activeElement).not.toBe(screen.getByRole('textbox'))
    })

    it('sans les props, le rendu garde son h3 « Espèces » (grand gabarit inchangé)', () => {
      render(<Zone5Especes />)
      expect(screen.getByRole('heading', { level: 3, name: 'Espèces' })).toBeTruthy()
    })
  })

  // Miroir du garde-fou de la card espèce : le re-clic est le geste ORDINAIRE de
  // sortie, pas un contrôle qu'on vise délibérément. `clearFilters` ici détruirait
  // des filtres que le bloc n'a jamais posés.
  it('le toggle-off ne détruit PAS les filtres orthogonaux à la lignée', () => {
    render(<Zone5Especes />)
    act(() => {
      useAppStore.getState().setFilter('selectedFamille', 'Fringillidae')
      useAppStore.getState().setFilter('selectedGroup2', 'Oiseaux')
      useAppStore.getState().setFilter('selectedMois', 5)
    })
    poserTaxonSupra()
    fireEvent.click(within(perimetre()!).getByRole('button'))
    const { filters } = useAppStore.getState()
    expect(filters.selectedFamille).toBeNull()     // lignée → défaite
    expect(filters.selectedGroup2).toBe('Oiseaux') // posé ailleurs → intact
    expect(filters.selectedMois).toBe(5)           // posé ailleurs → intact
  })

  // ⚠️ CE QUE CE TEST PROUVE, ET CE QU'IL NE PROUVE PAS — il porte sur la TOPOLOGIE
  // DOM, pas sur la CSS. Il mord si quelqu'un remet un `onClick` sur un conteneur
  // ANCÊTRE du lien (le montage qui rouvrirait `nested-interactive`) : le clic
  // bouillonnerait alors jusqu'au toggle. Il ne prouve EN REVANCHE rien sur le fait
  // que le lien reste atteignable au doigt : retirer `pointer-events-auto` du lien ou
  // passer l'overlay en `z-50` le laisserait vert alors que, dans un vrai navigateur,
  // le lien serait recouvert. jsdom ne fait pas de hit-testing. Cette garantie-là ne
  // peut venir que d'un E2E ou de la revue navigateur.
  it('le toggle ne se déclenche PAS depuis le lien fiche (lien non descendant de l’overlay)', () => {
    render(<Zone5Especes />)
    poserTaxonSupra()
    const bloc = perimetre()!
    // Série `backlog-noms-fr` : le lien nomme le taxon par son nom français (Fringillidés).
    const lien = within(bloc).getByRole('link', { name: /Ouvrir la fiche de Fringillidés/i })
    expect(lien.getAttribute('href')).toMatch(/\/taxon\/famille\/187535/)
    // jsdom n'implémente pas la navigation : sans ce `preventDefault` le clic émet un
    // « Not implemented: navigation to another Document » sur stderr. Il est posé sur
    // le LIEN, donc après la phase de bouillonnement — ce que le test observe (le
    // toggle n'a pas été déclenché) reste intact.
    lien.addEventListener('click', (e) => e.preventDefault(), { once: true })
    fireEvent.click(lien)
    expect(useAppStore.getState().activeNode?.nom).toBe('Fringillidae')
  })

  // ~1,7 % des nœuds (spike 10-1) n'ont pas de `cd_ref` : ils perdent le lien fiche.
  // Ils ne doivent PAS perdre l'issue — sinon ce sont eux, et eux seuls, qui
  // redeviennent le cul-de-sac que cette story supprime.
  it('taxon SANS cd_ref : pas de lien fiche, mais le toggle-off reste disponible', () => {
    render(<Zone5Especes />)
    act(() => {
      useAppStore.getState().setActiveNode({
        rang: 'classe', cdRef: null, nom: 'Insecta', nbObs: 10, nbEspeces: 2,
      })
    })
    const bloc = perimetre()!
    expect(within(bloc).queryAllByRole('link')).toHaveLength(0)
    fireEvent.click(within(bloc).getByRole('button'))
    expect(useAppStore.getState().activeNode).toBeNull()
  })

  // Cas limite ASSUMÉ par la story : arbre déplié jusqu'à une espèce unique ⇒ la liste
  // ne contient qu'une card, inversée, seule. Visuellement inhabituel mais HONNÊTE (le
  // périmètre est d'une espèce) — on ne le maquille pas avec un bloc de périmètre.
  it('cas limite : une seule espèce, sélectionnée → une card seule, AUCUN bloc', () => {
    mockState = { catalogue: [pinson], loading: false, error: null }
    const { container } = render(<Zone5Especes />)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Pinson des arbres/i }))
    const cards = cardsDansLOrdre(container)
    expect(cards).toHaveLength(1)
    expect(cards[0].getAttribute('aria-pressed')).toBe('true')
    expect(perimetre()).toBeNull()
  })

  it('le bloc de périmètre est conforme axe-core (objet ARIA neuf de cette story)', async () => {
    const { container } = render(<Zone5Especes />)
    poserTaxonSupra()
    // ⚠️ AUCUNE règle désactivée ici — contrairement au pendant territoires
    // (`Sidebar.test.tsx`, qui doit neutraliser `nested-interactive`). Sur cette
    // surface le pattern PREP-2 est déjà en place (l'overlay de sélection est un
    // `<button>` SIBLING du lien fiche, pas son ancêtre), donc rien à désarmer.
    // Vérifié : ce test est vert sans `disableRules`, et rouge si l'on pose
    // `role="option"` sur le bloc — il mord.
    await expectNoA11yViolations(container)
  })

  it('garde anti-doublon : jamais un bloc de périmètre ET une card sélectionnée', () => {
    const { container } = render(<Zone5Especes />)
    // (a) taxon supra → bloc, et aucune card de la liste n'est enfoncée.
    poserTaxonSupra()
    expect(perimetre()).not.toBeNull()
    expect(cardsDansLOrdre(container).every((el) => el.getAttribute('aria-pressed') === 'false')).toBe(true)
    // (b) espèce → card enfoncée, et aucun bloc.
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Faucon pèlerin/i }))
    expect(perimetre()).toBeNull()
    expect(cardsDansLOrdre(container).filter((el) => el.getAttribute('aria-pressed') === 'true')).toHaveLength(1)
  })

  // ── Test DISCRIMINANT de la garde (trouvé manquant en revue) ────────────────
  // Le test ci-dessus passe à l'identique sous les DEUX formulations possibles du
  // critère (« présent dans la liste » et « supra vs espèce ») : il ne mord pas sur
  // ce que la story exige. Celui-ci si. La présence se teste sur l'IDENTITÉ COMPLÈTE
  // (rang + cd_ref) : un `cd_ref` de famille qui coïncide avec celui d'une espèce du
  // catalogue n'est PAS « présent dans la liste » — les lignes y sont toutes des
  // espèces. Sans ce test, la collision rendait la sélection invisible : ni bloc de
  // périmètre, ni card enfoncée.
  it('cd_ref supra en COLLISION avec une espèce → le bloc est rendu quand même', () => {
    const { container } = render(<Zone5Especes />)
    act(() => {
      useAppStore.getState().setActiveNode({
        rang: 'famille', cdRef: faucon.cd_ref, nom: 'Falconidae', nbObs: 42, nbEspeces: 3,
      })
    })
    expect(perimetre()).not.toBeNull()
    expect(cardsDansLOrdre(container).every((el) => el.getAttribute('aria-pressed') === 'false')).toBe(true)
    expect(scrollToIndexSpy).not.toHaveBeenCalled()
  })
})

/**
 * Série `backlog-noms-fr` (story 4, lot B) : le bloc de périmètre nomme le taxon supra en français,
 * le latin en sous-ligne ROMAINE (D-N10 : l'italique ne vaut que du genre jusqu'en dessous) ; le
 * `title` et le lien de fiche parlent français ; la valeur du nœud reste le latin (D-N2).
 */
describe('Zone5Especes — bloc de périmètre : noms français (backlog-noms-fr)', () => {
  it('« Oiseaux » en principal, « Aves » en sous-ligne romaine, lien « Ouvrir la fiche de Oiseaux »', () => {
    render(<Zone5Especes />)
    act(() => {
      useAppStore.getState().setActiveNode({ rang: 'classe', cdRef: 185961, nom: 'Aves', nbObs: 10, nbEspeces: 2 })
    })
    const bloc = perimetre()!
    expect(within(bloc).getByText('Oiseaux')).toBeInTheDocument()
    const latin = within(bloc).getByText('Aves')
    expect(latin).not.toHaveClass('italic')
    expect(within(bloc).getByRole('link', { name: 'Ouvrir la fiche de Oiseaux' })).toHaveAttribute(
      'href', expect.stringMatching(/^\/taxon\/classe\/185961/),
    )
    expect(bloc.querySelector('[title]')?.getAttribute('title')).toBe('Classe · Oiseaux · Aves')
    // D-N2 : le nœud actif garde la valeur latine.
    expect(useAppStore.getState().activeNode?.nom).toBe('Aves')
  })

  it('taxon supra sans nom français : le latin seul, une fois, en romain', () => {
    render(<Zone5Especes />)
    act(() => {
      useAppStore.getState().setActiveNode({ rang: 'famille', cdRef: 1, nom: 'Succineidae', nbObs: 3, nbEspeces: 1 })
    })
    const bloc = perimetre()!
    // Le nom vit dans le micro-label « Famille · Succineidae », sans sous-ligne qui le répète.
    expect(bloc.querySelector('.italic')).toBeNull()
    expect(bloc.textContent?.match(/Succineidae/g)).toHaveLength(1)
    expect(within(bloc).getByRole('link', { name: 'Ouvrir la fiche de Succineidae' })).toBeInTheDocument()
  })
})

describe('Zone5Especes — scroll (story B, T3 — AC-T3)', () => {
  it('sélection venue de l’EXTÉRIEUR → la liste scrolle au minimum vers la card', () => {
    render(<Zone5Especes />)
    act(() => {
      useAppStore.getState().setActiveNode({ rang: 'espece', cdRef: aglais.cd_ref, nom: 'Aglais io', espece: aglais })
    })
    // `align: 'auto'` = équivalent virtualisé de `block: 'nearest'` : ne fait rien si
    // la card est déjà visible (pas de recentrage gratuit).
    expect(scrollToIndexSpy).toHaveBeenCalledWith(1, expect.objectContaining({ align: 'auto' }))
  })

  it('taxon supra actif → AUCUN scroll de liste (le bloc est déjà en vue)', () => {
    render(<Zone5Especes />)
    poserTaxonSupra()
    expect(scrollToIndexSpy).not.toHaveBeenCalled()
  })

  // ⚠️ Le clic liste APPELLE bien `scrollToIndex` — et c'est voulu. `align: 'auto'` est
  // un no-op quand la card est visible (donc quand elle est sous le doigt), mais le clic
  // pose AUSSI le focus lignée : la liste se refacette, le navigateur clampe un
  // `scrollTop` devenu hors bornes, et la card cliquée peut se retrouver hors écran.
  // C'est exactement le cas que ce correctif doit rattraper. La garde qui l'annulait a
  // été retirée en revue — elle supprimait le seul scroll utile du parcours.
  it('sélection venue de la LISTE → scroll de rattrapage au MINIMUM (align auto)', () => {
    render(<Zone5Especes />)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Faucon pèlerin/i }))
    expect(scrollToIndexSpy).toHaveBeenCalledWith(0, expect.objectContaining({ align: 'auto' }))
  })

  // Le défaut trouvé en revue : l'effet était piloté par `activeIndex`, dérivé de
  // `filtered`. Toute frappe qui réordonne la liste sans rien sélectionner faisait
  // sauter le scroll sous les doigts de l'utilisateur. Le déclencheur est désormais
  // l'IDENTITÉ sélectionnée.
  it('la saisie qui déplace l’index de la card sélectionnée ne rescrolle PAS', () => {
    render(<Zone5Especes />)
    act(() => {
      useAppStore.getState().setActiveNode({ rang: 'espece', cdRef: aglais.cd_ref, nom: 'Aglais io', espece: aglais })
    })
    expect(scrollToIndexSpy).toHaveBeenCalledTimes(1)
    scrollToIndexSpy.mockClear()
    // « a » laisse Aglais dans la liste mais en sort Faucon pèlerin ⇒ l'index d'Aglais
    // passe de 1 à 0. Aucune sélection n'a eu lieu : aucun scroll ne doit partir.
    fireEvent.change(screen.getByLabelText("Nom de l'espèce"), { target: { value: 'aglais' } })
    expect(scrollToIndexSpy).not.toHaveBeenCalled()
  })

  // Réarmement : après un toggle off, re-sélectionner LA MÊME espèce doit rescroller
  // (sinon la garde d'identité mangerait le scroll pour toujours).
  it('re-sélectionner la même espèce après un toggle off rescrolle', () => {
    render(<Zone5Especes />)
    const card = () => screen.getByRole('button', { name: /Faucon pèlerin/i })
    fireEvent.click(card())
    scrollToIndexSpy.mockClear()
    fireEvent.click(card()) // toggle off
    expect(scrollToIndexSpy).not.toHaveBeenCalled()
    fireEvent.click(card()) // re-sélection
    expect(scrollToIndexSpy).toHaveBeenCalledWith(0, expect.objectContaining({ align: 'auto' }))
  })
})

describe('Zone5Especes — couplage arbre (clic espèce → focus lignée famille)', () => {
  beforeEach(() => {
    mockState = { catalogue: [pinson], loading: false, error: null }
    act(() => useAppStore.getState().clearFilters())
  })

  it('clic sur une espèce pose le focus lignée sur sa FAMILLE (illumine l’arbre)', () => {
    render(<Zone5Especes />)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Pinson des arbres/i }))
    expect(useAppStore.getState().filters.selectedFamille).toBe('Fringillidae')
  })

  it('clic sur une espèce SANS famille ne pose aucun focus lignée', () => {
    mockState = { catalogue: [faucon], loading: false, error: null } // famille: null
    render(<Zone5Especes />)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Faucon pèlerin/i }))
    expect(useAppStore.getState().filters.selectedFamille).toBeNull()
  })

  // Story B — l'anti-doublon a changé de sens : l'espèce n'est plus déplacée en tête,
  // elle reste dans la liste. Ce qui ne doit PAS doubler, c'est la liste et le bloc
  // de périmètre (couvert par la garde anti-doublon T2). Ici on verrouille le fait
  // que la sélection ne retire plus rien de la liste.
  it('sélectionner une espèce ne retire AUCUNE card de la liste', () => {
    mockState = { catalogue: [pinson, chardonneret], loading: false, error: null }
    const { container } = render(<Zone5Especes />)
    expect(cardsDansLOrdre(container)).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Pinson des arbres/i }))
    expect(cardsDansLOrdre(container)).toHaveLength(2)
    expect(screen.getByText('Chardonneret élégant')).toBeInTheDocument()
    // Le pinson n'apparaît qu'une fois : plus de card promue au-dessus de la recherche.
    expect(screen.getAllByText('Pinson des arbres')).toHaveLength(1)
  })
})

describe('Zone5Especes — états dégradés (AC7)', () => {
  it('chargement : affiche « Chargement du catalogue… »', () => {
    mockState = { catalogue: [], loading: true, error: null }
    render(<Zone5Especes />)
    expect(screen.getByText(/Chargement du catalogue/i)).toBeInTheDocument()
  })

  it('erreur : message non bloquant', () => {
    mockState = { catalogue: [], loading: false, error: 'boom' }
    render(<Zone5Especes />)
    expect(screen.getByText(/n.a pas pu être chargé/i)).toBeInTheDocument()
  })

  it('catalogue vide : « Aucune espèce à afficher »', () => {
    mockState = { catalogue: [], loading: false, error: null }
    render(<Zone5Especes />)
    expect(screen.getByText(/Aucune espèce à afficher/i)).toBeInTheDocument()
  })

  it('recherche sans résultat : encart + Réinitialiser vide le champ', () => {
    render(<Zone5Especes />)
    fireEvent.change(screen.getByLabelText("Nom de l'espèce"), { target: { value: 'zzz-introuvable' } })
    expect(screen.getByText(/Aucune espèce ne correspond/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Réinitialiser/i }))
    expect((screen.getByLabelText("Nom de l'espèce") as HTMLInputElement).value).toBe('')
    // La liste complète est de nouveau affichée après réinitialisation.
    expect(screen.getByText('Faucon pèlerin')).toBeInTheDocument()
    expect(screen.getByText('Mésange bleue')).toBeInTheDocument()
  })
})

describe('Zone5Especes — virtualisation (AC4)', () => {
  it('utilise @tanstack/react-virtual avec useFlushSync:false (warning React 19)', () => {
    const here = path.dirname(fileURLToPath(import.meta.url))
    const src = readFileSync(path.resolve(here, '../Zone5Especes.tsx'), 'utf-8')
    expect(src).toMatch(/@tanstack\/react-virtual/)
    expect(src).toMatch(/useFlushSync:\s*false/)
  })
})

describe('Zone5Especes — la ligne de portée est RETIRÉE (décision PO 2026-08-06)', () => {
  // Contre-partie du describe AC5 de `backlog-statuts-s5`, qui exigeait cette ligne « toujours
  // rendue ». Elle mangeait trop de hauteur en tête de colonne, au-dessus du champ de recherche
  // et des trois premières cards ; le PO l'a fait retirer. Le test s'inverse au lieu de
  // disparaître : la ligne était rendue INCONDITIONNELLEMENT, donc son retour ne casserait
  // aucun autre test — la seule garde possible est celle-ci.
  it('aucune phrase d’en-tête n’est rendue, quel que soit l’état de la liste', () => {
    for (const etat of [
      { catalogue: [faucon, mesange], loading: false, error: null },
      { catalogue: [], loading: true, error: null },
      { catalogue: [], loading: false, error: null },
    ]) {
      mockState = etat
      const { unmount } = render(<Zone5Especes />)
      expect(screen.queryByText(PHRASE_PORTEE_SERVIE_DEFAUT)).toBeNull()
      expect(screen.queryByText(/^Liste rouge\s*:/)).toBeNull()
      unmount()
    }
  })
})

// ── Story backlog-mobile-2 (D2, AC2) : la région de liste et son attribut de contrat ────────────
// Story backlog-bandeau-7 (D7-7) : `listeRepliee` est retirée avec l'accordéon du tiroir étroit
// (les filtres ont leur écran, la liste n'a plus à se replier). Reste le contrat de la région.
describe('Zone5Especes : la région de liste', () => {
  it('la région de liste existe et porte l’attribut de contrat `data-liste-region`', () => {
    const { container } = render(<Zone5Especes />)
    const region = container.querySelector('[data-liste-region]')
    expect(region).not.toBeNull()
    expect(region?.querySelector('[data-liste-especes]')).not.toBeNull()
  })
})

// ── Story `backlog-filtres-especes-6-tri-liste` : le contrôle « Trier par » ────────────────────
describe('Zone5Especes — tri de la liste (story backlog-filtres-especes-6)', () => {
  /** Ordre rendu, lu sur les noms des cards. */
  const ordre = (c: HTMLElement) =>
    Array.from(c.querySelectorAll('[data-liste-especes] [data-index]')).map((el) =>
      el.textContent?.includes('Faucon pèlerin') ? 'faucon' : el.textContent?.includes('Mésange bleue') ? 'mesange' : el.textContent?.includes('Aglais io') ? 'aglais' : '?'
    )
  const triPar = () => screen.queryByRole('combobox', { name: 'Trier par' })

  it('AC2 : sans le réglage admin `tri`, aucun contrôle', () => {
    render(<Zone5Especes />)
    expect(triPar()).toBeNull()
    render(<Zone5Especes arbreFilterKeys={['regne']} />)
    expect(triPar()).toBeNull()
  })

  it('AC2 : désactivé, la liste garde le tri actuel même si le store porte un tri', () => {
    act(() => useAppStore.getState().setFilter('selectedTriEspeces', 'alphabetique'))
    const { container } = render(<Zone5Especes arbreFilterKeys={['regne']} />)
    expect(ordre(container)).toEqual(['faucon', 'aglais', 'mesange'])
  })

  it('AC1 : activé, le contrôle propose les cinq tris, le tri actuel sélectionné', () => {
    mockState = { catalogue: CATALOGUE.map((e) => ({ ...e, premiere_annee: 2000, derniere_annee: 2020 })), loading: false, error: null }
    render(<Zone5Especes arbreFilterKeys={['tri']} />)
    const select = triPar() as HTMLSelectElement
    expect(select.value).toBe('observations')
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      'observations', 'communes', 'derniere_observation', 'liste_rouge', 'alphabetique',
    ])
  })

  it('flux sans les années : pas d’option « dernière observation »', () => {
    render(<Zone5Especes arbreFilterKeys={['tri']} />)
    const select = triPar() as HTMLSelectElement
    expect(Array.from(select.options).map((o) => o.value)).not.toContain('derniere_observation')
  })

  it('AC1 + AC5 : choisir un tri réordonne la liste et l’écrit dans le store (donc l’adresse)', () => {
    const { container } = render(<Zone5Especes arbreFilterKeys={['tri']} />)
    fireEvent.change(triPar()!, { target: { value: 'communes' } })
    expect(useAppStore.getState().filters.selectedTriEspeces).toBe('communes')
    // Communes croissantes : aglais (5), mésange (10), faucon (38).
    expect(ordre(container)).toEqual(['aglais', 'mesange', 'faucon'])
    fireEvent.change(triPar()!, { target: { value: 'alphabetique' } })
    // Aglais io (repli sur le nom valide), Faucon pèlerin, Mésange bleue.
    expect(ordre(container)).toEqual(['aglais', 'faucon', 'mesange'])
  })

  it('revenir au tri par défaut efface la clé du store (le défaut ne s’écrit pas)', () => {
    render(<Zone5Especes arbreFilterKeys={['tri']} />)
    fireEvent.change(triPar()!, { target: { value: 'communes' } })
    fireEvent.change(triPar()!, { target: { value: 'observations' } })
    expect(useAppStore.getState().filters.selectedTriEspeces).toBeNull()
  })

  // Story backlog-bandeau-7 (D7-7) : le cas « liste repliée » n'existe plus (`listeRepliee`
  // retirée avec l'accordéon du tiroir) ; le tri suit toujours la liste.

  it('le contrôle est conforme axe-core', async () => {
    const { container } = render(<Zone5Especes arbreFilterKeys={['tri']} />)
    await expectNoA11yViolations(container)
  })
  // Story `backlog-filtres-especes-13` (AC5) : le libellé à l'encre d'accent du site, jamais au gris
  // ni à la couleur primaire brute (contraste du petit texte sur un thème pâle).
  it('AC5 (story 13) : « Trier par » est à l’encre d’accent', () => {
    render(<Zone5Especes arbreFilterKeys={['tri']} />)
    const label = screen.getByText('Trier par')
    expect(label.className).toContain('text-(--color-accent-ink-site)')
    expect(label.className).not.toMatch(/text-gray-\d/)
  })
})

// ── Story `backlog-filtres-especes-13` (AC2) : aucun raccourci dans la colonne de la liste ─────
describe('Zone5Especes — raccourcis hors de la colonne (story backlog-filtres-especes-13)', () => {
  it('AC2 : raccourcis activés par l’admin, aucune pastille dans la colonne', () => {
    render(<Zone5Especes arbreFilterKeys={['tri', 'raccourci_en_ce_moment', 'raccourci_patrimoniales']} />)
    expect(screen.queryByTestId('raccourcis-especes')).toBeNull()
    expect(screen.queryByRole('button', { name: 'En ce moment' })).toBeNull()
  })
})
