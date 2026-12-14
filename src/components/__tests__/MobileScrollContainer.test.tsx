// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.4 (AC10, D5) — `MobileScrollContainer` s'active par la MESURE, pas par une
 * classe CSS.
 *
 * Avant cette story, `sm:overflow-x-visible` coupait le défilement dès 640px, alors que
 * dans toute la bande 640-1023 la zone graphique fait 544 à 672px pour des `mobileMinWidth`
 * déclarés jusqu'à 700 : un graphique était **comprimé sans aucun défilement**, l'état
 * exact que la règle R4 de l'Epic 28 existe pour interdire.
 *
 * ⛔ **Le critère testé est `clientWidth < minWidth`, JAMAIS `scrollWidth > clientWidth`.**
 * Ce fichier le prouve en servant un `scrollWidth` ÉNORME dans les deux cas : une
 * implémentation fondée sur `scrollWidth` (le réflexe naturel, elle est déjà écrite trois
 * lignes plus haut dans `mesurerGradient`) activerait le défilement même à 900px de boîte,
 * et le cas « large » ci-dessous rougirait. Le piège est qu'elle se prouve vraie à
 * elle-même : le `min-width` inline qu'elle vient de poser garde `scrollWidth` supérieur,
 * donc le retour en arrière n'arrive JAMAIS quand la fenêtre s'élargit.
 *
 * jsdom n'a ni layout ni `ResizeObserver` : on sert les deux en dur (patron de
 * `Sidebar.virtualisation.test.tsx` — servir la fenêtre plutôt que simuler un layout).
 */
import React, { Profiler } from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import MobileScrollContainer from '../MobileScrollContainer'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

const originalRO = globalThis.ResizeObserver

/**
 * ⚠️ Le stub GARDE le callback et l'expose : sans ça, aucun test ne peut emprunter le
 * chemin réel du redimensionnement (le `ResizeObserver` est le SEUL déclencheur d'une
 * seconde mesure). Un test qui remonte le composant à la place prouve seulement qu'un
 * montage neuf à 1200px ne défile pas — ce que le cas « large » prouve déjà.
 */
const rappelsRO: ResizeObserverCallback[] = []

class ResizeObserverStub {
  constructor(cb: ResizeObserverCallback) {
    rappelsRO.push(cb)
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

/** Rejoue un redimensionnement : tous les observateurs vivants re-mesurent. */
function redimensionner() {
  act(() => {
    rappelsRO.forEach(cb => cb([], {} as ResizeObserver))
  })
}

/**
 * Sert une boîte de `clientWidth` px dont le contenu déborde TOUJOURS
 * (`scrollWidth` énorme) — c'est ce qui rend le test aveugle au mauvais critère.
 */
function servirBoite(clientWidth: number) {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => clientWidth,
  })
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
    configurable: true,
    get: () => 5000,
  })
}

/**
 * Variante RÉALISTE, pour le seul cas du gradient : `scrollWidth` ne dépasse que si le
 * `min-width` inline est effectivement posé sur la piste — ce qui est le comportement du
 * navigateur, et ce que `servirBoite` (scrollWidth énorme en permanence) masque.
 */
function servirBoiteRealiste(clientWidth: number) {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => clientWidth,
  })
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
    configurable: true,
    get(this: HTMLElement) {
      const piste = this.firstElementChild as HTMLElement | null
      const min = piste?.style?.minWidth ? parseInt(piste.style.minWidth, 10) : 0
      return Math.max(clientWidth, min)
    },
  })
}

/**
 * Variante SANS débordement : la boîte défile (`clientWidth < minWidth`) mais son contenu
 * ne dépasse pas. C'est le seul montage qui prouve l'AC4 — « les deux gradients démarrent
 * à `false` » — puisque `servirBoiteRealiste` fait justement déborder dès que le
 * `min-width` est posé.
 */
function servirBoiteSansDebordement(clientWidth: number) {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => clientWidth,
  })
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
    configurable: true,
    get: () => clientWidth,
  })
}

/** Position de défilement, par élément (jsdom n'a pas de layout : on la sert nous-mêmes). */
const positions = new WeakMap<HTMLElement, number>()

