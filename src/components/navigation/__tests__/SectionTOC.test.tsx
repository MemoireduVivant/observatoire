// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le sommaire par section (story 28-3.2, T3 / AC2, AC3, AC4, AC5, AC6).
 *
 * ⚠️ **Le jeu d'entrées vient du CATALOGUE, jamais de la visibilité courante** (D4). Les deux
 * raisons sont écrites dans `sections.ts:177-197` et ne sont pas à redécouvrir : nourri de
 * `SECTION_ORDER` brut, le sommaire afficherait « Présentation · 0 » définitivement grise sur
 * les sept routes territoire ; nourri de la visibilité courante, il changerait de longueur à
 * chaque clic et l'entrée grisée — le seul indice qu’une section EXISTE et
 * qu’elle est vide — disparaîtrait exactement quand elle sert.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
/**
 * Story `backlog-sommaire-11a` : le sommaire n'existe que si le layout a une section
 * (`sommaireActif`), sur tous les gabarits. Les cas de ce fichier mesurent la FORME du sommaire : ils
 * lui donnent un dispositif actif. Le gate lui-même est couvert par `sommaireActifRendu.test.tsx`.
 * `SectionTOC` n'importe plus `useGabarit` : aucun mock de gabarit ici.
 */
import { DISPOSITIF_PROPOSE, entreesDu, premieresClesDe } from '@/test/dispositifFixture'

/** Les sections du layout proposé que ce catalogue peut peupler : le filtre réel des hôtes. */
const sectionsAuSommaire = (catalogue: readonly string[], options?: Parameters<typeof entreesDu>[2]) =>
  entreesDu(DISPOSITIF_PROPOSE, catalogue, options)
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { ficheGetAdminOrder } from '@/lib/visu/ficheVisibility'
import { CLASSE_SURBRILLANCE } from '@/hooks/useCurrentSection'
import SectionTOC from '../SectionTOC'

let io: ReturnType<typeof mockIntersectionObserver> | null = null

const CATALOGUE_TERRITOIRE = STATS_REGISTRY.map((s) => s.key)
const CATALOGUE_FICHE_ESPECE = ficheGetAdminOrder('espece', {}, [])

function ancres(specs: Array<{ section: string; hauteur?: number }>) {
  const hote = document.createElement('div')
  hote.setAttribute('data-role', 'ancres')
  document.body.appendChild(hote)
  return specs.map(({ section, hauteur }) => {
    const el = document.createElement('div')
    el.setAttribute('data-section', section)
    el.scrollIntoView = vi.fn()
    if (hauteur !== undefined) {
      el.getBoundingClientRect = () => ({ height: hauteur, width: 0, top: 0, left: 0, right: 0,
        bottom: hauteur, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    }
    hote.appendChild(el)
    return el
  })
}

const ouvrir = () => fireEvent.click(screen.getByTestId('section-toc-trigger'))
const entrees = () => screen.queryAllByTestId('section-toc-entry')
const idsAffiches = () => entrees().map((e) => e.getAttribute('data-section-id'))

beforeEach(() => {
  document.body.innerHTML = ''
  io = mockIntersectionObserver()
})
afterEach(() => {
  cleanup()
  io?.restaurer()
  io = null
  vi.useRealTimers()
})

describe('AC2 — le jeu d’entrées vient du catalogue, et il est COMPLET', () => {
  it('territoire : les SIX sections du catalogue, jamais « Présentation »', () => {
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    ouvrir()
    expect(idsAffiches()).toEqual([
      'taxonomie', 'phenologie', 'conservation', 'temporel', 'cartographie', 'liste',
    ])
    expect(
      idsAffiches(),
      '« Présentation » est vide par construction sur territoire : ses cinq membres sont des ' +
        'natifs `fiche.*`.',
    ).not.toContain('presentation')
  })

  it('fiche ESPÈCE : « Présentation » EST présente (le cas qui distingue les deux catalogues)', () => {
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_FICHE_ESPECE)} />)
    ouvrir()
    expect(
      idsAffiches(),
      'nourri du catalogue ANALYTIQUE (`ficheAnalyticalKeys`, 8 clés / 4 sections) au lieu du ' +
        'catalogue complet (13 clés / 5 sections), le sommaire perdrait les cinq blocs ' +
        'éditoriaux — ce qu’un visiteur non naturaliste vient lire en premier (F9).',
    ).toContain('presentation')
  })

  it('les entrées suivent SECTION_ORDER, pas l’ordre du DOM (F11)', () => {
    // Ordre DOM volontairement inverse de l'ordre canonique.
    ancres([{ section: 'liste', hauteur: 10 }, { section: 'taxonomie', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    ouvrir()
    expect(idsAffiches().indexOf('taxonomie')).toBeLessThan(idsAffiches().indexOf('liste'))
  })

  it('TÉMOIN anti-tautologie — une section du catalogue SANS aucune carte garde son entrée', () => {
    // Aucune ancre `liste` dans le DOM : l'entrée doit exister quand même, grisée.
    ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE, { allumees: premieresClesDe('taxonomie', 'temporel') })} />)
    ouvrir()
    const liste = entrees().find((e) => e.getAttribute('data-section-id') === 'liste')!
    expect(
      liste,
      'l’entrée à zéro carte est le seul indice qu’une section EXISTE et qu’elle est vide : ' +
        'masquée, le visiteur ne saurait même pas qu’il y a là quelque chose à faire revenir.',
    ).toBeTruthy()
    expect(liste.getAttribute('aria-disabled')).toBe('true')
  })
})

