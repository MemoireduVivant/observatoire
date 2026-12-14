// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-vue-derivee-du-filtre-2`. **Intégration page** : la lecture de
 * compatibilité de `?open=` (C4, AC14 à AC16), le bouton Précédent (C5, AC17 à AC22, AC25) et le
 * zoom conservé avec la Couronne (AC7).
 *
 * Même harnais que `vueDeriveeDuFiltre.page.test.tsx` : les représentations visuelles sont
 * remplacées par une SONDE qui lit `TreeViewSignalsContext` comme les trois représentations
 * navigables et expose leurs deux gestes (simple clic = `onFilterNode`, double clic = `onZoomNode`).
 * La séquence réelle `click(1)`, `click(2)`, `dblclick` s'y écrit `clic` puis `zoom` : le second
 * `click` est ignoré par le chart (garde `detail > 1`, prouvée dans `vueDeriveeDuFiltre.test.tsx`).
 *
 * ⚠️ **Minuteurs** : l'inscription dans l'entrée courante est différée (`DELAI_INSCRIPTION_MS`,
 * H2). Seuls `setTimeout` / `clearTimeout` sont simulés : jsdom traverse l'historique par une
 * tâche, et `history.back()` n'émet `popstate` qu'APRÈS un tour de minuteur (mesuré le
 * 2026-09-29 : avec tous les minuteurs simulés, il ne l'émet jamais). D'où `retour()` /
 * `suivant()`, qui avancent d'une milliseconde dans le même `act`.
 *
 * ⚠️ Rien de tout cela n'est couvrable en E2E (serveur Playwright sans base, arbre vide).
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { RepresentationProps, SupraCoord } from '@/components/dashboards/representations/types'
import { useTreeViewSignals } from '@/components/dashboards/representations/TreeViewSignalsContext'
import { useAppStore } from '@/store/useAppStore'
import { CLE_HISTORIQUE, DELAI_INSCRIPTION_MS } from '@/lib/especes/historiqueVueArbre'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: null,
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, cd_ref_sp: 1 } as EspeceCatalogue,
  { ...base, cd_ref: 2, cd_ref_sp: 2, ordre: 'Accipitriformes', famille: 'Accipitridae' } as EspeceCatalogue,
  { ...base, cd_ref: 3, cd_ref_sp: 3, phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Hymenoptera', famille: 'Apidae' } as EspeceCatalogue,
]

vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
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
vi.mock('@/components/especes/Zone5Especes', () => ({ default: () => <div data-testid="zone5" /> }))
vi.mock('@/components/especes/PanneauDescription', () => ({ default: () => <div data-testid="panneau-description" /> }))
vi.mock('@/components/dashboards/TreeTaxonomique', () => ({ default: () => <div data-testid="tree" /> }))
vi.mock('@/hooks/useCatalogueEspeces', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useCatalogueEspeces')>('@/hooks/useCatalogueEspeces')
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

const c = (rang: SupraCoord['rang'], lbNom: string): SupraCoord => ({ kind: 'supra', rang, lbNom })
const CIBLES: Record<string, SupraCoord> = {
  Aves: c('classe', 'Aves'),
  Insecta: c('classe', 'Insecta'),
  Passeriformes: c('ordre', 'Passeriformes'),
  Hymenoptera: c('ordre', 'Hymenoptera'),
}

/** Sonde : lit le canal comme les représentations navigables, et expose leurs deux gestes. */
function sonde(nom: string) {
  return function Sonde({ onFilterNode, activeSelection }: RepresentationProps) {
    const { racineVue, onZoomNode } = useTreeViewSignals()
    return (
      <div data-testid={`sonde-${nom}`} data-racine={racineVue ? `${racineVue.rang}:${racineVue.lbNom}` : ''}>
        {Object.entries(CIBLES).map(([k, coord]) => (
          <React.Fragment key={k}>
            <button
              type="button"
              onClick={() =>
                onFilterNode(
                  activeSelection?.rang === coord.rang && activeSelection.lbNom === coord.lbNom ? null : coord
                )
              }
            >
              {`clic:${nom}:${k}`}
            </button>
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
const CONFIG = { available: ['icicle', 'sunburst', 'radial', 'table'] as const, default: 'icicle' as const }
const page = (repr: Repr) => (
  <EspecesPageClient
    seoConfigEspece={SEO}
    reprInitial={repr}
    reprConfig={{ available: [...CONFIG.available], default: CONFIG.default }}
  />
)
/**
 * ⚠️ L'adresse porte `?repr=` quand la représentation n'est pas celle par défaut, comme en vrai :
 * l'écouteur `popstate` de `?repr=` relit l'adresse de l'entrée restaurée, et une adresse nue
 * rabattrait la page sur le défaut au premier Précédent.
 */
function monter(repr: Repr = 'icicle') {
  const url = new URL(window.location.href)
  if (repr !== CONFIG.default && !url.searchParams.has('repr')) {
    url.searchParams.set('repr', repr)
    window.history.replaceState(window.history.state, '', url)
  }
  return render(page(repr))
}

const racine = (repr: Repr = 'icicle') => screen.getAllByTestId(`sonde-${repr}`)[0].getAttribute('data-racine')
const racines = (repr: Repr = 'icicle') => screen.getAllByTestId(`sonde-${repr}`).map((el) => el.getAttribute('data-racine'))
const clic = (k: string, repr: Repr = 'icicle') => act(() => { fireEvent.click(screen.getAllByText(`clic:${repr}:${k}`)[0]) })
const zoom = (k: string, repr: Repr = 'icicle') => act(() => { fireEvent.click(screen.getAllByText(`zoom:${repr}:${k}`)[0]) })
const fil = (nom: RegExp | string) => act(() => { fireEvent.click(screen.getAllByRole('button', { name: nom })[0]) })
const corbeille = () => act(() => { fireEvent.click(screen.getAllByRole('button', { name: 'Vider tous les filtres' })[0]) })
const filtres = () => useAppStore.getState().filters
const badge = () => Number(screen.getAllByTestId('filtres-overlay')[0].getAttribute('data-count'))

/** L'écriture différée de l'entrée courante (H2) est passée. */
const inscrire = () => act(async () => { await vi.advanceTimersByTimeAsync(DELAI_INSCRIPTION_MS) })
const retour = () => act(async () => { window.history.back(); await vi.advanceTimersByTimeAsync(1) })
const suivant = () => act(async () => { window.history.forward(); await vi.advanceTimersByTimeAsync(1) })

/** AC24 : jamais un dessin zoomé sous un badge Filtres à 0 (vérifié après chaque geste). */
function invariantVisible(repr: Repr = 'icicle') {
  if (racines(repr).some((r) => r !== '')) expect(badge()).toBeGreaterThanOrEqual(1)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  act(() => {
    useAppStore.getState().clearFilters()
    useAppStore.getState().setActiveNode(null)
  })
  vi.restoreAllMocks()
  // ⚠️ `__NA` : ce que Next.js pose sur toutes ses entrées. Le code de la page part toujours de
  // `window.history.state`, jamais d'un objet neuf ; le harnais part donc d'un état réaliste.
  // ⚠️ `pushState` et non `replaceState` : jsdom garde la pile d'un test à l'autre, et un test qui
  // finit trois crans en arrière laisserait des entrées « suivantes » que le premier geste du test
  // d'après tronquerait (`history.length` BAISSERAIT). Une entrée neuve est toujours la dernière.
  window.history.pushState({ __NA: true }, '', '/especes')
})
afterEach(() => {
  vi.useRealTimers()
})

describe('C4 : lien hérité `?open=` (lecture de compatibilité)', () => {
  it('AC14 : la Couronne s’ouvre centrée, badge à 1, `open=` retiré, aucune entrée ajoutée', () => {
    window.history.replaceState({ __NA: true }, '', '/especes?repr=radial&open=Animalia/Chordata/Aves')
    const longueur = window.history.length
    monter('radial')
    expect(racines('radial')).toEqual(['classe:Aves', 'classe:Aves'])
    expect(filtres().selectedClasse).toBe('Aves')
    expect(badge()).toBe(1)
    const url = new URL(window.location.href)
    expect(url.searchParams.has('open')).toBe(false)
    expect(url.searchParams.get('repr')).toBe('radial')
    expect(window.history.length).toBe(longueur)
    // ⚠️ L'état de Next.js est conservé par le `replaceState` qui retire `open=`.
    expect((window.history.state as Record<string, unknown>).__NA).toBe(true)
    invariantVisible('radial')
  })

  it('AC14 : vaut aussi sous une autre représentation (M5, le zoom est un état de la page)', () => {
    window.history.replaceState({ __NA: true }, '', '/especes?open=Animalia/Chordata/Aves')
    monter('sunburst')
    expect(racine('sunburst')).toBe('classe:Aves')
  })

  it('BAS-1bis / D8 : le retrait de `open=` laisse `preview` présent et UNIQUE', () => {
    window.history.replaceState({ __NA: true }, '', '/especes?preview=QUJD&open=Animalia')
    monter('radial')
    expect(window.location.search.split('preview=').length - 1).toBe(1)
    expect(new URL(window.location.href).searchParams.get('preview')).toBe('QUJD')
    expect(new URL(window.location.href).searchParams.has('open')).toBe(false)
  })

  it('seconde porte de sortie : changer de représentation retire aussi un `open=` (`handleReprChange`)', () => {
    // Cas où la lecture de compatibilité n'a pas pu avoir lieu (catalogue en erreur) : le paramètre
    // est resté dans l'adresse. Simulé ici en le reposant APRÈS le montage (la lecture ne rejoue pas).
    monter()
    window.history.replaceState(window.history.state, '', '/especes?open=Animalia')
    act(() => { fireEvent.click(screen.getAllByRole('button', { name: /Représentation —/ })[0]) })
    act(() => { fireEvent.click(screen.getAllByRole('radio', { name: /Couronne/ })[0]) })
    const url = new URL(window.location.href)
    expect(url.searchParams.get('repr')).toBe('radial')
    expect(url.searchParams.has('open')).toBe(false)
  })

  it.each([
    ['chemin périmé', 'Animalia/Chordata/Dinosauria'],
    ['famille', 'Animalia/Chordata/Aves/Passeriformes/Turdidae'],
    ['segment vide', 'Animalia//Aves'],
    ['valeur vide', ''],
  ])('AC15 : %s ⇒ vue globale, aucun filtre, `open=` retiré', (_cas, chemin) => {
    window.history.replaceState({ __NA: true }, '', `/especes?repr=radial&open=${chemin}`)
    monter('radial')
    expect(racine('radial')).toBe('')
    expect(badge()).toBe(0)
    expect(new URL(window.location.href).searchParams.has('open')).toBe(false)
  })

  it('AC16 : la lecture n’a lieu qu’UNE fois (ni un Précédent, ni un nouveau rendu ne la rejouent)', async () => {
    window.history.replaceState({ __NA: true }, '', '/especes?repr=radial&open=Animalia/Chordata/Aves')
    const { rerender } = monter('radial')
    expect(racine('radial')).toBe('classe:Aves')
    corbeille()
    expect(racine('radial')).toBe('')
    // Un `?open=` qui réapparaîtrait dans l'adresse n'est plus lu.
    window.history.replaceState(window.history.state, '', '/especes?repr=radial&open=Animalia/Chordata/Aves')
    rerender(page('radial'))
    await act(async () => { window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state })) })
    expect(racine('radial')).toBe('')
  })
})

describe.each(['icicle', 'sunburst', 'radial'] as const)('C5 : Précédent défait un double clic (%s)', (repr) => {
  it('AC17 : séquence réelle, Précédent ⇒ l’état d’AVANT le premier click, Suivant ⇒ zoomé', async () => {
    monter(repr)
    clic('Aves', repr) // click(1) : pose le filtre (instantané)
    zoom('Aves', repr) // dblclick : sélectionne ET explore
    expect(racine(repr)).toBe('classe:Aves')
    await retour()
    expect(racine(repr)).toBe('')
    expect(filtres().selectedClasse).toBeNull() // jamais l'état intermédiaire « filtré, non zoomé »
    expect(useAppStore.getState().activeNode).toBeNull()
    invariantVisible(repr)
    await suivant()
    expect(racine(repr)).toBe('classe:Aves')
    expect(filtres().selectedClasse).toBe('Aves')
    invariantVisible(repr)
  })
})

describe('C5 : le premier click appartient au geste, quel que soit le délai (revue de code 2026-09-29)', () => {
  it('double clic LENT (délai système > 500 ms) : Précédent ramène à l’état d’AVANT le premier click', async () => {
    monter()
    clic('Aves')
    await inscrire() // l'écriture différée a eu lieu AVANT le `dblclick`
    zoom('Aves')
    await retour()
    expect(racine()).toBe('')
    expect(filtres().selectedClasse).toBeNull()
    expect(useAppStore.getState().activeNode).toBeNull()
  })

  it('simple clic sur A puis, moins de 500 ms après, double clic sur B : Précédent retrouve A', async () => {
    monter()
    clic('Aves')
    clic('Hymenoptera')
    zoom('Hymenoptera')
    await retour()
    expect(racine()).toBe('')
    expect(useAppStore.getState().activeNode?.nom).toBe('Aves')
  })

  it('entrée courante SANS vue (effacée par le routeur) : Précédent après un geste restaure quand même', async () => {
    monter()
    zoom('Aves')
    await inscrire()
    window.history.replaceState({ __NA: true }, '', window.location.href)
    zoom('Insecta')
    await retour()
    expect(racine()).toBe('classe:Aves')
    expect(filtres().selectedClasse).toBe('Aves')
  })
})

describe('C5 : suite de gestes (AC18)', () => {
  async function suite({ attendreApresPasseri }: { attendreApresPasseri: boolean }) {
    monter()
    const longueur = window.history.length
    zoom('Aves')
    clic('Passeriformes')
    if (attendreApresPasseri) await inscrire()
    fil(/Chordata/)
    corbeille()
    expect(window.history.length).toBe(longueur + 3) // trois gestes de navigation, trois entrées
    expect(window.location.search).toBe('') // AC22 : aucun paramètre d'URL
    await retour()
    expect(racine()).toBe('phylum:Chordata')
    expect(filtres().selectedPhylum).toBe('Chordata')
    invariantVisible()
    await retour()
    expect(racine()).toBe('classe:Aves')
    expect(filtres().selectedOrdre).toBe('Passeriformes') // l'entrée a suivi le simple clic (H2)
    invariantVisible()
    await retour()
    expect(racine()).toBe('')
    expect(badge()).toBe(0)
  }

  it('simple clic inscrit (plus de 500 ms avant le fil)', () => suite({ attendreApresPasseri: true }))
  it('fil moins de 500 ms après : il VIDE l’écriture en attente (H3), même résultat', () =>
    suite({ attendreApresPasseri: false }))
})

describe('C5 : filtre posé ailleurs (AC19)', () => {
  it('zoomé sur Aves, Insecta aux listes déroulantes, double clic sur Hymenoptera, Précédent ⇒ Insecta, vue globale', async () => {
    monter()
    zoom('Aves')
    act(() => useAppStore.getState().setLineageFocus('selectedClasse', 'Insecta'))
    await inscrire()
    clic('Hymenoptera')
    zoom('Hymenoptera')
    expect(racine()).toBe('ordre:Hymenoptera')
    await retour()
    expect(filtres().selectedClasse).toBe('Insecta')
    expect(filtres().selectedOrdre).toBeNull()
    expect(racine()).toBe('')
  })

  it('une lignée MULTI-valuée est restaurée telle quelle', async () => {
    monter()
    act(() => useAppStore.getState().applyFilterEvent({ filterKey: 'selectedClasse', value: 'Aves', source: 'CatalogueFiltres' }))
    act(() => useAppStore.getState().applyFilterEvent({ filterKey: 'selectedClasse', value: 'Insecta', source: 'CatalogueFiltres' }))
    await inscrire()
    zoom('Passeriformes')
    await retour()
    expect(filtres().selectedClasse).toEqual(['Aves', 'Insecta'])
  })
})

describe('C5 : pas d’entrée morte (AC20)', () => {
  it('double clic sur la racine déjà zoomée : `history.length` inchangé', async () => {
    monter()
    zoom('Aves')
    await inscrire()
    const longueur = window.history.length
    zoom('Aves')
    expect(window.history.length).toBe(longueur)
  })

  it('corbeille sur un filtre déjà vide : `history.length` inchangé', async () => {
    monter()
    const longueur = window.history.length
    corbeille()
    expect(window.history.length).toBe(longueur)
  })
})

describe('C5 : entrée étrangère (AC21)', () => {
  it.each([
    ['sans clé', { __NA: true }],
    ['version inconnue', { __NA: true, [CLE_HISTORIQUE]: { v: 2 } }],
    ['état nul', null],
  ])('%s : rien ne change, rien ne lève', async (_cas, state) => {
    monter()
    zoom('Aves')
    await act(async () => { window.dispatchEvent(new PopStateEvent('popstate', { state })) })
    expect(racine()).toBe('classe:Aves')
    expect(filtres().selectedClasse).toBe('Aves')
  })

  it('un Précédent vers l’entrée d’AVANT l’arrivée sur la page ne restaure rien', async () => {
    window.history.replaceState({ __NA: true }, '', '/ailleurs')
    window.history.pushState({ __NA: true }, '', '/especes')
    monter()
    clic('Aves')
    await inscrire()
    await retour()
    expect(filtres().selectedClasse).toBe('Aves')
  })
})

describe('C5 : le Précédent ne laisse aucune écriture périmée derrière lui', () => {
  it('Précédent vers une entrée ÉTRANGÈRE puis attente : l’écriture en attente n’y atterrit pas', async () => {
    // Seul cas où l'annulation au `popstate` est la SEULE protection : l'entrée étrangère ne porte
    // aucune vue, rien n'est restauré, donc aucun rendu ne relance l'effet H2 (qui annule lui aussi).
    // Sans elle, le simple clic en attente s'inscrirait dans l'entrée d'AVANT l'arrivée.
    window.history.replaceState({ __NA: true }, '', '/ailleurs')
    window.history.pushState({ __NA: true }, '', '/especes')
    monter()
    clic('Aves') // inscription en attente dans l'entrée d'arrivée
    await retour() // vers l'entrée étrangère
    await inscrire()
    expect((window.history.state as Record<string, unknown>)[CLE_HISTORIQUE]).toBeUndefined()
  })


  it('une inscription en attente est ANNULÉE par `popstate`', async () => {
    monter()
    zoom('Aves')
    await inscrire()
    zoom('Insecta') // nouvelle entrée
    clic('Hymenoptera') // inscription en attente dans l'entrée « Insecta »
    await retour() // retour sur l'entrée « Aves »
    await inscrire() // l'écriture annulée ne doit pas écraser l'entrée restaurée
    expect(racine()).toBe('classe:Aves')
    await suivant()
    expect(racine()).toBe('classe:Insecta')
    expect(filtres().selectedOrdre).toBeNull() // l'entrée « Insecta » n'a pas reçu Hymenoptera
  })
})

describe('AC25 : Maj+Entrée dans la table empile une entrée', () => {
  it('même effet que le double clic, et Précédent le défait', async () => {
    monter()
    const longueur = window.history.length
    act(() => { fireEvent.keyDown(screen.getAllByRole('tree')[0], { key: 'Enter', shiftKey: true }) })
    expect(racine()).toBe('regne:Animalia')
    expect(filtres().selectedRegne).toBe('Animalia')
    expect(window.history.length).toBe(longueur + 1)
    await retour()
    expect(racine()).toBe('')
  })
})

describe('AC7 : le zoom survit au changement de représentation, Couronne comprise (M5)', () => {
  it('Empilement → Couronne → Empilement : toujours Aves', () => {
    const { rerender } = monter('icicle')
    zoom('Aves')
    rerender(page('radial'))
    expect(racine('radial')).toBe('classe:Aves')
    rerender(page('icicle'))
    expect(racine('icicle')).toBe('classe:Aves')
  })

  it('Couronne → Rayonnement : toujours Aves', () => {
    const { rerender } = monter('radial')
    zoom('Aves', 'radial')
    rerender(page('sunburst'))
    expect(racine('sunburst')).toBe('classe:Aves')
  })
})

/**
 * AC22 : **toute** écriture d'historique de la page et de `src/lib/especes/**` part de
 * `window.history.state`. Next.js 15 RECHARGE la page au Précédent sur une entrée qui ne porte
 * pas `__NA` : un objet neuf passé à `pushState` ne fait aucun bruit à l'écriture, il casse le
 * bouton Précédent plus tard. Et `pushState` ne reçoit jamais d'URL (aucun paramètre d'URL).
 */
describe('AC22 : garde statique des écritures d’historique', () => {
  /** Arguments de premier niveau de chaque appel `nom(` trouvé dans `src`. */
  function appels(src: string, nom: string): string[][] {
    const out: string[][] = []
    let i = src.indexOf(`${nom}(`)
    while (i !== -1) {
      let j = i + nom.length + 1
      let prof = 0
      let courant = ''
      const args: string[] = []
      for (; j < src.length; j++) {
        const ch = src[j]
        if (prof === 0 && ch === ')') break
        if (prof === 0 && ch === ',') {
          args.push(courant.trim())
          courant = ''
          continue
        }
        if ('([{'.includes(ch)) prof++
        if (')]}'.includes(ch)) prof--
        courant += ch
      }
      if (courant.trim()) args.push(courant.trim())
      out.push(args)
      i = src.indexOf(`${nom}(`, j)
    }
    return out
  }
  const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const fichiers = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f)
      if (statSync(p).isDirectory()) return f === '__tests__' ? [] : fichiers(p)
      return /\.(ts|tsx)$/.test(f) ? [p] : []
    })
  const CORPUS = [
    join(process.cwd(), 'src/app/especes/EspecesPageClient.tsx'),
    ...fichiers(join(process.cwd(), 'src/lib/especes')),
  ]
  const PREMIER_ARG = /^(window\.history\.state|avecVueHistorique\(\s*window\.history\.state\b)/

  it('le corpus contient bien des écritures (la garde mesure quelque chose)', () => {
    const total = CORPUS.map((f) => sansCommentaires(readFileSync(f, 'utf8'))).reduce(
      (n, s) => n + appels(s, 'pushState').length + appels(s, 'replaceState').length,
      0
    )
    expect(total).toBeGreaterThanOrEqual(3)
  })

  it.each(CORPUS.map((f) => [f.replace(process.cwd() + '/', '')]))('%s', (f) => {
    const src = sansCommentaires(readFileSync(join(process.cwd(), f), 'utf8'))
    for (const args of [...appels(src, 'pushState'), ...appels(src, 'replaceState')]) {
      expect(args[0], `premier argument : ${args[0]}`).toMatch(PREMIER_ARG)
    }
    for (const args of appels(src, 'pushState')) {
      expect(args.length, `pushState sans URL : ${args.join(', ')}`).toBeLessThanOrEqual(2)
    }
  })

  it('⚠️ la garde MORD (contrôle anti-tautologie)', () => {
    const [args] = appels("window.history.pushState({ obsVueArbre: vue }, '', url)", 'pushState')
    expect(args[0]).not.toMatch(PREMIER_ARG)
    expect(args.length).toBe(3)
  })
})
