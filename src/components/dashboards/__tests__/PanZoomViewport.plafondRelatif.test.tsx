// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-14 — **le plafond de zoom est relatif au fit, et il SUIT le fit**.
 *
 * ⚠️⚠️ **AC-3 est le seul AC de cette story dont l'échec est TOTALEMENT muet.** Un plafond relatif est
 * DYNAMIQUE : `fitScale` change au resize du cadre, donc `maxScale` aussi. Calculé une fois puis
 * mémorisé, il serait correct au chargement et faux dès le premier redimensionnement — l'utilisateur
 * buterait « au mauvais endroit », rien ne casserait, aucun test n'aurait rougi. C'est exactement ce
 * que ce fichier existe pour empêcher.
 *
 * ⚠️ **Aucune VALEUR de plafond n'est assertée ici** (D4) : les tests lisent `maxZoom` du call-site
 * et vérifient des RELATIONS. Le chiffre se tranche devant l'écran (AC-10).
 */
import React, { useContext } from 'react'
import { render, screen, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * ResizeObserver **pilotable** — le mock du fichier voisin (`PanZoomViewport.test.tsx`) est inerte, or
 * AC-3 a besoin de déclencher une re-mesure. Sans ce rappel manuel, changer la taille stubée ne
 * produirait aucun effet et le test serait vert sans rien prouver.
 */
const observers: Array<() => void> = []
class ResizeObserverPilotable {
  constructor(private cb: () => void) {
    observers.push(() => this.cb())
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverPilotable)

import PanZoomViewport, { PanZoomScaleContext, PanZoomZoomContext } from '../PanZoomViewport'
import { DEFAULT_MAX_SCALE, DEFAULT_MIN_SCALE, DEFAULT_FIT_PADDING, quantizeScale } from '@/lib/panZoomMath'
import { DEFAULT_MAX_ZOOM_BY_REPR, maxScaleFor } from '@/lib/especes/zoomLimits'

/** Sondes des DEUX contextes — le scale absolu et le zoom relatif ne se confondent jamais (26-8). */
function Sondes() {
  const scale = useContext(PanZoomScaleContext)
  const z = useContext(PanZoomZoomContext)
  return (
    <>
      <div data-testid="scale">{scale}</div>
      <div data-testid="z">{z === null ? 'null' : z}</div>
    </>
  )
}

let mesure = { w: 0, h: 0 }

/** Stub PERMANENT de la mesure de layout (jsdom n'en fait aucune) — piloté par `mesure`. */
beforeEach(() => {
  mesure = { w: 0, h: 0 }
  observers.length = 0
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => mesure.w })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => mesure.h })
})

function redimensionner(w: number, h: number) {
  mesure = { w, h }
  act(() => {
    observers.forEach((notifier) => notifier())
  })
}

/** Le fit géométrique attendu pour un contenu dans un cadre — borné par le bas au plancher seul. */
function fitAttendu(cw: number, ch: number, vw: number, vh: number, padding = DEFAULT_FIT_PADDING) {
  const brut = Math.min((vw * (1 - padding)) / cw, (vh * (1 - padding)) / ch)
  return Math.max(DEFAULT_MIN_SCALE, brut)
}

/** Zoom molette « à fond » — le clamp au plafond est ce qu'on mesure. */
function zoomerAFond(container: HTMLElement) {
  molette(container, -100000)
}

/**
 * Zoom molette MODÉRÉ — atterrit franchement entre le fit et le plafond.
 *
 * ⚠️ **Indispensable pour tester la non-réactivité au contenu** : `zoomerAFond` laisse l'utilisateur
 * PILE au plafond, si bien qu'un changement de contenu (donc de fit, donc de plafond) rabat
 * légitimement la valeur publiée par le clamp de sortie. On ne saurait plus distinguer « le cadrage a
 * été écrasé » de « le plafond a fait son travail ». À zoom partiel, aucun clamp ne s'applique : tout
 * mouvement observé est alors la régression, et rien d'autre.
 */
function zoomerUnPeu(container: HTMLElement) {
  molette(container, -400)
}

function molette(container: HTMLElement, deltaY: number) {
  const viewport = container.firstElementChild as HTMLElement
  act(() => {
    viewport.dispatchEvent(
      new WheelEvent('wheel', { deltaY, clientX: 10, clientY: 10, bubbles: true, cancelable: true })
    )
  })
}

