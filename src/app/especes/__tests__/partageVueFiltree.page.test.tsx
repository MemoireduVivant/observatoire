// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-partage-vue-filtree` (T2, T5). **Intégration page** : l'arrivée par un
 * lien de vue (AC13 à AC20) et le câblage du bouton « Partager » aux deux gabarits (AC21, AC24,
 * AC6 au niveau de la page).
 *
 * Même harnais que `historiqueVueArbre.page.test.tsx` : les représentations visuelles sont des
 * SONDES qui lisent `TreeViewSignalsContext` et exposent les deux gestes. Le catalogue est piloté
 * par `etat` pour simuler son arrivée asynchrone (AC14, AC19) et son échec.
 *
 * ⚠️ AC13 est aussi le verrou d'ORDRE des effets : déplacer l'effet d'application avant l'effet
 * d'isolation d'axe (`clearFilters` au montage) efface la vue dans le même commit, et AC13 rougit
 * (constaté en inversant l'ordre, voir Completion Notes).
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { RepresentationProps, SupraCoord } from '@/components/dashboards/representations/types'
import { useTreeViewSignals } from '@/components/dashboards/representations/TreeViewSignalsContext'
import { useAppStore } from '@/store/useAppStore'
import { CLE_HISTORIQUE, DELAI_INSCRIPTION_MS, lireVueHistorique } from '@/lib/especes/historiqueVueArbre'
import { PARAMS_VUE } from '@/lib/especes/lienVueEspeces'

/** Story `backlog-filtres-especes-1-etat-url` (« converger ») : les 6 filtres restent dans l'adresse. */
const FILTRES_DU_LIEN = PARAMS_VUE.filter((p) => p !== 'zoom')

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux',
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, cd_ref_sp: 1, nb_obs: 7 } as EspeceCatalogue,
  { ...base, cd_ref: 2, cd_ref_sp: 2, nb_obs: 5, ordre: 'Accipitriformes', famille: 'Accipitridae' } as EspeceCatalogue,
  {
    ...base, cd_ref: 3, cd_ref_sp: 3, nb_obs: 100, group2_inpn: 'Insectes',
    phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Hymenoptera', famille: 'Apidae',
  } as EspeceCatalogue,
]

const etat: { loading: boolean; error: string | null } = { loading: false, error: null }

vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
vi.mock('@/components/especes/FiltresOverlay', () => ({
  default: ({ count }: { count: number }) => <div data-testid="filtres-overlay" data-count={count} />,
}))
vi.mock('@/components/especes/FiltresPanel', () => ({ default: () => <div data-testid="filtres-panel" /> }))
vi.mock('@/components/especes/Zone5Especes', () => ({ default: () => <div data-testid="zone5" /> }))
vi.mock('@/components/especes/PanneauDescription', () => ({ default: () => <div data-testid="panneau-description" /> }))
vi.mock('@/components/dashboards/TreeTaxonomique', () => ({ default: () => <div data-testid="tree" /> }))
vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }))
vi.mock('@/hooks/useCatalogueEspeces', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useCatalogueEspeces')>('@/hooks/useCatalogueEspeces')
  return {
    ...actual,
    useCatalogueEspeces: () => {
      const catalogue = etat.loading || etat.error ? [] : FIXTURE
      return {
        catalogue,
        loading: etat.loading,
        error: etat.error,
        facet: (f: Parameters<typeof actual.facetCatalogue>[1]) => actual.facetCatalogue(catalogue, f),
      }
    },
  }
})

const c = (rang: SupraCoord['rang'], lbNom: string): SupraCoord => ({ kind: 'supra', rang, lbNom })
const CIBLES: Record<string, SupraCoord> = { Aves: c('classe', 'Aves'), Insecta: c('classe', 'Insecta') }

