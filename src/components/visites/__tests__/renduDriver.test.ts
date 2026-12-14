// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-1-moteur` (D1-2, D1-14, D1-16, AC6, AC10) : l'adaptateur driver.js.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import path from 'path'

const etat = vi.hoisted(() => ({
  configs: [] as Record<string, unknown>[],
  highlights: [] as Record<string, unknown>[],
  destroy: [] as ReturnType<typeof vi.fn>[],
  refresh: [] as ReturnType<typeof vi.fn>[],
  racines: [] as { render: ReturnType<typeof vi.fn>; unmount: ReturnType<typeof vi.fn> }[],
  popovers: [] as HTMLElement[],
  // Le piège de tabulation de driver.js (`keydown` sur `window`, posé à sa création) : appelé
  // seulement quand il retient la touche.
  tabDriver: vi.fn(),
}))

vi.mock('driver.js', () => ({
  driver: (config: Record<string, unknown>) => {
    etat.configs.push(config)
    // Comme driver.js 1.14 : le piège ramène Tab sur la bulle et la cible, sauf page interactive.
    const piege = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || config.allowPageInteraction === true) return
      e.preventDefault()
      etat.tabDriver(e)
    }
    window.addEventListener('keydown', piege)
    // Comme driver.js 1.14 : une zone d'annonce sur `body`, à chaque montage.
    const annonce = document.createElement('div')
    annonce.className = 'driver-live-region'
    annonce.setAttribute('aria-live', 'polite')
    document.body.appendChild(annonce)
    const destroy = vi.fn()
    etat.destroy.push(destroy)
    const refresh = vi.fn()
    etat.refresh.push(refresh)
    // Comme driver.js 1.14 : ces attributs sur l'élément mis en valeur s'il n'en porte aucun, et
    // retirés à la destruction s'ils ont encore sa valeur (même écrite entre-temps par la page).
    const POSES = { 'aria-haspopup': 'dialog', 'aria-expanded': 'true', 'aria-controls': 'driver-popover-content' }
    const marques = new Set<Element>()
    const relacher = () => {
      for (const el of marques) for (const [a, v] of Object.entries(POSES)) if (el.getAttribute(a) === v) el.removeAttribute(a)
      marques.clear()
    }
    destroy.mockImplementation(() => {
      relacher()
      window.removeEventListener('keydown', piege)
      annonce.remove()
    })
    return {
      refresh,
      highlight: (step: { element?: Element; popover: { title?: string; onPopoverRender: (p: unknown, o: unknown) => void } }) => {
        etat.highlights.push(step as never)
        // Comme driver.js 1.14 : un `scrollIntoView` sur la cible, sauf `scrollIntoView: false`.
        if (config.scrollIntoView !== false) step.element?.scrollIntoView?.({ behavior: 'auto', block: 'center' })
        relacher()
        if (step.element && !Object.keys(POSES).some((a) => step.element!.hasAttribute(a))) {
          for (const [a, v] of Object.entries(POSES)) step.element.setAttribute(a, v)
          marques.add(step.element)
        }
        // La bulle de driver.js : un conteneur, son titre, sa description (ordre du DOM réel).
        const wrapper = document.createElement('div')
        wrapper.setAttribute('aria-describedby', 'driver-popover-description')
        const title = document.createElement('header')
        title.id = 'driver-popover-title'
        title.textContent = step.popover.title ?? ''
        const description = document.createElement('div')
        description.id = 'driver-popover-description'
        wrapper.append(title, description)
        document.body.appendChild(wrapper)
        etat.popovers.push(wrapper)
        step.popover.onPopoverRender({ title, description, wrapper }, {})
        // Comme driver.js 1.14 : la bulle prend le focus, sauf `focus: 'none'`, et l'annonce alors.
        if (config.focus === 'none') annonce.textContent = title.textContent
        else {
          wrapper.setAttribute('tabindex', '-1')
          wrapper.focus()
        }
      },
      destroy,
    }
  },
}))
vi.mock('driver.js/dist/driver.css', () => ({}))
vi.mock('react-dom/client', () => ({
  createRoot: () => {
    const r = { render: vi.fn(), unmount: vi.fn() }
    etat.racines.push(r)
    return r
  },
}))

import {
  creerRenduDriver as creerRenduReel, contourRogne, feuilleEnHaut,
  ATTRIBUT_GESTE, ATTRIBUT_ROGNE, CLASSE_BULLE, CLASSE_CIBLE, CLASSE_FEUILLE, CLASSE_FLOTTANTE, CLASSE_LANGUETTE, CLASSE_REPLIER,
  INTERVALLE_SUIVI_CIBLE_MS,
} from '../renduDriver'
import { ATTR_ACTION_ETIQUETTE, ATTR_ETIQUETTE_OUVERTE, VAR_HAUTEUR_BANDEAU } from '@/lib/responsive/etiquetteTactile'
import type { BulleVisite } from '@/lib/visites/rendu'

// Tout rendu créé est détruit en fin de test : un rendu oublié garde sa minuterie réelle (pause du
// trajet) et poserait son contour sur `document.body` pendant le test suivant.
const rendusOuverts: ReturnType<typeof creerRenduReel>[] = []
const creerRenduDriver: typeof creerRenduReel = (options) => {
  const rendu = creerRenduReel(options)
  rendusOuverts.push(rendu)
  return rendu
}
afterEach(() => {
  for (const r of rendusOuverts.splice(0)) r.detruire()
})
import { DELAI_BULLE_APRES_CONTOUR_MS, DUREE_FONDU_BULLE_MS, PAUSE_APRES_TRAJET_MS } from '@/lib/visites/constantes'

const bulle = (id: string): BulleVisite => ({
  etapeId: id, titre: 'Cliquez.', introuvable: false, boutonJaiVu: null, bouton: null, relance: false, gesteParEtiquette: false,
  numero: 1, total: 3,
})
const rappels = { passer: vi.fn(), quitter: vi.fn(), jaiVu: vi.fn() }
const microtache = () => new Promise<void>((r) => queueMicrotask(r))

beforeEach(() => {
  etat.configs.length = 0
  etat.highlights.length = 0
  etat.destroy.length = 0
  etat.refresh.length = 0
  etat.racines.length = 0
  etat.popovers.length = 0
  etat.tabDriver.mockClear()
  // Des tests surlignent `document.body` sans détruire le rendu : le contour n'y survit pas.
  document.body.className = ''
  document.body.replaceChildren()
})