/**
 * Sert un `scrollLeft` inscriptible ET ÉMETTEUR.
 *
 * ⚠️ **Le `set` qui émet un `scroll` n'est pas une facilité de test : c'est le
 * comportement du NAVIGATEUR**, et c'est le maillon dont dépend l'AC8. `useSyncScroll`
 * propage en écrivant `sibling.scrollLeft` (`useSyncScroll.ts:51`) ; le navigateur émet
 * alors un `scroll` sur le jumeau, qui déclenche son propre `onScroll` React et met à jour
 * SA barre. jsdom, lui, n'a pas de boîte de layout : il ignore l'écriture et n'émet rien.
 * Sans ce stub, l'AC8 ne pourrait tester que ce qu'il a lui-même câblé.
 */
function servirScrollLeft() {
  Object.defineProperty(HTMLElement.prototype, 'scrollLeft', {
    configurable: true,
    get(this: HTMLElement) {
      return positions.get(this) ?? 0
    },
    set(this: HTMLElement, valeur: number) {
      positions.set(this, valeur)
      this.dispatchEvent(new Event('scroll'))
    },
  })
}

/** Déplace le doigt : écrit la position et laisse l'événement remonter à React. */
function defilerA(el: HTMLElement, x: number) {
  act(() => {
    el.scrollLeft = x
  })
}

const scrollerDe = (container: HTMLElement) =>
  container.querySelector('.overflow-x-auto') as HTMLElement | null

const pouceDe = (container: HTMLElement) =>
  container.querySelector('.bg-black\\/20') as HTMLElement | null

/**
 * La valeur ATTENDUE telle que le DOM la relit. Depuis jsdom 31, `style.left = '42.857142857142854%'`
 * se relit `42.8571%` : 6 chiffres significatifs, comme Chrome (mesuré le 2026-11-26 ; jsdom 27
 * gardait tous les chiffres). Comparer la relecture à la valeur brute à 5 décimales rougissait.
 * On arrondit l'attendu comme le DOM et la comparaison reste à 5 décimales. La résolution réelle
 * est donc celle du DOM : 6 chiffres significatifs, soit 4 décimales vers 14 à 43 %. Elle suffit
 * à départager les formules que ces tests visent (100/700 donne 14,29 %, la formule
 * « progression » 25 %) ; une tolérance élargie à la main n'apporterait que du flou.
 */
const commeLeDom = (pourcentage: number) => Number(pourcentage.toPrecision(6))

beforeEach(() => {
  rappelsRO.length = 0
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver
})

afterEach(() => {
  cleanup()
  globalThis.ResizeObserver = originalRO
  // ⚠️ `vi.restoreAllMocks()` ne défait PAS `vi.stubGlobal` (deux registres distincts), et
  // `unstubGlobals` n'est pas activé dans `vitest.config.ts` : sans cette ligne, le
  // `requestAnimationFrame` SYNCHRONE que pose l'AC8 survit au test. Il est aujourd'hui le
  // dernier du fichier, donc la fuite est invisible — c'est-à-dire qu'elle attend le
  // prochain test ajouté après lui, qui héritera d'un rAF synchrone sans qu'aucune ligne ne
  // le lui dise. Une dépendance à l'ordre des tests ne se diagnostique pas, elle se prévient.
  vi.unstubAllGlobals()
  // @ts-expect-error - retrait des getters posés sur le prototype
  delete HTMLElement.prototype.clientWidth
  // @ts-expect-error - idem
  delete HTMLElement.prototype.scrollWidth
  // @ts-expect-error - idem
  delete HTMLElement.prototype.scrollLeft
  vi.restoreAllMocks()
})