function sonde(nom: string) {
  return function Sonde({ onFilterNode }: RepresentationProps) {
    const { racineVue, onZoomNode } = useTreeViewSignals()
    return (
      <div data-testid={`sonde-${nom}`} data-racine={racineVue ? `${racineVue.rang}:${racineVue.lbNom}` : ''}>
        {Object.entries(CIBLES).map(([k, coord]) => (
          <React.Fragment key={k}>
            <button type="button" onClick={() => onFilterNode(coord)}>{`clic:${nom}:${k}`}</button>
            <button type="button" onClick={() => onZoomNode(coord)}>{`zoom:${nom}:${k}`}</button>
          </React.Fragment>
        ))}
      </div>
    )
  }
}
vi.mock('@/components/dashboards/representations/IcicleRepresentation', () => ({ default: sonde('icicle') }))
vi.mock('@/components/dashboards/representations/SunburstRepresentation', () => ({ default: sonde('sunburst') }))
vi.mock('@/components/dashboards/representations/RadialTreeRepresentation', () => ({ default: sonde('radial') }))

import EspecesPageClient from '../EspecesPageClient'

type Repr = 'icicle' | 'sunburst' | 'radial'
const SEO = { title: 'Observatoire', subtitle: 'Espèces' }
const page = (repr: Repr = 'icicle') => (
  <EspecesPageClient
    seoConfigEspece={SEO}
    reprInitial={repr}
    reprConfig={{ available: ['icicle', 'sunburst', 'radial', 'table'], default: 'icicle' }}
  />
)
/** Arrive sur `/especes` par cette adresse (le serveur a résolu `repr` depuis elle). */
function arriver(adresse: string, repr: Repr = 'icicle') {
  window.history.replaceState({ __NA: true }, '', adresse)
  return render(page(repr))
}

const racines = (repr: Repr = 'icicle') => screen.getAllByTestId(`sonde-${repr}`).map((el) => el.getAttribute('data-racine'))
const badge = () => Number(screen.getAllByTestId('filtres-overlay')[0].getAttribute('data-count'))
const filtres = () => useAppStore.getState().filters
const actif = () => useAppStore.getState().activeNode
const adresse = () => new URL(window.location.href)
const zoom = (k: string, repr: Repr = 'icicle') => act(() => { fireEvent.click(screen.getAllByText(`zoom:${repr}:${k}`)[0]) })
const retour = () => act(async () => { window.history.back(); await vi.advanceTimersByTimeAsync(1) })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  etat.loading = false
  etat.error = null
  act(() => {
    useAppStore.getState().clearFilters()
    useAppStore.getState().setActiveNode(null)
  })
  window.history.pushState({ __NA: true }, '', '/especes')
})
afterEach(() => {
  vi.useRealTimers()
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
})