describe('AC3 — l’entrée à zéro carte est GRISÉE, jamais masquée', () => {
  /**
   * ⚠️ **La première rédaction de ce test était TAUTOLOGIQUE** (revue adverse 2026-09-06) : il
   * cliquait l'entrée `liste` alors qu'AUCUNE ancre `liste` n'existait dans le DOM, si bien
   * que `sauterVers` sortait de toute façon sur son propre `if (ancres.length === 0) return`.
   * Retirer la garde `if (!actif) return` de `choisir` le laissait VERT — c'est-à-dire qu'il
   * ne prouvait rien de ce qu'il annonce.
   *
   * ⇒ La preuve porte désormais sur un effet que la garde est SEULE à produire : le panneau
   * reste OUVERT. `choisir` fait `setOuvert(false)` **après** son retour anticipé ; sans la
   * garde, un clic sur une entrée morte refermerait le sommaire sans rien faire.
   */
  it('elle porte `aria-disabled`, affiche « 0 », ne saute pas ET ne ferme pas le panneau', () => {
    const [a] = ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE, { allumees: premieresClesDe('taxonomie', 'temporel') })} />)
    ouvrir()
    const liste = entrees().find((e) => e.getAttribute('data-section-id') === 'liste')!
    expect(liste.getAttribute('aria-disabled')).toBe('true')
    expect(liste.getAttribute('data-section-count')).toBe('0')
    expect(liste).toHaveTextContent('0')
    fireEvent.click(liste)
    expect(a.scrollIntoView).not.toHaveBeenCalled()
    expect(
      screen.queryByTestId('section-toc-panel'),
      'un clic sur une entrée morte ne doit RIEN faire — pas même refermer le sommaire, ce qui ' +
        'serait indiscernable d’un saut raté. C’est la seule assertion de ce test qui rougisse ' +
        'si l’on retire la garde `if (!actif) return`.',
    ).not.toBeNull()
  })

  it('TÉMOIN — une entrée à n > 0 est, elle, ACTIVABLE (rétro Epic 25, B2)', () => {
    const [a] = ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE, { allumees: premieresClesDe('taxonomie', 'temporel') })} />)
    ouvrir()
    const taxo = entrees().find((e) => e.getAttribute('data-section-id') === 'taxonomie')!
    expect(taxo.getAttribute('aria-disabled')).not.toBe('true')
    expect(taxo.getAttribute('data-section-count')).toBe('1')
    fireEvent.click(taxo)
    expect(a.scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('choisir une entrée FERME le panneau (D10 : trois sorties, dont le choix)', () => {
    ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    ouvrir()
    fireEvent.click(entrees().find((e) => e.getAttribute('data-section-id') === 'taxonomie')!)
    expect(screen.queryByTestId('section-toc-panel')).toBeNull()
  })
})