describe('visites · adaptateur driver.js (AC6)', () => {
  it('monte le contenu de l’étape par createRoot, et le démonte au changement d’étape', async () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), document.body, rappels)
    expect(etat.racines).toHaveLength(1)
    expect(etat.racines[0].render).toHaveBeenCalledTimes(1)

    rendu.afficher(bulle('b'), document.body, rappels)
    await microtache()
    expect(etat.racines[0].unmount).toHaveBeenCalledTimes(1)
    expect(etat.racines[1].unmount).not.toHaveBeenCalled()
  })

  it('detruire : démonte la racine et détruit driver.js', async () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), document.body, rappels)
    rendu.detruire()
    await microtache()
    expect(etat.racines[0].unmount).toHaveBeenCalledTimes(1)
    expect(etat.destroy[0]).toHaveBeenCalledTimes(1)
  })

  it('une étape sans cible est surlignée sans élément (bulle centrée), jamais sur le coin (0, 0)', () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), null, rappels)
    expect(etat.highlights[0].element).toBeUndefined()
  })

  it('réglages qui ne se discutent pas : voile inerte, page et cible cliquables, focus laissé, aucun bouton driver.js', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), document.body, rappels)
    expect(etat.configs[0]).toMatchObject({
      overlayClickBehavior: 'none',
      disableActiveInteraction: false,
      allowPageInteraction: true,
      focus: 'none',
      allowClose: false,
      allowKeyboardControl: false,
      showButtons: [],
      // ⛔ Sans lui, la bulle mesurée avant son contenu remontait sur la cible (vu en E2E).
      onHighlighted: expect.any(Function),
    })
  })

  it('driver.js laisse le focus au champ en cours de saisie (`focus: \'none\'`), à l’étape comme à la relance', () => {
    // `createRoot` est simulé : le contenu de la bulle n'est pas monté, et c'est lui qui prend le
    // focus à une étape neuve (`prendreFocus`). Ce test ne porte que sur le réglage de driver.js.
    const champ = document.createElement('input')
    document.body.appendChild(champ)
    champ.focus()
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), champ, rappels)
    expect(document.activeElement).toBe(champ)
    rendu.afficher({ ...bulle('a'), relance: true }, champ, rappels)
    expect(document.activeElement).toBe(champ)
  })
})

describe('visites · mouvement réduit et gabarit petit (D1-14, D1-16, AC10)', () => {
  it('sous prefers-reduced-motion : aucun fondu ; driver.js ne défile jamais (le trajet est le nôtre)', () => {
    creerRenduDriver({ mouvementReduit: true, petit: false }).afficher(bulle('a'), document.body, rappels)
    expect(etat.configs[0]).toMatchObject({ animate: false, scrollIntoView: false })
  })

  it('sans réglage : la bulle apparaît en fondu court (backlog-visites-9-trajet, D9-2)', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), document.body, rappels)
    expect(etat.configs[0]).toMatchObject({ animate: true, scrollIntoView: false, duration: DUREE_FONDU_BULLE_MS })
  })

  it('sous `petit` : la classe de feuille basse est posée', () => {
    const cible = document.createElement('button')
    cible.scrollIntoView = vi.fn()
    creerRenduDriver({ mouvementReduit: false, petit: true }).afficher(bulle('a'), cible, rappels)
    expect(String(etat.configs[0].popoverClass)).toContain(CLASSE_FEUILLE)
    // ⛔ Une largeur maximale de bulle flottante gagnerait sur la feuille (vu en E2E à 390 px).
    expect(String(etat.configs[0].popoverClass)).not.toContain(CLASSE_FLOTTANTE)
    // Plus de téléportation (backlog-visites-9-trajet, AC6) : le défilement est celui du trajet.
    expect(cible.scrollIntoView).not.toHaveBeenCalled()
  })

  it('hors `petit` : pas de feuille', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), document.body, rappels)
    expect(String(etat.configs[0].popoverClass)).not.toContain('obs-visite-feuille')
    expect(String(etat.configs[0].popoverClass)).toContain(CLASSE_FLOTTANTE)
  })
})

// Story `backlog-visites-5-v1-pnr` (répétition AC5) : la bulle sous un sélecteur recouvrait le
// menu qu'il ouvre ; une étape choisit alors le côté de sa bulle.
describe('visites · côté de la bulle (backlog-visites-5-v1-pnr)', () => {
  const cote = (i: number) => (etat.highlights[i].popover as { side?: string }).side

  it('une bulle qui déclare son côté le transmet à driver.js', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher({ ...bulle('a'), cote: 'left' }, document.body, rappels)
    expect(cote(0)).toBe('left')
  })

  it('sans côté déclaré, driver.js choisit (aucun `side`)', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), document.body, rappels)
    expect(cote(0)).toBeUndefined()
  })

  it('sous `petit`, la feuille basse ignore le côté', () => {
    const cible = document.createElement('button')
    cible.scrollIntoView = vi.fn()
    creerRenduDriver({ mouvementReduit: false, petit: true }).afficher({ ...bulle('a'), cote: 'left' }, cible, rappels)
    expect(cote(0)).toBeUndefined()
  })
})

describe('visites · en-tête de la bulle : fil d’Ariane, question, consigne (backlog-visites-8-habillage, D8-4, AC5)', () => {
  const titreDe = (i: number) => (etat.highlights[i].popover as { title: string }).title
  const avant = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
  const ARIANE = { lieux: ['Accueil', 'Le parc', 'Le Sonneur'], courant: 1 }

  it('ordre du DOM : fil d’Ariane et compteur, question, consigne (le nom de la bulle), puis le corps', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(
      { ...bulle('a'), question: 'Par où entrer ?', ariane: ARIANE, numero: 4, total: 12 },
      document.body,
      rappels,
    )
    const wrapper = etat.popovers[0]
    const ariane = wrapper.querySelector('#obs-visite-ariane')!
    const question = wrapper.querySelector('#obs-visite-question')!
    const titre = wrapper.querySelector('#driver-popover-title')!
    const corps = wrapper.querySelector('#driver-popover-description')!
    expect(avant(ariane, question) && avant(question, titre) && avant(titre, corps)).toBe(true)
    expect(question.textContent).toBe('Par où entrer ?')
    // La question n'est plus en italique : un titre semi-gras (D8-4).
    expect(question.querySelector('em')).toBeNull()
    expect(question.className).toContain('font-semibold')
    expect(titreDe(0)).toBe('Cliquez.')
    // Lus par le lecteur d'écran avec la description, avant elle.
    expect(wrapper.getAttribute('aria-describedby')).toBe('obs-visite-ariane obs-visite-question driver-popover-description')
  })

  it('le compteur « 4/12 » en bout de ligne, lu « Étape 4 sur 12 » ; le lieu courant en accent', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(
      { ...bulle('a'), ariane: ARIANE, numero: 4, total: 12 },
      document.body,
      rappels,
    )
    const ariane = etat.popovers[0].querySelector('#obs-visite-ariane')!
    const compteur = ariane.querySelector('.obs-visite-compteur')!
    expect(ariane.lastElementChild).toBe(compteur)
    expect(compteur.querySelector('[aria-hidden="true"]')?.textContent).toBe('4/12')
    expect(compteur.querySelector('.sr-only')?.textContent).toBe('Étape 4 sur 12')
    const courant = ariane.querySelector('[aria-current="location"]')!
    expect(courant.textContent).toBe('Le parc')
    expect(courant.className).toContain('--color-accent-ink-site')
    // Un fil trop long tronque les autres lieux, jamais le lieu courant ni le compteur (revue de code).
    expect(courant.className).toContain('shrink-0')
    expect(courant.className).not.toContain('truncate')
    const autres = Array.from(ariane.querySelectorAll('.obs-visite-lieux > span:not(.sr-only):not([aria-hidden])')).filter((e) => e !== courant)
    expect(autres.map((e) => e.textContent)).toEqual(['Accueil', 'Le Sonneur'])
    expect(autres.every((e) => e.className.includes('truncate'))).toBe(true)
    expect(compteur.className).toContain('shrink-0')
    // Un séparateur lu avant le compteur : « Le Sonneur, Étape 4 sur 12 ».
    expect(compteur.previousElementSibling?.className).toBe('sr-only')
  })

  it('sans lieux déclarés : le compteur seul, aucune question', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), document.body, rappels)
    const wrapper = etat.popovers[0]
    expect(wrapper.querySelector('.obs-visite-lieux')).toBeNull()
    expect(wrapper.querySelector('.obs-visite-compteur')?.textContent).toContain('1/3')
    expect(wrapper.querySelector('#obs-visite-question')).toBeNull()
    expect(wrapper.getAttribute('aria-describedby')).toBe('obs-visite-ariane driver-popover-description')
  })

  it('la question et les lieux sont échappés : du texte, jamais du HTML', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(
      { ...bulle('a'), question: '<img src=x onerror=alert(1)>', ariane: { lieux: ['<b>x</b>'], courant: 0 } },
      document.body,
      rappels,
    )
    expect(etat.popovers[0].querySelector('img, b')).toBeNull()
    expect(etat.popovers[0].querySelector('#obs-visite-question')?.textContent).toBe('<img src=x onerror=alert(1)>')
  })
})