describe('Arrivée par un lien de vue', () => {
  it('AC13 : badge à 1, KPI et nœud actif des Oiseaux, dessin re-rooté sur Oiseaux', () => {
    arriver('/especes?classe=Aves&zoom=classe:Aves')
    expect(filtres().selectedClasse).toBe('Aves')
    expect(badge()).toBe(1)
    expect(actif()).toMatchObject({ rang: 'classe', nom: 'Aves', nbObs: 12, nbEspeces: 2 })
    expect(racines()).toEqual(['classe:Aves', 'classe:Aves'])
    // KPI d'en-tête du périmètre filtré (7 + 5 observations), pas ceux du catalogue entier.
    expect(screen.getAllByText('12').length).toBeGreaterThan(0)
    expect(screen.queryByText('112')).toBeNull()
  })

  it('AC14 (révisé story backlog-filtres-especes-1) : dès le montage, `zoom` a quitté l’adresse, les filtres y restent', () => {
    etat.loading = true
    arriver('/especes?regne=Animalia&phylum=Chordata&classe=Aves&ordre=X&famille=Y&groupe=Oiseaux&zoom=classe:Aves&repr=radial&preview=QUJD', 'radial')
    expect(adresse().searchParams.has('zoom')).toBe(false)
    // L'adresse est la source de vérité des filtres : tant que le catalogue ne les a pas
    // confrontés, rien ne les efface (le store encore vide n'écrit rien).
    for (const p of FILTRES_DU_LIEN) expect(adresse().searchParams.has(p), p).toBe(true)
    expect(adresse().searchParams.get('repr')).toBe('radial')
    expect(window.location.search.split('preview=').length - 1).toBe(1)
    // Rien n'est encore posé : la vue attend le catalogue.
    expect(filtres().selectedClasse).toBeNull()
  })

  it('AC14 bis : la vue s’applique quand le catalogue arrive', () => {
    etat.loading = true
    const { rerender } = arriver('/especes?classe=Aves&zoom=classe:Aves')
    etat.loading = false
    rerender(page())
    expect(filtres().selectedClasse).toBe('Aves')
    expect(racines()).toEqual(['classe:Aves', 'classe:Aves'])
  })

  it('mode strict de React (double montage en développement) : le lien n’est pas perdu', () => {
    // La seconde exécution de l'effet de capture relirait une adresse déjà nettoyée : sans la
    // garde `undefined`, elle écraserait le lien capturé par `null`.
    etat.loading = true
    window.history.replaceState({ __NA: true }, '', '/especes?classe=Aves&zoom=classe:Aves')
    const { rerender } = render(<React.StrictMode>{page()}</React.StrictMode>)
    etat.loading = false
    rerender(<React.StrictMode>{page()}</React.StrictMode>)
    expect(filtres().selectedClasse).toBe('Aves')
    expect(racines()).toEqual(['classe:Aves', 'classe:Aves'])
  })

  it('AC15 : aucune entrée empilée, l’entrée d’arrivée porte la vue ouverte', () => {
    window.history.replaceState({ __NA: true }, '', '/especes?classe=Aves&zoom=classe:Aves')
    const longueur = window.history.length
    render(page())
    expect(window.history.length).toBe(longueur)
    const vue = lireVueHistorique(window.history.state)
    expect(vue?.lignee.selectedClasse).toBe('Aves')
    expect(vue?.racineZoom).toEqual(c('classe', 'Aves'))
    expect((window.history.state as Record<string, unknown>).__NA).toBe(true)
  })

  it('AC15 : un double clic dans les 500 ms, puis Précédent, ramène à la vue du lien', async () => {
    arriver('/especes?classe=Aves&zoom=classe:Aves')
    zoom('Insecta')
    expect(racines()).toEqual(['classe:Insecta', 'classe:Insecta'])
    await retour()
    expect(filtres().selectedClasse).toBe('Aves')
    expect(racines()).toEqual(['classe:Aves', 'classe:Aves'])
    expect(CLE_HISTORIQUE in (window.history.state as object)).toBe(true)
    await act(async () => { await vi.advanceTimersByTimeAsync(DELAI_INSCRIPTION_MS) })
  })

  it('AC16 : lien entièrement périmé ⇒ vue globale, paramètres retirés', () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
    arriver('/especes?classe=Inexistant&zoom=famille:Laridae')
    expect(filtres().selectedClasse).toBeNull()
    expect(badge()).toBe(0)
    expect(actif()).toBeNull()
    expect(racines()).toEqual(['', ''])
    expect(adresse().search).toBe('')
    expect(erreurs).not.toHaveBeenCalled()
    erreurs.mockRestore()
  })

  it('AC16 (révisé story backlog-filtres-especes-1) : catalogue en erreur ⇒ rien n’est appliqué, les filtres restent dans l’adresse', () => {
    // Un rechargement les reprendra : une panne passagère ne détruit pas l'état du visiteur.
    etat.error = 'Erreur chargement du catalogue'
    arriver('/especes?classe=Aves&zoom=classe:Aves')
    expect(filtres().selectedClasse).toBeNull()
    expect(adresse().searchParams.get('classe')).toBe('Aves')
    expect(adresse().searchParams.has('zoom')).toBe(false)
  })

  it('AC17 : un lien de vue GAGNE sur `open=`, retiré sans être résolu', () => {
    arriver('/especes?classe=Aves&open=Animalia/Arthropoda/Insecta')
    expect(filtres().selectedClasse).toBe('Aves')
    expect(racines()).toEqual(['', ''])
    expect(adresse().searchParams.has('open')).toBe(false)
  })

  it('AC17 : `open=` seul garde le comportement de la story 2', () => {
    arriver('/especes?open=Animalia/Arthropoda/Insecta')
    expect(filtres().selectedClasse).toBe('Insecta')
    expect(racines()).toEqual(['classe:Insecta', 'classe:Insecta'])
  })

  it('AC18 : quitter vide les filtres ; revenir sans paramètre ouvre la vue globale', () => {
    const { unmount } = arriver('/especes?classe=Aves&zoom=classe:Aves')
    expect(filtres().selectedClasse).toBe('Aves')
    unmount()
    expect(filtres().selectedClasse).toBeNull()
    arriver('/especes')
    expect(filtres().selectedClasse).toBeNull()
    expect(racines()).toEqual(['', ''])
  })

  it('AC19 : changer de représentation PENDANT le chargement ne perd pas la vue du lien', () => {
    etat.loading = true
    const { rerender } = arriver('/especes?classe=Aves&zoom=classe:Aves')
    act(() => { fireEvent.click(screen.getAllByRole('button', { name: /^Représentation — / })[0]) })
    act(() => { fireEvent.click(screen.getAllByRole('radio')[1]) })
    expect(adresse().searchParams.get('repr')).toBe('sunburst')
    expect(adresse().searchParams.has('zoom')).toBe(false)
    expect(adresse().searchParams.get('classe')).toBe('Aves')
    etat.loading = false
    rerender(page())
    expect(filtres().selectedClasse).toBe('Aves')
    expect(racines('sunburst')).toEqual(['classe:Aves', 'classe:Aves'])
    // Après application : l'adresse porte l'état résolu, `repr` compris.
    expect(adresse().searchParams.get('classe')).toBe('Aves')
    expect(adresse().searchParams.get('repr')).toBe('sunburst')
  })

  it('AC20 : bureau et étroit montrent la même vue (état de page partagé)', () => {
    arriver('/especes?ordre=Passeriformes&zoom=classe:Aves&repr=radial', 'radial')
    expect(racines('radial')).toEqual(['classe:Aves', 'classe:Aves'])
  })
})