describe('MobileScrollContainer — activation par la mesure (28-1.4 / AC10)', () => {
  it('défile quand la boîte est plus étroite que le minimum du graphique (600 < 700)', () => {
    servirBoite(600)
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )

    const scroller = container.querySelector('.overflow-x-auto')
    expect(scroller).not.toBeNull()

    const piste = scroller!.firstElementChild as HTMLElement
    expect(piste.style.minWidth).toBe('700px')
  })

  it("ne défile PAS quand la boîte est plus large que le minimum (900 > 700)", () => {
    // ⚠️ Assertion-témoin obligatoire (rétro Epic 25, B2) : le cas ci-dessus montre la
    // classe et le `min-width` dans les MÊMES conditions. Sans lui, « pas de classe »
    // pourrait n'être que « le composant n'a rien rendu du tout ».
    servirBoite(900)
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )

    expect(container.querySelector('[data-testid="graphique"]')).not.toBeNull()
    expect(container.querySelector('.overflow-x-auto')).toBeNull()

    const piste = container.querySelector('[data-testid="graphique"]')!.parentElement as HTMLElement
    expect(piste.style.minWidth).toBe('')
  })

  it("bascule du défilement à l'immobilité quand la boîte s'élargit (le retour en arrière arrive)", () => {
    // C'est LE cas que `scrollWidth > clientWidth` ne peut pas servir : après un premier
    // rendu défilant, le `min-width` posé garde `scrollWidth` supérieur pour toujours.
    // ⚠️ La fenêtre est élargie par le `ResizeObserver`, SANS remonter le composant : un
    // remontage (changement de `key`) ne prouverait qu'un montage neuf à 1200px, ce que le
    // cas « large » ci-dessus prouve déjà — et laisserait passer une implémentation qui ne
    // sait pas revenir en arrière, qui est très exactement le défaut visé.
    servirBoite(600)
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    expect(container.querySelector('.overflow-x-auto')).not.toBeNull()

    servirBoite(1200)
    redimensionner()

    expect(container.querySelector('.overflow-x-auto')).toBeNull()
    const piste = container.querySelector('[data-testid="graphique"]')!.parentElement as HTMLElement
    expect(piste.style.minWidth).toBe('')
  })

  it("affiche l'affordance (le gradient) DÈS le premier rendu, pas au premier geste", () => {
    // ⚠️ Régression attrapée en revue de code : le gradient se mesurait dans la MÊME passe
    // que `defile`, c'est-à-dire AVANT que le `min-width` ne soit posé. `scrollWidth` valait
    // alors `clientWidth` — « rien ne déborde » — et le `ResizeObserver` ne rattrapait rien,
    // puisque c'est la piste interne qui s'élargit, pas la boîte observée. Résultat : la
    // seule indication qu'un graphique défile n'apparaissait qu'APRÈS l'avoir fait défiler.
    // Avant 28-1.4 la classe CSS posait le `min-width` dès le premier rendu, d'où l'absence
    // de test historique sur ce point.
    servirBoiteRealiste(600)
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    expect(container.querySelector('.overflow-x-auto')).not.toBeNull()
    expect(container.querySelector('.bg-linear-to-l')).not.toBeNull()
  })

  it("n'affiche AUCUN gradient quand la boîte ne défile pas (témoin)", () => {
    servirBoiteRealiste(900)
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    expect(container.querySelector('.bg-linear-to-l')).toBeNull()
  })

  it('rend les enfants SANS aucun wrapper quand aucun minimum n’est déclaré', () => {
    // Un graphique fluide ne doit ni observer, ni s'envelopper (sorties anticipées L48/L66).
    servirBoite(320)
    const { container } = render(
      <MobileScrollContainer>
        <p data-testid="graphique" />
      </MobileScrollContainer>
    )
    expect(container.querySelector('div')).toBeNull()
    expect(container.querySelector('[data-testid="graphique"]')).not.toBeNull()
  })

  it("n'utilise plus de variante `sm:` pour décider du défilement", () => {
    // Le seuil CSS était le défaut : à 640px la classe coupait le défilement alors que la
    // boîte mesurait encore ~560px. La décision est désormais mesurée, pas déclarée.
    servirBoite(600)
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    expect(container.innerHTML).not.toContain('sm:overflow')
    expect(container.innerHTML).not.toContain('sm:min-w-0')
    expect(container.innerHTML).not.toContain('sm:hidden')
  })
})