describe('visites · habillage de la bulle (backlog-visites-8-habillage, D8-1, D8-4, D8-5)', () => {
  it('AC1 : aucun voile, au large comme sous 1024 px', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), document.body, rappels)
    const cible = document.createElement('button')
    cible.scrollIntoView = vi.fn()
    creerRenduDriver({ mouvementReduit: false, petit: true }).afficher(bulle('a'), cible, rappels)
    expect(etat.configs.map((c) => c.overlayOpacity)).toEqual([0, 0])
  })

  it('AC4 : la bulle porte la surface opaque de l’infobulle des taxons', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), document.body, rappels)
    const classes = String(etat.configs[0].popoverClass).split(/\s+/)
    expect(classes).toEqual(expect.arrayContaining(['modern-card', 'modern-card-solid']))
    expect(classes.some((c) => /^bg-white/.test(c))).toBe(false)
  })

  it('retours du 2026-11-02 : un contour extérieur de 2 px à l’encre primaire du site, sur toute bulle', () => {
    expect(CLASSE_BULLE).toContain('border-2!')
    expect(CLASSE_BULLE).toContain('border-[var(--color-primary-ink-site)]!')
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), document.body, rappels)
    const cible = document.createElement('button')
    cible.scrollIntoView = vi.fn()
    creerRenduDriver({ mouvementReduit: false, petit: true }).afficher(bulle('a'), cible, rappels)
    for (const c of etat.configs) expect(String(c.popoverClass).split(/\s+/)).toContain('border-2!')
  })

  it('AC8 : au large, 320 px au plus et la flèche gardée ; sous 1024 px, aucune flèche, contenu plafonné', () => {
    expect(CLASSE_FLOTTANTE).toBe('max-w-[320px]!')
    expect(CLASSE_FLOTTANTE).not.toContain('arrow')
    expect(CLASSE_FEUILLE).toContain('[&_.driver-popover-arrow]:hidden!')
    expect(CLASSE_FEUILLE).toContain('[&>*]:max-w-[560px]!')
    // Coins hauts seulement.
    expect(CLASSE_FEUILLE).toContain('rounded-b-none!')
  })
})

describe('visites · contour de la cible (backlog-visites-8-habillage, D8-2, D8-3, AC2, AC3)', () => {
  const nouvelle = () => {
    const el = document.createElement('button')
    el.scrollIntoView = vi.fn()
    document.body.appendChild(el)
    return el
  }

  it('AC2 : la cible porte le contour ; retiré au changement d’étape, à masquer, à detruire', () => {
    const a = nouvelle()
    const b = nouvelle()
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), a, rappels)
    expect(a.classList.contains(CLASSE_CIBLE)).toBe(true)
    rendu.afficher(bulle('b'), b, rappels)
    expect(a.classList.contains(CLASSE_CIBLE)).toBe(false)
    expect(b.classList.contains(CLASSE_CIBLE)).toBe(true)
    rendu.masquer()
    expect(b.classList.contains(CLASSE_CIBLE)).toBe(false)
    rendu.afficher(bulle('c'), a, rappels)
    rendu.detruire()
    expect(a.classList.contains(CLASSE_CIBLE)).toBe(false)
  })

  it('AC2 : la même étape sur une autre cible (ouvreur puis cible) déplace le contour', () => {
    const a = nouvelle()
    const b = nouvelle()
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), a, rappels)
    rendu.afficher(bulle('a'), b, rappels)
    expect(a.classList.contains(CLASSE_CIBLE)).toBe(false)
    expect(b.classList.contains(CLASSE_CIBLE)).toBe(true)
    rendu.detruire()
  })

  it('une bulle sans cible ne pose aucun contour', () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), null, rappels)
    expect(document.querySelector(`.${CLASSE_CIBLE}`)).toBeNull()
  })

  it('story 13 (retours du 2026-10-30) : le contour pulse à chaque étape, lecture comprise ; jamais sous mouvement réduit', () => {
    const a = nouvelle()
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), a, rappels)
    expect(a.hasAttribute(ATTRIBUT_GESTE)).toBe(true)
    // Une étape de lecture (« J'ai vu ») pulse aussi : la pulsation attire l'œil, partout.
    rendu.afficher({ ...bulle('b'), boutonJaiVu: 'jaiVu' }, a, rappels)
    expect(a.hasAttribute(ATTRIBUT_GESTE)).toBe(true)
    expect(a.classList.contains(CLASSE_CIBLE)).toBe(true)
    rendu.detruire()
    expect(a.hasAttribute(ATTRIBUT_GESTE)).toBe(false)

    const reduit = creerRenduDriver({ mouvementReduit: true, petit: false })
    reduit.afficher(bulle('a'), a, rappels)
    expect(a.classList.contains(CLASSE_CIBLE)).toBe(true)
    expect(a.hasAttribute(ATTRIBUT_GESTE)).toBe(false)
    reduit.detruire()
  })

  it('React réécrit la classe de la cible : le suivi repose le contour', () => {
    vi.useFakeTimers()
    try {
      const a = nouvelle()
      a.getBoundingClientRect = () => ({ left: 0, top: 0, right: 40, bottom: 40, width: 40, height: 40 }) as DOMRect
      const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
      rendu.afficher(bulle('a'), a, rappels)
      a.className = 'carte selectionnee' // ce que fait React quand la `className` change
      vi.advanceTimersByTime(INTERVALLE_SUIVI_CIBLE_MS)
      expect(a.classList.contains(CLASSE_CIBLE)).toBe(true)
      expect(a.classList.contains('selectionnee')).toBe(true)
      // Le rognage est remesuré : la liste a défilé, la cible touche le bord de son parent.
      const parent = document.createElement('div')
      parent.style.overflow = 'auto'
      document.body.appendChild(parent)
      parent.appendChild(a)
      parent.getBoundingClientRect = () => ({ left: 0, top: 0, right: 40, bottom: 40 }) as DOMRect
      vi.advanceTimersByTime(INTERVALLE_SUIVI_CIBLE_MS)
      expect(a.hasAttribute(ATTRIBUT_ROGNE)).toBe(true)
      rendu.detruire()
      vi.advanceTimersByTime(INTERVALLE_SUIVI_CIBLE_MS)
      expect(a.classList.contains(CLASSE_CIBLE)).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('deux étapes sur la même cible : l’attribut est retiré puis reposé (la pulsation repart)', async () => {
    const a = nouvelle()
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), a, rappels)
    const vus: (string | null)[] = []
    // `oldValue` : la valeur AVANT chaque écriture. Un `null` dit que l'attribut a été absent.
    const obs = new MutationObserver((ms) => ms.forEach((m) => m.attributeName === ATTRIBUT_GESTE && vus.push(m.oldValue)))
    obs.observe(a, { attributes: true, attributeOldValue: true })
    rendu.afficher(bulle('b'), a, rappels)
    await microtache()
    obs.disconnect()
    expect(vus).toContain(null)
    expect(a.getAttribute(ATTRIBUT_GESTE)).toBe('')
    rendu.detruire()
  })

  it('contourRogne : un parent qui ne laisse pas déborder et serre la cible rogne le contour', () => {
    const parent = document.createElement('div')
    const cible = document.createElement('button')
    parent.appendChild(cible)
    document.body.appendChild(parent)
    cible.getBoundingClientRect = () => ({ left: 10, top: 10, right: 110, bottom: 50 }) as DOMRect
    parent.getBoundingClientRect = () => ({ left: 0, top: 0, right: 300, bottom: 300 }) as DOMRect
    expect(contourRogne(cible)).toBe(false) // débord visible : rien ne rogne
    parent.style.overflow = 'hidden'
    expect(contourRogne(cible)).toBe(false) // assez de place pour le contour
    parent.getBoundingClientRect = () => ({ left: 5, top: 5, right: 300, bottom: 300 }) as DOMRect
    expect(contourRogne(cible)).toBe(true)
  })

  it('une cible rognée reçoit l’attribut du contour en dedans', () => {
    const parent = document.createElement('div')
    parent.style.overflow = 'hidden'
    const cible = nouvelle()
    parent.appendChild(cible)
    document.body.appendChild(parent)
    cible.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 40, width: 100, height: 40 }) as DOMRect
    parent.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 40 }) as DOMRect
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), cible, rappels)
    expect(cible.hasAttribute(ATTRIBUT_ROGNE)).toBe(true)
    rendu.detruire()
    expect(cible.hasAttribute(ATTRIBUT_ROGNE)).toBe(false)
  })
})