describe('Le bouton « Partager » dans la page', () => {
  it('AC21 : monté aux DEUX sites (gabarit large et étroits)', () => {
    arriver('/especes')
    expect(screen.getByTestId('partager-vue-large')).toBeInTheDocument()
    expect(screen.getByTestId('partager-vue-etroit')).toBeInTheDocument()
  })

  it('AC24 / AC6 : le lien copié est celui de la vue COURANTE, sans preview ni open', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const { unmount } = arriver('/especes?preview=QUJD&x=1', 'radial')
    zoom('Aves', 'radial')
    await act(async () => { fireEvent.click(screen.getByTestId('partager-vue-large')) })
    const lien = new URL((writeText.mock.calls[0] as unknown[])[0] as string)
    expect(lien.origin).toBe(window.location.origin)
    expect(lien.pathname).toBe('/especes')
    expect([...lien.searchParams.entries()]).toEqual([
      ['classe', 'Aves'],
      ['zoom', 'classe:Aves'],
      ['repr', 'radial'],
    ])
    // Aller-retour : ce lien, ouvert à neuf, rend la même vue.
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    unmount()
    expect(filtres().selectedClasse).toBeNull()
    window.history.pushState({ __NA: true }, '', '/')
    arriver(`${lien.pathname}${lien.search}`, 'radial')
    expect(filtres().selectedClasse).toBe('Aves')
    expect(racines('radial')).toEqual(['classe:Aves', 'classe:Aves'])
  })
})