const lireScale = () => Number(screen.getByTestId('scale').textContent)
const lireZ = () => Number(screen.getByTestId('z').textContent)

describe('AC-1 — le badge plafonne EXACTEMENT au `maxZoom` posé', () => {
  it('molette à fond ⇒ `z` vaut le plafond relatif configuré, pas « ×4,25 »', () => {
    mesure = { w: 1000, h: 600 }
    const { container } = render(
      <PanZoomViewport contentWidth={1000} contentHeight={1000} maxZoom={8}>
        <Sondes />
      </PanZoomViewport>
    )
    expect(lireZ()).toBe(1) // au fit
    zoomerAFond(container)
    expect(lireZ()).toBe(8)
    // … et le plafond ABSOLU correspondant est bien `fit × 8` (l'unité a changé, pas la mécanique).
    //
    // ⚠️ L'attendu est passé par `quantizeScale` : les DEUX contextes publient une valeur quantifiée au
    // pas 0,05 (« à la quantification près », AC-1). Comparer au produit brut (4,512 vs 4,5 publié)
    // rendrait ce test rouge pour la seule raison qui n'est pas un défaut.
    expect(lireScale()).toBeCloseTo(quantizeScale(maxScaleFor(fitAttendu(1000, 1000, 1000, 600), 8)), 5)
  })

  it('un plafond différent donne un `z` différent — deux reprs ne butent pas au même endroit (AC-2)', () => {
    mesure = { w: 1000, h: 600 }
    const { container, unmount } = render(
      <PanZoomViewport contentWidth={1000} contentHeight={1000} maxZoom={4}>
        <Sondes />
      </PanZoomViewport>
    )
    zoomerAFond(container)
    expect(lireZ()).toBe(4)
    unmount()

    const deuxieme = render(
      <PanZoomViewport contentWidth={1000} contentHeight={1000} maxZoom={16}>
        <Sondes />
      </PanZoomViewport>
    )
    zoomerAFond(deuxieme.container)
    expect(lireZ()).toBe(16)
  })
})

describe('AC-3 ⭐ — le plafond SUIT le fit au resize (échec silencieux)', () => {
  it('le plafond absolu atteignable change avec le cadre, le plafond RELATIF ne change pas', () => {
    mesure = { w: 1000, h: 600 }
    const { container } = render(
      <PanZoomViewport contentWidth={1000} contentHeight={1000} maxZoom={8}>
        <Sondes />
      </PanZoomViewport>
    )
    zoomerAFond(container)
    const plafondPetitCadre = lireScale()
    expect(lireZ()).toBe(8)

    // Cadre doublé ⇒ fit doublé ⇒ plafond absolu doublé, plafond relatif IDENTIQUE.
    redimensionner(2000, 1200)
    zoomerAFond(container)
    const plafondGrandCadre = lireScale()

    expect(plafondGrandCadre).toBeGreaterThan(plafondPetitCadre)
    expect(plafondGrandCadre / plafondPetitCadre).toBeCloseTo(2, 1)
    expect(lireZ()).toBe(8)
  })

  it('⛔ et il SUIT aussi vers le bas — un cadre rétréci resserre le plafond, sans le figer', () => {
    // La mémoïsation fautive que cet AC redoute se manifeste dans les DEUX sens ; ne tester que
    // l'agrandissement laisserait passer un plafond figé au premier fit puis jamais réduit.
    mesure = { w: 2000, h: 1200 }
    const { container } = render(
      <PanZoomViewport contentWidth={1000} contentHeight={1000} maxZoom={8}>
        <Sondes />
      </PanZoomViewport>
    )
    zoomerAFond(container)
    const grand = lireScale()

    redimensionner(1000, 600)
    zoomerAFond(container)
    expect(lireScale()).toBeLessThan(grand)
    expect(lireZ()).toBe(8)
  })
})