// driver.js ramène toute tabulation sur la bulle et la cible, sauf page interactive : au clavier,
// une feuille ou une liste ouverte deviendrait inatteignable. La tabulation reste celle de la page.
describe('visites · la tabulation n’est pas piégée', () => {
  it('Tab garde son comportement natif : la page interactive désarme le piège de driver.js', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), document.body, rappels)
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
    window.dispatchEvent(tab)
    expect(etat.tabDriver).not.toHaveBeenCalled()
    expect(tab.defaultPrevented).toBe(false)
  })

  it('anti-tautologie : sans page interactive, le piège retiendrait Tab', async () => {
    const { driver } = await import('driver.js')
    const d = driver({})
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
    window.dispatchEvent(tab)
    expect(tab.defaultPrevented).toBe(true)
    d.destroy()
  })

  it('l’adaptateur ne pose aucun écouteur clavier de son côté', () => {
    const ajout = vi.spyOn(window, 'addEventListener')
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), document.body, rappels)
    // Le seul `keydown` posé est celui de driver.js, à sa création.
    expect(ajout.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1)
    ajout.mockRestore()
  })
})

describe('visites · une seule annonce de la consigne', () => {
  it('driver.js annonce la consigne dans sa zone quand il laisse le focus : la surcharge la masque', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher({ ...bulle('a'), titre: 'Ouvrez le menu.' }, document.body, rappels)
    const zone = document.querySelector('.driver-live-region')
    expect(zone?.textContent).toBe('Ouvrez le menu.')
    // L'orchestrateur la lit déjà dans son `role="status"` : la zone de driver.js est retirée de
    // l'arbre d'accessibilité par `driverSurcharge.css`.
    const css = fs.readFileSync(path.join(__dirname, '..', 'driverSurcharge.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).toMatch(/\.driver-live-region\s*\{\s*display:\s*none !important;?\s*\}/)
  })
})

// Story `backlog-visites-6-v2-herpeto` (répétition AC6, 2026-10-18).
describe('visites · adaptateur driver.js, transitions et suivi de la cible (backlog-visites-6-v2-herpeto)', () => {
  /** Une cible dont on fixe la position, comme une carte qui se déplace dans sa liste. */
  function cibleMobile() {
    const el = document.createElement('button')
    document.body.appendChild(el)
    let gauche = 100
    el.getBoundingClientRect = () => ({ left: gauche, top: 50, width: 36, height: 36 }) as DOMRect
    return { el, deplacer: (x: number) => { gauche = x } }
  }

  it('une étape neuve part d’une instance neuve : jamais de transition depuis la cible d’avant', () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), document.body, rappels)
    rendu.afficher(bulle('b'), null, rappels)
    expect(etat.configs).toHaveLength(2)
    expect(etat.destroy[0]).toHaveBeenCalledTimes(1)
  })

  it('un réaffichage de la même étape garde l’instance (pas de nouveau fondu)', () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), document.body, rappels)
    rendu.afficher({ ...bulle('a'), relance: true }, document.body, rappels)
    expect(etat.configs).toHaveLength(1)
    expect(etat.destroy[0]).not.toHaveBeenCalled()
  })

  it('la cible bouge sans que la fenêtre bouge : le halo est recalé ; immobile, il ne l’est pas', () => {
    vi.useFakeTimers()
    try {
      const { el, deplacer } = cibleMobile()
      const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
      rendu.afficher(bulle('a'), el, rappels)
      vi.advanceTimersByTime(INTERVALLE_SUIVI_CIBLE_MS * 3)
      expect(etat.refresh[0]).not.toHaveBeenCalled()
      deplacer(127)
      vi.advanceTimersByTime(INTERVALLE_SUIVI_CIBLE_MS)
      expect(etat.refresh[0]).toHaveBeenCalledTimes(1)
      // Masquée, la bulle ne suit plus rien.
      rendu.masquer()
      deplacer(300)
      vi.advanceTimersByTime(INTERVALLE_SUIVI_CIBLE_MS * 3)
      expect(etat.refresh[0]).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

// Story `backlog-visites-6-v2-herpeto` (répétition AC6 sur téléphone) : la carte « Filtres » est
// épinglée en bas du tiroir ; la feuille de la bulle, en bas aussi, la recouvrait.
describe('visites · feuille du gabarit `petit`, en haut quand elle recouvrirait la cible', () => {
  const rect = (top: number, height: number) => ({ top, bottom: top + height }) as DOMRect

  it('feuilleEnHaut : en bas par défaut ; en haut si la cible est sous la feuille et le haut libre', () => {
    // Fenêtre de 844 px, feuille de 300 px : la feuille du bas commence à 544.
    expect(feuilleEnHaut(300, rect(100, 40), 844)).toBe(false)
    expect(feuilleEnHaut(300, rect(700, 60), 844)).toBe(true)
    // Cible si haute que les deux places la recouvrent : on garde le bas.
    expect(feuilleEnHaut(300, rect(200, 500), 844)).toBe(false)
  })

  it('la feuille posée en bas passe en haut quand sa cible est sous elle', () => {
    const cible = document.createElement('button')
    cible.scrollIntoView = vi.fn()
    cible.getBoundingClientRect = () => ({ left: 0, top: 760, width: 300, height: 50, bottom: 810 }) as DOMRect
    document.body.appendChild(cible)
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
    vi.useFakeTimers()
    try {
      const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
      rendu.afficher(bulle('a'), cible, rappels)
      const feuille = etat.popovers.at(-1)!
      // Le placement suit la hauteur réelle de la feuille, connue après le montage du contenu.
      feuille.getBoundingClientRect = () => ({ top: 544, height: 300, bottom: 844 }) as DOMRect
      vi.advanceTimersByTime(INTERVALLE_SUIVI_CIBLE_MS)
      expect(feuille.style.getPropertyValue('top')).toBe('0px')
      expect(feuille.style.getPropertyPriority('top')).toBe('important')
      // La cible remonte : la feuille revient en bas.
      cible.getBoundingClientRect = () => ({ left: 0, top: 100, width: 300, height: 50, bottom: 150 }) as DOMRect
      vi.advanceTimersByTime(INTERVALLE_SUIVI_CIBLE_MS)
      expect(feuille.style.getPropertyValue('top')).toBe('')
      rendu.detruire()
    } finally {
      vi.useRealTimers()
    }
  })
})

// Une étape peut attendre `aria-expanded="true"` sur sa cible (un nœud de l'arbre à déplier) ;
// driver.js le pose lui-même sur une cible qui ne porte aucun de ces attributs.
describe('visites · les attributs ARIA de la cible restent ceux de la page', () => {
  it('driver.js ne pose pas `aria-expanded`, `aria-haspopup` ni `aria-controls` sur la cible', () => {
    const noeud = document.createElement('div')
    document.body.appendChild(noeud)
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), noeud, rappels)
    expect(noeud.hasAttribute('aria-expanded')).toBe(false)
    expect(noeud.hasAttribute('aria-haspopup')).toBe(false)
    expect(noeud.hasAttribute('aria-controls')).toBe(false)
  })

  it('à la fin de l’étape, la valeur posée par la page entre-temps est gardée, jamais retirée', () => {
    const noeud = document.createElement('div')
    document.body.appendChild(noeud)
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), noeud, rappels)
    noeud.setAttribute('aria-expanded', 'true') // le visiteur déplie : React écrit la nouvelle valeur
    rendu.afficher(bulle('b'), null, rappels)
    expect(noeud.getAttribute('aria-expanded')).toBe('true')
    rendu.detruire()
    expect(noeud.getAttribute('aria-expanded')).toBe('true')
  })
})