/**
 * Story 28-2.4 — l'affordance du défilement.
 *
 * 28-2.2 a livré le défilement sur les trois surfaces ; il ne DISAIT pas encore qu'il
 * défile. L'affordance se résumait à un gradient, à droite : rien n'indiquait qu'on avait
 * laissé du contenu derrière soi, rien ne disait quelle fraction de la largeur on regarde.
 *
 * ⚠️ Ce `describe` sert des positions de défilement (`servirScrollLeft`) que les sept tests
 * de 28-1.4 n'ont jamais eu besoin de servir : sans elles, `scrollLeft` vaut 0 pour
 * toujours en jsdom, et le gradient gauche ne pourrait pas apparaître même s'il était bien
 * câblé — un AC vert sur une impossibilité.
 */
describe('MobileScrollContainer — affordance du défilement (28-2.4)', () => {
  it("AC1/AC2 · les deux gradients portent des classes de DIRECTION distinctes, en w-6 et from-white/50", () => {
    // ⛔ La direction est le seul contrat de nommage à ne pas casser : les deux assertions
    // de 28-1.4 ci-dessus sélectionnent le gradient droit par `.bg-linear-to-l`. Donner la
    // même classe au gauche rendrait leur témoin vert par accident.
    servirBoiteRealiste(300)
    servirScrollLeft()
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    defilerA(scrollerDe(container)!, 100)

    const gauche = container.querySelector('.bg-linear-to-r')
    const droite = container.querySelector('.bg-linear-to-l')
    expect(gauche, 'gradient gauche présent après un geste').not.toBeNull()
    expect(droite, 'gradient droit présent tant qu\'il reste du contenu').not.toBeNull()
    expect(gauche).not.toBe(droite)

    for (const g of [gauche!, droite!]) {
      expect(g.className).toContain('w-6')
      expect(g.className).toContain('from-white/50')
      expect(g.className).not.toContain('w-8')
      expect(g.className).not.toContain('from-white/80')
    }
    expect(gauche!.className).toContain('left-0')
    expect(droite!.className).toContain('right-0')
  })

  it("AC2 · le gradient de gauche est ABSENT avant tout geste, et apparaît au-delà du seuil", () => {
    servirBoiteRealiste(300)
    servirScrollLeft()
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    const scroller = scrollerDe(container)!

    // AC négatif : au premier rendu, on n'a rien laissé derrière soi.
    expect(container.querySelector('.bg-linear-to-r')).toBeNull()
    // Assertion-témoin : dans les MÊMES conditions, le gradient DROIT est là — sans elle,
    // « pas de gradient gauche » pourrait n'être que « le composant n'a rien rendu ».
    expect(container.querySelector('.bg-linear-to-l')).not.toBeNull()

    // Sous le seuil de 2 px : toujours rien (un pixel de tremblement n'est pas un geste).
    defilerA(scroller, 2)
    expect(container.querySelector('.bg-linear-to-r')).toBeNull()

    defilerA(scroller, 3)
    expect(container.querySelector('.bg-linear-to-r')).not.toBeNull()
  })

  it("AC1 · le gradient de droite disparaît en fin de course, le gauche reste", () => {
    servirBoiteRealiste(300)
    servirScrollLeft()
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    // Course totale = scrollWidth (700) - clientWidth (300) = 400.
    defilerA(scrollerDe(container)!, 400)

    expect(container.querySelector('.bg-linear-to-l'), 'plus rien à droite').toBeNull()
    expect(container.querySelector('.bg-linear-to-r'), 'tout est derrière soi').not.toBeNull()
  })

  it("le pouce reste DANS sa piste quand l'overscroll sort `scrollLeft` de ses bornes", () => {
    // ⚠️ Revue de code 28-2.4 — cas relevé par la couche « cas limites » et NON couvert à la
    // livraison. Sur iOS Safari et au trackpad macOS, l'overscroll élastique rend `scrollLeft`
    // NÉGATIF au bord gauche et SUPÉRIEUR à la course au bord droit, pendant tout le geste.
    // La piste du pouce ne porte pas d'`overflow-hidden` : sans clamp, il sort visiblement de
    // la carte — sur la cible même de l'Epic 28.
    //
    // ⛔ Ce test rougit sur les DEUX bords, et c'est voulu : borner un seul côté est le
    // demi-correctif qui vient naturellement quand on ne pense qu'au rubber-band de gauche.
    servirBoiteRealiste(300)
    servirScrollLeft()
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    const scroller = scrollerDe(container)!

    // Bord gauche : le doigt tire au-delà du début.
    defilerA(scroller, -80)
    expect(
      parseFloat(pouceDe(container)!.style.left),
      'le pouce sort de sa piste par la gauche'
    ).toBeGreaterThanOrEqual(0)

    // Bord droit : le doigt tire au-delà de la fin (course = 700 - 300 = 400).
    defilerA(scroller, 480)
    const pouce = pouceDe(container)!
    const left = parseFloat(pouce.style.left)
    const width = parseFloat(pouce.style.width)
    expect(left + width, 'le pouce déborde de sa piste par la droite').toBeLessThanOrEqual(100)
    // Témoin : en fin de course le pouce touche EXACTEMENT le bord — le clamp borne, il ne
    // rétracte pas. Sans lui, cette somme dépasse 100 ; avec un clamp trop zélé, elle
    // resterait sous 100 et l'affordance mentirait dans l'autre sens.
    expect(left + width).toBeCloseTo(100, 5)
  })

  it("AC4 · les deux gradients et la barre démarrent à false quand rien ne déborde", () => {
    // La boîte défile au sens du composant (300 < 700) mais son contenu ne dépasse pas :
    // affirmer « il y a du contenu à droite » serait une prémisse fausse.
    servirBoiteSansDebordement(300)
    servirScrollLeft()
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    expect(scrollerDe(container), 'témoin : la boîte défile bien').not.toBeNull()
    expect(container.querySelector('.bg-linear-to-r')).toBeNull()
    expect(container.querySelector('.bg-linear-to-l')).toBeNull()
    // La piste de la barre existe (elle est rendue dès que le conteneur est actif), mais le
    // pouce couvre toute la largeur : il n'y a rien à parcourir.
    expect(parseFloat(pouceDe(container)!.style.width)).toBeCloseTo(100, 5)
  })

  it("AC3 · la barre de position est rendue HORS du scroller, remplie dès la mesure", () => {
    servirBoiteRealiste(300)
    servirScrollLeft()
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    const pouce = pouceDe(container)
    expect(pouce, 'la barre existe dès le montage, pas au premier geste').not.toBeNull()
    // Hors du scroller : dedans, elle défilerait avec le contenu.
    expect(scrollerDe(container)!.contains(pouce!)).toBe(false)

    // width = clientWidth / scrollWidth = 300 / 700 ; left = scrollLeft / scrollWidth = 0.
    expect(parseFloat(pouce!.style.width)).toBeCloseTo(commeLeDom((300 / 700) * 100), 5)
    expect(parseFloat(pouce!.style.left)).toBeCloseTo(0, 5)
  })

  it("AC3 · le pouce suit le geste, à la POSITION et non à la progression", () => {
    servirBoiteRealiste(300)
    servirScrollLeft()
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    const pouce = pouceDe(container)!
    defilerA(scrollerDe(container)!, 100)
    expect(parseFloat(pouce.style.left)).toBeCloseTo(commeLeDom((100 / 700) * 100), 5)

    // ⛔ En fin de course, `left + width` vaut exactement 100 % : c'est ce que garantit la
    // formule `scrollLeft / scrollWidth`. La formule « progression » (`scrollLeft /
    // (scrollWidth - clientWidth)`) donnerait ici 100 % de left, soit un pouce SORTI de la
    // piste par la droite — et elle serait verte sur le cas ci-dessus, qui ne la distingue
    // pas assez.
    defilerA(scrollerDe(container)!, 400)
    expect(parseFloat(pouce.style.left) + parseFloat(pouce.style.width)).toBeCloseTo(100, 5)
  })

  it("AC3 · déplacer le pouce ne provoque AUCUN rendu React", () => {
    // ⛔ La barre change à chaque frame (~60/s, sur trois surfaces). Un `setState` par frame
    // est ce que cette assertion existe pour interdire. Les gradients, eux, ne changent
    // qu'aux extrémités : le geste testé ici reste au MILIEU de la course, là où aucun des
    // deux booléens ne bouge — sinon on mesurerait le rendu du gradient, pas celui du pouce.
    servirBoiteRealiste(300)
    servirScrollLeft()
    let rendus = 0
    const { container } = render(
      <Profiler id="conteneur" onRender={() => { rendus += 1 }}>
        <MobileScrollContainer minWidth={700}>
          <div data-testid="graphique" />
        </MobileScrollContainer>
      </Profiler>
    )
    const scroller = scrollerDe(container)!
    const pouce = pouceDe(container)!

    // ⚠️ **Deux gestes de chauffe, et ce n'est pas une tolérance déguisée.** Mesuré le
    // 2026-09-06 sur cinq gestes consécutifs au milieu de la course : `[1, 1, 0, 0, 0]`.
    // Le premier rendu est LÉGITIME (`gradientGauche` passe bien de `false` à `true`) ; le
    // second est le tour de bail-out différé de React, qui « peut avoir besoin de rendre le
    // composant une fois de plus » avant de constater que l'état n'a pas changé. Le régime
    // stable est 0, et c'est lui qu'on mesure. Une implémentation qui poserait la position
    // du pouce dans un `setState` rendrait à CHAQUE geste, y compris ceux d'après : elle
    // rougirait ici.
    defilerA(scroller, 100)
    defilerA(scroller, 150)
    const avant = pouce.style.left
    rendus = 0

    defilerA(scroller, 200)

    expect(rendus, 'un `setState` par frame de défilement').toBe(0)
    // ⚠️ Assertion-témoin (rétro Epic 25/B2) : sans elle, « aucun rendu » pourrait n'être
    // que « rien ne s'est passé ».
    expect(pouce.style.left).not.toBe(avant)
    expect(parseFloat(pouce.style.left)).toBeCloseTo(commeLeDom((200 / 700) * 100), 5)
  })

  it("AC6a · le scroller porte tabIndex/role/aria-label quand il défile, aucun des trois sinon", () => {
    servirBoiteRealiste(300)
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    const scroller = scrollerDe(container)!
    expect(scroller.getAttribute('tabindex')).toBe('0')
    expect(scroller.getAttribute('role')).toBe('group')
    expect(scroller.getAttribute('aria-label')).toBe('Graphique défilable horizontalement')

    // Boîte large : rien ne défile, donc aucun arrêt de tabulation (une fiche monte à 29
    // cartes — les poser inconditionnellement ferait 29 arrêts sans interaction possible).
    servirBoiteRealiste(900)
    redimensionner()
    const piste = container.querySelector('[data-testid="graphique"]')!.parentElement!
    const boite = piste.parentElement!
    expect(boite.getAttribute('tabindex')).toBeNull()
    expect(boite.getAttribute('role')).toBeNull()
    expect(boite.getAttribute('aria-label')).toBeNull()
  })

  it("AC7 · le scroller garde `overflow-y-clip` : le geste vertical de page n'est pas capturé", () => {
    servirBoiteRealiste(300)
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    expect(scrollerDe(container)!.className).toContain('overflow-y-clip')
  })

  it("AC8 · en syncGroup, la barre de la carte jumelle suit sans câblage supplémentaire", () => {
    // ⚠️ Cet AC PROUVE un couplage, il ne le crée pas : `useSyncScroll` écrit
    // `sibling.scrollLeft`, le navigateur émet un `scroll` sur le jumeau, et le `onScroll`
    // du jumeau met à jour SA barre. Deux mécanismes indépendants — exactement le genre de
    // chose qu'un refactor casse en silence.
    const rafs: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafs.push(cb)
      cb(0)
      return rafs.length
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})

    servirBoiteRealiste(300)
    servirScrollLeft()
    const { container } = render(
      <>
        <MobileScrollContainer minWidth={700} syncGroup="paire-28-2-4">
          <div data-testid="gauche" />
        </MobileScrollContainer>
        <MobileScrollContainer minWidth={700} syncGroup="paire-28-2-4">
          <div data-testid="droite" />
        </MobileScrollContainer>
      </>
    )
    const scrollers = container.querySelectorAll('.overflow-x-auto')
    expect(scrollers, 'les deux conteneurs défilent').toHaveLength(2)
    const pouces = container.querySelectorAll('.bg-black\\/20')
    expect(pouces).toHaveLength(2)

    const avantJumeau = (pouces[1] as HTMLElement).style.left
    defilerA(scrollers[0] as HTMLElement, 100)

    expect(parseFloat((pouces[0] as HTMLElement).style.left)).toBeCloseTo(commeLeDom((100 / 700) * 100), 5)
    expect((pouces[1] as HTMLElement).style.left).not.toBe(avantJumeau)
    expect(parseFloat((pouces[1] as HTMLElement).style.left)).toBeCloseTo(commeLeDom((100 / 700) * 100), 5)
  })
})