/**
 * ⛔⛔ **Le REVERS d'AC-3, et il manquait — défaut BLOQUANT de la code review du 2026-07-30, trouvé
 * par les 3 couches sur 3.**
 *
 * AC-3 exige que le plafond SUIVE la mesure du **cadre**. La première implémentation l'a obtenu en
 * mettant `effectiveMaxScale` dans les dépendances de l'effet de cadrage — mais ce nombre dérive de
 * `fitScale`, qui dérive des **props** `contentWidth`/`contentHeight`. L'effet est donc devenu réactif
 * à la **taille du CONTENU**, ce que la ref `contentSizeRef` existe précisément pour empêcher et ce que
 * `TreeTaxonomique.tsx` interdit noir sur blanc deux lignes au-dessus de son `resetKey` : « ⛔ Ne PAS y
 * mettre `naturalWidth`/`naturalHeight` […] la clé re-fitterait alors le viewport et ANNULERAIT la
 * reposition focus ». La story a fait entrer ces deux grandeurs par la porte du plafond.
 *
 * Avant 26-14 le danger n'existait pas : `maxScale` était une prop constante. Repro produit : sur
 * l'Arbre, l'utilisateur zoome, puis déplie une branche ou touche un filtre taxo ⇒ `leafCount` bouge ⇒
 * sa position est perdue, sans un mot.
 *
 * ⚠️ **Ce test est le pendant EXACT d'AC-3, et il faut les deux** : AC-3 seul est vert pour une
 * implémentation trop réactive, celui-ci seul est vert pour une implémentation qui a figé le plafond.
 * C'est leur conjonction qui décrit le contrat — « suivre le CADRE, ignorer le CONTENU ».
 */
describe('⛔ AC-3, le revers : le plafond suit le CADRE, jamais la taille du CONTENU', () => {
  it('un changement de taille de contenu à cadre CONSTANT ne re-cadre PAS la vue', () => {
    mesure = { w: 1149, h: 582 }
    const { container, rerender } = render(
      <PanZoomViewport contentWidth={790} contentHeight={2000} maxZoom={8}>
        <Sondes />
      </PanZoomViewport>
    )
    // ⚠️ Zoom MODÉRÉ, jamais `zoomerAFond` : cf. `zoomerUnPeu`. Au plafond, un changement de contenu
    // rabat légitimement la valeur publiée et le test ne distinguerait plus la régression du clamp.
    zoomerUnPeu(container)
    const avant = lireScale()
    expect(avant).toBeGreaterThan(DEFAULT_MIN_SCALE) // non vacu : le geste a bien zoomé

    // Le contenu grandit (déploiement d'une branche) — `resetKey` INCHANGÉ, cadre INCHANGÉ.
    act(() => {
      rerender(
        <PanZoomViewport contentWidth={790} contentHeight={2400} maxZoom={8}>
          <Sondes />
        </PanZoomViewport>
      )
    })

    // ⚠️ Mesuré AVANT le correctif : 0,45 → 0,25, retour au fit. Le geste de l'utilisateur survit.
    expect(lireScale()).toBe(avant)
  })

  it('… et le plafond, lui, a bien SUIVI le nouveau fit (le correctif ne l’a pas figé)', () => {
    // ⚠️ Sans cette moitié, le test ci-dessus serait vert pour un plafond mémorisé une fois pour
    // toutes — soit précisément la faute qu'AC-3 traque. Le plafond doit rester DYNAMIQUE ; ce qui ne
    // doit pas bouger, c'est la POSITION de l'utilisateur.
    mesure = { w: 1149, h: 582 }
    const { container, rerender } = render(
      <PanZoomViewport contentWidth={790} contentHeight={2000} maxZoom={8}>
        <Sondes />
      </PanZoomViewport>
    )
    zoomerAFond(container)
    const plafondPetitContenu = lireScale()

    // Contenu DEUX FOIS plus haut ⇒ fit deux fois plus petit ⇒ plafond deux fois plus petit…
    act(() => {
      rerender(
        <PanZoomViewport contentWidth={790} contentHeight={4000} maxZoom={8}>
          <Sondes />
        </PanZoomViewport>
      )
    })
    // …mais il ne s'applique qu'au PROCHAIN geste, pas en re-cadrant d'autorité.
    zoomerAFond(container)
    expect(lireScale()).toBeLessThan(plafondPetitContenu)
    expect(lireZ()).toBe(8)
  })
})

