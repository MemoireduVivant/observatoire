// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-1-moteur` (D1-4, D1-11, AC4, AC5) : les six attentes et la recherche
 * d'ancre.
 *
 * ⛔ Le piège que ces tests gardent : une attente NON LIBÉRÉE fuit dans l'étape suivante et fait
 * avancer deux étapes d'un coup. Chaque type est donc testé deux fois : il se remplit, et sa
 * fonction de libération coupe réellement l'écoute.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useAppStore } from '@/store/useAppStore'
import {
  attendreAncre,
  routeAtteinte,
  brancherAttente,
  creerEmetteur,
  estVisible,
  trouverAncreVisible,
  type ContexteAttentes,
} from '../attentes'
import { ATTENTES_STORE } from '../attentesStore'

const ETAT_STORE_INITIAL = useAppStore.getState()

function contexte(partiel: Partial<ContexteAttentes> = {}): ContexteAttentes & {
  route: ReturnType<typeof routeFactice>
  jaiVu: ReturnType<typeof creerEmetteur>
} {
  return {
    document,
    store: useAppStore,
    route: routeFactice('/territoires/'),
    jaiVu: creerEmetteur(),
    ...partiel,
  } as never
}

function routeFactice(depart: string) {
  let chemin = depart
  let requete = new URLSearchParams()
  const emetteur = creerEmetteur()
  return {
    courante: () => ({ chemin, requete }),
    abonner: emetteur.abonner,
    aller(c: string, q = '') {
      chemin = c
      requete = new URLSearchParams(q)
      emetteur.emettre()
    },
  }
}

/** Rend un élément « visible » pour jsdom, qui n'a pas de mise en page. */
function rendreVisible(el: Element) {
  el.getClientRects = () => [{ x: 0, y: 0, width: 10, height: 10 }] as unknown as DOMRectList
}