describe('MobileScrollContainer — au bord de l\'écran dans une stat sans cadre (backlog-smartphone-12, T2)', () => {
  it('pose `data-defile-bord` sur la racine et `data-piste-defile` sur la piste quand il défile', () => {
    servirBoiteRealiste(374)
    const { container } = render(
      <MobileScrollContainer minWidth={550}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    const piste = container.querySelector('[data-testid="graphique"]')!.parentElement!
    const racine = piste.parentElement!.parentElement!
    expect(racine.hasAttribute('data-defile-bord'), 'la règle de `globals.css` lit cet attribut').toBe(true)
    expect(piste.hasAttribute('data-piste-defile')).toBe(true)
    // La racine du défilement reste l'ancêtre de positionnement des voiles et de la barre.
    expect(racine.className).toContain('relative')
    expect(racine.querySelector('.bg-black\\/20')).not.toBeNull()
  })

  it('ne pose ni l\'un ni l\'autre quand le graphique tient : il reste aligné sur le contenu fixe', () => {
    servirBoiteRealiste(900)
    const { container } = render(
      <MobileScrollContainer minWidth={550}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    expect(container.querySelector('[data-defile-bord]')).toBeNull()
    expect(container.querySelector('[data-piste-defile]')).toBeNull()
  })

  it('pendant la capture PNG (`export-capture`), aucun bord : la zone se peint comme avant la story (AC9)', () => {
    // ⚠️ `toPng` capture la zone graphe à sa boîte : un défileur élargi de 8 px de chaque côté,
    // piste à 16 px, y laisserait une bande vide de 8 px à gauche. Le bord est un geste d'écran,
    // pas d'export.
    servirBoiteRealiste(374)
    const { container } = render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <MobileScrollContainer minWidth={550}>
          <div data-testid="graphique" />
        </MobileScrollContainer>
      </ChartRenderProvider>
    )
    expect(container.querySelector('.overflow-x-auto'), 'le défilement, lui, reste').not.toBeNull()
    expect(container.querySelector('[data-defile-bord]')).toBeNull()
    expect(container.querySelector('[data-piste-defile]')).toBeNull()
  })

  it('la mesure lit une boîte que l\'élargissement au bord ne change pas : aucune oscillation', () => {
    // ⚠️ Le scénario que la boîte mesurée existe pour fermer : à 390, la zone fait 374 px,
    // le défileur élargi au bord en fait 390. Un plancher de 380 est entre les deux. Mesuré
    // sur le défileur, `defile` passerait à `true`, le défileur s'élargirait à 390, le
    // `ResizeObserver` re-mesurerait 390 ≥ 380, `defile` repasserait à `false`, et ainsi de
    // suite à chaque image.
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return this.parentElement?.hasAttribute('data-defile-bord') ? 390 : 374
      },
    })
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get: () => 5000,
    })
    const { container } = render(
      <MobileScrollContainer minWidth={380}>
        <div data-testid="graphique" />
      </MobileScrollContainer>
    )
    expect(container.querySelector('.overflow-x-auto')).not.toBeNull()
    redimensionner()
    expect(container.querySelector('.overflow-x-auto'), 'le défilement doit tenir après re-mesure').not.toBeNull()
    expect(container.querySelector('[data-defile-bord]')).not.toBeNull()
  })
})