describe('AC négatifs du câblage', () => {
  it('viewport NON mesuré ⇒ statu quo strict (`DEFAULT_MAX_SCALE`), jamais un `NaN`', () => {
    // `fitScale` est `null` avant la première mesure : `maxScaleFor` replie sur l'ancien plafond
    // absolu. Un `NaN` ici traverserait `clampScale` et rendrait le pan inerte, en silence.
    mesure = { w: 0, h: 0 }
    const { container } = render(
      <PanZoomViewport contentWidth={1000} contentHeight={1000} maxZoom={8}>
        <Sondes />
      </PanZoomViewport>
    )
    zoomerAFond(container)
    // Pas de mesure ⇒ pas de fit ⇒ pas de zoom relatif publiable : `null`, jamais `NaN` (le badge
    // afficherait « ×NaN », défaut déjà corrigé en 26-7).
    expect(screen.getByTestId('z').textContent).toBe('null')
    expect(Number.isFinite(lireScale())).toBe(true)
    expect(lireScale()).toBeLessThanOrEqual(DEFAULT_MAX_SCALE)
  })

  it('`maxZoom` non fourni ⇒ comportement d’AVANT la story (plafond absolu 4)', () => {
    // Le hook reste réutilisable hors `/especes` (une future page `/arbre` plein écran) : sans
    // plafond relatif, il ne doit pas inventer d'unité.
    mesure = { w: 1000, h: 600 }
    const { container } = render(
      <PanZoomViewport contentWidth={1000} contentHeight={1000}>
        <Sondes />
      </PanZoomViewport>
    )
    zoomerAFond(container)
    expect(lireScale()).toBeCloseTo(DEFAULT_MAX_SCALE, 5)
  })

  it('`maxZoom` dégénéré (`NaN`) ⇒ repli sur le plafond absolu, pan JAMAIS inerte', () => {
    mesure = { w: 1000, h: 600 }
    const { container } = render(
      <PanZoomViewport contentWidth={1000} contentHeight={1000} maxZoom={NaN}>
        <Sondes />
      </PanZoomViewport>
    )
    zoomerAFond(container)
    expect(Number.isFinite(lireScale())).toBe(true)
    expect(lireScale()).toBeCloseTo(DEFAULT_MAX_SCALE, 5)
  })

  it('⭐ le fit n’est PLUS rogné par le plafond de zoom (fait n°1 : « le plafond tombait sous le fit »)', () => {
    // Contenu minuscule dans un grand cadre : le fit géométrique vaut ~5,64, au-delà de l'ancien
    // `DEFAULT_MAX_SCALE`. Avant, il était rogné à 4 — donc la vue « d'ensemble » n'en était pas une,
    // et le plafond de zoom se retrouvait SOUS le fit. Le badge doit publier `z = 1` au fit, toujours.
    mesure = { w: 1000, h: 600 }
    render(
      <PanZoomViewport contentWidth={100} contentHeight={100} maxZoom={8}>
        <Sondes />
      </PanZoomViewport>
    )
    expect(lireZ()).toBe(1)
    expect(lireScale()).toBeGreaterThan(DEFAULT_MAX_SCALE)
    expect(lireScale()).toBeCloseTo(fitAttendu(100, 100, 1000, 600), 1)
  })

  it('AC-7 — le plancher est inchangé : dézoomer à fond bute toujours sur `DEFAULT_MIN_SCALE`', () => {
    mesure = { w: 1000, h: 600 }
    const { container } = render(
      <PanZoomViewport contentWidth={1000} contentHeight={1000} maxZoom={8}>
        <Sondes />
      </PanZoomViewport>
    )
    const viewport = container.firstElementChild as HTMLElement
    act(() => {
      viewport.dispatchEvent(
        new WheelEvent('wheel', { deltaY: 100000, clientX: 10, clientY: 10, bubbles: true, cancelable: true })
      )
    })
    expect(lireScale()).toBeCloseTo(DEFAULT_MIN_SCALE, 5)
  })

  it('la Couronne (`fitPadding = 0`) a un fit de 1 ⇒ son plafond relatif ≡ son ancien plafond absolu', () => {
    // ⚠️ Vérifie au passage que `fitScale` tient compte de `fitPadding` : sans ça, l'unité du badge
    // et celle du plafond divergeraient de 6 % sur la seule repr qui règle sa gouttière.
    mesure = { w: 1000, h: 600 }
    const { container } = render(
      <PanZoomViewport
        contentWidth={1000}
        contentHeight={600}
        fitPadding={0}
        maxZoom={DEFAULT_MAX_ZOOM_BY_REPR.radial}
      >
        <Sondes />
      </PanZoomViewport>
    )
    expect(lireScale()).toBeCloseTo(1, 5) // fit = 1 exactement
    zoomerAFond(container)
    expect(lireScale()).toBeCloseTo(DEFAULT_MAX_ZOOM_BY_REPR.radial, 5)
    expect(lireZ()).toBe(DEFAULT_MAX_ZOOM_BY_REPR.radial)
  })
})