beforeEach(() => {
  document.body.innerHTML = ''
  useAppStore.setState(ETAT_STORE_INITIAL, true)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('visites · attente `clic` (AC4)', () => {
  it('se remplit sur l’élément ancré ET sur un de ses enfants, sans avaler le clic', () => {
    document.body.innerHTML =
      '<button data-tour="visite-test-1"><span id="enfant">Mai</span></button><p id="ailleurs">x</p>'
    const surRemplie = vi.fn()
    const surClicCible = vi.fn()
    document.querySelector('button')!.addEventListener('click', surClicCible)
    const liberer = brancherAttente({ type: 'clic', ancre: 'visite-test-1' }, contexte(), surRemplie)

    ;(document.getElementById('ailleurs') as HTMLElement).click()
    expect(surRemplie).not.toHaveBeenCalled()

    ;(document.getElementById('enfant') as HTMLElement).click()
    expect(surRemplie).toHaveBeenCalledTimes(1)
    // ⛔ La cible fonctionne exactement comme sans visite.
    expect(surClicCible).toHaveBeenCalledTimes(1)
    liberer()
  })

  it('respecte `cle` quand plusieurs éléments partagent l’ancre', () => {
    document.body.innerHTML =
      '<div data-tour="visite-test-1" data-tour-cle="111" id="a"></div><div data-tour="visite-test-1" data-tour-cle="222" id="b"></div>'
    const surRemplie = vi.fn()
    const liberer = brancherAttente({ type: 'clic', ancre: 'visite-test-1', cle: '222' }, contexte(), surRemplie)
    ;(document.getElementById('a') as HTMLElement).click()
    expect(surRemplie).not.toHaveBeenCalled()
    ;(document.getElementById('b') as HTMLElement).click()
    expect(surRemplie).toHaveBeenCalledTimes(1)
    liberer()
  })

  it('libérée, elle n’écoute plus (écouteur retiré, en capture)', () => {
    document.body.innerHTML = '<button data-tour="visite-test-1">x</button>'
    const retrait = vi.spyOn(document, 'removeEventListener')
    const surRemplie = vi.fn()
    const liberer = brancherAttente({ type: 'clic', ancre: 'visite-test-1' }, contexte(), surRemplie)
    liberer()
    expect(retrait).toHaveBeenCalledWith('click', expect.any(Function), true)
    document.querySelector('button')!.click()
    expect(surRemplie).not.toHaveBeenCalled()
  })

  it('ne se remplit qu’une fois, même sur deux clics', () => {
    document.body.innerHTML = '<button data-tour="visite-test-1">x</button>'
    const surRemplie = vi.fn()
    const liberer = brancherAttente({ type: 'clic', ancre: 'visite-test-1' }, contexte(), surRemplie)
    document.querySelector('button')!.click()
    document.querySelector('button')!.click()
    expect(surRemplie).toHaveBeenCalledTimes(1)
    liberer()
  })
})

// Story `backlog-visites-5-v1-pnr` (D5-3, AC2) : les deux attentes nommées de la V1, posées et
// retirées par le geste du visiteur (le toggle de `applyFilterEvent`).
describe('visites · prédicats de la V1 (backlog-visites-5-v1-pnr, AC2)', () => {
  const clic = (filterKey: 'selectedMois' | 'selectedGroup2', value: number | string) =>
    useAppStore.getState().applyFilterEvent({ filterKey, value, source: 'test' })
  const lire = (id: keyof typeof ATTENTES_STORE) => ATTENTES_STORE[id](useAppStore.getState())

  it('mois-mai-pose : vrai après le clic sur mai, faux après le second clic qui le retire', () => {
    expect(lire('mois-mai-pose')).toBe(false)
    clic('selectedMois', 5)
    expect(lire('mois-mai-pose')).toBe(true)
    clic('selectedMois', 6)
    expect(lire('mois-mai-pose')).toBe(true)
    clic('selectedMois', 5)
    expect(lire('mois-mai-pose')).toBe(false)
  })

  it('groupe-amphibiens-pose : vrai après « Amphibiens », faux après le second clic qui le retire', () => {
    expect(lire('groupe-amphibiens-pose')).toBe(false)
    clic('selectedGroup2', 'Oiseaux')
    expect(lire('groupe-amphibiens-pose')).toBe(false)
    clic('selectedGroup2', 'Amphibiens')
    expect(lire('groupe-amphibiens-pose')).toBe(true)
    clic('selectedGroup2', 'Amphibiens')
    expect(lire('groupe-amphibiens-pose')).toBe(false)
  })

  it('groupe-amphibiens-pose remplit l’attente `store` branchée', () => {
    const surRemplie = vi.fn()
    const liberer = brancherAttente({ type: 'store', id: 'groupe-amphibiens-pose' }, contexte(), surRemplie)
    expect(surRemplie).not.toHaveBeenCalled()
    clic('selectedGroup2', 'Amphibiens')
    expect(surRemplie).toHaveBeenCalledTimes(1)
    liberer()
  })
})

describe('visites · attente `store` (AC4)', () => {
  it('se remplit quand `selectedMois` contient 5, posé par `applyFilterEvent`', () => {
    const surRemplie = vi.fn()
    const liberer = brancherAttente({ type: 'store', id: 'mois-mai-pose' }, contexte(), surRemplie)
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 4, source: 'test' })
    expect(surRemplie).not.toHaveBeenCalled()
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 5, source: 'test' })
    expect(surRemplie).toHaveBeenCalledTimes(1)
    liberer()
  })

  it('déjà vraie à l’entrée de l’étape : remplie tout de suite', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 5, source: 'test' })
    const surRemplie = vi.fn()
    const liberer = brancherAttente({ type: 'store', id: 'mois-mai-pose' }, contexte(), surRemplie)
    expect(surRemplie).toHaveBeenCalledTimes(1)
    liberer()
  })

  it('libérée : la fonction de désabonnement du store est appelée', () => {
    const desabonner = vi.fn()
    const store = { getState: useAppStore.getState, subscribe: vi.fn(() => desabonner) }
    const liberer = brancherAttente({ type: 'store', id: 'mois-mai-pose' }, contexte({ store }), vi.fn())
    expect(store.subscribe).toHaveBeenCalledTimes(1)
    liberer()
    expect(desabonner).toHaveBeenCalledTimes(1)
  })
})