describe('AC3 (story backlog-sommaire-12) — une section suffit, aucune ⇒ AUCUN sommaire', () => {
  it('0 section : ni déclencheur, ni panneau, ni conteneur vide', () => {
    const { container } = render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire([])} />)
    expect(screen.queryByTestId('section-toc-trigger')).toBeNull()
    expect(container).toBeEmptyDOMElement()
    expect(document.querySelector('[data-testid="section-toc-panel"]')).toBeNull()
    expect(document.querySelector('[data-sommaire-reserve]'), 'aucune réserve de hauteur sans sommaire').toBeNull()
  })

  it('1 section : le sommaire existe, avec UNE entrée (D-S8 prime sur le refus d’une liste à une ligne)', () => {
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(['listesRouges', 'chordStatuts'])} />)
    expect(screen.getByTestId('section-toc-trigger')).toBeTruthy()
    ouvrir()
    expect(idsAffiches()).toEqual(['conservation'])
  })

  it('TÉMOIN — 2 sections : le sommaire existe', () => {
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(['listesRouges', 'calendarObs'])} />)
    expect(screen.getByTestId('section-toc-trigger')).toBeTruthy()
  })

  it('aucun observateur n’est monté quand il n’y a pas de sommaire', () => {
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire([])} />)
    expect(
      io!.instances.length,
      'un seul prédicat gouverne le déclencheur ET le contenu : pas de sommaire ⇒ pas d’observation.',
    ).toBe(0)
  })
})

describe('la SURFACE du déclencheur est opaque et AUTONOME (revue adverse 2026-09-06)', () => {
  /**
   * ⚠️ **Ce test naît d'un défaut RÉEL, trouvé sur les captures d'AC13, pas d'une précaution.**
   * Le déclencheur portait `modern-card-solid` **seule**. La règle du dépôt est
   * `.modern-card.modern-card-solid` — un sélecteur COMPOSÉ, et les six autres call-sites
   * écrivent bien les deux classes. Écrite seule, elle n'applique RIEN : le seul contrôle de
   * navigation de la story était transparent au-dessus du contenu, le texte du chipset se
   * lisant à travers le bouton.
   *
   * ⛔ Ce que ce test ne peut PAS faire, et qu'il ne faut pas croire qu'il fait : jsdom
   * n'applique aucune feuille de style, donc il ne mesure aucun contraste. Il vérifie la seule
   * chose vérifiable ici — que la classe de fond est une classe qui **se suffit à elle-même**,
   * jamais la moitié d'un sélecteur composé.
   */
  it('porte une classe de fond AUTONOME, jamais la moitié d’un sélecteur composé', () => {
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    const declencheur = screen.getByTestId('section-toc-trigger')
    expect(
      declencheur.className,
      '`modern-card-solid` n’existe QUE dans `.modern-card.modern-card-solid` : seule, elle ' +
        'laisse le bouton sans aucun fond, au-dessus des graphiques.',
    ).not.toMatch(/(?<!modern-card )modern-card-solid/)
    expect(
      declencheur.className,
      'le déclencheur flotte au-dessus d’un contenu inconnu : sa surface doit être OPAQUE.',
    ).toMatch(/\bsidebar-overlay-solid\b|\bmodern-card modern-card-solid\b/)
  })

  /**
   * ⚠️ Le déclencheur vit dans un PORTAIL, donc en enfant tardif de `<body>` : à `z-50` il
   * passait devant les huit surfaces `fixed inset-0 z-50` que le dépôt rend DANS l'arbre de
   * page (`ShareExportModal`, `WelcomePopup`, `PinModal`…), l'égalité d'empilement étant
   * tranchée par l'ordre du DOM. La pastille restait cliquable au-dessus de la modale
   * Partager, et un clic y empilait un second `FocusLock` et un second écouteur `keydown`.
   */
  it('le DÉCLENCHEUR passe SOUS les dialogues (z-40), le PANNEAU reste un dialogue (z-50)', () => {
    ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    const declencheur = screen.getByTestId('section-toc-trigger')
    expect(
      declencheur.className,
      'à `z-50` dans un portail, la pastille flotte au-dessus de TOUTES les modales du dépôt.',
    ).toMatch(/\bz-40\b/)
    expect(declencheur.className).not.toMatch(/\bz-50\b/)
    ouvrir()
    expect(
      screen.getByTestId('section-toc-panel').className,
      'le panneau, lui, EST le dialogue actif quand il est ouvert.',
    ).toMatch(/\bz-50\b/)
  })
})