// Revue de code de la story `backlog-visites-8-habillage` : le contour est en `!important`, qui
// passe devant toute animation. Animer `outline-*` laisserait la pulsation invisible (jsdom ne
// calcule pas la cascade : seule une lecture de la feuille l'attrape).
describe('visites · la pulsation anime des propriétés personnalisées (backlog-visites-8-habillage, D8-3)', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'driverSurcharge.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const keyframes = Array.from(css.matchAll(/@keyframes\s+[\w-]+\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)).map((m) => m[1])

  it('au moins une image clé, et aucune n’anime une propriété verrouillée par `!important`', () => {
    expect(keyframes.length).toBeGreaterThan(0)
    const verrouillees = Array.from(css.matchAll(/([\w-]+)\s*:[^;{}]*!important/g)).map((m) => m[1])
    for (const k of keyframes) {
      for (const [, prop] of k.matchAll(/([\w-]+)\s*:/g)) {
        expect(verrouillees.some((v) => prop === v || prop.startsWith(`${v}-`))).toBe(false)
      }
    }
  })

  it('anti-tautologie : une image clé qui anime `outline-offset` serait vue', () => {
    const faux = '.x { outline-offset: 2px !important; } @keyframes p { 50% { outline-offset: 8px; } }'
    const k = Array.from(faux.matchAll(/@keyframes\s+[\w-]+\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)).map((m) => m[1])
    expect(k[0]).toContain('outline-offset')
  })
})

// Story `backlog-visites-9-trajet` (retours du 2026-10-18, point 5) : d'une étape à l'autre, la page
// défile lentement vers la cible, puis le contour et la bulle apparaissent.
describe('visites · le trajet d’une étape à l’autre (backlog-visites-9-trajet, D9-2 à D9-5, AC5 à AC7)', () => {
  const racine = document.documentElement
  let haut = 0
  let ecritures: number[] = []

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'],
    })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    haut = 0
    ecritures = []
    Object.defineProperty(racine, 'scrollHeight', { configurable: true, value: 6000 })
    Object.defineProperty(racine, 'clientHeight', { configurable: true, value: 800 })
    Object.defineProperty(racine, 'scrollTop', {
      configurable: true,
      get: () => haut,
      set: (v: number) => {
        haut = Math.max(0, Math.min(v, 5200))
        ecritures.push(haut)
      },
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    for (const p of ['scrollHeight', 'clientHeight', 'scrollTop']) delete (racine as unknown as Record<string, unknown>)[p]
  })

  /** Une cible à `y` px du haut du document : son rectangle suit le défilement de la page. */
  const cibleA = (y: number) => {
    const el = document.createElement('button')
    el.scrollIntoView = vi.fn()
    el.getBoundingClientRect = () => {
      const top = y - haut
      return { top, bottom: top + 40, left: 0, right: 100, width: 100, height: 40, x: 0, y: top } as DOMRect
    }
    document.body.appendChild(el)
    return el
  }
  const contour = (el: Element) => el.classList.contains(CLASSE_CIBLE)
  const attendre = (ms: number) => vi.advanceTimersByTimeAsync(ms)
  /** Jusqu'à l'arrivée : la position ne bouge plus d'une image à l'autre. */
  const jusquALArrivee = async () => {
    let avant = -1
    while (haut !== avant) {
      avant = haut
      await attendre(32)
    }
  }

  it('AC5 : retrait, défilement, pause, contour, puis la bulle, jamais avant la fin du défilement', async () => {
    const a = cibleA(100)
    const b = cibleA(3000)
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), a, rappels)
    expect(etat.highlights).toHaveLength(1)

    rendu.afficher(bulle('b'), b, rappels)
    // 1. Retrait : bulle et contour de l'étape d'avant, tout de suite.
    expect(contour(a)).toBe(false)
    expect(etat.destroy[0]).toHaveBeenCalledTimes(1)
    expect(etat.highlights).toHaveLength(1)
    // 2. Défilement : à mi-chemin, ni contour ni bulle.
    await attendre(300)
    expect(haut).toBeGreaterThan(0)
    expect(haut).toBeLessThan(2620)
    expect(contour(b)).toBe(false)
    expect(etat.highlights).toHaveLength(1)
    // Arrivé : la cible centrée, et la pause avant le contour.
    await jusquALArrivee()
    expect(haut).toBe(2620)
    expect(contour(b)).toBe(false)
    // 3. Le contour.
    await attendre(PAUSE_APRES_TRAJET_MS)
    expect(contour(b)).toBe(true)
    expect(etat.highlights).toHaveLength(1)
    // 4. La bulle.
    await attendre(DELAI_BULLE_APRES_CONTOUR_MS)
    expect(etat.highlights).toHaveLength(2)
    expect(etat.highlights[1].element).toBe(b)
    rendu.detruire()
  })

  it('D9-3 : cible déjà visible, ni défilement ni pause', () => {
    const a = cibleA(100)
    const b = cibleA(500)
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('a'), a, rappels)
    rendu.afficher(bulle('b'), b, rappels)
    expect(ecritures).toEqual([])
    expect(contour(b)).toBe(true)
    expect(etat.highlights.at(-1)?.element).toBe(b)
    rendu.detruire()
  })

  it('AC6 : sous 1024 px, aucun `scrollIntoView` instantané ; la cible finit dans la moitié haute', async () => {
    const b = cibleA(2000)
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
    rendu.afficher(bulle('b'), b, rappels)
    expect(etat.highlights).toHaveLength(0)
    await jusquALArrivee()
    await attendre(PAUSE_APRES_TRAJET_MS + DELAI_BULLE_APRES_CONTOUR_MS)
    expect(b.scrollIntoView).not.toHaveBeenCalled()
    expect(ecritures.length).toBeGreaterThan(1)
    const r = b.getBoundingClientRect()
    expect(r.top).toBeGreaterThanOrEqual(0)
    expect(r.bottom).toBeLessThanOrEqual(400)
    expect(etat.highlights.at(-1)?.element).toBe(b)
    rendu.detruire()
  })

  it('D9-5 : mouvement réduit, un saut, puis le contour et la bulle sans pause', async () => {
    const b = cibleA(3000)
    const rendu = creerRenduDriver({ mouvementReduit: true, petit: false })
    rendu.afficher(bulle('b'), b, rappels)
    await attendre(0)
    expect(ecritures).toEqual([2620])
    expect(contour(b)).toBe(true)
    expect(etat.highlights.at(-1)?.element).toBe(b)
    rendu.detruire()
  })

  it('AC7 : « Passer » pendant le trajet, jamais deux bulles ni deux contours', async () => {
    const b = cibleA(3000)
    const c = cibleA(4500)
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('b'), b, rappels)
    await attendre(300)
    rendu.afficher(bulle('c'), c, rappels)
    await jusquALArrivee()
    await attendre(PAUSE_APRES_TRAJET_MS + DELAI_BULLE_APRES_CONTOUR_MS + 1000)
    expect(etat.highlights).toHaveLength(1)
    expect(etat.highlights[0].element).toBe(c)
    expect(document.querySelectorAll(`.${CLASSE_CIBLE}`)).toHaveLength(1)
    expect(contour(c)).toBe(true)
    rendu.detruire()
  })

  it('un réaffichage de la même étape en route (relance) : le trajet continue, l’arrivée montre la dernière bulle', async () => {
    const b = cibleA(3000)
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('b'), b, rappels)
    await attendre(300)
    const enRoute = haut
    rendu.afficher({ ...bulle('b'), relance: true }, b, rappels)
    await attendre(32)
    expect(haut).toBeGreaterThan(enRoute)
    await jusquALArrivee()
    await attendre(PAUSE_APRES_TRAJET_MS + DELAI_BULLE_APRES_CONTOUR_MS)
    expect(etat.highlights).toHaveLength(1)
    const element = etat.racines[0].render.mock.calls[0][0] as { props: { bulle: BulleVisite; prendreFocus: boolean } }
    expect(element.props.bulle.relance).toBe(true)
    // Une étape neuve : la bulle prend le focus.
    expect(element.props.prendreFocus).toBe(true)
    rendu.detruire()
  })

  it('masquer en route : plus rien n’apparaît, aucun minuteur ne reste', async () => {
    const b = cibleA(3000)
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('b'), b, rappels)
    await attendre(300)
    rendu.masquer()
    const n = ecritures.length
    expect(vi.getTimerCount()).toBe(0)
    await attendre(3000)
    expect(ecritures).toHaveLength(n)
    expect(etat.highlights).toHaveLength(0)
    expect(contour(b)).toBe(false)
  })

  it('le visiteur reprend la main (molette) : la bulle vient, et driver.js ne ramène pas la page', async () => {
    const b = cibleA(3000)
    const espion = b.scrollIntoView
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher(bulle('b'), b, rappels)
    await attendre(200)
    window.dispatchEvent(new Event('wheel'))
    const n = ecritures.length
    await attendre(PAUSE_APRES_TRAJET_MS + DELAI_BULLE_APRES_CONTOUR_MS + 100)
    expect(ecritures).toHaveLength(n)
    expect(etat.highlights.at(-1)?.element).toBe(b)
    expect(espion).not.toHaveBeenCalled()
    // La méthode de la cible est rendue telle quelle.
    expect(b.scrollIntoView).toBe(espion)
    rendu.detruire()
  })
})