describe('visites · attente `visible` (AC4)', () => {
  it('se remplit quand l’IntersectionObserver signale l’élément, et se déconnecte', () => {
    document.body.innerHTML = '<section data-tour="visite-test-2"></section>'
    rendreVisible(document.querySelector('section')!)
    let rappel: IntersectionObserverCallback = () => {}
    const deconnecter = vi.fn()
    const observer = vi.fn()
    class IOFactice {
      constructor(cb: IntersectionObserverCallback) { rappel = cb }
      observe = observer
      disconnect = deconnecter
      unobserve = vi.fn()
      takeRecords = () => []
    }
    const surRemplie = vi.fn()
    const liberer = brancherAttente(
      { type: 'visible', ancre: 'visite-test-2' },
      contexte({ IntersectionObserver: IOFactice as unknown as typeof IntersectionObserver }),
      surRemplie,
    )
    expect(observer).toHaveBeenCalledWith(document.querySelector('section'))
    rappel([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver)
    expect(surRemplie).not.toHaveBeenCalled()
    rappel([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
    expect(surRemplie).toHaveBeenCalledTimes(1)
    liberer()
    expect(deconnecter).toHaveBeenCalled()
  })
})

describe('visites · attente `route` (AC4)', () => {
  it('se remplit sur le bon chemin (barre finale indifférente) et la bonne requête', () => {
    const ctx = contexte()
    const surRemplie = vi.fn()
    const liberer = brancherAttente(
      { type: 'route', chemin: '/espece/61714/', requete: { onglet: 'carte' } },
      ctx,
      surRemplie,
    )
    ctx.route.aller('/espece/61714')
    expect(surRemplie).not.toHaveBeenCalled()
    ctx.route.aller('/espece/61714', 'onglet=carte')
    expect(surRemplie).toHaveBeenCalledTimes(1)
    liberer()
  })

  it('libérée : plus aucun changement de route ne la remplit', () => {
    const ctx = contexte()
    const surRemplie = vi.fn()
    const liberer = brancherAttente({ type: 'route', chemin: '/especes/' }, ctx, surRemplie)
    liberer()
    ctx.route.aller('/especes/')
    expect(surRemplie).not.toHaveBeenCalled()
  })
})

describe('visites · attente `attribut` (AC4)', () => {
  /** jsdom n'a pas de mise en page : un élément n'a de boîte que si on lui en donne une. */
  const visibles = () =>
    document.querySelectorAll('[data-tour]').forEach((el) => {
      if (!el.closest('[hidden]')) el.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList
    })

  it('se remplit quand l’attribut prend la valeur attendue', async () => {
    document.body.innerHTML = '<button data-tour="visite-test-3" aria-expanded="false">Filtres</button>'
    visibles()
    const surRemplie = vi.fn()
    const liberer = brancherAttente(
      { type: 'attribut', ancre: 'visite-test-3', attribut: 'aria-expanded', valeur: 'true' },
      contexte(),
      surRemplie,
    )
    expect(surRemplie).not.toHaveBeenCalled()
    document.querySelector('button')!.setAttribute('aria-expanded', 'true')
    await Promise.resolve() // les MutationObserver rendent la main au micro-tâche
    expect(surRemplie).toHaveBeenCalledTimes(1)
    liberer()
  })

  // Story `backlog-visites-6-v2-herpeto` (répétition AC6 sur téléphone) : `/especes` monte l'arbre
  // tableau deux fois (bureau masqué, téléphone) ; la copie masquée, dépliée, remplissait l'attente.
  it('une copie masquée de l’élément ne la remplit pas : seul ce que le visiteur voit compte', async () => {
    document.body.innerHTML = `
      <div hidden><button data-tour="visite-test-3" aria-expanded="true">Cordés (bureau)</button></div>
      <button data-tour="visite-test-3" aria-expanded="false" id="tel">Cordés (téléphone)</button>`
    visibles()
    const surRemplie = vi.fn()
    const liberer = brancherAttente(
      { type: 'attribut', ancre: 'visite-test-3', attribut: 'aria-expanded', valeur: 'true' },
      contexte(),
      surRemplie,
    )
    expect(surRemplie).not.toHaveBeenCalled()
    document.querySelector('#tel')!.setAttribute('aria-expanded', 'true')
    await Promise.resolve()
    expect(surRemplie).toHaveBeenCalledTimes(1)
    liberer()
  })

  it('libérée : l’observateur est déconnecté', async () => {
    document.body.innerHTML = '<button data-tour="visite-test-3" aria-expanded="false">Filtres</button>'
    visibles()
    const surRemplie = vi.fn()
    const liberer = brancherAttente(
      { type: 'attribut', ancre: 'visite-test-3', attribut: 'aria-expanded', valeur: 'true' },
      contexte(),
      surRemplie,
    )
    liberer()
    document.querySelector('button')!.setAttribute('aria-expanded', 'true')
    await Promise.resolve()
    expect(surRemplie).not.toHaveBeenCalled()
  })
})

describe('visites · attente `jaiVu` (AC4)', () => {
  it('se remplit sur le bouton « J’ai vu », et plus après libération', () => {
    const ctx = contexte()
    const surRemplie = vi.fn()
    const liberer = brancherAttente({ type: 'jaiVu' }, ctx, surRemplie)
    ctx.jaiVu.emettre()
    expect(surRemplie).toHaveBeenCalledTimes(1)
    liberer()
    const autre = vi.fn()
    brancherAttente({ type: 'jaiVu' }, ctx, autre)()
    ctx.jaiVu.emettre()
    expect(autre).not.toHaveBeenCalled()
  })
})

describe('visites · ancre visible (D1-11, AC5)', () => {
  it('estVisible : rectangles présents, sans ancêtre inert ni aria-hidden', () => {
    document.body.innerHTML =
      '<div id="a"></div><div inert><span id="b"></span></div><div aria-hidden="true"><span id="c"></span></div><div id="d"></div>'
    for (const id of ['a', 'b', 'c']) rendreVisible(document.getElementById(id)!)
    expect(estVisible(document.getElementById('a')!)).toBe(true)
    expect(estVisible(document.getElementById('b')!)).toBe(false)
    expect(estVisible(document.getElementById('c')!)).toBe(false)
    expect(estVisible(document.getElementById('d')!)).toBe(false) // display:none : aucun rectangle
  })

  it('retient l’instance VISIBLE quand deux éléments portent la même ancre (bureau masqué)', () => {
    document.body.innerHTML =
      '<div class="bureau" style="display:none"><button data-tour="visite-test-1" id="bureau"></button></div>' +
      '<div class="tiroir"><button data-tour="visite-test-1" id="tiroir"></button></div>'
    rendreVisible(document.getElementById('tiroir')!)
    expect(trouverAncreVisible(document, 'visite-test-1')?.id).toBe('tiroir')
  })

  it('écarte la copie sous un ancêtre inert', () => {
    document.body.innerHTML =
      '<div inert><button data-tour="visite-test-1" id="inerte"></button></div><button data-tour="visite-test-1" id="vive"></button>'
    rendreVisible(document.getElementById('inerte')!)
    rendreVisible(document.getElementById('vive')!)
    expect(trouverAncreVisible(document, 'visite-test-1')?.id).toBe('vive')
  })

  it('attendreAncre : trouve une ancre qui apparaît après coup', async () => {
    const { promesse } = attendreAncre('visite-test-2', { delaiMs: 8000 })
    const el = document.createElement('div')
    el.setAttribute('data-tour', 'visite-test-2')
    rendreVisible(el)
    document.body.appendChild(el)
    await expect(promesse).resolves.toBe(el)
  })

  it('attendreAncre : trouve une ancre posée par attribut sur un élément existant', async () => {
    document.body.innerHTML = '<h1 id="titre">x</h1>'
    rendreVisible(document.getElementById('titre')!)
    const { promesse } = attendreAncre('visite-test-2', { delaiMs: 8000 })
    document.getElementById('titre')!.setAttribute('data-tour', 'visite-test-2')
    await expect(promesse).resolves.toBe(document.getElementById('titre'))
  })

  it('attendreAncre : rend null à l’échéance', async () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<div data-tour="visite-test-2" id="masque"></div>' // sans rectangle
    const { promesse } = attendreAncre('visite-test-2', { delaiMs: 8000 })
    vi.advanceTimersByTime(8000)
    await expect(promesse).resolves.toBeNull()
  })

  it('attendreAncre : annuler coupe l’observation et rend null', async () => {
    const { promesse, annuler } = attendreAncre('visite-test-2', { delaiMs: 8000 })
    annuler()
    await expect(promesse).resolves.toBeNull()
  })
})

// Story `backlog-visites-6-v2-herpeto` (D6-3, AC2) : la pastille VU de la Liste rouge NATIONALE.
describe('visites · prédicat de la V2 (backlog-visites-6-v2-herpeto, AC2)', () => {
  const lire = () => ATTENTES_STORE['lr-nationale-vu'](useAppStore.getState())
  const poser = (portee: string | null, categories: string[] | null) => {
    const { setFilter } = useAppStore.getState()
    setFilter('selectedLrPortee', portee)
    setFilter('selectedRedListCategory', categories)
  }

  it('vrai après VU nationale, faux pour VU européenne ou après le second clic qui retire VU', () => {
    expect(lire()).toBe(false)
    poser('nationale', ['VU'])
    expect(lire()).toBe(true)
    poser('nationale', ['VU', 'EN'])
    expect(lire()).toBe(true)
    poser('europeenne', ['VU'])
    expect(lire()).toBe(false)
    poser('nationale', ['EN'])
    expect(lire()).toBe(false)
    poser('nationale', null)
    expect(lire()).toBe(false)
  })

  it('remplit l’attente `store` branchée', () => {
    const surRemplie = vi.fn()
    const liberer = brancherAttente({ type: 'store', id: 'lr-nationale-vu' }, contexte(), surRemplie)
    expect(surRemplie).not.toHaveBeenCalled()
    poser('nationale', ['VU'])
    expect(surRemplie).toHaveBeenCalledTimes(1)
    liberer()
  })
})

describe('visites · routeAtteinte, la route attendue déjà ouverte (backlog-visites-13, D13-5)', () => {
  const route = (chemin: string, requete = '') => ({ chemin, requete: new URLSearchParams(requete) })

  it('chemin égal à la barre finale près, requête attendue comprise', () => {
    expect(routeAtteinte({ type: 'route', chemin: '/espece/212/' }, route('/espece/212'))).toBe(true)
    expect(routeAtteinte({ type: 'route', chemin: '/especes/', requete: { repr: 'table' } }, route('/especes/', 'repr=table&lr=x'))).toBe(true)
    expect(routeAtteinte({ type: 'route', chemin: '/especes/', requete: { repr: 'table' } }, route('/especes/'))).toBe(false)
    expect(routeAtteinte({ type: 'route', chemin: '/espece/212/' }, route('/territoires/'))).toBe(false)
  })

  it('une attente qui n’est pas une route : jamais atteinte', () => {
    expect(routeAtteinte({ type: 'jaiVu' }, route('/'))).toBe(false)
  })
})

// Story `backlog-visites-13-retours-2026-10-29` (D13-6) : les amphibiens retenus dans la couronne.
describe('visites · prédicat classe-amphibia-posee (backlog-visites-13, D13-6)', () => {
  const lire = () => ATTENTES_STORE['classe-amphibia-posee'](useAppStore.getState())

  it('vrai quand la classe Amphibia est retenue, faux pour une autre classe ou sans classe', () => {
    expect(lire()).toBe(false)
    useAppStore.getState().setFilter('selectedClasse', 'Squamata' as never)
    expect(lire()).toBe(false)
    useAppStore.getState().setFilter('selectedClasse', 'Amphibia' as never)
    expect(lire()).toBe(true)
    useAppStore.getState().setFilter('selectedClasse', null as never)
    expect(lire()).toBe(false)
  })
})