describe('une section HORS catalogue ne peut ni nommer le bouton, ni casser la page', () => {
  /**
   * ⚠️ **Deux défauts distincts, et le premier fait tomber la page.** (1) `SECTION_LABELS` est
   * un objet littéral : `'constructor' in SECTION_LABELS` vaut `true`, et le libellé devenait
   * la FONCTION `Object`, passée en enfant React. C'est le défaut que `sections.ts:162-168`
   * corrige déjà pour `sectionOf` et qui n'avait pas été reporté ici. (2) L'observateur regarde
   * `document` ENTIER, le panneau ne rend que le catalogue : le bouton pouvait nommer une
   * section absente de la liste qu'il ouvre.
   *
   * `courante` vient d'un attribut DOM, c'est-à-dire d'une chaîne qu'aucun type ne contraint.
   */
  it('`data-section="constructor"` — le bouton retombe sur « Sommaire », rien ne lève', () => {
    const els = ancres([
      { section: 'taxonomie', hauteur: 10 },
      { section: 'temporel', hauteur: 10 },
      { section: 'constructor', hauteur: 10 },
    ])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    act(() => io!.emettre([{ cible: els[2], visible: true }]))
    expect(
      screen.getByTestId('section-toc-trigger').textContent,
      '`in` traverse la chaîne de prototype : `SECTION_LABELS[\'constructor\']` est une fonction.',
    ).toContain('Sommaire')
  })

  it('une section RÉELLE mais hors catalogue ne nomme pas le bouton', () => {
    // `presentation` existe et porte un libellé, mais aucune surface TERRITOIRE ne l'expose.
    const els = ancres([
      { section: 'taxonomie', hauteur: 10 },
      { section: 'temporel', hauteur: 10 },
      { section: 'presentation', hauteur: 10 },
    ])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    act(() => io!.emettre([{ cible: els[2], visible: true }]))
    expect(
      screen.getByTestId('section-toc-trigger').textContent,
      'le bouton nommait « Présentation » quand aucune entrée « Présentation » n’existait dans ' +
        'la liste qu’il ouvre — et `aria-current` ne se posait sur rien.',
    ).not.toContain('Présentation')
  })
})

describe('AC5 — le saut cible la PREMIÈRE ancre en ordre DOM et surligne toutes les autres', () => {
  it('trois ancres NON CONTIGUËS, dont une après une autre section (le cas territoire réel)', () => {
    vi.useFakeTimers()
    const els = ancres([
      { section: 'conservation', hauteur: 100 },
      { section: 'cartographie', hauteur: 100 },
      { section: 'conservation', hauteur: 100 },
      { section: 'temporel', hauteur: 100 },
      { section: 'conservation', hauteur: 100 },
    ])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    ouvrir()
    fireEvent.click(entrees().find((e) => e.getAttribute('data-section-id') === 'conservation')!)

    expect(els[0].scrollIntoView).toHaveBeenCalledTimes(1)
    expect(els[0].scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }))
    for (const autre of [els[1], els[2], els[3], els[4]]) {
      expect(autre.scrollIntoView, 'une seule cible : la PREMIÈRE en ordre de document').not.toHaveBeenCalled()
    }
    expect(els.filter((e) => e.classList.contains(CLASSE_SURBRILLANCE))).toEqual([els[0], els[2], els[4]])
    vi.advanceTimersByTime(1200)
    expect(els.some((e) => e.classList.contains(CLASSE_SURBRILLANCE))).toBe(false)
  })
})