// Story `backlog-visites-11-telephone-bandeau` (D11-1 à D11-5, AC1 à AC4) : sous 1024 px, la feuille
// recouvrait le bandeau de l'étiquette tactile, et son bouton « Filtrer sur mai » était inatteignable.
describe('visites · la feuille cède la place au bandeau de l’étiquette tactile', () => {
  const html = document.documentElement
  const ouvrirEtiquette = (position: 'bas' | 'haut') => html.setAttribute(ATTR_ETIQUETTE_OUVERTE, position)
  const fermerEtiquette = () => html.removeAttribute(ATTR_ETIQUETTE_OUVERTE)
  const nouvelle = () => {
    const el = document.createElement('button')
    el.scrollIntoView = vi.fn()
    document.body.appendChild(el)
    return el
  }
  /** Le bouton du bandeau qui rejoue le geste, tel que `BandeauEtiquette` le marque. */
  const boutonDuBandeau = () => {
    const b = document.createElement('button')
    b.setAttribute(ATTR_ACTION_ETIQUETTE, '')
    document.body.appendChild(b)
    return b
  }
  afterEach(fermerEtiquette)

  it('AC1 : étiquette ouverte, la feuille passe en languette, au-dessus du bandeau', async () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
    rendu.afficher(bulle('a'), nouvelle(), rappels)
    const feuille = etat.popovers.at(-1)!
    expect(feuille.classList.contains(CLASSE_LANGUETTE)).toBe(false)
    const posees = new Map<string, [string, string | undefined]>()
    const setProperty = feuille.style.setProperty.bind(feuille.style)
    vi.spyOn(feuille.style, 'setProperty').mockImplementation((p, v, prio) => {
      posees.set(p, [String(v), prio ?? undefined])
      setProperty(p, v, prio)
    })

    ouvrirEtiquette('bas')
    await microtache()
    expect(feuille.classList.contains(CLASSE_LANGUETTE)).toBe(true)
    // Posée sur la hauteur que le bandeau publie, zone sûre comprise (le bandeau la garde sous sa
    // carte) : jamais sur lui. (jsdom ne garde pas une valeur en `calc(var(), env())` : seule la
    // pose est vérifiable ici, la valeur l'est au navigateur.)
    expect(posees.get('bottom')).toEqual([`calc(var(${VAR_HAUTEUR_BANDEAU}, 0px) + env(safe-area-inset-bottom))`, 'important'])
    expect(feuille.style.getPropertyValue('top')).toBe('auto')
    expect(feuille.style.getPropertyPriority('top')).toBe('important')
  })

  it('AC1 : bandeau en haut (toucher en bas d’écran), la languette reste en bas, zone sûre comprise', async () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
    rendu.afficher(bulle('a'), nouvelle(), rappels)
    const feuille = etat.popovers.at(-1)!
    ouvrirEtiquette('haut')
    await microtache()
    expect(feuille.classList.contains(CLASSE_LANGUETTE)).toBe(true)
    expect(feuille.style.getPropertyValue('top')).toBe('auto')
    expect(feuille.style.getPropertyValue('bottom')).toBe('0px')
    expect(feuille.style.getPropertyValue('padding-bottom')).toContain('safe-area-inset-bottom')
  })

  it('AC1 : la feuille posée en haut (cible sous elle) redescend en languette, sous le bandeau du haut jamais', async () => {
    const cible = nouvelle()
    cible.getBoundingClientRect = () => ({ left: 0, top: 760, width: 300, height: 50, bottom: 810 }) as DOMRect
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
    vi.useFakeTimers()
    try {
      const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
      rendu.afficher(bulle('a'), cible, rappels)
      const feuille = etat.popovers.at(-1)!
      feuille.getBoundingClientRect = () => ({ top: 544, height: 300, bottom: 844 }) as DOMRect
      vi.advanceTimersByTime(INTERVALLE_SUIVI_CIBLE_MS)
      expect(feuille.style.getPropertyValue('top')).toBe('0px')
      ouvrirEtiquette('haut')
      await vi.advanceTimersByTimeAsync(INTERVALLE_SUIVI_CIBLE_MS)
      expect(feuille.style.getPropertyValue('top')).toBe('auto')
      expect(feuille.style.getPropertyValue('padding-top')).toBe('')
      rendu.detruire()
    } finally {
      vi.useRealTimers()
    }
  })

  it('AC2 : étiquette fermée, la feuille revient telle quelle (classe et placement)', async () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
    rendu.afficher(bulle('a'), nouvelle(), rappels)
    const feuille = etat.popovers.at(-1)!
    ouvrirEtiquette('bas')
    await microtache()
    fermerEtiquette()
    await microtache()
    expect(feuille.classList.contains(CLASSE_LANGUETTE)).toBe(false)
    expect(feuille.style.getPropertyValue('bottom')).toBe('')
    expect(feuille.style.getPropertyValue('top')).toBe('')
    expect(feuille.style.getPropertyValue('padding-bottom')).toBe('')
    // La consigne n'a jamais été démontée : la même racine, rendue une fois.
    expect(etat.racines).toHaveLength(1)
    expect(etat.racines[0].unmount).not.toHaveBeenCalled()
  })

  it('étiquette déjà ouverte quand la bulle de l’étape arrive : languette d’emblée', () => {
    ouvrirEtiquette('bas')
    creerRenduDriver({ mouvementReduit: false, petit: true }).afficher(bulle('a'), nouvelle(), rappels)
    expect(etat.popovers.at(-1)!.classList.contains(CLASSE_LANGUETTE)).toBe(true)
  })

  it('AC3 : au large, l’ouverture d’une étiquette ne change rien à la bulle', async () => {
    const bouton = boutonDuBandeau()
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: false })
    rendu.afficher({ ...bulle('a'), gesteParEtiquette: true }, nouvelle(), rappels)
    const bulleLarge = etat.popovers.at(-1)!
    const avant = bulleLarge.getAttribute('style')
    ouvrirEtiquette('bas')
    await microtache()
    expect(bulleLarge.classList.contains(CLASSE_LANGUETTE)).toBe(false)
    expect(bulleLarge.getAttribute('style')).toBe(avant)
    expect(bouton.classList.contains(CLASSE_CIBLE)).toBe(false)
  })

  it('AC4 : visite finie ou quittée, plus rien n’écoute ni ne reste (classe, contour du bouton)', async () => {
    const bouton = boutonDuBandeau()
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
    rendu.afficher({ ...bulle('a'), gesteParEtiquette: true }, nouvelle(), rappels)
    const feuille = etat.popovers.at(-1)!
    ouvrirEtiquette('bas')
    await microtache()
    expect(bouton.classList.contains(CLASSE_CIBLE)).toBe(true)
    rendu.detruire()
    expect(bouton.classList.contains(CLASSE_CIBLE)).toBe(false)
    expect(bouton.hasAttribute(ATTRIBUT_GESTE)).toBe(false)
    // Plus d'écouteur : l'étiquette fermée puis rouverte ne touche plus à rien (driver.js retire
    // la feuille du DOM à sa destruction ; le double de test la garde, figée).
    const figee = [feuille.className, feuille.getAttribute('style')]
    fermerEtiquette()
    await microtache()
    ouvrirEtiquette('bas')
    await microtache()
    expect(bouton.classList.contains(CLASSE_CIBLE)).toBe(false)
    expect([feuille.className, feuille.getAttribute('style')]).toEqual(figee)
  })

  it('D11-3 : le bouton du bandeau reçoit le contour tant que l’étape attend un geste qui peut y passer', async () => {
    const bouton = boutonDuBandeau()
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
    const cible = nouvelle()
    rendu.afficher({ ...bulle('a'), gesteParEtiquette: true }, cible, rappels)
    ouvrirEtiquette('bas')
    await microtache()
    expect(bouton.classList.contains(CLASSE_CIBLE)).toBe(true)
    expect(bouton.hasAttribute(ATTRIBUT_GESTE)).toBe(true)
    // Étiquette fermée sans filtrer : le contour quitte le bouton, la cible garde le sien.
    fermerEtiquette()
    await microtache()
    expect(bouton.classList.contains(CLASSE_CIBLE)).toBe(false)
    expect(cible.classList.contains(CLASSE_CIBLE)).toBe(true)
    rendu.detruire()
  })

  it('D11-3 : une étape de lecture, ou un geste qui ne passe pas par le bandeau : aucun contour sur son bouton', async () => {
    const bouton = boutonDuBandeau()
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
    rendu.afficher({ ...bulle('a'), gesteParEtiquette: false }, nouvelle(), rappels)
    ouvrirEtiquette('bas')
    await microtache()
    expect(etat.popovers.at(-1)!.classList.contains(CLASSE_LANGUETTE)).toBe(true)
    expect(bouton.classList.contains(CLASSE_CIBLE)).toBe(false)
    rendu.detruire()
  })

  it('D11-3 : mouvement réduit, le contour du bouton sans pulsation', async () => {
    const bouton = boutonDuBandeau()
    const rendu = creerRenduDriver({ mouvementReduit: true, petit: true })
    rendu.afficher({ ...bulle('a'), gesteParEtiquette: true }, nouvelle(), rappels)
    ouvrirEtiquette('bas')
    await microtache()
    expect(bouton.classList.contains(CLASSE_CIBLE)).toBe(true)
    expect(bouton.hasAttribute(ATTRIBUT_GESTE)).toBe(false)
    rendu.detruire()
  })

  it('une autre étiquette (autre élément touché) : le contour suit le bouton rendu', async () => {
    const premier = boutonDuBandeau()
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
    rendu.afficher({ ...bulle('a'), gesteParEtiquette: true }, nouvelle(), rappels)
    ouvrirEtiquette('bas')
    await microtache()
    // « Déjà filtré » remplace le bouton, puis un autre bouton apparaît : le fait est republié.
    premier.remove()
    const second = boutonDuBandeau()
    ouvrirEtiquette('bas')
    await microtache()
    expect(second.classList.contains(CLASSE_CIBLE)).toBe(true)
    rendu.detruire()
    expect(second.classList.contains(CLASSE_CIBLE)).toBe(false)
  })

  it('la languette ne montre que le fil d’Ariane et le compteur (feuille de style)', () => {
    const css = fs.readFileSync(path.join(__dirname, '../driverSurcharge.css'), 'utf8')
    expect(css).toMatch(new RegExp(`\\.${CLASSE_LANGUETTE}\\s*>\\s*:not\\(\\.obs-visite-ariane\\)\\s*\\{[^}]*display:\\s*none\\s*!important`))
  })
})

describe('visites · le chevron replie la feuille (retours du 2026-11-02)', () => {
  const html = document.documentElement
  const nouvelle = () => {
    const el = document.createElement('button')
    el.scrollIntoView = vi.fn()
    document.body.appendChild(el)
    return el
  }
  const chevron = (feuille: HTMLElement) => feuille.querySelector<HTMLButtonElement>(`.${CLASSE_REPLIER}`)
  afterEach(() => html.removeAttribute(ATTR_ETIQUETTE_OUVERTE))

  it('au large : aucun chevron', () => {
    creerRenduDriver({ mouvementReduit: false, petit: false }).afficher(bulle('a'), nouvelle(), rappels)
    expect(chevron(etat.popovers.at(-1)!)).toBeNull()
  })

  it('sous 1024 px : sur la ligne du fil d’Ariane mais hors de sa description, déplié, 44 px de zone tactile', () => {
    creerRenduDriver({ mouvementReduit: false, petit: true }).afficher(bulle('a'), nouvelle(), rappels)
    const feuille = etat.popovers.at(-1)!
    const b = chevron(feuille)!
    expect(b.closest('.obs-visite-ariane')).not.toBeNull()
    // La ligne décrite (`aria-describedby`) ne contient pas le bouton : son nom n'y serait lu à chaque étape.
    expect(feuille.querySelector('#obs-visite-ariane')!.contains(b)).toBe(false)
    expect(feuille.querySelector('#obs-visite-ariane')!.textContent).toContain('Étape 1 sur 3')
    expect(b.type).toBe('button')
    expect(b.getAttribute('aria-expanded')).toBe('true')
    expect(b.getAttribute('aria-label')).toBe('Consigne de l’étape')
    expect(b.className).toContain('min-h-11')
    expect(b.className).toContain('min-w-11')
  })

  it('un clic replie en languette, un second déplie', () => {
    creerRenduDriver({ mouvementReduit: false, petit: true }).afficher(bulle('a'), nouvelle(), rappels)
    const feuille = etat.popovers.at(-1)!
    chevron(feuille)!.click()
    expect(feuille.classList.contains(CLASSE_LANGUETTE)).toBe(true)
    expect(chevron(feuille)!.getAttribute('aria-expanded')).toBe('false')
    // Nom fixe : seul `aria-expanded` dit l'état (motif de divulgation).
    expect(chevron(feuille)!.getAttribute('aria-label')).toBe('Consigne de l’étape')
    chevron(feuille)!.click()
    expect(feuille.classList.contains(CLASSE_LANGUETTE)).toBe(false)
    expect(chevron(feuille)!.getAttribute('aria-expanded')).toBe('true')
  })

  it('repliée, la languette suit le placement de la feuille, mesurée à sa hauteur repliée', () => {
    const cible = nouvelle()
    let basCible = 810
    cible.getBoundingClientRect = () => ({ left: 0, top: basCible - 50, width: 300, height: 50, bottom: basCible }) as DOMRect
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
    vi.useFakeTimers()
    try {
      const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
      rendu.afficher(bulle('a'), cible, rappels)
      const feuille = etat.popovers.at(-1)!
      // Dépliée : 300 px ; repliée en languette : 60 px.
      feuille.getBoundingClientRect = () => {
        const h = feuille.classList.contains(CLASSE_LANGUETTE) ? 60 : 300
        return { top: 844 - h, height: h, bottom: 844 } as DOMRect
      }
      vi.advanceTimersByTime(INTERVALLE_SUIVI_CIBLE_MS)
      expect(feuille.style.getPropertyValue('top')).toBe('0px')
      // Cible tout en bas : la languette la couvrirait aussi, elle reste en haut.
      chevron(feuille)!.click()
      expect(feuille.classList.contains(CLASSE_LANGUETTE)).toBe(true)
      expect(feuille.style.getPropertyValue('top')).toBe('0px')
      // Cible au-dessus des 60 px du bas : la languette redescend, la cible est libre.
      basCible = 700
      vi.advanceTimersByTime(INTERVALLE_SUIVI_CIBLE_MS)
      expect(feuille.style.getPropertyValue('top')).toBe('')
      rendu.detruire()
    } finally {
      vi.useRealTimers()
    }
  })

  it('une étape masquée puis réaffichée arrive dépliée', () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
    const cible = nouvelle()
    rendu.afficher(bulle('a'), cible, rappels)
    chevron(etat.popovers.at(-1)!)!.click()
    rendu.masquer()
    rendu.afficher(bulle('a'), cible, rappels)
    expect(etat.popovers.at(-1)!.classList.contains(CLASSE_LANGUETTE)).toBe(false)
  })

  it('le focus du chevron survit à la relance, et au bandeau qui le masque', async () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
    const cible = nouvelle()
    rendu.afficher(bulle('a'), cible, rappels)
    document.body.append(etat.popovers.at(-1)!)
    chevron(etat.popovers.at(-1)!)!.focus()
    chevron(etat.popovers.at(-1)!)!.click()
    rendu.afficher({ ...bulle('a'), relance: true }, cible, rappels)
    const feuille = etat.popovers.at(-1)!
    document.body.append(feuille)
    await microtache()
    expect(document.activeElement).toBe(chevron(feuille))

    feuille.tabIndex = -1
    html.setAttribute(ATTR_ETIQUETTE_OUVERTE, 'bas')
    await microtache()
    expect(chevron(feuille)!.hidden).toBe(true)
    expect(document.activeElement).toBe(feuille)
  })

  it('la relance de la même étape la laisse repliée ; l’étape suivante la rouvre', () => {
    const rendu = creerRenduDriver({ mouvementReduit: false, petit: true })
    const cible = nouvelle()
    rendu.afficher(bulle('a'), cible, rappels)
    chevron(etat.popovers.at(-1)!)!.click()
    rendu.afficher({ ...bulle('a'), relance: true }, cible, rappels)
    expect(etat.popovers.at(-1)!.classList.contains(CLASSE_LANGUETTE)).toBe(true)
    expect(chevron(etat.popovers.at(-1)!)!.getAttribute('aria-expanded')).toBe('false')
    rendu.afficher(bulle('b'), cible, rappels)
    expect(etat.popovers.at(-1)!.classList.contains(CLASSE_LANGUETTE)).toBe(false)
    expect(chevron(etat.popovers.at(-1)!)!.getAttribute('aria-expanded')).toBe('true')
  })

  it('bandeau de l’étiquette ouvert : la languette du bandeau, chevron masqué', async () => {
    creerRenduDriver({ mouvementReduit: false, petit: true }).afficher(bulle('a'), nouvelle(), rappels)
    const feuille = etat.popovers.at(-1)!
    html.setAttribute(ATTR_ETIQUETTE_OUVERTE, 'bas')
    await microtache()
    expect(feuille.classList.contains(CLASSE_LANGUETTE)).toBe(true)
    expect(chevron(feuille)!.hidden).toBe(true)
    html.removeAttribute(ATTR_ETIQUETTE_OUVERTE)
    await microtache()
    expect(chevron(feuille)!.hidden).toBe(false)
    expect(feuille.classList.contains(CLASSE_LANGUETTE)).toBe(false)
  })

  it('feuille de style : le chevron masqué l’est vraiment, et pointe vers le haut une fois replié', () => {
    const css = fs.readFileSync(path.join(__dirname, '../driverSurcharge.css'), 'utf8')
    expect(css).toMatch(new RegExp(`\\.${CLASSE_REPLIER}\\[hidden\\]\\s*\\{[^}]*display:\\s*none\\s*!important`))
    expect(css).toMatch(new RegExp(`\\.${CLASSE_LANGUETTE}\\s+\\.${CLASSE_REPLIER}\\s+svg\\s*\\{[^}]*rotate\\(180deg\\)`))
  })
})