describe('AC6 — le `behavior` suit la préférence de mouvement (D9)', () => {
  const poserMatchMedia = (reduit: boolean) => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('prefers-reduced-motion') ? reduit : false,
      media: q, onchange: null,
      addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    }))
  }
  afterEach(() => vi.unstubAllGlobals())

  it('préférence RÉDUITE ⇒ `behavior: "auto"`', () => {
    poserMatchMedia(true)
    const [a] = ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    ouvrir()
    fireEvent.click(entrees().find((e) => e.getAttribute('data-section-id') === 'taxonomie')!)
    expect(
      a.scrollIntoView,
      'un `behavior: "smooth"` passé en JS l’emporte sur le `scroll-behavior: auto !important` ' +
        'de `globals.css` : le code sortirait de la garantie site-wide en ayant l’air de la respecter.',
    ).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' })
  })

  it('TÉMOIN — préférence NORMALE ⇒ `behavior: "smooth"`', () => {
    poserMatchMedia(false)
    const [a] = ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    ouvrir()
    fireEvent.click(entrees().find((e) => e.getAttribute('data-section-id') === 'taxonomie')!)
    expect(a.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  })

  it('sans `matchMedia` du tout, l’appel ne LÈVE PAS', () => {
    vi.stubGlobal('matchMedia', undefined)
    const [a] = ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    ouvrir()
    expect(() =>
      fireEvent.click(entrees().find((e) => e.getAttribute('data-section-id') === 'taxonomie')!),
    ).not.toThrow()
    expect(a.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  })
})

describe('D10 / D12 — contrat de modale, et pas de landmark en double', () => {
  it('le panneau est un `dialog` modal, nommé, et se ferme par Escape', () => {
    ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    ouvrir()
    const panneau = screen.getByTestId('section-toc-panel')
    expect(panneau.getAttribute('role')).toBe('dialog')
    expect(panneau.getAttribute('aria-modal')).toBe('true')
    expect(panneau.getAttribute('aria-label')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('section-toc-panel')).toBeNull()
  })

  it('AUCUN `<nav>` tant que le panneau est fermé, et UN SEUL quand il est ouvert (G9)', () => {
    ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    expect(document.querySelectorAll('nav[aria-label]')).toHaveLength(0)
    ouvrir()
    const navs = Array.from(document.querySelectorAll('nav[aria-label]'))
    expect(navs).toHaveLength(1)
    expect(
      navs[0].getAttribute('aria-label'),
      'le libellé doit être UNIQUE dans la page : 28-3.8 démarre sa garde G9 à « 0 doublon » ' +
        'et s’arrête si la CI en remonte un (D12).',
    ).not.toMatch(/Fil d'Ariane|Changer de monde|Sélection du territoire|Ancêtres|Remonter/)
  })

  it('le déclencheur porte la SECTION COURANTE, et « Sommaire » tant qu’aucune n’est entrée', () => {
    const [a] = ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    const trigger = screen.getByTestId('section-toc-trigger')
    expect(trigger).toHaveTextContent('Sommaire')
    act(() => io!.emettre([{ cible: a, visible: true }]))
    expect(
      screen.getByTestId('section-toc-trigger'),
      'libellé validé par le porteur (AC17) : le NOM DE SECTION SEUL, le compte reste dans le panneau.',
    ).toHaveTextContent('Espèces')
  })

  it('`aria-controls` n’est posé QUE lorsque le panneau existe', () => {
    ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    const trigger = screen.getByTestId('section-toc-trigger')
    expect(trigger.getAttribute('aria-controls')).toBeNull()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(trigger)
    expect(screen.getByTestId('section-toc-trigger').getAttribute('aria-controls')).toBe(
      screen.getByTestId('section-toc-panel').id,
    )
  })

  it('la section COURANTE est marquée `aria-current` dans la liste', () => {
    const [a] = ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    act(() => io!.emettre([{ cible: a, visible: true }]))
    ouvrir()
    const courants = entrees().filter((e) => e.getAttribute('aria-current') === 'true')
    expect(courants.map((e) => e.getAttribute('data-section-id'))).toEqual(['taxonomie'])
  })
})

/**
 * Story `backlog-mobile-4-rythme-vertical-fiches` (D7/D8, AC6/AC7) — le déclencheur ne se montre
 * pas sur le premier écran. Il reste MONTÉ (le portail et la réserve de hauteur ne bougent pas) ;
 * seule sa visibilité suit le cadre de tête `[data-tete-fiche]`.
 *
 * ⚠️ L'observateur de tête n'existe QUE si le cadre est présent : les cas ci-dessus, sans tête,
 * gardent un seul observateur (celui des sections), et le repli « visible » les laisse intacts.
 */
describe('mobile-4 · le déclencheur attend que la tête sorte de l’écran (D7)', () => {
  const MASQUE = ['invisible', 'opacity-0', 'pointer-events-none']
  const masque = () => {
    const c = screen.getByTestId('section-toc-trigger').className.split(/\s+/)
    return MASQUE.every((m) => c.includes(m))
  }
  const tete = () => {
    const el = document.createElement('div')
    el.setAttribute('data-tete-fiche', '')
    document.body.appendChild(el)
    return el
  }
  const observateurDeTete = (el: Element) => {
    const trouves = io!.instances.filter((i) => i.observes.includes(el))
    expect(trouves, 'un seul observateur sur la tête').toHaveLength(1)
    return trouves[0]
  }

  it('tête visible ⇒ masqué ; tête sortie ⇒ visible ; tête revenue ⇒ masqué', () => {
    ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    const t = tete()
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    // À l'arrivée, avant tout rapport de l'observateur : masqué (la tête est en haut de page).
    expect(masque()).toBe(true)
    const obs = observateurDeTete(t)
    expect(obs.options?.threshold ?? 0).toBe(0)
    act(() => io!.emettre([{ cible: t, visible: true }], obs))
    expect(masque()).toBe(true)
    act(() => io!.emettre([{ cible: t, visible: false }], obs))
    expect(masque()).toBe(false)
    act(() => io!.emettre([{ cible: t, visible: true }], obs))
    expect(masque()).toBe(true)
  })

  it('masqué, il reste MONTÉ (portail, `data-sommaire-flottant`) et hors de l’arbre a11y par `invisible`', () => {
    ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    tete()
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    const trigger = screen.getByTestId('section-toc-trigger')
    expect(trigger).toHaveAttribute('data-sommaire-flottant')
    expect(trigger.className).toContain('invisible')
  })

  it('smartphone-10 (AC9) : une étiquette tactile ouverte masque la pilule ; fermée, elle revient', () => {
    ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    expect(masque()).toBe(false)
    act(() => useEtiquetteTactileStore.getState().ouvrir({
      cle: 'g|Oiseaux', instance: 'g', valeur: 'Oiseaux',
      contenu: { color: '#111', label: 'Oiseaux', value: 3, unit: 'obs' },
      action: null, voirFiltres: null, ancre: null,
    }))
    expect(masque()).toBe(true)
    act(() => useEtiquetteTactileStore.getState().fermer())
    expect(masque()).toBe(false)
  })

  it('`[data-tete-fiche]` absent ⇒ visible (repli : ne jamais perdre la navigation)', () => {
    ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    expect(masque()).toBe(false)
  })

  it('le déclencheur lit `--sommaire-flottant-bas`, et la réserve de hauteur est rendue avec lui', () => {
    ancres([{ section: 'taxonomie', hauteur: 10 }, { section: 'temporel', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(CATALOGUE_TERRITOIRE)} />)
    expect(screen.getByTestId('section-toc-trigger').className).toContain('bottom-(--sommaire-flottant-bas)')
    const reserve = document.querySelector('[data-sommaire-reserve]')
    expect(reserve).not.toBeNull()
    expect(reserve!.getAttribute('aria-hidden')).toBe('true')
    // Story backlog-sommaire-12 (AC10) : la réserve lit la variable que la remontée des toasts lit aussi.
    expect(reserve!.className).toContain('h-(--sommaire-flottant-reserve)')
    // En flux, dernier enfant de <body> : c'est lui qui allonge la page (T0 : un padding sur
    // `body` n'allonge rien, `body` porte `height: 100%`).
    expect(reserve!.parentElement).toBe(document.body)
  })

  it('pas de sommaire (aucune section du layout au catalogue) ⇒ ni déclencheur ni réserve', () => {
    ancres([{ section: 'taxonomie', hauteur: 10 }])
    render(<SectionTOC dispositif={DISPOSITIF_PROPOSE} sections={sectionsAuSommaire(['groupesTaxonomiques'])} />)
    expect(screen.queryByTestId('section-toc-trigger')).toBeNull()
    expect(document.querySelector('[data-sommaire-reserve]')).toBeNull()
  })
})
